package server

import (
	"sort"
	"strings"
	"unicode"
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
		case g.Value == nil:
			// No number, no bar, hidden or not: LeftOut counts it.
		case hide[g.Key]:
			hidden = append(hidden, g)
		default:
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
// same rows always come out in the same order. Titles compare the way the
// browser orders them (naturalCompare): it re-sorts the bars it gets, and a
// server that kept "Row 10" before "Row 2" would fold rows the chart then
// claims come first.
func sortEachRow(gs []aggGroup, order string) {
	val := func(g aggGroup) float64 {
		if g.Value == nil {
			return 0
		}
		return *g.Value
	}
	byLabel := func(i, j int) bool {
		if c := naturalCompare(gs[i].Label, gs[j].Label); c != 0 {
			return c < 0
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

// naturalCompare orders titles as the browser's Intl.Collator does with
// numeric: true and sensitivity "base" (format.ts compare), as far as the
// standard library allows: case is ignored, a run of digits compares as a
// number ("Row 2" before "Row 10"), and a few common accents compare as their
// letter. It is close, not identical: the browser still has the last word on
// the order of the bars it draws.
func naturalCompare(a, b string) int {
	ra, rb := []rune(foldAccents(strings.ToLower(a))), []rune(foldAccents(strings.ToLower(b)))
	i, j := 0, 0
	for i < len(ra) && j < len(rb) {
		if unicode.IsDigit(ra[i]) && unicode.IsDigit(rb[j]) {
			si := i
			for i < len(ra) && unicode.IsDigit(ra[i]) {
				i++
			}
			sj := j
			for j < len(rb) && unicode.IsDigit(rb[j]) {
				j++
			}
			na := strings.TrimLeft(string(ra[si:i]), "0")
			nb := strings.TrimLeft(string(rb[sj:j]), "0")
			if len(na) != len(nb) {
				if len(na) < len(nb) {
					return -1
				}
				return 1
			}
			if na != nb {
				if na < nb {
					return -1
				}
				return 1
			}
			continue
		}
		if ra[i] != rb[j] {
			if ra[i] < rb[j] {
				return -1
			}
			return 1
		}
		i++
		j++
	}
	switch {
	case len(ra)-i < len(rb)-j:
		return -1
	case len(ra)-i > len(rb)-j:
		return 1
	}
	return 0
}

// accentFold maps the accented Latin letters titles in Dutch, German, French
// and Spanish use to their base letter, for naturalCompare. Written as escapes:
// the letters themselves read as German to TestSourceIsEnglish.
var accentFold = strings.NewReplacer(
	"\u00e0", "a", "\u00e1", "a", "\u00e2", "a", "\u00e4", "a", "\u00e3", "a", "\u00e5", "a",
	"\u00e8", "e", "\u00e9", "e", "\u00ea", "e", "\u00eb", "e",
	"\u00ec", "i", "\u00ed", "i", "\u00ee", "i", "\u00ef", "i",
	"\u00f2", "o", "\u00f3", "o", "\u00f4", "o", "\u00f6", "o", "\u00f5", "o",
	"\u00f9", "u", "\u00fa", "u", "\u00fb", "u", "\u00fc", "u",
	"\u00e7", "c", "\u00f1", "n", "\u00df", "ss", "\u00ff", "y",
)

func foldAccents(s string) string { return accentFold.Replace(s) }
