package server

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
)

// The MCP surface has to offer every property type the interface can render.
// It did not: `backrelation` shipped in 1.6.6, the browser could build the
// column, and update_schema rejected it for two releases. The consequence was
// not an error somebody would notice — it was that the one database the feature
// was written for never got the column, while the task saying so read "done".
//
// The type list also existed four times by hand. Keeping the spelled-out list
// level with the map is what these two tests are for.

func TestEveryValidPropTypeIsNamed(t *testing.T) {
	named := map[string]bool{}
	for _, n := range propTypeNames {
		if named[n] {
			t.Errorf("%q is listed twice in propTypeNames", n)
		}
		named[n] = true
		if !validPropTypes[n] {
			t.Errorf("propTypeNames offers %q, which normalizeSchema would reject", n)
		}
	}
	for typ := range validPropTypes {
		if !named[typ] {
			t.Errorf("%q is accepted but never named — an agent cannot know it exists", typ)
		}
	}
}

// The error an agent reads must name the type it is missing.
func TestUnknownTypeErrorNamesTheRealChoices(t *testing.T) {
	_, err := normalizeSchema([]map[string]any{{"name": "X", "type": "nonsense"}})
	if err == nil {
		t.Fatal("an invented type must be refused")
	}
	for _, want := range []string{"backrelation", "rollup", "relation"} {
		if !strings.Contains(err.Error(), want) {
			t.Errorf("the error should offer %q: %s", want, err)
		}
	}
}

// End to end over the tool an agent actually calls: a backrelation column can
// be created, keeps its two coordinates, and then reports the rows pointing at
// it. This is the exact call that failed against a running instance.
func TestUpdateSchemaCreatesAWorkingBackrelation(t *testing.T) {
	s := testServer(t)
	uid, _ := signedIn(t, s, "schema@example.test")
	ws := s.firstWorkspaceOf(t, uid)

	systems := s.makeCollection(t, ws, uid, "Systems", `[{"id":"name","name":"Name","type":"text"}]`)
	tasks := s.makeCollection(t, ws, uid, "Tasks", `[
		{"id":"system","name":"System","type":"relation","relationCollection":"`+systems+`"},
		{"id":"status","name":"Status","type":"select","options":[{"id":"done","name":"Done"}]}]`)

	if _, err := s.mcpUpdateSchema(systems, json.RawMessage(`[
		{"name":"Tasks","type":"backrelation","backrelationCollection":"`+tasks+`","backrelationProp":"system"},
		{"name":"Done","type":"rollup","rollupRelation":"tasks","rollupTarget":"status","rollupAgg":"count",
		 "rollupWhereProp":"status","rollupWhereOp":"is","rollupWhereValue":"done"}]`), nil); err != nil {
		t.Fatalf("update_schema: %v", err)
	}

	schema, _, err := s.loadCollection(systems)
	if err != nil {
		t.Fatalf("load: %v", err)
	}
	var br, ru map[string]any
	for _, p := range schema {
		switch p["type"] {
		case "backrelation":
			br = p
		case "rollup":
			ru = p
		}
	}
	if br == nil {
		t.Fatal("the backrelation column was not stored")
	}
	if br["backrelationCollection"] != tasks || br["backrelationProp"] != "system" {
		t.Errorf("the backrelation lost its coordinates: %#v", br)
	}
	// The rollup condition must survive too — without it there is no progress,
	// only a total.
	if ru == nil || ru["rollupWhereProp"] != "status" || ru["rollupWhereValue"] != "done" {
		t.Errorf("the rollup lost its condition: %#v", ru)
	}

	// And it actually answers: two tasks, one of them done.
	sysRow := s.makeRow(t, ws, uid, systems, "nigari", `{}`)
	s.makeRow(t, ws, uid, tasks, "A", `{"system":["`+sysRow+`"],"status":"done"}`)
	s.makeRow(t, ws, uid, tasks, "B", `{"system":["`+sysRow+`"],"status":"open"}`)

	rows := []map[string]any{{"id": sysRow, "props": map[string]any{}}}
	s.computeDerived(context.Background(), &user{ID: uid}, parseSchema(mustJSON(t, schema)), rows)
	props := rows[0]["props"].(map[string]any)
	if got := relationIDs(props["tasks"]); len(got) != 2 {
		t.Errorf("backrelation saw %d tasks, want 2", len(got))
	}
	if got := props["done"]; got != 1 {
		t.Errorf("the conditional rollup counted %v done, want 1", got)
	}
}

