package server

import (
	"sort"
	"strings"
)

// Each row, folded on the server (#277).
//
// A chart of each row draws at most 50 bars (12 slices for a donut) and folds
// the rest into "Other". The browser used to do the folding, so it was sent
// every row first: 761,291 bytes of JSON for the 8,979 rows of the bench
// world's 10k database, slow to download and parse on a phone, while the
// query itself takes 56 ms. Now the request says how many bars it draws, in
// which order, and which rows it hides, and gets that many back.
//
// Without a limit nothing changes: an agent asking for each row still gets
// every row, ordered by value, highest first, as before.

// otherGroupKey is the folded tail's key. chartLayout.ts's OTHER is the same
// string; row ids never start with two underscores.
const otherGroupKey = "__other"

// maxEachRowLimit bounds a request's limit: more bars than a chart has room
// for is a request for every row, which leaving the limit out already is.
const maxEachRowLimit = 500

// foldEachRow orders the rows' groups, takes out the hidden ones (returned
// apart, by id and title, so a reader can show them again), drops rows
// without a number (they have no bar; LeftOut already counts them), keeps
// limit-1 and folds the rest into one Other. The aggregate decides how Other
// is folded, as chartLayout.ts's foldOther did: counts and sums add up, a
// minimum and a maximum stay what they are, an average is weighted by rows.
func foldEachRow(gs []aggGroup, spec aggSpec) (drawn, hidden []aggGroup) {
	hide := make(map[string]bool, len(spec.Hidden))
	for _, k := range spec.Hidden {
		hide[k] = true
	}
	kept := make([]aggGroup, 0, len(gs))
	for _, g := range gs {
		switch {
		case hide[g.Key]:
			hidden = append(hidden, g)
		case g.Value != nil:
			kept = append(kept, g)
		}
	}
	sortEachRow(kept, spec.Sort)
	if spec.Limit <= 0 || len(kept) <= spec.Limit {
		return kept, hidden
	}
	keep := spec.Limit - 1
	other := foldOtherGroups(kept[keep:], spec.Agg)
	drawn = append(kept[:keep:keep], other)
	if spec.Sort == "value_asc" || spec.Sort == "value_desc" || spec.Sort == "" || spec.Sort == "auto" {
		// By value, Other takes its place by its value; by name it stays
		// last, as it always did in the browser.
		sortEachRow(drawn, spec.Sort)
	}
	return drawn, hidden
}

// sortEachRow orders rows by value (highest first for "", auto and
// value_desc) or by title. Ties fall back to the title, then the id, so the
// same rows always come out in the same order.
func sortEachRow(gs []aggGroup, order string) {
	val := func(g aggGroup) float64 {
		if g.Value == nil {
			return 0
		}
		return *g.Value
	}
	byLabel := func(i, j int) bool {
		li, lj := strings.ToLower(gs[i].Label), strings.ToLower(gs[j].Label)
		if li != lj {
			return li < lj
		}
		return gs[i].Key < gs[j].Key
	}
	sort.SliceStable(gs, func(i, j int) bool {
		switch order {
		case "label_asc":
			return byLabel(i, j)
		case "label_desc":
			return byLabel(j, i)
		case "value_asc":
			if val(gs[i]) != val(gs[j]) {
				return val(gs[i]) < val(gs[j])
			}
		default:
			if val(gs[i]) != val(gs[j]) {
				return val(gs[i]) > val(gs[j])
			}
		}
		return byLabel(i, j)
	})
}

func foldOtherGroups(folded []aggGroup, agg string) aggGroup {
	other := aggGroup{Key: otherGroupKey, Label: "Other", Folded: len(folded)}
	var v, weighted float64
	for i, g := range folded {
		other.Rows += g.Rows
		x := *g.Value
		switch agg {
		case "min":
			if i == 0 || x < v {
				v = x
			}
		case "max":
			if i == 0 || x > v {
				v = x
			}
		case "avg":
			weighted += x * float64(g.Rows)
		default:
			v += x
		}
	}
	if agg == "avg" && other.Rows > 0 {
		v = weighted / float64(other.Rows)
	}
	other.Value = &v
	return other
}
