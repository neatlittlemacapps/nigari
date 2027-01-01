package server

import (
	"strings"
	"testing"
)

// A member who made a colleague's page private lost it on the spot: a private
// page is open to its owner and the workspace's admins only, and neither door
// asked whether the person pressing was one of them (#1693).
func TestOnlyTheOwnerAndAdminsMakeAPagePrivate(t *testing.T) {
	s := testServer(t)
	admin, adminCookie := signedIn(t, s, "admin@example.test")
	member, memberCookie := signedIn(t, s, "member@example.test")
	colleague, colleagueCookie := signedIn(t, s, "colleague@example.test")
	ws := s.firstWorkspaceOf(t, admin)
	s.addMember(t, ws, member, "member")
	s.addMember(t, ws, colleague, "member")

	visibility := func(id string) string {
		t.Helper()
		var v string
		if err := s.db.QueryRow(`SELECT visibility FROM pages WHERE id = ?`, id).Scan(&v); err != nil {
			t.Fatal(err)
		}
		return v
	}
	viaREST := func(cookie, id, v string) (bool, string) {
		rec := requestAs(t, s, cookie, "PATCH", "/api/pages/"+id, `{"visibility":"`+v+`"}`)
		if rec.Code != 200 && rec.Code != 403 {
			t.Errorf("PATCH visibility answered %d: %s", rec.Code, rec.Body.String())
		}
		return rec.Code == 200, rec.Body.String()
	}
	viaMCP := func(userID, id, v string) (bool, string) {
		out, err := callTool(t, s, &user{ID: userID}, "update_page", `{"page_id":"`+id+`","visibility":"`+v+`"}`)
		if err != nil {
			return false, err.Error()
		}
		return true, out
	}

	for _, c := range []struct {
		who, id, cookie string
		may             bool
	}{
		{"the owner", member, memberCookie, true},
		{"an admin", admin, adminCookie, true},
		{"a colleague", colleague, colleagueCookie, false},
	} {
		for door, set := range map[string]func(id, v string) (bool, string){
			"REST": func(id, v string) (bool, string) { return viaREST(c.cookie, id, v) },
			"MCP":  func(id, v string) (bool, string) { return viaMCP(c.id, id, v) },
		} {
			page := s.makePage(t, ws, member, "", "The member's page", `{}`)
			ok, said := set(page, "private")
			if ok != c.may {
				t.Errorf("%s over %s: allowed=%v, want %v (%s)", c.who, door, ok, c.may, said)
			}
			if !c.may {
				if visibility(page) != "workspace" || !s.canRead(c.id, page) {
					t.Errorf("%s over %s: refused, but the page is out of their reach", c.who, door)
				}
				if !strings.Contains(said, "owner or a workspace admin") {
					t.Errorf("%s over %s: the refusal does not say who may: %s", c.who, door, said)
				}
				continue
			}
			if visibility(page) != "private" {
				t.Errorf("%s over %s: the page is not private", c.who, door)
			}
			if ok, said := set(page, "workspace"); !ok || visibility(page) != "workspace" {
				t.Errorf("%s over %s: cannot open it again: %s", c.who, door, said)
			}
		}
	}
}

// In one call an agent can move a page and make it private. The move comes
// first, so a refusal after it would leave the page moved behind an error; and
// what counts is the role in the workspace it goes to.
func TestMoveAndMakePrivateIsRefusedBeforeTheMove(t *testing.T) {
	s := testServer(t)
	admin, _ := signedIn(t, s, "admin@example.test")
	member, _ := signedIn(t, s, "member@example.test")
	from, lab, own := s.firstWorkspaceOf(t, admin), makeWorkspace(t, s, admin), makeWorkspace(t, s, member)
	s.addMember(t, from, member, "member")
	s.addMember(t, lab, member, "member")
	page := s.makePage(t, from, admin, "", "The admin's page", `{}`)
	move := func(ws string) error {
		_, err := callTool(t, s, &user{ID: member}, "update_page", `{"page_id":"`+page+`","workspace_id":"`+ws+`","visibility":"private"}`)
		return err
	}
	if err := move(lab); err == nil {
		t.Error("a member made somebody else's page private in a workspace they do not run")
	}
	if at := s.pageWorkspace(page); at != from {
		t.Errorf("refused, and moved all the same")
	}
	if err := move(own); err != nil {
		t.Errorf("an admin of the workspace it goes to: %v", err)
	}
}
