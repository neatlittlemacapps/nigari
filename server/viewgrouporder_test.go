package server

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"
)

// The order of a view's groups and a board's hidden columns (spec 036, R3),
// and a timeline's scale (R4): checkGroupOrder and checkTimelineScale, on
// every door that saves a view. The fixture's status has the options open and
// done; owner is a person, due a date, score a formula.

func groupOrderFixture(t *testing.T) lockFixture {
	t.Helper()
	f := quickFixture(t)
	f.addProps(t, `{"id":"stage","name":"Stage","type":"status","options":[{"id":"new","name":"New","group":"todo"},{"id":"busy","name":"Busy","group":"in_progress"},{"id":"shut","name":"Shut","group":"complete"}]},{"id":"ok","name":"OK","type":"checkbox"}`)
	return f
}

// boardWith is the fixture's two views, the board with more settings.
func boardWith(more string) string {
	return `[{"id":"t","name":"Table","type":"table"},{"id":"b","name":"Board","type":"board","groupBy":"status"` + more + `}]`
}

func groupedTable(more string) string {
	return `[{"id":"t","name":"Table","type":"table","grouped":true` + more + `},{"id":"b","name":"Board","type":"board","groupBy":"status"}]`
}

func (f lockFixture) stored(t *testing.T, view, key string) string {
	t.Helper()
	v, has := f.viewByID(t, view)[key]
	if !has {
		return "none"
	}
	return mustJSON(t, v)
}

func (f lockFixture) setView(t *testing.T, args string) error {
	t.Helper()
	_, err := callTool(t, f.s, f.agent, "set_view", `{"page_id":"`+f.col+`",`+args+`}`)
	return err
}

func (f lockFixture) mustPut(t *testing.T, views string) {
	t.Helper()
	if code, body := f.putViews(t, views); code != 200 {
		t.Fatalf("PUT %s: %d %s", views, code, body)
	}
}

func (f lockFixture) mustSet(t *testing.T, args string) {
	t.Helper()
	if err := f.setView(t, args); err != nil {
		t.Fatalf("set_view %s: %v", args, err)
	}
}

func TestGroupOrderOverREST(t *testing.T) {
	f := groupOrderFixture(t)
	for _, c := range []struct{ view, views, want string }{
		{"b", boardWith(`,"groupOrder":["done","open"]`), `["done","open"]`},
		{"b", boardWith(`,"groupOrder":["done","done","gone","","open"]`), `["done","open"]`},
		{"t", groupedTable(`,"groupBy":"status","groupOrder":["done"]`), `["done"]`},
		{"t", groupedTable(`,"groupBy":"owner","groupOrder":["u2","u1"]`), `["u2","u1"]`},
		{"t", groupedTable(`,"groupBy":"score","groupOrder":["1"]`), `["1"]`},
		{"t", groupedTable(`,"groupBy":"stage","statusGroups":true,"groupOrder":["complete","shut","todo"]`), `["complete","todo"]`},
		// Without a groupBy a board draws the first select or status.
		{"b", `[{"id":"t","name":"Table","type":"table"},{"id":"b","name":"Board","type":"board","groupOrder":["done","new"]}]`, `["done"]`},
		{"b", boardWith(`,"groupOrder":[]`), "none"},
		{"b", boardWith(`,"groupOrder":null`), "none"},
	} {
		f.mustPut(t, c.views)
		if got := f.stored(t, c.view, "groupOrder"); got != c.want {
			t.Errorf("%s: stored %s, want %s", c.views, got, c.want)
		}
	}

	f.mustPut(t, boardWith(`,"groupOrder":["done"]`))
	before := f.storedViews(t)
	many := `["` + strings.Repeat(`x","`, maxHiddenGroups) + `x"]`
	for name, views := range map[string]string{
		"by a date":              groupedTable(`,"groupBy":"due","groupOrder":["2026-01"]`),
		"by a checkbox":          groupedTable(`,"groupBy":"ok","groupOrder":["false"]`),
		"a flat table":           `[{"id":"t","name":"Table","type":"table","groupOrder":["done"]}]`,
		"a gallery":              `[{"id":"g","name":"G","type":"gallery","groupBy":"status","groupOrder":["done"]}]`,
		"not a list":             boardWith(`,"groupOrder":"open"`),
		"a number in it":         boardWith(`,"groupOrder":["open",3]`),
		"too many":               boardWith(`,"groupOrder":` + many),
		"hidden, not a list":     boardWith(`,"hiddenGroups":{"open":true}`),
		"hidden, a number in it": boardWith(`,"hiddenGroups":[1]`),
		"hidden, too many":       boardWith(`,"hiddenGroups":` + many),
	} {
		if code, body := f.putViews(t, views); code != 400 || !strings.Contains(body, `"invalid_view_group"`) {
			t.Errorf("%s: %d %s, want 400 invalid_view_group", name, code, body)
		}
	}
	if f.storedViews(t) != before {
		t.Error("a refused save changed the views")
	}
}

