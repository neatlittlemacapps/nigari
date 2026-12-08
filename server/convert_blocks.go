package server

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

// convert-blocks (spec 033, US5): turns every page body of a stopped instance
// from BlockNote's array into the new editor's shape, once, with a report. It
// is an operator command like backup and restore, not an upgrade step: until
// the switch (#1214) it runs only on a copy kept for trying the new editor
// (Q3), and a converted copy refuses the current frontend (Q2, refuseBlockFormat).
//
// Per page, in one transaction: the body is converted and stored, the page's
// live document (yjs_state, yjs_updates) is deleted, and doc_gen moves on. The
// live document goes because it is BlockNote's Yjs tree, which the new editor
// cannot read; the run reads only the saved body (Q3), so a page edited since
// its last save loses that edit, and the report names each page that had one.
// doc_gen moves so that a tab left open on the old editor has its next save
// refused instead of writing BlockNote's shape back.
//
// Database pages (type 'collection') keep their body: they have no editor of
// blocks, and the readers read either shape. Revisions keep theirs too: they
// are read through readBody, and a restore stores through storeBody.

// ConvertReport is what convert-blocks prints and writes into the data
// directory.
type ConvertReport struct {
	Started     time.Time
	Pages       int // pages whose body was converted
	Blocks      int // BlockNote blocks in those bodies, nested ones included
	AlreadyNew  int // pages already in the new shape (a second run)
	Notes       []pageConvertNote
	LiveDocs    []pageRef // pages whose live document was dropped
	Differences []markdownDiff
	ReportPath  string
}

type pageRef struct{ ID, Title string }

type pageConvertNote struct {
	pageRef
	convertNote
}

// markdownDiff is a page whose Markdown is not the same before and after:
// the converter lost or changed something an agent or an export would see.
type markdownDiff struct {
	pageRef
	Before, After string
}

// Clean reports whether the run changed nothing a reader sees.
func (r *ConvertReport) Clean() bool { return len(r.Differences) == 0 }

func (r *ConvertReport) String() string {
	var b strings.Builder
	fmt.Fprintf(&b, "convert-blocks, %s\n\n", r.Started.UTC().Format(time.RFC3339))
	fmt.Fprintf(&b, "Pages converted: %d (%d blocks)\n", r.Pages, r.Blocks)
	if r.AlreadyNew > 0 {
		fmt.Fprintf(&b, "Pages already in the new shape, left as they were: %d\n", r.AlreadyNew)
	}
	fmt.Fprintf(&b, "Pages whose Markdown differs after conversion: %d\n", len(r.Differences))
	fmt.Fprintf(&b, "Pages that had a live document (an edit made since the last save is not carried): %d\n", len(r.LiveDocs))
	fmt.Fprintf(&b, "Blocks kept whole or renumbered: %d\n", len(r.Notes))
	if len(r.Notes) > 0 {
		b.WriteString("\nBlocks kept whole or renumbered (page id, title, block id, type: reason):\n")
		for _, n := range r.Notes {
			fmt.Fprintf(&b, "  %s %q %s %s: %s\n", n.ID, n.Title, n.BlockID, n.Type, n.Reason)
		}
	}
	if len(r.LiveDocs) > 0 {
		b.WriteString("\nPages that had a live document:\n")
		for _, p := range r.LiveDocs {
			fmt.Fprintf(&b, "  %s %q\n", p.ID, p.Title)
		}
	}
	for _, d := range r.Differences {
		fmt.Fprintf(&b, "\nMarkdown differs: %s %q\n", d.ID, d.Title)
		writeLineDiff(&b, d.Before, d.After)
	}
	if r.ReportPath != "" {
		fmt.Fprintf(&b, "\nThis report: %s\n", r.ReportPath)
	}
	return b.String()
}

// writeLineDiff lists the lines only one side has, in order: enough to see
// what a page lost, without a diff library.
func writeLineDiff(b *strings.Builder, before, after string) {
	bl, al := strings.Split(before, "\n"), strings.Split(after, "\n")
	inAfter, inBefore := map[string]int{}, map[string]int{}
	for _, l := range al {
		inAfter[l]++
	}
	for _, l := range bl {
		inBefore[l]++
	}
	for _, l := range bl {
		if inAfter[l] > 0 {
			inAfter[l]--
			continue
		}
		fmt.Fprintf(b, "  - %s\n", l)
	}
	for _, l := range al {
		if inBefore[l] > 0 {
			inBefore[l]--
			continue
		}
		fmt.Fprintf(b, "  + %s\n", l)
	}
}

