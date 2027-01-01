package server

import (
	"database/sql"
	"testing"
)

// Step 9 (spec 037) on a database written by the code just before it
// (step-8.db): a version gains author_kind. Of those there are already, an
// agent's is marked where the activity log shows its write right after, and
// nothing else is claimed: naming a person for the rest would be a guess.
func TestUpgradeStepNineMarksOnlyWhatAnAgentSurelyWrote(t *testing.T) {
	path := copyFixture(t, "step-8.db")
	if got := stepOf(t, path); got != 8 {
		t.Fatalf("step-8.db is at step %d, want 8", got)
	}
	db, err := sql.Open("sqlite", "file:"+path)
	if err != nil {
		t.Fatal(err)
	}
	var page string
	if err := db.QueryRow(`SELECT id FROM pages WHERE title = ?`, upgradeFixture.Page).Scan(&page); err != nil {
		t.Fatalf("the fixture's page: %v", err)
	}
	want := map[string]string{"replaced": "agent", "appended": "agent", "typed": "", "ticked": "", "another's": ""}
	for _, v := range [][4]string{
		// id, saved at, account, name
		{"replaced", "2026-12-01T10:00:00.5Z", "ann", "Ann"},
		{"appended", "2026-12-01T11:00:00Z", "", "agent"},
		{"typed", "2026-12-01T12:00:00Z", "ann", "Ann"},
		{"ticked", "2026-12-01T13:00:00Z", "ann", "Ann"},
		{"another's", "2026-12-01T14:00:00Z", "bob", "Bob"},
	} {
		if _, err := db.Exec(`INSERT INTO page_revisions (id, page_id, created_at, author_id, author_name, title, content) VALUES (?, ?, ?, ?, ?, '', '[]')`,
			v[0], page, v[1], v[2], v[3]); err != nil {
			t.Fatal(err)
		}
	}
	for _, e := range [][2]string{
		{"2026-12-01T10:00:00.734512345Z", "write_content"}, // left "replaced"
		{"2026-12-01T12:00:30Z", "write_content"},           // half a minute after "typed"
		{"2026-12-01T13:00:03Z", "set_properties"},          // leaves no version
		{"2026-12-01T14:00:03Z", "write_content"},           // Ann's agent, Bob's text
	} {
		if _, err := db.Exec(`INSERT INTO audit_log (created_at, actor_type, actor_id, actor_name, action, page_id) VALUES (?, 'agent', 'ann', 'Ann', ?, ?)`,
			e[0], e[1], page); err != nil {
			t.Fatal(err)
		}
	}
	db.Close()

	steps := upgradeSteps()[:9]
	if ran, err := upgradeWith(path, steps); err != nil || len(ran) != 1 || ran[0] != 9 {
		t.Fatalf("steps run: %v, %v; want [9]", ran, err)
	}
	db, err = sql.Open("sqlite", "file:"+path+"?mode=ro")
	if err != nil {
		t.Fatal(err)
	}
	for id, kind := range want {
		var got string
		if err := db.QueryRow(`SELECT author_kind FROM page_revisions WHERE id = ?`, id).Scan(&got); err != nil || got != kind {
			t.Errorf("%s is by %q (%v), want %q", id, got, err, kind)
		}
	}
	db.Close()

	shape := dbShape(t, path)
	if ran, err := upgradeWith(path, steps); err != nil || len(ran) != 0 {
		t.Errorf("a second start ran steps %v (%v), want none", ran, err)
	}
	if again := dbShape(t, path); again != shape {
		t.Errorf("a second start changed the database:\n%s", lineDiff(shape, again))
	}
}