// Another property ends the order and a board's hidden columns, also for a
// frontend that knows neither key and sends the old ones back.
func TestRegroupingClearsTheOrderAndHiddenColumns(t *testing.T) {
	f := groupOrderFixture(t)
	const kept = `,"groupOrder":["done"],"hiddenGroups":["open",""]`
	f.mustPut(t, boardWith(kept))
	if got := f.stored(t, "b", "hiddenGroups"); got != `["open",""]` {
		t.Fatalf("a board's hidden columns: %s", got)
	}
	f.mustPut(t, strings.Replace(boardWith(kept), `"groupBy":"status"`, `"groupBy":"stage"`, 1))
	if o, h := f.stored(t, "b", "groupOrder"), f.stored(t, "b", "hiddenGroups"); o != "none" || h != "none" {
		t.Errorf("REST, regrouped: order %s, hidden %s, want neither", o, h)
	}

	f.mustPut(t, boardWith(kept))
	f.mustSet(t, `"view_id":"b","group_by":"stage"`)
	if o, h := f.stored(t, "b", "groupOrder"), f.stored(t, "b", "hiddenGroups"); o != "none" || h != "none" {
		t.Errorf("MCP, regrouped: order %s, hidden %s, want neither", o, h)
	}
	// With an order for the new property in the same call.
	f.mustPut(t, boardWith(kept))
	f.mustSet(t, `"view_id":"b","group_by":"stage","group_order":["shut"],"hidden_groups":["new"]`)
	if o, h := f.stored(t, "b", "groupOrder"), f.stored(t, "b", "hiddenGroups"); o != `["shut"]` || h != `["new"]` {
		t.Errorf("regrouped and ordered at once: %s, %s", o, h)
	}
	// The old property's keys, passed with the new one: refused, not stored and
	// not answered as done, though they were stored a moment ago.
	f.mustPut(t, boardWith(kept))
	for _, set := range []string{`"group_order":["done"]`, `"hidden_groups":["open"]`} {
		if err := f.setView(t, `"view_id":"b","group_by":"stage",`+set); err == nil || !strings.Contains(err.Error(), "is not an option of") {
			t.Errorf("regrouped with the old property's %s: %v, want a refusal", set, err)
		}
	}
	f.mustPut(t, groupedTable(`,"groupBy":"stage","statusGroups":true,"groupOrder":["todo"]`))
	if err := f.setView(t, `"view_id":"t","type":"board","group_order":["todo"]`); err == nil {
		t.Error("a board took the status groups a table was ordered by")
	}
	// A status grouped by its groups has other keys than by its options.
	f.mustPut(t, groupedTable(`,"groupBy":"stage","groupOrder":["shut"]`))
	f.mustSet(t, `"view_id":"t","status_groups":true`)
	if got := f.stored(t, "t", "groupOrder"); got != "none" {
		t.Errorf("by status groups: order %s", got)
	}
	// The property a board draws without naming it, named: nothing changed.
	f.mustPut(t, `[{"id":"b","name":"Board","type":"board","groupOrder":["done"]}]`)
	f.mustPut(t, `[{"id":"b","name":"Board","type":"board","groupBy":"status","groupOrder":["done"]}]`)
	if got := f.stored(t, "b", "groupOrder"); got != `["done"]` {
		t.Errorf("naming the property it was grouped by: order %s", got)
	}
}

// What is stored and no longer fits (an option deleted, a table made a board
// before a board hid anything) fails no other save and logs no change. A new
// order drops the keys that name nothing.
func TestAStaleGroupOrderDoesNotBlockSaves(t *testing.T) {
	f := groupOrderFixture(t)
	stale := boardWith(`,"groupOrder":["old","done"],"hiddenGroups":["old",7]`)
	if _, err := f.s.db.Exec(`UPDATE collections SET views = ? WHERE page_id = ?`, stale, f.col); err != nil {
		t.Fatal(err)
	}
	mark := lastAuditID(t, f.s)
	f.mustPut(t, strings.Replace(stale, `"type":"table"`, `"type":"table","colWidths":{"due":90}`, 1))
	f.mustSet(t, `"view_id":"b","sort":""`)
	if o, h := f.stored(t, "b", "groupOrder"), f.stored(t, "b", "hiddenGroups"); o != `["old","done"]` || h != `["old",7]` {
		t.Errorf("another save changed them: %s, %s", o, h)
	}
	if got := viewLog(t, f.s, f.col, mark); len(got) != 0 {
		t.Errorf("another save logged %q", actionsOf(got))
	}
	f.mustSet(t, `"view_id":"b","group_order":["old","done","open"]`)
	if got := f.stored(t, "b", "groupOrder"); got != `["done","open"]` {
		t.Errorf("a new order: %s", got)
	}
	if got := viewLog(t, f.s, f.col, mark); actionsOf(got) != "view.update/agent" {
		t.Errorf("a new order logged %q, want one view.update", actionsOf(got))
	}
}

