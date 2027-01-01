package server

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
)

func dialCollab(t *testing.T, srv *httptest.Server, cookie, pageID string) *websocket.Conn {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	ws, _, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(srv.URL, "http")+"/collab/"+pageID, &websocket.DialOptions{
		HTTPHeader: http.Header{"Cookie": []string{cookie}},
	})
	if err != nil {
		t.Fatalf("dial: %v", err)
	}
	ws.SetReadLimit(wsReadLimit)
	return ws
}

// readUntilSynced reads the join replay and reports how many update frames
// came before {"synced":true}, or the error that ended it.
func readUntilSynced(ws *websocket.Conn) (int, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	frames := 0
	for {
		typ, data, err := ws.Read(ctx)
		if err != nil {
			return frames, err
		}
		if typ == websocket.MessageText && strings.Contains(string(data), `"synced":true`) {
			return frames, nil
		}
		if typ == websocket.MessageBinary && len(data) > 0 && data[0] == frameUpdate {
			frames++
		}
	}
}

// A page with more stored updates than the outgoing queue held could not be
// opened in any editor: the join replay overflowed the queue and the socket
// was closed as a slow consumer, every time, for everybody. Anybody with write
// access could get a page there by sending a few hundred tiny updates and
// ignoring the request to compact.
func TestAPageWithManyUpdatesStillOpens(t *testing.T) {
	s := testServer(t)
	uid, cookie := signedIn(t, s, "owner@example.test")
	ws := s.firstWorkspaceOf(t, uid)
	page := s.makePage(t, ws, uid, "", "Busy page", `{}`)
	const n = 1200
	for i := 1; i <= n; i++ {
		if _, err := s.db.Exec(`INSERT INTO yjs_updates (page_id, seq, data) VALUES (?, ?, ?)`, page, i, []byte{0, 0}); err != nil {
			t.Fatalf("seed update: %v", err)
		}
	}
	srv := httptest.NewServer(s)
	defer srv.Close()
	conn := dialCollab(t, srv, cookie, page)
	defer conn.CloseNow()
	frames, err := readUntilSynced(conn)
	if err != nil {
		t.Fatalf("the join replay ended after %d of %d updates: %v", frames, n, err)
	}
	if frames != n {
		t.Errorf("replayed %d updates, want %d", frames, n)
	}
}

// joinCollab joins a page's live document and says whether the server told this
// connection to fill it from the stored body.
func joinCollab(t *testing.T, srv *httptest.Server, cookie, pageID string) (*websocket.Conn, bool) {
	t.Helper()
	ws := dialCollab(t, srv, cookie, pageID)
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	isNew := false
	for {
		typ, data, err := ws.Read(ctx)
		if err != nil {
			t.Fatalf("join: %v", err)
		}
		if typ != websocket.MessageText {
			continue
		}
		isNew = isNew || strings.Contains(string(data), `"isNew":true`)
		if strings.Contains(string(data), `"synced":true`) {
			return ws, isNew
		}
	}
}

