package server

import "strconv"

// The number of a numbered list's item (#1704). BlockNote keeps where a list
// starts as `start` on its first item. The new editor works each number out
// and stores it as `listStart`: from a `listRestart`, which begins anew
// wherever it stands, or a `listRestartPolite`, which does so where no list
// goes on (web-next/src/editor/listStart.ts). Every reader counts with
// listCounter: each had its own way, and a printed list began at 1.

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
	if typ != "numberedListItem" {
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

// numberIn is a list number among the props, 0 when there is none to use.
// Blocks read from Markdown hold an int, stored ones a float64.
func numberIn(props map[string]any, key string) int {
	n, ok := props[key].(int)
	if !ok {
		n = intProp(props, key, 0)
	}
	if n < 1 || n >= 1000000 {
		return 0
	}
	return n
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

// markdownStart is the props of a numbered item read from Markdown, where the
// first item of a list gives its start ("7. " begins at seven). nil otherwise:
// "1." says nothing, and the numbers after the first are not read, as people
// and agents write every item as "1.".
func markdownStart(digits string) map[string]any {
	n, err := strconv.Atoi(digits)
	if err != nil || n < 2 || n >= 1000000 {
		return nil
	}
	return map[string]any{"start": n}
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

// writtenNumbers is the number an edit's Markdown gives each block of a level,
// 0 for one that follows another numbered item.
func writtenNumbers(n int, block func(i int) (typ string, props map[string]any)) []int {
	out := numbersOf(n, block)
	for i := n - 1; i > 0; i-- {
		if out[i-1] > 0 {
			out[i] = 0
		}
	}
	return out
}

// storedBlock reads a block for numbersOf out of a decoded list.
func storedBlock(blocks []any) func(i int) (string, map[string]any) {
	return func(i int) (string, map[string]any) {
		b, _ := blocks[i].(map[string]any)
		props, _ := b["props"].(map[string]any)
		return str(b["type"]), props
	}
}

// carryNumbering keeps how an item is numbered through an edit of its text,
// which goes through Markdown and brings back a bare `start`. shown is the
// number the Markdown gave the item, written the one the edit gives it, 0 for
// a later item of its list, whose number is not read. Another number than the
// one shown is the edit's own, and it stays.
func carryNumbering(o, n map[string]any, shown, written int) {
	if o["type"] != "numberedListItem" || n["type"] != "numberedListItem" || written > 0 && written != shown {
		return
	}
	op, _ := o["props"].(map[string]any)
	np, _ := n["props"].(map[string]any)
	if np == nil {
		np = map[string]any{}
	}
	for _, k := range numberingProps {
		delete(np, k)
		if v, ok := op[k]; ok {
			np[k] = v
		}
	}
	if len(np) > 0 {
		n["props"] = np
	}
}