func TestGroupOrderSurvivesAnotherLayout(t *testing.T) {
	f := groupOrderFixture(t)
	f.mustPut(t, boardWith(`,"groupOrder":["done"],"hiddenGroups":["open"]`))
	for _, typ := range []string{"list", "calendar", "board"} {
		f.mustSet(t, `"view_id":"b","type":"`+typ+`"`)
		if o, h := f.stored(t, "b", "groupOrder"), f.stored(t, "b", "hiddenGroups"); o != `["done"]` || h != `["open"]` {
			t.Errorf("as a %s: order %s, hidden %s", typ, o, h)
		}
	}
	// By its three status groups, a board's keys mean nothing: the first order
	// set on it ends them.
	f.mustPut(t, groupedTable(`,"groupBy":"stage","statusGroups":true,"hiddenGroups":["todo"]`))
	f.mustSet(t, `"view_id":"t","type":"board","group_order":["shut"]`)
	if o, h, s := f.stored(t, "t", "groupOrder"), f.stored(t, "t", "hiddenGroups"), f.stored(t, "t", "statusGroups"); o != `["shut"]` || h != "none" || s != "none" {
		t.Errorf("a board from status groups: order %s, hidden %s, statusGroups %s", o, h, s)
	}
}

func TestGroupOrderAndScaleOverMCP(t *testing.T) {
	f := groupOrderFixture(t)
	f.mustSet(t, `"name":"Plan","type":"timeline","date_prop":"due","timeline_scale":"day"`)
	var views []map[string]any
	json.Unmarshal([]byte(f.storedViews(t)), &views)
	plan, _ := views[len(views)-1]["id"].(string)

	// Over /mcp in both protocol eras, and back out through get_collection.
	for _, c := range []struct{ era, order, hidden, scale string }{
		{eraLegacy, `["done"]`, `["open"]`, "week"}, {eraModern, `["done","open"]`, `[""]`, "month"},
	} {
		for _, args := range []string{
			`"view_id":"b","group_order":` + c.order + `,"hidden_groups":` + c.hidden,
			`"view_id":"` + plan + `","timeline_scale":"` + c.scale + `"`,
		} {
			rec := mcpRequest(t, f.s, f.token, c.era, "tools/call", `{"name":"set_view","arguments":{"page_id":"`+f.col+`",`+args+`}}`)
			if text, isErr := mcpToolText(t, rec); isErr {
				t.Fatalf("%s era: %s", c.era, text)
			}
		}
		rec := mcpRequest(t, f.s, f.token, c.era, "tools/call", `{"name":"get_collection","arguments":{"page_id":"`+f.col+`"}}`)
		text, isErr := mcpToolText(t, rec)
		for _, want := range []string{`"groupOrder":` + c.order, `"hiddenGroups":` + c.hidden, `"timelineScale":"` + c.scale + `"`} {
			if isErr || !strings.Contains(text, want) {
				t.Errorf("%s era: get_collection does not show %s: %s", c.era, want, text)
			}
		}
	}
	// Empty sets each back.
	f.mustSet(t, `"view_id":"b","group_order":[],"hidden_groups":[]`)
	f.mustSet(t, `"view_id":"`+plan+`","timeline_scale":""`)
	if o, h, s := f.stored(t, "b", "groupOrder"), f.stored(t, "b", "hiddenGroups"), f.stored(t, plan, "timelineScale"); o != "none" || h != "none" || s != "none" {
		t.Errorf("cleared: %s, %s, %s", o, h, s)
	}

	before := f.storedViews(t)
	for args, want := range map[string]string{
		`"view_id":"b","group_order":["Done"]`:             "group_order",
		`"view_id":"b","group_order":["done",""]`:          "always stands last",
		`"view_id":"b","hidden_groups":["Open"]`:           "hidden_groups",
		`"view_id":"t","group_order":["done"]`:             "no groups to put in order",
		`"view_id":"` + plan + `","group_order":["done"]`:  "this view is a timeline",
		`"view_id":"b","timeline_scale":"week"`:            "timeline_scale",
		`"view_id":"` + plan + `","timeline_scale":"year"`: "timeline_scale",
		`"view_id":"b","status_groups":true`:               "this view is a board",
	} {
		if err := f.setView(t, args); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%s: %v, want a refusal naming %q", args, err, want)
		}
	}
	reader := *f.agent
	reader.TokenScope = "read"
	if _, err := f.s.mcpCall(&reader, "set_view", json.RawMessage(`{"page_id":"`+f.col+`","view_id":"b","group_order":["done"]}`), ""); err == nil {
		t.Error("a read-only token ordered a board's columns")
	}
	if f.storedViews(t) != before {
		t.Error("a refused call changed the views")
	}
}