// A backrelation without its two coordinates is not a broken column but an
// empty one — it reads as "nothing points here", which looks exactly like the
// truth. It has to be refused at creation.
func TestBackrelationWithoutCoordinatesIsRefused(t *testing.T) {
	for _, p := range []map[string]any{
		{"name": "Tasks", "type": "backrelation"},
		{"name": "Tasks", "type": "backrelation", "backrelationCollection": "abc"},
		{"name": "Tasks", "type": "backrelation", "backrelationProp": "system"},
	} {
		if _, err := normalizeSchema([]map[string]any{p}); err == nil {
			t.Errorf("%#v should be refused", p)
		}
	}
}

func mustJSON(t *testing.T, v any) string {
	t.Helper()
	b, err := json.Marshal(v)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	return string(b)
}

// #733: renaming a property by id, without naming its type, left it a text
// column: normalizeSchema gave the untyped incoming property "text", and the
// merge wrote that over the stored "select". The tool promises that whatever
// the agent does not name stays untouched; a rename is the plainest case.
func TestUpdateSchemaRenameKeepsTheType(t *testing.T) {
	s := testServer(t)
	uid, _ := signedIn(t, s, "rename@example.test")
	ws := s.firstWorkspaceOf(t, uid)
	db := s.makeCollection(t, ws, uid, "Ideas", `[{"id":"stage","name":"Stage","type":"select","options":[{"id":"new","name":"New"}]}]`)
	u := &user{ID: uid, Name: "Test", TokenKind: tokenKindAPI}

	if _, err := callTool(t, s, u, "update_schema", `{"page_id":"`+db+`","properties":[{"id":"stage","name":"Phase"}]}`); err != nil {
		t.Fatalf("update_schema: %v", err)
	}
	schema, _, err := s.loadCollection(db)
	if err != nil {
		t.Fatal(err)
	}
	if len(schema) != 1 || schema[0]["name"] != "Phase" {
		t.Fatalf("the property was not renamed: %#v", schema)
	}
	if schema[0]["type"] != "select" {
		t.Errorf("a rename changed the type to %v, want select", schema[0]["type"])
	}
	if opts, _ := schema[0]["options"].([]any); len(opts) != 1 {
		t.Errorf("a rename lost the options: %#v", schema[0]["options"])
	}

	// A type the agent does name still changes it, and a new property
	// without one is still text.
	if _, err := callTool(t, s, u, "update_schema", `{"page_id":"`+db+`","properties":[{"id":"stage","type":"multiselect"},{"name":"Note"}]}`); err != nil {
		t.Fatalf("update_schema: %v", err)
	}
	schema, _, _ = s.loadCollection(db)
	types := map[string]any{}
	for _, p := range schema {
		types[p["id"].(string)] = p["type"]
	}
	if types["stage"] != "multiselect" || types["note"] != "text" {
		t.Errorf("named types: got %v, want stage multiselect and note text", types)
	}
}

// The review of #733's fix: a property sent by name alone is a new one, even
// when its name slugs to a stored id. normalizeSchema made "Stage" into
// "stage" against the incoming list only, so it matched the stored select and
// was merged into it as text instead of added beside it.
func TestUpdateSchemaNameOnlyAddsBesideAStoredId(t *testing.T) {
	s := testServer(t)
	uid, _ := signedIn(t, s, "nameonly@example.test")
	ws := s.firstWorkspaceOf(t, uid)
	db := s.makeCollection(t, ws, uid, "Ideas", `[{"id":"stage","name":"Stage","type":"select","options":[{"id":"new","name":"New"}]}]`)
	u := &user{ID: uid, Name: "Test", TokenKind: tokenKindAPI}

	if _, err := callTool(t, s, u, "update_schema", `{"page_id":"`+db+`","properties":[{"name":"Stage"}]}`); err != nil {
		t.Fatalf("update_schema: %v", err)
	}
	schema, _, _ := s.loadCollection(db)
	if len(schema) != 2 {
		t.Fatalf("a property by name alone was not added: %#v", schema)
	}
	if schema[0]["id"] != "stage" || schema[0]["type"] != "select" {
		t.Errorf("the stored select changed: %#v", schema[0])
	}
	if schema[1]["id"] == "stage" || schema[1]["type"] != "text" {
		t.Errorf("the new property: %#v, want a text property with its own id", schema[1])
	}
}
