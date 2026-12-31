package server

import (
	"strings"
	"testing"
	"time"
)

// A restore keeps the text it replaces, however soon it follows the last
// version (#1638). The browser's restore went through the two-minute limit, so
// what was typed since a version of a minute ago was replaced and kept nowhere.
// Both doors, because each had its own way of saving that text.
func TestARestoreKeepsThePresentTextHoweverSoon(t *testing.T) {
	doors := map[string]func(t *testing.T, w editWorld, page, rev string){
		"browser": func(t *testing.T, w editWorld, page, rev string) {
			if rec := requestAs(t, w.s, w.cookie, "POST", "/api/pages/"+page+"/revisions/"+rev+"/restore", ""); rec.Code != 200 {
				t.Fatalf("restore: %d %s", rec.Code, rec.Body)
			}
		},
		"agent": func(t *testing.T, w editWorld, page, rev string) {
			if _, err := callTool(t, w.s, w.u, "revisions", `{"page_id":"`+page+`","action":"restore","revision_id":"`+rev+`"}`); err != nil {
				t.Fatal(err)
			}
		},
	}
	for door, restore := range doors {
		t.Run(door, func(t *testing.T) {
			w := newEditWorld(t)
			page := w.page(t, blocksOf(para("a", "The present text")))
			rev := oldRevision(t, w, page, 30*time.Second, "The earlier text")

			restore(t, w, page, rev)
			if c := w.content(t, page); !strings.Contains(c, "The earlier text") {
				t.Fatalf("the version was not restored: %s", c)
			}
			kept := revisionHolding(w, page, "The present text")
			if kept == "" {
				t.Fatal("the text the restore replaced is in no version")
			}

			// And back again at once: the restore can be undone.
			restore(t, w, page, kept)
			if c := w.content(t, page); !strings.Contains(c, "The present text") {
				t.Errorf("the restore could not be undone: %s", c)
			}
		})
	}
}

// When the present text cannot be saved, the restore is refused and the page
// stays as it is: replacing it anyway would lose that text without a word.
func TestARestoreThatCannotKeepThePresentTextIsRefused(t *testing.T) {
	w := newEditWorld(t)
	page := w.page(t, blocksOf(para("a", "The present text")))
	rev := oldRevision(t, w, page, time.Hour, "The earlier text")
	if _, err := w.s.db.Exec(`CREATE TRIGGER full BEFORE INSERT ON page_revisions BEGIN SELECT RAISE(ABORT, 'no room'); END`); err != nil {
		t.Fatal(err)
	}

	if rec := requestAs(t, w.s, w.cookie, "POST", "/api/pages/"+page+"/revisions/"+rev+"/restore", ""); rec.Code != 500 {
		t.Errorf("browser: %d %s, want 500", rec.Code, rec.Body)
	}
	if _, err := callTool(t, w.s, w.u, "revisions", `{"page_id":"`+page+`","action":"restore","revision_id":"`+rev+`"}`); err == nil {
		t.Error("agent: the restore was not refused")
	}
	if c := w.content(t, page); !strings.Contains(c, "The present text") {
		t.Errorf("a refused restore changed the page: %s", c)
	}
}

// An empty page's restore can be undone as well: an agent's restore replaces the
// title too, and a page somebody emptied on purpose must be emptied again.
func TestARestoreOverAnEmptyPageCanBeUndone(t *testing.T) {
	for _, empty := range []string{"", "[]"} {
		w := newEditWorld(t)
		page := w.page(t, empty)
		rev := oldRevision(t, w, page, 30*time.Second, "The earlier text")
		if rec := requestAs(t, w.s, w.cookie, "POST", "/api/pages/"+page+"/revisions/"+rev+"/restore", ""); rec.Code != 200 {
			t.Fatalf("restore: %d %s", rec.Code, rec.Body)
		}
		var kept string
		w.s.db.QueryRow(`SELECT id FROM page_revisions WHERE page_id = ? AND id <> ?`, page, rev).Scan(&kept)
		if rec := requestAs(t, w.s, w.cookie, "GET", "/api/pages/"+page+"/revisions/"+kept, ""); rec.Code != 200 || !strings.Contains(rec.Body.String(), `"content":[]`) {
			t.Errorf("the emptied page (%q) reads back as %d %s", empty, rec.Code, rec.Body)
		}
	}
}

