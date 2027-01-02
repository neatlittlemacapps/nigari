package server

import "strconv"

// The number of a numbered list's item (#1704). BlockNote keeps where a list
// starts as `start` on its first item. The new editor works each number out
// and stores it as `listStart`: from a `listRestart`, which begins anew
// wherever it stands, or a `listRestartPolite`, which does so where no list
// goes on (web-next/src/editor/listStart.ts). Every reader counts with
// listCounter: each had its own way, and a printed list began at 1.

const numberedItem = "numberedListItem"

// numberingProps are the fields that say how an item is numbered.
var numberingProps = []string{"start", "listStart", "listRestart", "listRestartPolite"}

// listCounter numbers the blocks of one level, asked about each in order.
type listCounter struct {
	before int // the block just before's number, 0 when it is no numbered item
	last   int // the last number of this list, over bullets and ticks between
}

// next is the number the block shows, 0 when it is no numbered item.
//
// A stored listStart is not trusted for its value: it is what the editor last
// worked out, and an edit from outside may have taken the item before it away.
// It does tell that the new editor counted over a bullet, as BlockNote does not.
func (c *listCounter) next(typ string, props map[string]any) int {
	if typ != numberedItem {
		c.before = 0
		if !isListType(typ) {
			c.last = 0
		}
		return 0
	}
	n := 1
	if at := numberIn(props, "listRestart"); at > 0 {
		n = at
	} else if c.before > 0 {
		n = c.before + 1
	} else if at := numberIn(props, "start"); at > 0 {
		n = at
	} else if c.last > 0 && numberIn(props, "listStart") > 1 {
		n = c.last + 1
	} else if at := numberIn(props, "listRestartPolite"); at > 0 {
		n = at
	}
	c.before, c.last = n, n
	return n
}

// numbersOf is the number each of n blocks of a level shows.
func numbersOf(n int, block func(i int) (typ string, props map[string]any)) []int {
	out := make([]int, n)
	var c listCounter
	for i := range out {
		out[i] = c.next(block(i))
	}
	return out
}

// listNumber is n where a list can have that number, else 0.
func listNumber(n int) int {
	if n < 1 || n >= 1000000 {
		return 0
	}
	return n
}

// numberIn is a list number among the props, 0 when there is none to use.
// Blocks just read from Markdown hold an int, stored ones a float64.
func numberIn(props map[string]any, key string) int {
	if n, ok := props[key].(int); ok {
		return listNumber(n)
	}
	return listNumber(intProp(props, key, 0))
}

// markdownNumber is the number a list item is written with in Markdown.
func markdownNumber(digits string) int {
	n, err := strconv.Atoi(digits)
	if err != nil {
		return 0
	}
	return listNumber(n)
}

// startAttr is the attribute of an <ol> whose first item has this number.
func startAttr(n int) string {
	if n > 1 {
		return ` start="` + strconv.Itoa(n) + `"`
	}
	return ""
}

// valueAttr is the attribute of an <li> that does not simply count on from
// the one before it, whose number is before.
func valueAttr(before, n int) string {
	if before > 0 && n > 0 && n != before+1 {
		return ` value="` + strconv.Itoa(n) + `"`
	}
	return ""
}

// numberedAbove is the place of the nearest numbered item before block i at its
// level, over bullets and ticks alone, or -1. Looking back, not counting from
// the top, keeps a long list linear.
func numberedAbove(i int, typ func(i int) string) int {
	for i--; i >= 0 && isListType(typ(i)); i-- {
		if typ(i) == numberedItem {
			return i
		}
	}
	return -1
}

// startsAt is the props of a list's first item that is written with the number
// n. "1." says nothing, except below a bullet or a tick that other numbers
// stand above (interrupted): the new editor would count on from those.
func startsAt(n int, interrupted bool) map[string]any {
	if n > 1 || n == 1 && interrupted {
		return map[string]any{"start": n}
	}
	return nil
}

// carryNumbering gives the blocks that an edit's Markdown was read into their
// numbering: what the old blocks stored, as far as the edit left the numbers
// alone. shown holds the number each old block had in the text; above has
// counted the blocks before them.
//
//   - A list's first item starts where the edit says.
//   - A later item counts on, whatever number it is written with: an agent that
//     adds or removes an item seldom renumbers the rest, and Markdown does not
//     read those numbers either. An old item that began anew in the middle is
//     the exception: its restart goes with the number it was shown with, so an
//     item put in above it does not take it over, and changes with that number.
func carryNumbering(old []mdBlock, edited []*mBlock, shown []int, above listCounter) {
	for i, n := range edited {
		if i < len(old) && len(n.Children) > 0 {
			kids := old[i].Children
			carryNumbering(kids, n.Children, numbersOf(len(kids), func(k int) (string, map[string]any) { return kids[k].Type, kids[k].Props }), listCounter{})
		}
		if n.Type == numberedItem {
			n.Props = nil
			switch {
			case i < len(old) && old[i].Type == numberedItem && shown[i] == n.number:
				n.Props = numberingOf(old[i].Props, above.before > 0)
			case above.before == 0:
				n.Props = startsAt(n.number, above.last > 0)
			case n.number != above.before+1 && restartsAt(old, shown, n.number, i, len(old) == len(edited)):
				n.Props = map[string]any{"listRestart": n.number, "listStart": n.number}
			}
		}
		above.next(n.Type, n.Props)
	}
}

// numberingOf copies the numbering fields, nil when there are none. On a later
// item of a list a `start` says nothing, and is not kept.
func numberingOf(props map[string]any, later bool) map[string]any {
	var out map[string]any
	for _, k := range numberingProps {
		if v, ok := props[k]; ok && !(later && k == "start") {
			if out == nil {
				out = map[string]any{}
			}
			out[k] = v
		}
	}
	return out
}

// restartsAt tells whether a later item written with the number n begins anew:
// an old item did at that number, or, with no item added or removed, the old
// item in its place did at another.
func restartsAt(old []mdBlock, shown []int, n, place int, inPlace bool) bool {
	for i, o := range old {
		if numberIn(o.Props, "listRestart") > 0 && (shown[i] == n || inPlace && i == place && n > 0) {
			return true
		}
	}
	return false
}
