package server

import (
	"encoding/json"
	"net/http/httptest"
	"testing"
)

// Every tool carries a title and its hints (#1145: all four on a tool that
// writes, readOnlyHint and openWorldHint on a read-only one), and readOnlyHint is
// exactly the read-only token gate: a tool advertised as read-only that the
// gate treats as a write (or the reverse) would tell clients to skip a
// confirmation for something that writes.
func TestEveryToolIsAnnotated(t *testing.T) {
	if len(mcpToolHints) != len(mcpTools) {
		t.Errorf("%d hints for %d tools: a hint names a tool that is gone", len(mcpToolHints), len(mcpTools))
	}
	for _, tool := range mcpTools {
		name := tool["name"].(string)
		ann, ok := tool["annotations"].(map[string]any)
		if !ok {
			t.Errorf("%s: no annotations", name)
			continue
		}
		if title, _ := tool["title"].(string); title == "" || ann["title"] != title {
			t.Errorf("%s: title %q / annotations.title %v", name, title, ann["title"])
		}
		if ann["readOnlyHint"] != readTools[name] {
			t.Errorf("%s: readOnlyHint %v, but the read-only token gate says %v", name, ann["readOnlyHint"], readTools[name])
		}
		if _, ok := ann["openWorldHint"].(bool); !ok {
			t.Errorf("%s: no openWorldHint", name)
		}
		if !readTools[name] {
			for _, k := range []string{"destructiveHint", "idempotentHint"} {
				if _, ok := ann[k].(bool); !ok {
					t.Errorf("%s writes but has no %s", name, k)
				}
			}
		}
	}
}

// What a client receives over the wire: tools/list in both eras carries the
// annotations, and a tool that removes or overwrites says so.
func TestToolsListCarriesAnnotations(t *testing.T) {
	s := testServer(t)
	uid, _ := signedIn(t, s, "annotations@example.test")
	tok := mcpToken(t, s, uid, "write")
	for _, era := range []string{eraLegacy, eraModern} {
		checkToolsListAnnotations(t, era, mcpRequest(t, s, tok, era, "tools/list", ""))
	}
}

func checkToolsListAnnotations(t *testing.T, era string, rec *httptest.ResponseRecorder) {
	t.Helper()
	var out struct {
		Result struct {
			Tools []struct {
				Name        string         `json:"name"`
				Title       string         `json:"title"`
				Annotations map[string]any `json:"annotations"`
			} `json:"tools"`
		} `json:"result"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil || len(out.Result.Tools) == 0 {
		t.Fatalf("%s tools/list: %v %s", era, err, rec.Body.String())
	}
	got := map[string]map[string]any{}
	for _, tl := range out.Result.Tools {
		got[tl.Name] = tl.Annotations
	}
	for name, want := range map[string]map[string]any{
		"search":      {"readOnlyHint": true, "openWorldHint": false},
		"set_trashed": {"readOnlyHint": false, "destructiveHint": true, "idempotentHint": true},
		"create_page": {"readOnlyHint": false, "destructiveHint": false},
		"import_url":  {"openWorldHint": true},
	} {
		for k, v := range want {
			if got[name][k] != v {
				t.Errorf("%s: %s.%s = %v, want %v", era, name, k, got[name][k], v)
			}
		}
	}
}
