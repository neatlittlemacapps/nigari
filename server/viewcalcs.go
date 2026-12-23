package server

import (
	"fmt"
	"reflect"
	"sort"
	"strings"
)

// The calculation under each column of a table (spec 035, FR-004, research
// R3): calcs on the view, a map from property id to a calculation's name.
// A property that is not in it shows today's default (a sum for numbers, the
// number of filled values for the rest), so a view saved before this, and one
// set back, hold no key at all.
//
// The figures are the browser's (web/src/viewCalcs.ts): it holds the rows.
// The server keeps the choice to what can be computed, on every door that
// saves views: REST's views save (normalizeViews), and set_view on a database
// or an embed (applyViewSpec). web/scripts/check-view-calcs.mjs holds the two
// tables below to the ones in viewCalcs.ts.

// viewCalcNames are every calculation, in the order a menu lists them.
var viewCalcNames = []string{
	"none", "count", "filled", "empty", "percent_filled",
	"sum", "avg", "min", "max",
	"earliest", "latest",
}

// viewCalcTypes names the property types a calculation needs. One that is not
// here fits every type.
var viewCalcTypes = map[string][]string{
	"sum":      {"number", "formula", "rollup"},
	"avg":      {"number", "formula", "rollup"},
	"min":      {"number", "formula", "rollup"},
	"max":      {"number", "formula", "rollup"},
	"earliest": {"date"},
	"latest":   {"date"},
}

// errViewCalcs marks a refusal of checkViewCalcs, so REST can answer it with
// its own code (invalid_view_calculation).
type errViewCalcs struct{ msg string }

func (e errViewCalcs) Error() string { return e.msg }

// checkViewCalcs validates view["calcs"] in place. was is the view's calcs
// before this save (nil for a new view).
//
// Only what the save changes is judged, entry by entry: the browser sends the
// whole map back when one column's calculation changes, and an entry that a
// later schema change made meaningless (a number turned into text) must not
// refuse the change beside it. Such an entry stays stored and is drawn as the
// default, as a gallery's card image does. It is not dropped: that would turn
// a save of the views as they are into a change, which locked views refuse and
// the activity log would report.
//
// null and "" for a property mean the default, and are removed; so is a map
// with nothing left in it.
func checkViewCalcs(view map[string]any, schema []map[string]any, was any) error {
	raw, ok := view["calcs"]
	if !ok {
		return nil
	}
	if raw == nil {
		delete(view, "calcs")
		return nil
	}
	calcs, isMap := raw.(map[string]any)
	if !isMap {
		if reflect.DeepEqual(raw, was) {
			return nil
		}
		return errViewCalcs{"calculations must be a map from property id to a calculation: " + strings.Join(viewCalcNames, ", ")}
	}
	before, _ := was.(map[string]any)
	types := map[string]string{}
	for _, p := range schema {
		if id, _ := p["id"].(string); id != "" {
			types[id], _ = p["type"].(string)
		}
	}
	// Sorted, so a map with two mistakes is refused with the same sentence
	// every time.
	ids := make([]string, 0, len(calcs))
	for id := range calcs {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	out := map[string]any{}
	for _, id := range ids {
		v := calcs[id]
		if v == nil || v == "" {
			continue
		}
		if old, had := before[id]; !had || !reflect.DeepEqual(old, v) {
			if err := checkViewCalc(view, types, id, v); err != nil {
				return err
			}
		}
		out[id] = v
	}
	if len(out) == 0 {
		delete(view, "calcs")
		return nil
	}
	view["calcs"] = out
	return nil
}

// checkViewCalc judges one entry this save sets.
func checkViewCalc(view map[string]any, types map[string]string, id string, v any) error {
	if t, _ := view["type"].(string); t != "table" {
		return errViewCalcs{fmt.Sprintf("calculations are only for a table view; this one is a %s", t)}
	}
	propType, known := types[id]
	if !known {
		return errViewCalcs{fmt.Sprintf("calculations: %q is not a property of this database (use the property ids from get_collection)", id)}
	}
	name, _ := v.(string)
	fits := []string{}
	found := false
	for _, n := range viewCalcNames {
		if !viewCalcFits(n, propType) {
			continue
		}
		fits = append(fits, n)
		found = found || n == name
	}
	if !found {
		return errViewCalcs{fmt.Sprintf("calculations: %v does not fit %q, a %s property. Use one of %s", v, id, propType, strings.Join(fits, ", "))}
	}
	return nil
}

func viewCalcFits(name, propType string) bool {
	need, limited := viewCalcTypes[name]
	if !limited {
		return true
	}
	for _, t := range need {
		if t == propType {
			return true
		}
	}
	return false
}

// mergeViewCalcs lays set_view's calculations over a view's own: a property
// not named keeps its calculation, "" sets one back to the default. A new map,
// so the caller's copy of the view before the change stays as it was.
func mergeViewCalcs(was any, set map[string]string) map[string]any {
	out := map[string]any{}
	if m, ok := was.(map[string]any); ok {
		for id, v := range m {
			out[id] = v
		}
	}
	for id, v := range set {
		out[id] = v
	}
	return out
}
