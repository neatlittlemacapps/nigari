package server

import (
	"fmt"
	"reflect"
)

// The order of a view's groups and a board's hidden columns (spec 036,
// research R3): groupOrder on the view, a list of group keys as hiddenGroups
// holds them, and hiddenGroups on a board as well as on a table or list.
//
// The order is the view's own, so one board can read Doing first without
// changing the property's options, which every other view draws by. A board,
// a table and a list share the key: a board changed into a table keeps its
// order. Keys the order does not name follow in the property's order, and No
// value always stands last (web/src/rowGroups.ts, inGroupOrder).
//
// The current frontend knows neither, and sends a view back with what it does
// not know. So a view grouped by another property would keep the old one's
// order, and the columns a board hides: both are cleared here, where every
// door passes, and not only in the interface that sets them.

// groupOrderTypes are the property types whose groups can be put in an order
// by hand: rowGroupTypes without a date, whose groups are in the order of
// time, and a checkbox, which has two.
var groupOrderTypes = map[string]bool{
	"select": true, "multiselect": true, "status": true, "relation": true, "person": true,
	"formula": true, "rollup": true,
}

// boardColumnsBy is the property a board makes its columns from: its groupBy,
// or, for a board saved without one, the first select or status property,
// which is what the interface draws then (BoardView).
func boardColumnsBy(view map[string]any, schema []map[string]any) string {
	if g, _ := view["groupBy"].(string); g != "" {
		return g
	}
	for _, p := range schema {
		if t, _ := p["type"].(string); t == "select" || t == "status" {
			id, _ := p["id"].(string)
			return id
		}
	}
	return ""
}

// groupedBy is the property a board, table or list draws its groups by, nil
// when it draws none.
func groupedBy(view map[string]any, schema []map[string]any) map[string]any {
	id := ""
	switch view["type"] {
	case "board":
		id = boardColumnsBy(view, schema)
	case "table", "list":
		if view["grouped"] == true {
			id, _ = view["groupBy"].(string)
		}
	}
	for _, p := range schema {
		if pid, _ := p["id"].(string); id != "" && pid == id {
			return p
		}
	}
	return nil
}

// optionGroupKeys are the keys a grouping by options can have, without No
// value; nil for a property whose groups are whatever its rows hold. A board
// has a column per option of a status, never one per status group.
func optionGroupKeys(view, prop map[string]any) map[string]bool {
	switch prop["type"] {
	case "select", "multiselect", "status":
	default:
		return nil
	}
	if prop["type"] == "status" && view["statusGroups"] == true && view["type"] != "board" {
		return map[string]bool{"todo": true, "in_progress": true, "complete": true}
	}
	out := map[string]bool{}
	options, _ := prop["options"].([]any)
	for _, o := range options {
		if m, ok := o.(map[string]any); ok {
			if id, _ := m["id"].(string); id != "" {
				out[id] = true
			}
		}
	}
	return out
}

// groupKeyList reads a list of group keys, refusing anything else.
func groupKeyList(raw any, what string) ([]string, error) {
	list, ok := raw.([]any)
	if !ok {
		return nil, errViewGroup{what + " must be a list of group keys"}
	}
	if len(list) > maxHiddenGroups {
		return nil, errViewGroup{fmt.Sprintf("%s holds %d keys, at most %d", what, len(list), maxHiddenGroups)}
	}
	out := make([]string, 0, len(list))
	for _, k := range list {
		s, isString := k.(string)
		if !isString {
			return nil, errViewGroup{what + " must be a list of group keys"}
		}
		out = append(out, s)
	}
	return out, nil
}

// otherGroups says whether a view makes other groups than prev did: by another
// property, or a status by its groups instead of its options. By the property
// a board draws, not only the one it names: a board saved without a groupBy
// that now names its default is grouped as it was.
func otherGroups(prev, view map[string]any, schema []map[string]any) bool {
	by := func(v map[string]any) string {
		if v["type"] == "board" {
			return boardColumnsBy(v, schema)
		}
		g, _ := v["groupBy"].(string)
		return g
	}
	return by(prev) != by(view) || (prev["statusGroups"] == true) != (view["statusGroups"] == true)
}

