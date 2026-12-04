package server

import (
	"database/sql"
	"testing"
)

// Step 8 (spec 030, research R4) on a database written by the code just
// before it (step-7.db): pages gain live_gen and doc_base, and both start at
// the page's doc_gen. A page whose body was replaced from outside before the
// upgrade has a live document holding that body, if it has one at all; were
// the new numbers left at 0, every open editor's generation would look newer
// than the live document's, and the first join would discard it for nothing.
func TestUpgradeStepEightStartsLiveGenerationsAtDocGen(t *testing.T) {
	path := copyFixture(t, "step-7.db")
	if got := stepOf(t, path); got != 7 {
		t.Fatalf("step-7.db is at step %d, want 7", got)
	}
	// One page with a history of outside writes; the fixture's own pages have
	// none, and 0 = 0 would prove nothing.
	db, err := sql.Open("sqlite", "file:"+path)
	if err != nil {
		t.Fatal(err)
	}
	var pageID string
	if err := db.QueryRow(`SELECT id FROM pages WHERE title = ?`, upgradeFixture.Page).Scan(&pageID); err != nil {
		t.Fatalf("the fixture's page: %v", err)
	}
	if _, err := db.Exec(`UPDATE pages SET doc_gen = 3 WHERE id = ?`, pageID); err != nil {
		t.Fatal(err)
	}
	db.Close()

	steps := upgradeSteps()[:8]
	ran, err := upgradeWith(path, steps)
	if err != nil {
		t.Fatalf("upgrade: %v", err)
	}
	if len(ran) != 1 || ran[0] != 8 {
		t.Fatalf("steps run: %v, want [8]", ran)
	}

	db, err = sql.Open("sqlite", "file:"+path+"?mode=ro")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	var gen, live, base int64
	if err := db.QueryRow(`SELECT doc_gen, live_gen, doc_base FROM pages WHERE id = ?`, pageID).Scan(&gen, &live, &base); err != nil {
		t.Fatalf("read the generations: %v", err)
	}
	if gen != 3 || live != 3 || base != 3 {
		t.Errorf("doc_gen, live_gen, doc_base = %d, %d, %d; want 3, 3, 3", gen, live, base)
	}
	var off int
	db.QueryRow(`SELECT COUNT(*) FROM pages WHERE live_gen != doc_gen OR doc_base != doc_gen`).Scan(&off)
	if off != 0 {
		t.Errorf("%d pages came out of step 8 with live_gen or doc_base apart from doc_gen", off)
	}
	db.Close()

	shape := dbShape(t, path)
	ran, err = upgradeWith(path, steps)
	if err != nil {
		t.Fatalf("second start: %v", err)
	}
	if len(ran) != 0 {
		t.Errorf("a second start ran steps %v, want none", ran)
	}
	if again := dbShape(t, path); again != shape {
		t.Errorf("a second start changed the database:\n%s", lineDiff(shape, again))
	}
}
