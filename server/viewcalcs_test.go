package server

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"
)

// A table's calculation per column (spec 035, FR-004a): one rule,
// checkViewCalcs, on every door that saves a view. The fixture is the
// quick-filter one plus a number property.

func calcsFixture(t *testing.T) lockFixture {
	t.Helper()
	f := quickFixture(t)
	f.addProps(t, `{"id":"effort","name":"Effort","type":"number"},{"id":"total","name":"Total","type":"formula"}`)
	return f
}

func (f lockFixture) addProps(t *testing.T, props string) {
	t.Helper()
	var schema string
	f.s.db.QueryRow(`SELECT schema FROM collections WHERE page_id = ?`, f.col).Scan(&schema)
	f.setSchema(t, strings.TrimSuffix(strings.TrimSpace(schema), "]")+","+props+"]")
}

func (f lockFixture) setSchema(t *testing.T, schema string) {
	t.Helper()
	if !json.Valid([]byte(schema)) {
		t.Fatalf("fixture schema is not JSON: %s", schema)
	}
	if _, err := f.s.db.Exec(`UPDATE collections SET schema = ? WHERE page_id = ?`, schema, f.col); err != nil {
		t.Fatal(err)
	}
}

func tableWith(calcs string) string {
	return `[{"id":"t","name":"Table","type":"table","calcs":` + calcs + `},{"id":"b","name":"Board","type":"board","groupBy":"status"}]`
}

func (f lockFixture) calcs(t *testing.T) any { t.Helper(); return f.viewByID(t, "t")["calcs"] }

func TestCalculationsOverREST(t *testing.T) {
	f := calcsFixture(t)
	for _, ok := range []string{
		`{"effort":"avg"}`, `{"effort":"none","total":"max"}`, `{"due":"earliest"}`, `{"due":"latest","status":"percent_filled"}`,
	} {
		if code, body := f.putViews(t, tableWith(ok)); code != 200 {
			t.Fatalf("%s: %d %s", ok, code, body)
		}
		var want any
		json.Unmarshal([]byte(ok), &want)
		if got := f.calcs(t); !reflect.DeepEqual(got, want) {
			t.Errorf("stored %v, want %v", got, want)
		}
	}
	// The default is no key at all, and an entry set back leaves the rest.
	if code, body := f.putViews(t, tableWith(`{"due":"","effort":"min"}`)); code != 200 {
		t.Fatalf("%d %s", code, body)
	}
	if got := mustJSON(t, f.calcs(t)); got != `{"effort":"min"}` {
		t.Errorf("stored %s", got)
	}
	for _, empty := range []string{`{}`, `null`, `{"effort":""}`, `{"effort":null}`} {
		if code, body := f.putViews(t, tableWith(empty)); code != 200 {
			t.Fatalf("%s: %d %s", empty, code, body)
		}
		if _, has := f.viewByID(t, "t")["calcs"]; has {
			t.Errorf("%s was stored", empty)
		}
	}

	if code, _ := f.putViews(t, tableWith(`{"effort":"avg"}`)); code != 200 {
		t.Fatal(code)
	}
	before := f.storedViews(t)
	for name, views := range map[string]string{
		"a sum of a select":   tableWith(`{"status":"sum"}`),
		"earliest of numbers": tableWith(`{"effort":"earliest"}`),
		"min of a date":       tableWith(`{"due":"min"}`),
		"an unknown name":     tableWith(`{"effort":"median"}`),
		"an unknown property": tableWith(`{"gone":"count"}`),
		"a number":            tableWith(`{"effort":3}`),
		"a list":              tableWith(`["effort"]`),
		"a string":            tableWith(`"sum"`),
		"on a board":          `[{"id":"t","name":"Table","type":"table"},{"id":"b","name":"Board","type":"board","groupBy":"status","calcs":{"effort":"sum"}}]`,
	} {
		if code, body := f.putViews(t, views); code != 400 || !strings.Contains(body, "invalid_view_calculation") {
			t.Errorf("%s: %d %s, want 400 invalid_view_calculation", name, code, body)
		}
	}
	if f.storedViews(t) != before {
		t.Error("a refused save changed the views")
	}
}

