package server

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strings"
	"testing"
)

// #277: an each-row chart asks for the bars it draws and gets those, with
// the rest folded into Other, instead of every row of a large database.

func TestEachRowFoldsWhatTheChartDoesNotDraw(t *testing.T) {
	s := testServer(t)
	uid, _ := signedIn(t, s, "fold@example.test")
	ws := s.firstWorkspaceOf(t, uid)
	col := s.makeCollection(t, ws, uid, "Costs", `[{"id":"amt","name":"Amount","type":"number"}]`)
	ids := map[string]string{}
	for _, r := range []struct {
		title string
		amt   int
	}{{"Rent", 1200}, {"Food", 450}, {"Bike", 300}, {"Books", 80}, {"Coffee", 30}, {"Apps", 10}} {
		ids[r.title] = s.makeRow(t, ws, uid, col, r.title, fmt.Sprintf(`{"amt":%d}`, r.amt))
	}
	s.makeRow(t, ws, uid, col, "No number", `{}`)
	u := &user{ID: uid}
	ctx := context.Background()
	show := func(spec aggSpec) (string, aggResult) {
		t.Helper()
		spec.GroupBy = rowGroupKey
		if spec.AggProp == "" {
			spec.AggProp = "amt"
		}
		res, err := s.aggregateRows(ctx, u, col, spec, nil, nil, benchDay)
		if err != nil {
			t.Fatalf("%+v: %v", spec, err)
		}
		var b []string
		for _, g := range res.Groups {
			v := "nil"
			if g.Value != nil {
				v = fmt.Sprint(math.Round(*g.Value*100) / 100)
			}
			if g.Key == otherGroupKey {
				b = append(b, fmt.Sprintf("Other(%d):%s", g.Folded, v))
				continue
			}
			b = append(b, g.Label+":"+v)
		}
		return strings.Join(b, " "), res
	}
	cases := []struct {
		name string
		spec aggSpec
		want string
	}{
		{"no limit: every row, as before", aggSpec{Agg: "sum"}, "Rent:1200 Food:450 Bike:300 Books:80 Coffee:30 Apps:10 No number:nil"},
		{"sum: the tail adds up", aggSpec{Agg: "sum", Limit: 3}, "Rent:1200 Food:450 Other(4):420"},
		{"sum, Other placed by its value", aggSpec{Agg: "sum", Limit: 2}, "Rent:1200 Other(5):870"},
		{"min stays a minimum", aggSpec{Agg: "min", Limit: 3}, "Rent:1200 Food:450 Other(4):10"},
		{"max stays a maximum", aggSpec{Agg: "max", Limit: 3}, "Rent:1200 Food:450 Other(4):300"},
		{"avg weighted by rows", aggSpec{Agg: "avg", Limit: 3}, "Rent:1200 Food:450 Other(4):105"},
		{"lowest first keeps the lowest", aggSpec{Agg: "sum", Limit: 3, Sort: "value_asc"}, "Apps:10 Coffee:30 Other(4):2030"},
		{"by name, Other last", aggSpec{Agg: "sum", Limit: 3, Sort: "label_asc"}, "Apps:10 Bike:300 Other(4):1760"},
		{"by name, reversed", aggSpec{Agg: "sum", Limit: 3, Sort: "label_desc"}, "Rent:1200 Food:450 Other(4):420"},
		{"few rows: nothing folded", aggSpec{Agg: "sum", Limit: 50}, "Rent:1200 Food:450 Bike:300 Books:80 Coffee:30 Apps:10"},
		{"a hidden row makes room for the next", aggSpec{Agg: "sum", Limit: 3, Hidden: []string{ids["Rent"]}}, "Food:450 Bike:300 Other(3):120"},
	}
	for _, c := range cases {
		if got, _ := show(c.spec); got != c.want {
			t.Errorf("%s:\n got %s\nwant %s", c.name, got, c.want)
		}
	}
	// The hidden row comes back apart, by id and title, so it can be shown
	// again; the total and the left-out count are the rows', not the bars'.
	_, res := show(aggSpec{Agg: "sum", Limit: 3, Hidden: []string{ids["Rent"]}})
	if len(res.Hidden) != 1 || res.Hidden[0].Key != ids["Rent"] || res.Hidden[0].Label != "Rent" {
		t.Errorf("hidden: %+v, want Rent alone", res.Hidden)
	}
	if res.Total != 7 || res.LeftOut != 1 {
		t.Errorf("total %d left out %d, want 7 and 1", res.Total, res.LeftOut)
	}
	// Titles compare as the browser orders them: numbers as numbers, case and
	// common accents ignored (#277 review).
	for _, c := range [][2]string{{"Row 2", "Row 10"}, {"apps", "Bike"}, {"Émile", "Zed"}, {"Row 09", "Row 10"}} {
		if naturalCompare(c[0], c[1]) >= 0 || naturalCompare(c[1], c[0]) <= 0 {
			t.Errorf("%q must come before %q", c[0], c[1])
		}
	}
	if naturalCompare("Row 2", "row 2") != 0 {
		t.Error("case must not matter")
	}
	// A limit that cannot work, and a sort that is not one, are refused.
	for _, bad := range []aggSpec{{Agg: "sum", Limit: 1}, {Agg: "sum", Limit: maxEachRowLimit + 1}, {Agg: "sum", Limit: 3, Sort: "random"}} {
		bad.GroupBy, bad.AggProp = rowGroupKey, "amt"
		var chartErr errChart
		if _, err := s.aggregateRows(ctx, u, col, bad, nil, nil, benchDay); !errors.As(err, &chartErr) {
			t.Errorf("%+v: %v, want a chart refusal", bad, err)
		}
	}
}