// errInstanceRunning is the refusal while a server holds the database.
var errInstanceRunning = errors.New("a nigari is running on this data directory: stop it, then run convert-blocks again. Nothing was changed")

// exclusiveDSN opens the database the way the server does, but in SQLite's
// exclusive locking mode and without waiting: a server that has the file open
// keeps a lock that makes the first write here fail at once (SQLITE_BUSY), and
// while this run holds it, a server that starts cannot open the file. backup
// takes no lock of its own, so this is the only guard against converting
// under a running instance, whose open editors would write BlockNote's shape
// straight back.
func exclusiveDSN(path string) string {
	return fmt.Sprintf("file:%s?_pragma=journal_mode(WAL)&_pragma=foreign_keys(1)&_pragma=busy_timeout(0)&_pragma=locking_mode(EXCLUSIVE)", path)
}

// convertBeforePage lets a test stop a run half-way.
var convertBeforePage func(pageID string) error

// ConvertBlocks converts the instance in dataDir (see the top of this file).
// Run again, it converts only bodies still in BlockNote's shape.
func ConvertBlocks(dataDir string) (*ConvertReport, error) {
	path := filepath.Join(dataDir, DBFile)
	if !fileExists(path) {
		return nil, fmt.Errorf("no database at %s", path)
	}
	db, err := sql.Open("sqlite", exclusiveDSN(path))
	if err != nil {
		return nil, err
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	// Take the lock before reading anything: BEGIN IMMEDIATE asks for the
	// write lock, which a running server's open connection denies.
	if _, err := db.Exec(`BEGIN IMMEDIATE; COMMIT`); err != nil {
		if strings.Contains(err.Error(), "SQLITE_BUSY") || strings.Contains(err.Error(), "locked") {
			return nil, errInstanceRunning
		}
		return nil, err
	}
	// The database must already be at this release's upgrade step: the run
	// does not upgrade (a start does), so it never meets a schema it does not
	// know.
	step, err := storedStep(db)
	if err != nil {
		return nil, err
	}
	if step != NewestStep() {
		return nil, fmt.Errorf("this database is at upgrade step %d, this nigari at %d: start this nigari once (it upgrades the database), stop it, then run convert-blocks", step, NewestStep())
	}

	// First, before any page: "converting". A run stopped half-way (a disk
	// error) leaves pages in both shapes; neither frontend may start on that,
	// nor may a server write convert a page while its BlockNote live document
	// stays behind, so every start is refused (RefuseBlockFormat) until a
	// run finishes and writes "plate".
	if err := setBlockFormat(db, blockFormatConverting); err != nil {
		return nil, err
	}
	r := &ConvertReport{Started: time.Now()}
	type stored struct{ id, title, content string }
	var pages []stored
	rows, err := db.Query(`SELECT id, title, content FROM pages WHERE type != 'collection' ORDER BY created_at, id`)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var p stored
		if err := rows.Scan(&p.id, &p.title, &p.content); err != nil {
			rows.Close()
			return nil, err
		}
		pages = append(pages, p)
	}
	rows.Close() // drained before any write: one connection (go-server rules)
	if err := rows.Err(); err != nil {
		return nil, err
	}

	for _, p := range pages {
		switch bodyShape([]byte(p.content)) {
		case bodyPlate:
			r.AlreadyNew++
			continue
		case bodyBlockNote:
		default:
			continue // empty or unreadable: the same in both shapes
		}
		ref := pageRef{p.id, p.title}
		if convertBeforePage != nil {
			if err := convertBeforePage(p.id); err != nil {
				return r, err
			}
		}
		out, notes, err := toPlate([]byte(p.content))
		if err != nil {
			// Not JSON: every reader shows it as an empty page today, and so
			// does the new editor. Left as it is, named in the report.
			r.Notes = append(r.Notes, pageConvertNote{ref, convertNote{Type: "page", Reason: "body is not valid JSON, left as it was: " + err.Error()}})
			continue
		}
		before, after := blocksToMarkdown([]byte(p.content)), blocksToMarkdown(out)
		if before != after {
			r.Differences = append(r.Differences, markdownDiff{ref, before, after})
		}
		live, err := convertPage(db, p.id, out)
		if err != nil {
			return r, fmt.Errorf("page %s %q: %w", p.id, p.title, err)
		}
		if live {
			r.LiveDocs = append(r.LiveDocs, ref)
		}
		for _, n := range notes {
			r.Notes = append(r.Notes, pageConvertNote{ref, n})
		}
		r.Pages++
		r.Blocks += countBlocks([]byte(p.content))
	}
	if _, err := db.Exec(`INSERT INTO app_settings (key, value) VALUES (?, ?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value`, blockFormatAtKey, now()); err != nil {
		return r, err
	}
	if err := setBlockFormat(db, plateFormat); err != nil {
		return r, err
	}
	sort.SliceStable(r.Notes, func(i, j int) bool { return r.Notes[i].ID < r.Notes[j].ID })

	r.ReportPath = filepath.Join(dataDir, "convert-blocks-"+r.Started.UTC().Format("20060102-150405")+".txt")
	if err := os.WriteFile(r.ReportPath, []byte(r.String()), 0o644); err != nil {
		return r, fmt.Errorf("write the report: %w", err)
	}
	return r, nil
}