// A property that changed type leaves an entry that no longer fits. It must
// not refuse a change to the column beside it, nor turn an unchanged save into
// a change: a locked database takes its own views back beside a schema save.
func TestAStaleCalculationDoesNotBlockSaves(t *testing.T) {
	f := calcsFixture(t)
	if code, body := f.putViews(t, tableWith(`{"effort":"avg"}`)); code != 200 {
		t.Fatalf("%d %s", code, body)
	}
	var schema string
	f.s.db.QueryRow(`SELECT schema FROM collections WHERE page_id = ?`, f.col).Scan(&schema)
	f.setSchema(t, strings.Replace(schema, `"name":"Effort","type":"number"`, `"name":"Effort","type":"text"`, 1))

	if code, body := f.putViews(t, tableWith(`{"effort":"avg","due":"latest"}`)); code != 200 {
		t.Errorf("a change beside a stale entry: %d %s", code, body)
	}
	if _, err := callTool(t, f.s, f.agent, "set_view", `{"page_id":"`+f.col+`","view_id":"t","calculations":{"status":"count"}}`); err != nil {
		t.Errorf("set_view beside a stale entry: %v", err)
	}
	if got := mustJSON(t, f.calcs(t)); got != `{"due":"latest","effort":"avg","status":"count"}` {
		t.Errorf("stored %s", got)
	}
	// Named by an agent, it is judged, though it is what is stored.
	if _, err := callTool(t, f.s, f.agent, "set_view", `{"page_id":"`+f.col+`","view_id":"t","calculations":{"effort":"avg"}}`); err == nil || !strings.Contains(err.Error(), "calculations") {
		t.Errorf("an agent repeating a stale entry: %v, want a refusal", err)
	}
	// Set anew, the same mistake is refused.
	if code, _ := f.putViews(t, tableWith(`{"effort":"max"}`)); code != 400 {
		t.Errorf("a new wrong entry: %d, want 400", code)
	}
	f.lock(t)
	mark := lastAuditID(t, f.s)
	if code, body := f.putViews(t, f.storedViews(t)); code != 200 {
		t.Errorf("the views as they are, while locked: %d %s", code, body)
	}
	if got := viewLog(t, f.s, f.col, mark); len(got) != 0 {
		t.Errorf("an unchanged save logged %q", actionsOf(got))
	}
}

// A table changed into a board keeps its calculations unused, as it keeps its
// column widths (spec 018, FR-003), and has them again as a table.
func TestCalculationsSurviveAnotherLayout(t *testing.T) {
	f := calcsFixture(t)
	f.putViews(t, tableWith(`{"effort":"avg"}`))
	for i, args := range []string{`"type":"board","group_by":"status"`, `"name":"Later"`, `"type":"table"`} {
		if _, err := callTool(t, f.s, f.agent, "set_view", `{"page_id":"`+f.col+`","view_id":"t",`+args+`}`); err != nil {
			t.Fatalf("%s: %v", args, err)
		}
		if got := mustJSON(t, f.calcs(t)); got != `{"effort":"avg"}` {
			t.Errorf("after %s: %s", args, got)
		}
		if i == 1 {
			if _, err := callTool(t, f.s, f.agent, "set_view", `{"page_id":"`+f.col+`","view_id":"t","calculations":{"effort":"avg"}}`); err == nil {
				t.Error("a board took the calculation it kept from its time as a table")
			}
		}
	}
}