func timelineWith(more string) string {
	return `[{"id":"t","name":"Table","type":"table"},{"id":"l","name":"Plan","type":"timeline","dateProp":"due"` + more + `}]`
}

func TestTimelineScaleOverREST(t *testing.T) {
	f := groupOrderFixture(t)
	for _, scale := range timelineScales {
		f.mustPut(t, timelineWith(`,"timelineScale":"`+scale+`"`))
		if got := f.stored(t, "l", "timelineScale"); got != `"`+scale+`"` {
			t.Errorf("stored %s, want %s", got, scale)
		}
	}
	for _, empty := range []string{`""`, "null"} {
		f.mustPut(t, timelineWith(`,"timelineScale":`+empty))
		if got := f.stored(t, "l", "timelineScale"); got != "none" {
			t.Errorf("%s was stored as %s", empty, got)
		}
	}
	for name, views := range map[string]string{
		"an unknown scale": timelineWith(`,"timelineScale":"year"`),
		"a number":         timelineWith(`,"timelineScale":2`),
		"a list":           timelineWith(`,"timelineScale":["day"]`),
		"on a table":       `[{"id":"t","name":"Table","type":"table","timelineScale":"day"}]`,
	} {
		if code, body := f.putViews(t, views); code != 400 || !strings.Contains(body, `"invalid_view_scale"`) {
			t.Errorf("%s: %d %s, want 400 invalid_view_scale", name, code, body)
		}
	}
	// How a view looks is not in the activity log, and a timeline made a table
	// keeps its scale for when it is a timeline again.
	f.mustPut(t, timelineWith(""))
	mark := lastAuditID(t, f.s)
	f.mustPut(t, timelineWith(`,"timelineScale":"week"`))
	if got := viewLog(t, f.s, f.col, mark); len(got) != 0 {
		t.Errorf("a scale logged %q", actionsOf(got))
	}
	for _, typ := range []string{"table", "timeline"} {
		f.mustSet(t, `"view_id":"l","type":"`+typ+`"`)
		f.mustSet(t, `"view_id":"l","name":"As a `+typ+`"`)
		if got := f.stored(t, "l", "timelineScale"); got != `"week"` {
			t.Errorf("as a %s: scale %s", typ, got)
		}
	}
}

// An embed's own views take the settings through the same rules, and the
// database's views stay as they were.
func TestAnEmbedsViewsTakeOrderAndScale(t *testing.T) {
	f := newEmbedFixture(t)
	if _, err := f.s.db.Exec(`UPDATE collections SET schema = json_insert(schema, '$[#]', json('{"id":"due","name":"Due","type":"date"}')) WHERE page_id = ?`, f.col); err != nil {
		t.Fatal(err)
	}
	before := f.dbViews(t)
	set := func(args string) error {
		_, err := callTool(t, f.s, f.u, "set_view", fmt.Sprintf(`{"page_id":"%s","embed_id":"emb1",%s}`, f.doc, args))
		return err
	}
	for _, args := range []string{
		`"type":"board","name":"Mine","group_by":"status","group_order":["done"],"hidden_groups":[""]`,
		`"type":"timeline","name":"Plan","date_prop":"due","timeline_scale":"month"`,
	} {
		if err := set(args); err != nil {
			t.Fatalf("%s: %v", args, err)
		}
	}
	got := mustJSON(t, f.embedViews(t))
	for _, want := range []string{`"groupOrder":["done"]`, `"hiddenGroups":[""]`, `"timelineScale":"month"`} {
		if !strings.Contains(got, want) {
			t.Errorf("the embed's views lack %s: %s", want, got)
		}
	}
	if err := set(`"type":"board","name":"X","group_by":"status","group_order":["Nope"]`); err == nil || !strings.Contains(err.Error(), "group_order") {
		t.Errorf("an unknown option in an embed's board: %v, want a refusal", err)
	}
	if err := set(`"type":"timeline","name":"X","date_prop":"due","timeline_scale":"year"`); err == nil || !strings.Contains(err.Error(), "timeline_scale") {
		t.Errorf("an unknown scale in an embed: %v, want a refusal", err)
	}
	if f.dbViews(t) != before {
		t.Error("the database's views changed")
	}
}