// Trying versions one after another adds no copies: each copy would push an
// older version out of the 50.
func TestTryingVersionsAddsNoCopies(t *testing.T) {
	w := newEditWorld(t)
	page := w.page(t, blocksOf(para("a", "The present text")))
	first := oldRevision(t, w, page, 2*time.Hour, "The first text")
	second := oldRevision(t, w, page, time.Hour, "The second text")
	for _, rev := range []string{first, second, first, second} {
		if rec := requestAs(t, w.s, w.cookie, "POST", "/api/pages/"+page+"/revisions/"+rev+"/restore", ""); rec.Code != 200 {
			t.Fatalf("restore: %d %s", rec.Code, rec.Body)
		}
	}
	var n int
	w.s.db.QueryRow(`SELECT COUNT(*) FROM page_revisions WHERE page_id = ?`, page).Scan(&n)
	if n != 3 {
		t.Errorf("%d versions after trying two, want 3: those two and the text from before", n)
	}
}

// A restore that fails leaves the version it was restoring, also when that is
// the oldest of a full history.
func TestAFailedRestoreKeepsTheVersion(t *testing.T) {
	doors := map[string]func(t *testing.T, w editWorld, page, rev string) bool{
		"browser": func(t *testing.T, w editWorld, page, rev string) bool {
			return requestAs(t, w.s, w.cookie, "POST", "/api/pages/"+page+"/revisions/"+rev+"/restore", "").Code == 200
		},
		"agent": func(t *testing.T, w editWorld, page, rev string) bool {
			_, err := callTool(t, w.s, w.u, "revisions", `{"page_id":"`+page+`","action":"restore","revision_id":"`+rev+`"}`)
			return err == nil
		},
	}
	for door, restore := range doors {
		t.Run(door, func(t *testing.T) {
			w := newEditWorld(t)
			page := w.page(t, blocksOf(para("a", "The present text")))
			oldest := oldRevision(t, w, page, 100*time.Hour, "The oldest text")
			for i := range revisionKeep - 1 {
				oldRevision(t, w, page, time.Duration(i+1)*time.Hour, "An earlier text")
			}
			if _, err := w.s.db.Exec(`CREATE TRIGGER stuck BEFORE UPDATE OF content ON pages BEGIN SELECT RAISE(ABORT, 'no room'); END`); err != nil {
				t.Fatal(err)
			}
			if restore(t, w, page, oldest) {
				t.Fatal("the restore did not fail")
			}
			if revisionHolding(w, page, "The oldest text") == "" {
				t.Error("the version is gone, and it was not restored")
			}
		})
	}
}

// A restore by an agent keeps to the newest 50, as every other version does.
func TestARestoreKeepsTheNewestVersionsOnly(t *testing.T) {
	w := newEditWorld(t)
	page := w.page(t, blocksOf(para("a", "The present text")))
	var oldest string
	for i := range revisionKeep {
		rev := oldRevision(t, w, page, time.Duration(revisionKeep-i)*time.Hour, "An earlier text")
		if i == 0 {
			oldest = rev
		}
	}
	// The oldest one: the save before the restore pushes it out of the list.
	if _, err := callTool(t, w.s, w.u, "revisions", `{"page_id":"`+page+`","action":"restore","revision_id":"`+oldest+`"}`); err != nil {
		t.Fatal(err)
	}
	if c := w.content(t, page); !strings.Contains(c, "An earlier text") {
		t.Errorf("the oldest version was not restored: %s", c)
	}
	var n int
	w.s.db.QueryRow(`SELECT COUNT(*) FROM page_revisions WHERE page_id = ?`, page).Scan(&n)
	if n != revisionKeep || revisionHolding(w, page, "The present text") == "" {
		t.Errorf("%d versions kept, want %d with the present text among them", n, revisionKeep)
	}
}

func oldRevision(t *testing.T, w editWorld, page string, age time.Duration, text string) string {
	t.Helper()
	id := newID()
	if _, err := w.s.db.Exec(`INSERT INTO page_revisions (id, page_id, created_at, author_id, author_name, title, content) VALUES (?, ?, ?, ?, ?, 'Launch plan', ?)`,
		id, page, time.Now().UTC().Add(-age).Format(time.RFC3339Nano), w.u.ID, w.u.Name, blocksOf(para("a", text))); err != nil {
		t.Fatal(err)
	}
	return id
}

func revisionHolding(w editWorld, page, text string) (id string) {
	w.s.db.QueryRow(`SELECT id FROM page_revisions WHERE page_id = ? AND content LIKE ?`, page, "%"+text+"%").Scan(&id)
	return id
}