func TestCalculationsOverMCP(t *testing.T) {
	f := calcsFixture(t)
	// Over /mcp in both protocol eras, and back out through get_collection.
	for _, c := range [][2]string{{eraLegacy, "sum"}, {eraModern, "avg"}} {
		era, calc := c[0], c[1]
		rec := mcpRequest(t, f.s, f.token, era, "tools/call", `{"name":"set_view","arguments":{"page_id":"`+f.col+`","view_id":"t","calculations":{"effort":"`+calc+`"}}}`)
		if text, isErr := mcpToolText(t, rec); isErr {
			t.Fatalf("%s era: %s", era, text)
		}
		rec = mcpRequest(t, f.s, f.token, era, "tools/call", `{"name":"get_collection","arguments":{"page_id":"`+f.col+`"}}`)
		if text, isErr := mcpToolText(t, rec); isErr || !strings.Contains(text, `"calcs":{"effort":"`+calc+`"}`) {
			t.Errorf("%s era: get_collection does not show %s: %s", era, calc, text)
		}
	}
	call := func(args string) error {
		_, err := callTool(t, f.s, f.agent, "set_view", `{"page_id":"`+f.col+`",`+args+`}`)
		return err
	}
	// Merged: a column not named keeps its calculation, "" clears one.
	mark := lastAuditID(t, f.s)
	if err := call(`"view_id":"t","calculations":{"due":"earliest"}`); err != nil {
		t.Fatal(err)
	}
	if got := mustJSON(t, f.calcs(t)); got != `{"due":"earliest","effort":"avg"}` {
		t.Errorf("merged: %s", got)
	}
	if got := viewLog(t, f.s, f.col, mark); actionsOf(got) != "view.update/agent" {
		t.Errorf("a calculation logged %q, want one view.update", actionsOf(got))
	}
	if err := call(`"view_id":"t","calculations":{"due":"","effort":""}`); err != nil {
		t.Fatal(err)
	}
	if _, has := f.viewByID(t, "t")["calcs"]; has {
		t.Error("cleared calculations left a key")
	}
	if err := call(`"name":"Totals","type":"table","calculations":{"total":"max"}`); err != nil {
		t.Errorf("create with a calculation: %v", err)
	}

	for name, args := range map[string]string{
		"a sum of a select":     `"view_id":"t","calculations":{"status":"sum"}`,
		"an unknown property":   `"view_id":"t","calculations":{"Effort":"sum"}`,
		"clearing a wrong name": `"view_id":"t","calculations":{"Effort":""}`,
		"on a board":            `"view_id":"b","calculations":{"effort":"sum"}`,
	} {
		if err := call(args); err == nil || !strings.Contains(err.Error(), "calculations") {
			t.Errorf("%s: %v, want a refusal", name, err)
		}
	}
	reader := *f.agent
	reader.TokenScope = "read"
	if _, err := f.s.mcpCall(&reader, "set_view", json.RawMessage(`{"page_id":"`+f.col+`","view_id":"t","calculations":{"effort":"sum"}}`), ""); err == nil {
		t.Error("a read-only token set a calculation")
	}
}

// An embed's own table takes calculations through the same rule, and the
// database's views stay as they were.
func TestAnEmbedsTableTakesCalculations(t *testing.T) {
	f := newEmbedFixture(t)
	before := f.dbViews(t)
	set := func(calc string) error {
		_, err := callTool(t, f.s, f.u, "set_view", `{"page_id":"`+f.doc+`","embed_id":"emb1","type":"table","name":"Totals","calculations":{"status":"`+calc+`"}}`)
		return err
	}
	if err := set("percent_filled"); err != nil {
		t.Fatal(err)
	}
	if got := mustJSON(t, f.embedViews(t)); !strings.Contains(got, `"calcs":{"status":"percent_filled"}`) {
		t.Errorf("the embed's table lacks its calculation: %s", got)
	}
	if err := set("sum"); err == nil || !strings.Contains(err.Error(), "calculations") {
		t.Errorf("a sum of a select in an embed: %v, want a refusal", err)
	}
	if f.dbViews(t) != before {
		t.Error("the database's views changed")
	}
}