// The bench world: the answer is the bars, and Other holds exactly what the
// rows add up to beyond them.
func TestEachRowLimitKeepsTheTotal(t *testing.T) {
	w := buildBenchWorld(t, t.TempDir(), benchDefaultSeed, 0, 300)
	defer w.s.Close()
	ctx := context.Background()
	all, err := w.s.aggregateRows(ctx, w.member(), w.rowsDB, aggSpec{GroupBy: rowGroupKey, Agg: "sum", AggProp: "amount"}, nil, nil, benchDay)
	if err != nil {
		t.Fatal(err)
	}
	folded, err := w.s.aggregateRows(ctx, w.member(), w.rowsDB, aggSpec{GroupBy: rowGroupKey, Agg: "sum", AggProp: "amount", Limit: 50}, nil, nil, benchDay)
	if err != nil {
		t.Fatal(err)
	}
	sum := func(gs []aggGroup) (v float64, n int) {
		for _, g := range gs {
			if g.Value != nil {
				v += *g.Value
				n += g.Rows
			}
		}
		return
	}
	va, na := sum(all.Groups)
	vf, nf := sum(folded.Groups)
	if len(folded.Groups) != 50 || math.Abs(va-vf) > 1e-6 || na != nf {
		t.Fatalf("folded to %d groups adding up to %v over %d rows, want 50 adding up to %v over %d", len(folded.Groups), vf, nf, va, na)
	}
	a, _ := json.Marshal(all)
	f, _ := json.Marshal(folded)
	t.Logf("%d rows: %d bytes without a limit, %d with limit 50", na, len(a), len(f))
	if len(f) >= len(a)/2 {
		t.Errorf("the folded answer is %d bytes against %d: it should be a fraction", len(f), len(a))
	}
}

// A chart view's sort and hidden rows are the defaults when the request names
// the view; the limit is the drawing's and comes from the request alone. An
// agent's query_rows takes the same three, and without a limit gets every row.
func TestEachRowViewDefaultsAndAgents(t *testing.T) {
	s := testServer(t)
	uid, _ := signedIn(t, s, "view@example.test")
	ws := s.firstWorkspaceOf(t, uid)
	col := s.makeCollection(t, ws, uid, "Costs", `[{"id":"amt","name":"Amount","type":"number"}]`)
	rent := s.makeRow(t, ws, uid, col, "Rent", `{"amt":1200}`)
	for i, a := range []int{450, 300, 80, 30} {
		s.makeRow(t, ws, uid, col, fmt.Sprintf("R%d", i), fmt.Sprintf(`{"amt":%d}`, a))
	}
	if _, err := s.db.Exec(`UPDATE collections SET views = ? WHERE page_id = ?`,
		`[{"id":"c","name":"Chart","type":"chart","groupBy":"__row","agg":"sum","aggProp":"amt","chartSort":"value_asc","hiddenGroups":["`+rent+`"]}]`, col); err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	u := &user{ID: uid}
	three := 3
	spec, flat, err := s.resolveAggRequest(ctx, col, aggRequest{ViewID: "c", Limit: &three})
	if err != nil {
		t.Fatal(err)
	}
	res, err := s.aggregateRows(ctx, u, col, spec, flat, nil, benchDay)
	if err != nil {
		t.Fatal(err)
	}
	if len(res.Groups) != 3 || *res.Groups[0].Value != 30 || len(res.Hidden) != 1 {
		t.Errorf("view defaults: %+v hidden %+v, want lowest first, 3 groups, Rent hidden", res.Groups, res.Hidden)
	}
	// Without a limit, the view's sort and hidden rows do not apply.
	spec, flat, _ = s.resolveAggRequest(ctx, col, aggRequest{ViewID: "c"})
	res, _ = s.aggregateRows(ctx, u, col, spec, flat, nil, benchDay)
	if len(res.Groups) != 5 || res.Groups[0].Key != rent {
		t.Errorf("no limit: %d groups, first %q, want every row, Rent first", len(res.Groups), res.Groups[0].Key)
	}

	agent := &user{ID: uid, Name: "Agent"}
	out, err := callTool(t, s, agent, "query_rows", `{"page_id":"`+col+`","group_by":"__row","aggregate":"sum","aggregate_property":"amt","limit":2,"chart_sort":"value_desc","hidden_groups":["`+rent+`"]}`)
	if err != nil || !strings.Contains(out, `"key":"__other"`) || !strings.Contains(out, `"folded":3`) || !strings.Contains(out, `"hidden":[`) {
		t.Errorf("agent with a limit: %v\n%s", err, out)
	}
	out, err = callTool(t, s, agent, "query_rows", `{"page_id":"`+col+`","group_by":"__row","aggregate":"sum","aggregate_property":"amt"}`)
	if err != nil || strings.Contains(out, "__other") || strings.Count(out, `"key":`) != 5 {
		t.Errorf("agent without a limit: %v\n%s", err, out)
	}
	// A limit beside another grouping is ignored, as it always was.
	if _, err := callTool(t, s, agent, "query_rows", `{"page_id":"`+col+`","group_by":"amt","limit":2}`); err != nil && strings.Contains(err.Error(), "limit") {
		t.Errorf("a limit beside a property grouping was refused: %v", err)
	}
}