// blockFormatConverting marks an instance a run has started on and not
// finished.
const blockFormatConverting = "converting"

func setBlockFormat(db *sql.DB, v string) error {
	_, err := db.Exec(`INSERT INTO app_settings (key, value) VALUES (?, ?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value`, blockFormatKey, v)
	return err
}

// convertPage stores one converted body, drops its live document and moves
// doc_gen, all or nothing. It says whether the page had a live document.
func convertPage(db *sql.DB, pageID string, body []byte) (hadLive bool, err error) {
	tx, err := db.Begin()
	if err != nil {
		return false, err
	}
	defer tx.Rollback()
	var live int
	if err := tx.QueryRow(`SELECT EXISTS (SELECT 1 FROM yjs_state WHERE page_id = ?)
		OR EXISTS (SELECT 1 FROM yjs_updates WHERE page_id = ?)`, pageID, pageID).Scan(&live); err != nil {
		return false, err
	}
	if _, err := tx.Exec(`UPDATE pages SET content = ?, `+bumpDocGen+` WHERE id = ?`, string(body), pageID); err != nil {
		return false, err
	}
	if _, err := tx.Exec(`DELETE FROM yjs_updates WHERE page_id = ?`, pageID); err != nil {
		return false, err
	}
	if _, err := tx.Exec(`DELETE FROM yjs_state WHERE page_id = ?`, pageID); err != nil {
		return false, err
	}
	return live == 1, tx.Commit()
}

// countBlocks counts a BlockNote body's blocks, nested ones included.
func countBlocks(content []byte) int {
	var blocks []struct {
		Children json.RawMessage `json:"children"`
	}
	if json.Unmarshal(content, &blocks) != nil { // body-ok: counts a body already known to be BlockNote's array
		return 0
	}
	n := len(blocks)
	for _, b := range blocks {
		if len(b.Children) > 0 {
			n += countBlocks(b.Children)
		}
	}
	return n
}

// RefuseBlockFormat is the start's check of the body shape against the
// frontend (T023): a converted instance needs the new frontend, whose editor
// reads its pages; the current one would open them as empty and its saves are
// refused. It returns a sentence for the log, or nil.
//
// The reverse (NIGARI_NEXT=1 on an instance not converted) is not refused
// at the start: spec 031's own test turns the setting on and off on one
// instance, and the new frontend's page list and sign-in work on either
// shape. Its page screen refuses instead: a page in BlockNote's shape shows a
// sentence naming convert-blocks, not an editor (spec 033 T036,
// docs/decisions.md 2026-12-08).
func (s *Server) RefuseBlockFormat(nextFrontend bool) error {
	if s.setting(blockFormatKey, "") == blockFormatConverting {
		return fmt.Errorf("a convert-blocks run on this instance did not finish (app_settings %s = %s): run nigari convert-blocks again to finish it, then start nigari", blockFormatKey, blockFormatConverting)
	}
	if s.isPlateInstance() && !nextFrontend {
		return fmt.Errorf("this instance's pages were converted for the new editor (app_settings %s = %s): start it with NIGARI_NEXT=1. The current frontend cannot open them", blockFormatKey, plateFormat)
	}
	return nil
}