// A reader who opened a page first was given the role of filling its live
// document, and everything they sent was dropped: the next person saw an empty
// page, and what they typed was saved over the stored text (#1698).
func TestAReaderWhoOpensAPageFirstDoesNotKeepItEmpty(t *testing.T) {
	s := testServer(t)
	owner, ownerCookie := signedIn(t, s, "owner@example.test")
	viewer, viewerCookie := signedIn(t, s, "viewer@example.test")
	ws := s.firstWorkspaceOf(t, owner)
	s.addMember(t, ws, viewer, "viewer")
	page := s.makePage(t, ws, owner, "", "Plans", `{}`)
	srv := httptest.NewServer(s)
	defer srv.Close()

	reader, filled := joinCollab(t, srv, viewerCookie, page)
	defer reader.CloseNow()
	if !filled {
		t.Error("the reader alone sees an empty page")
	}
	writer, filled := joinCollab(t, srv, ownerCookie, page)
	defer writer.CloseNow()
	if !filled {
		t.Fatal("the writer was not told to fill the page: a reader holds the role")
	}
	second, filled := joinCollab(t, srv, ownerCookie, page)
	defer second.CloseNow()
	if filled {
		t.Error("two writers fill the page: its text would be there twice")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	// A reader's own change neither begins the document nor ends anything.
	if err := reader.Write(ctx, websocket.MessageBinary, []byte{frameUpdate, 0, 0}); err != nil {
		t.Fatal(err)
	}
	// Nor does a writer's that could not be stored: the reader would load the
	// page again and find nothing on it.
	if _, err := s.db.Exec(`CREATE TRIGGER full BEFORE INSERT ON yjs_updates BEGIN SELECT RAISE(ABORT, 'no room'); END`); err != nil {
		t.Fatal(err)
	}
	if err := writer.Write(ctx, websocket.MessageBinary, []byte{frameUpdate, 0, 0}); err != nil {
		t.Fatal(err)
	}
	time.Sleep(200 * time.Millisecond)
	late, filled := joinCollab(t, srv, viewerCookie, page)
	late.CloseNow()
	if filled {
		t.Error("a second copy is filled while a writer holds the role")
	}
	s.collab.mu.Lock()
	room := s.collab.rooms[page]
	s.collab.mu.Unlock()
	room.mu.Lock()
	begun, here := room.seeded, len(room.conns)
	room.mu.Unlock()
	if begun || here < 3 {
		t.Errorf("a change that was not stored began the document (%v) or sent the reader away (%d connections)", begun, here)
	}
	if _, err := s.db.Exec(`DROP TRIGGER full`); err != nil {
		t.Fatal(err)
	}
	if err := writer.Write(ctx, websocket.MessageBinary, []byte{frameUpdate, 0, 0}); err != nil {
		t.Fatal(err)
	}
	// The reader's copy ends here, without the writer's text beside its own.
	for {
		_, data, err := reader.Read(ctx)
		if err == nil {
			if len(data) > 0 && data[0] == frameUpdate {
				t.Fatal("the reader got the text a second time")
			}
			continue
		}
		if websocket.CloseStatus(err) != closeReset {
			t.Fatalf("the reader was not sent to the new document: %v", err)
		}
		break
	}
	again, filled := joinCollab(t, srv, viewerCookie, page)
	defer again.CloseNow()
	if filled {
		t.Error("the reader who comes back fills a document that has begun")
	}
	if n := yjsRowCount(s, page); n != 1 {
		t.Errorf("%d updates stored, want the writer's one", n)
	}
}

// A token for reading only changed a page through its live document: REST
// refuses one by the method of the request, and a socket opens with a GET.
func TestAReadOnlyTokenWritesNothingIntoALiveDocument(t *testing.T) {
	s := testServer(t)
	owner, _ := signedIn(t, s, "owner@example.test")
	page := s.makePage(t, s.firstWorkspaceOf(t, owner), owner, "", "Plans", `{}`)
	srv := httptest.NewServer(s)
	defer srv.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	for _, c := range []struct {
		scope string
		want  int
	}{{"read", 0}, {"write", 1}} {
		ws, _, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(srv.URL, "http")+"/collab/"+page, &websocket.DialOptions{
			HTTPHeader: http.Header{"Authorization": []string{"Bearer " + mcpToken(t, s, owner, c.scope)}},
		})
		if err != nil {
			t.Fatalf("%s: dial: %v", c.scope, err)
		}
		if _, err := readUntilSynced(ws); err != nil {
			t.Fatalf("%s: a token may follow along: %v", c.scope, err)
		}
		if err := ws.Write(ctx, websocket.MessageBinary, []byte{frameUpdate, 0, 0}); err != nil {
			t.Fatal(err)
		}
		// Handled by the time the server has answered the close.
		ws.Close(websocket.StatusNormalClosure, "")
		if got := yjsRowCount(s, page); got != c.want {
			t.Errorf("a token to %s stored %d changes, want %d", c.scope, got, c.want)
		}
	}
}

// An open editor kept receiving every edit after its reader lost the page:
// writes were checked per frame, what arrives was not.
func TestAnEditorClosesWhenItsReaderLosesThePage(t *testing.T) {
	old := collabRecheck
	collabRecheck = 50 * time.Millisecond
	defer func() { collabRecheck = old }()

	s := testServer(t)
	owner, ownerCookie := signedIn(t, s, "owner@example.test")
	member, memberCookie := signedIn(t, s, "member@example.test")
	ws := s.firstWorkspaceOf(t, owner)
	s.addMember(t, ws, member, "member")
	page := s.makePage(t, ws, owner, "", "Plans", `{}`)
	srv := httptest.NewServer(s)
	defer srv.Close()

	conn := dialCollab(t, srv, memberCookie, page)
	defer conn.CloseNow()
	if _, err := readUntilSynced(conn); err != nil {
		t.Fatalf("join: %v", err)
	}
	// Still allowed: the connection stays.
	time.Sleep(200 * time.Millisecond)
	if rec := requestAs(t, s, ownerCookie, "PATCH", "/api/pages/"+page, `{"visibility":"private"}`); rec.Code != 200 {
		t.Fatalf("make private: %d %s", rec.Code, rec.Body.String())
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	for {
		_, _, err := conn.Read(ctx)
		if err == nil {
			continue
		}
		if websocket.CloseStatus(err) != websocket.StatusPolicyViolation {
			t.Fatalf("the editor was not closed for losing the page: %v", err)
		}
		return
	}
}
