package server

import (
	"encoding/json"
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"sort"
	"strings"
	"testing"
)

// The corpus (testdata/blockshape) holds each case in both shapes, the new one
// written by hand from data-model.md, so the converter is checked against the
// table and not against itself (spec 033, T002).

func corpusCases(t *testing.T) []string {
	t.Helper()
	files, err := filepath.Glob("testdata/blockshape/*.blocknote.json")
	if err != nil || len(files) == 0 {
		t.Fatalf("no corpus: %v", err)
	}
	var names []string
	for _, f := range files {
		names = append(names, strings.TrimSuffix(filepath.Base(f), ".blocknote.json"))
	}
	sort.Strings(names)
	return names
}

func corpusFile(t *testing.T, name, shape string) []byte {
	t.Helper()
	b, err := os.ReadFile(filepath.Join("testdata/blockshape", name+"."+shape+".json"))
	if err != nil {
		t.Fatal(err)
	}
	return b
}

// decodeCanon decodes JSON for comparison, numbers kept as written.
func decodeCanon(t *testing.T, raw []byte) any {
	t.Helper()
	var v any
	if err := decodeNumbers(raw, &v); err != nil {
		t.Fatalf("not JSON: %v\n%s", err, raw)
	}
	return v
}

// canonBlockNote fills what BlockNote may leave out and the mapping writes
// always (props, children, a text's styles), so two bodies that every reader
// reads the same compare equal.
func canonBlockNote(v any) any {
	switch x := v.(type) {
	case []any:
		for i := range x {
			x[i] = canonBlockNote(x[i])
		}
	case map[string]any:
		if _, isBlock := x["id"]; isBlock {
			if _, ok := x["props"]; !ok {
				x["props"] = map[string]any{}
			}
			if _, ok := x["children"]; !ok {
				x["children"] = []any{}
			}
			// An empty content on a block that has none is no content: the
			// converter drops it (emptyContent), so it reads back absent.
			if c, ok := x["content"]; ok && bnVoidTypes[str(x["type"])] != "" && emptyContent(c) {
				delete(x, "content")
			}
		}
		if x["type"] == "text" {
			if _, ok := x["styles"]; !ok {
				x["styles"] = map[string]any{}
			}
		}
		for k := range x {
			x[k] = canonBlockNote(x[k])
		}
	}
	return v
}

func TestCorpusConvertsToItsHandWrittenNewShape(t *testing.T) {
	for _, name := range corpusCases(t) {
		t.Run(name, func(t *testing.T) {
			got, _, err := toPlate(corpusFile(t, name, "blocknote"))
			if err != nil {
				t.Fatal(err)
			}
			want := corpusFile(t, name, "plate")
			if g, w := decodeCanon(t, got), decodeCanon(t, want); !reflect.DeepEqual(g, w) {
				t.Errorf("converted body differs from %s.plate.json\n got: %s", name, got)
			}
		})
	}
}

func TestCorpusNewShapeReadsAsTheBlockNoteBody(t *testing.T) {
	for _, name := range corpusCases(t) {
		t.Run(name, func(t *testing.T) {
			got := readBody(corpusFile(t, name, "plate"))
			want := corpusFile(t, name, "blocknote")
			g := canonBlockNote(decodeCanon(t, got))
			w := canonBlockNote(decodeCanon(t, want))
			if !reflect.DeepEqual(g, w) {
				t.Errorf("read back differs from %s.blocknote.json\n got: %s", name, got)
			}
		})
	}
}

// The new shape survives a trip through the server's model and back: what an
// agent's write converts again keeps every field, including those Turn into
// keeps and elements the server does not know (Q1).
func TestNewShapeSurvivesARoundTripThroughTheServer(t *testing.T) {
	bodies := map[string][]byte{}
	for _, name := range corpusCases(t) {
		bodies[name] = corpusFile(t, name, "plate")
	}
	// A to-do turned into a paragraph and a heading into a list, both keeping
	// what the new type does not use, and an element only the editor knows.
	bodies["turned"] = []byte(`{"format":"plate","blocks":[
		{"id":"x1","type":"p","checked":true,"children":[{"text":"Was a ticked to-do"}]},
		{"id":"x2","type":"p","listStyleType":"disc","indent":1,"level":2,"children":[{"text":"Was a heading"}]},
		{"id":"x3","type":"equation","texExpression":"e=mc^2","children":[{"text":""}]},
		{"id":"x4","type":"p","children":[{"text":"x","kbd":true},{"text":" after"}]}
	]}`)
	for name, body := range bodies {
		t.Run(name, func(t *testing.T) {
			back, notes, err := toPlate(readBody(body))
			if err != nil {
				t.Fatal(err)
			}
			if g, w := decodeCanon(t, back), decodeCanon(t, body); !reflect.DeepEqual(g, w) {
				t.Errorf("round trip changed the body\n was: %s\n now: %s\n notes: %v", body, back, notes)
			}
		})
	}
}

func TestBlockNoteBodyReadsAsItsOwnBytes(t *testing.T) {
	for _, name := range corpusCases(t) {
		in := corpusFile(t, name, "blocknote")
		if out := readBody(in); string(out) != string(in) {
			t.Errorf("%s: readBody changed a BlockNote body", name)
		}
	}
	for _, in := range []string{"", "[]", "  ", "not json", `{"other":1}`} {
		if out := readBody([]byte(in)); string(out) != in {
			t.Errorf("readBody(%q) = %q, want it unchanged", in, out)
		}
	}
}

