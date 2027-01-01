package server

import "strconv"

// The number of a numbered list's item (#1704). A list's first item says where
// it starts; those after it count on, whatever they say themselves. BlockNote
// keeps that start as `start`; the new editor works each item's number out and
// stores it as `listStart`, from a `listRestart` on the item that begins anew
// (web-next/src/editor/listStart.ts). Every reader asks here: the public page
// knew both, the exports neither, so a printed list began at 1.

// numberingProps are the fields that say how an item is numbered.
var numberingProps = []string{"start", "listStart", "listRestart", "listRestartPolite"}

// listStart is the number a list begins at, from its first item's props.
func listStart(props map[string]any) int {
	n := intProp(props, "listStart", intProp(props, "start", 1))
	if n < 1 || n >= 1000000 {
		return 1
	}
	return n
}

// startAttr is the start attribute of the <ol> that begins with this item.
func startAttr(props map[string]any) string {
	if n := listStart(props); n > 1 {
		return ` start="` + strconv.Itoa(n) + `"`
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

// carryNumbering keeps how an item is numbered through an edit of its text,
// which goes through Markdown and brings back a bare `start`, or none where the
// item is a later one of its list. Another number than the item had is the
// edit's own and stays; "2." for an item that stores no number is only what
// the Markdown showed.
func carryNumbering(o, n map[string]any) {
	if o["type"] != "numberedListItem" || n["type"] != "numberedListItem" {
		return
	}
	op, _ := o["props"].(map[string]any)
	np, _ := n["props"].(map[string]any)
	if had, has := listStart(op), listStart(np); had > 1 && had != has {
		beganAnew := intProp(op, "start", 1) > 1 || intProp(op, "listRestart", 1) > 1
		if has > 1 || beganAnew {
			return
		}
	}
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