// checkGroupOrder validates groupOrder, and hiddenGroups on a board, in place.
// It runs after checkViewGrouping, which settles whether a table is grouped
// and judges a table's hidden groups. prev is the view before this save (nil
// for a new one); orderNamed and hiddenNamed say that the caller set the key
// in this call, so it is judged even where it repeats what is stored.
//
// Only what the save changes is judged. A key that means nothing any more (an
// option deleted since) stays stored and is ignored when drawn, until the
// order is saved again: dropping it from an unrelated save would report a
// change nobody made, and refusing it would block that save.
func checkGroupOrder(view map[string]any, schema []map[string]any, prev map[string]any, orderNamed, hiddenNamed bool) error {
	typ, _ := view["type"].(string)
	board := typ == "board"
	for key, mine := range map[string]bool{"groupOrder": true, "hiddenGroups": board} {
		if v, has := view[key]; mine && has && v == nil {
			delete(view, key)
		}
	}
	setNow := func(key string, named bool) bool {
		return named || !reflect.DeepEqual(view[key], prev[key])
	}
	orderSet, hiddenSet := setNow("groupOrder", orderNamed), board && setNow("hiddenGroups", hiddenNamed)

	regrouped := prev != nil && otherGroups(prev, view, schema)
	// A status table grouped by its three status groups keeps their keys when
	// it becomes a board, where a key is an option. The interface does not read
	// them there; the first order or hidden column set on the board ends them.
	if board && view["statusGroups"] == true && (orderSet || hiddenSet) {
		delete(view, "statusGroups")
		regrouped = true
	}
	if regrouped {
		if !orderSet {
			delete(view, "groupOrder")
		}
		if board && !hiddenSet {
			delete(view, "hiddenGroups")
		}
	}

	if hiddenSet {
		if raw, has := view["hiddenGroups"]; has {
			keys, err := groupKeyList(raw, "hidden groups")
			if err != nil {
				return err
			}
			if len(keys) == 0 {
				delete(view, "hiddenGroups")
			}
		}
	}
	raw, has := view["groupOrder"]
	if !orderSet || !has {
		return nil
	}
	keys, err := groupKeyList(raw, "the order of groups")
	if err != nil {
		return err
	}
	if len(keys) == 0 {
		delete(view, "groupOrder")
		return nil
	}
	if typ != "board" && typ != "table" && typ != "list" {
		return errViewGroup{fmt.Sprintf("only a board, or a table or list with groups, has an order of its groups; this view is a %s", typ)}
	}
	prop := groupedBy(view, schema)
	if prop == nil {
		return errViewGroup{"this view has no groups to put in order; group it by a property first"}
	}
	if t, _ := prop["type"].(string); !groupOrderTypes[t] {
		return errViewGroup{fmt.Sprintf("groups of %q, a %s property, keep their own order; an order fits a select, multi-select, status, relation, person, formula or rollup", prop["name"], t)}
	}
	known := optionGroupKeys(view, prop)
	taken := map[string]bool{"": true} // No value has no place in the order: it is always last.
	out := make([]any, 0, len(keys))
	for _, k := range keys {
		if taken[k] || (known != nil && !known[k]) {
			continue
		}
		taken[k] = true
		out = append(out, k)
	}
	if len(out) == 0 {
		delete(view, "groupOrder")
		return nil
	}
	view["groupOrder"] = out
	return nil
}

// applyGroupOrderSpec lays set_view's group_order, and hidden_groups on a
// board, over a view, and refuses a key that names no group: an agent that
// passes an option's name for its id would otherwise hear that it worked,
// since checkGroupOrder drops such keys. A key that is already stored, for an
// option deleted since, may be sent back, but only while the view makes the same
// groups: the old property's keys are not the new one's (code review). A board
// with statusGroups holds a table's keys, which are not its own either.
func applyGroupOrderSpec(view map[string]any, spec viewSpec, schema []map[string]any, prev map[string]any) error {
	same := !otherGroups(prev, view, schema) && !(view["type"] == "board" && view["statusGroups"] == true)
	put := func(arg, key string, keys []string) error {
		if prop := groupedBy(view, schema); prop != nil {
			if known := optionGroupKeys(view, prop); known != nil {
				stored := map[any]bool{}
				was, _ := prev[key].([]any)
				for _, k := range was {
					stored[k] = same
				}
				for _, k := range keys {
					if k != "" && !known[k] && !stored[k] {
						return errViewGroup{fmt.Sprintf("%s: %q is not an option of %q (use the option ids from get_collection)", arg, k, prop["name"])}
					}
				}
			}
		}
		out := make([]any, 0, len(keys))
		for _, k := range keys {
			out = append(out, k)
		}
		view[key] = out
		return nil
	}
	if spec.HiddenGroups != nil && view["type"] == "board" {
		if err := put("hidden_groups", "hiddenGroups", *spec.HiddenGroups); err != nil {
			return err
		}
	}
	if spec.GroupOrder == nil {
		return nil
	}
	for _, k := range *spec.GroupOrder {
		if k == "" {
			return errViewGroup{"group_order: No value (\"\") always stands last; leave it out"}
		}
	}
	return put("group_order", "groupOrder", *spec.GroupOrder)
}