func TestBodyShapeIsToldByTheMarker(t *testing.T) {
	cases := map[string]bodyKind{
		"":                                bodyEmpty,
		" [ ] ":                           bodyEmpty,
		`[{"id":"a","type":"paragraph"}]`: bodyBlockNote,
		`{"format":"plate","blocks":[]}`:  bodyPlate,
		` {"blocks":[],"format":"plate"}`: bodyPlate,
		`{"format":"other","blocks":[]}`:  bodyUnknown,
		`{"blocks":[{"type":"p"}]}`:       bodyUnknown,
		`"text"`:                          bodyUnknown,
	}
	for in, want := range cases {
		if got := bodyShape([]byte(in)); got != want {
			t.Errorf("bodyShape(%q) = %v, want %v", in, got, want)
		}
	}
}

func TestConverterReportsWhatItKeptWhole(t *testing.T) {
	_, notes, err := toPlate(corpusFile(t, "unknown", "blocknote"))
	if err != nil {
		t.Fatal(err)
	}
	var got []string
	for _, n := range notes {
		got = append(got, n.BlockID+" "+n.Type)
	}
	sort.Strings(got)
	want := []string{" inline mention", "u1 futureBlock"}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("notes = %q, want %q", got, want)
	}
}

func TestConverterRenumbersARepeatedID(t *testing.T) {
	in := []byte(`[
		{"id":"same","type":"paragraph","props":{},"content":[{"type":"text","text":"first","styles":{}}],"children":[]},
		{"id":"same","type":"paragraph","props":{},"content":[{"type":"text","text":"second","styles":{}}],"children":[]}
	]`)
	out, notes, err := toPlate(in)
	if err != nil {
		t.Fatal(err)
	}
	var body struct {
		Blocks []map[string]any `json:"blocks"`
	}
	json.Unmarshal(out, &body)
	if len(body.Blocks) != 2 || body.Blocks[0]["id"] != "same" || body.Blocks[1]["id"] == "same" || body.Blocks[1]["id"] == "" {
		t.Fatalf("ids = %v, %v; want the first kept and the second new", body.Blocks[0]["id"], body.Blocks[1]["id"])
	}
	if len(notes) != 1 || notes[0].BlockID != "same" || !strings.Contains(notes[0].Reason, "repeated id") {
		t.Errorf("notes = %+v, want one repeated-id line", notes)
	}
}

// Every server reader decodes a body through readBody (research R2): a reader
// that unmarshals a body as BlockNote blocks itself would read a converted
// page as nothing, and only on a converted instance, where nobody looks. This
// finds json.Unmarshal into a block slice ([]mdBlock, []publicBlock, []any,
// []map[string]any, []json.RawMessage named for blocks) in a function that never calls
// readBody. A slice that is not a page body says so on its line:
// `// body-ok: <reason>`.
func TestNoReaderDecodesBodiesDirectly(t *testing.T) {
	blockSlice := map[string]bool{"mdBlock": true, "publicBlock": true, "any": true,
		"interface{}": true, "map[string]any": true, "json.RawMessage": true}
	// A slice of the block types is always a body's blocks; a generic slice
	// is one when its name says so (schemas and views are generic slices too).
	blockTyped := map[string]bool{"mdBlock": true, "publicBlock": true}
	bodyName := regexp.MustCompile(`(?i)block|existing|content|body`)
	files, _ := filepath.Glob("*.go")
	fset := token.NewFileSet()
	for _, f := range files {
		if strings.HasSuffix(f, "_test.go") || f == "blockshape.go" {
			continue
		}
		src, err := os.ReadFile(f)
		if err != nil {
			t.Fatal(err)
		}
		file, err := parser.ParseFile(fset, f, src, parser.ParseComments)
		if err != nil {
			t.Fatal(err)
		}
		lines := strings.Split(string(src), "\n")
		for _, d := range file.Decls {
			fn, ok := d.(*ast.FuncDecl)
			if !ok || fn.Body == nil {
				continue
			}
			slices := map[string]bool{}
			readsBody := false
			ast.Inspect(fn.Body, func(n ast.Node) bool {
				switch x := n.(type) {
				case *ast.ValueSpec:
					if at, ok := x.Type.(*ast.ArrayType); ok && at.Len == nil && blockSlice[exprString(at.Elt)] {
						for _, name := range x.Names {
							if blockTyped[exprString(at.Elt)] || bodyName.MatchString(name.Name) {
								slices[name.Name] = true
							}
						}
					}
				case *ast.CallExpr:
					if id, ok := x.Fun.(*ast.Ident); ok && (id.Name == "readBody" || id.Name == "readBodyString") {
						readsBody = true
					}
				}
				return true
			})
			ast.Inspect(fn.Body, func(n ast.Node) bool {
				call, ok := n.(*ast.CallExpr)
				if !ok || exprString(call.Fun) != "json.Unmarshal" || len(call.Args) != 2 {
					return true
				}
				u, ok := call.Args[1].(*ast.UnaryExpr)
				if !ok {
					return true
				}
				id, ok := u.X.(*ast.Ident)
				if !ok || !slices[id.Name] || readsBody {
					return true
				}
				line := fset.Position(call.Pos()).Line
				if strings.Contains(lines[line-1], "body-ok:") {
					return true
				}
				t.Errorf("%s:%d: %s decodes %s as blocks without readBody; read the body through readBody, or mark the line `// body-ok: <reason>` if it is not a page body", f, line, fn.Name.Name, id.Name)
				return true
			})
		}
	}
}

func exprString(e ast.Expr) string {
	switch x := e.(type) {
	case *ast.Ident:
		return x.Name
	case *ast.SelectorExpr:
		return exprString(x.X) + "." + x.Sel.Name
	case *ast.InterfaceType:
		return "interface{}"
	case *ast.MapType:
		return "map[" + exprString(x.Key) + "]" + exprString(x.Value)
	}
	return ""
}
