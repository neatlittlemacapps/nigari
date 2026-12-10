package server

import (
	"context"
	"errors"
	"net"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync/atomic"
	"time"
	"unicode/utf8"
)

// Operational hardening (Welle 14): login brute-force throttling, a background
// cleanup loop (expired sessions / idempotency keys / stale rate buckets /
// trash auto-purge), readiness health, and per-field input caps.

const (
	maxTitleLen   = 2000
	maxDescLen    = 2000
	maxCommentLen = 10000
)

// errTitleTooLong is checkTitle's refusal.
var errTitleTooLong = errors.New("title is too long: a page title is limited to " + strconv.Itoa(maxTitleLen) + " characters")

// checkTitle is the one length check a page title passes before it is stored,
// by the REST routes and the MCP tools alike: creating a page, a row, a
// database or a template, and renaming one. The REST side had it and MCP did
// not, so an agent could store a title of any length that then showed in the
// sidebar, in search and in every page list (#730, as #645 was for comments).
// Imports that take a title from a file name or a feed shorten it instead
// (import_zip.go, ingest.go): nobody typed it, so refusing helps no one.
func checkTitle(title string) error {
	if utf8.RuneCountInString(title) > maxTitleLen {
		return errTitleTooLong
	}
	return nil
}

// trimDescription is the one cap a page's description passes before it is
// stored, on both doors. Trimmed, not refused, as the browser always did: the
// description is a line under the title, and its end is the part that matters
// least. The MCP path stored any length (found with #730).
func trimDescription(d string) string {
	if r := []rune(d); len(r) > maxDescLen {
		return string(r[:maxDescLen])
	}
	return d
}

// clientIP extracts the caller's IP. Proxy headers (X-Forwarded-For /
// X-Real-Ip) are only honored when the admin enabled "trust_proxy" or set
// NIGARI_TRUST_PROXY (see trustProxy), for running behind
// Caddy/nginx/Cloudflare — without a proxy those headers are
// client-controlled and would let an attacker rotate fake IPs past the login
// rate limit.
//
// Behind a proxy only the LAST entry of X-Forwarded-For can be believed: it is
// the address the proxy itself saw. Everything before it came from the caller,
// and a proxy that appends (Cloudflare and the built-in tunnel, nginx with
// $proxy_add_x_forwarded_for) passes it on untouched. Reading the first entry
// let anybody name their own address through the tunnel: a fresh one for every
// password guess, or somebody else's, to use up that address's budget of wrong
// tokens and lock its agents out.
func (s *Server) clientIP(r *http.Request) string {
	if s.trustProxy() {
		if xff := r.Header.Values("X-Forwarded-For"); len(xff) > 0 {
			last := xff[len(xff)-1]
			if i := strings.LastIndexByte(last, ','); i >= 0 {
				last = last[i+1:]
			}
			if ip := proxiedIP(last); ip != "" {
				return ip
			}
		}
		if ip := proxiedIP(r.Header.Get("X-Real-Ip")); ip != "" {
			return ip
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

// trustProxy reports whether proxy headers are believed. The house order: the
// admin's choice, then NIGARI_TRUST_PROXY, then off.
//
// The variable exists for installs that always sit behind a proxy they set up
// themselves (a compose file with Caddy or Traefik in front, an app store such
// as Umbrel's). Until the box was ticked by hand there, every visitor arrived
// with the proxy's address, so everybody shared one login rate limit, and one
// person guessing passwords throttled the rest. Off by default, and it must
// stay so: without a proxy in front, the headers are the caller's own and
// would let them pick a new address for every guess.
//
// Unticking the box stores "0", not "", so the admin's off outranks the
// variable instead of falling through to it.
func (s *Server) trustProxy() bool {
	if v := s.setting("trust_proxy", ""); v != "" {
		return v == "1"
	}
	switch strings.ToLower(Env("TRUST_PROXY")) {
	case "1", "true", "on", "yes":
		return true
	}
	return false
}

// proxiedIP reads one address as a proxy writes it: bare, or with a port, as
// some do. Anything else is not an address and is not believed.
func proxiedIP(v string) string {
	v = strings.TrimSpace(v)
	if ip := net.ParseIP(v); ip != nil {
		return ip.String()
	}
	if host, _, err := net.SplitHostPort(v); err == nil {
		if ip := net.ParseIP(host); ip != nil {
			return ip.String()
		}
	}
	return ""
}

// evict drops rate-limit buckets that are full (idle), keeping the map from
// growing without bound over the process lifetime.
func (rl *rateLimiter) evict() {
	rl.mu.Lock()
	defer rl.mu.Unlock()
	now := time.Now()
	for k, b := range rl.buckets {
		// Refill to current, then drop any bucket back at full capacity.
		elapsed := now.Sub(b.last).Seconds()
		if b.tokens+elapsed*rl.rate >= rl.burst {
			delete(rl.buckets, k)
		}
	}
}

// trashRetentionDays returns how long trashed pages are kept before automatic
// permanent deletion. Admin setting > NIGARI_TRASH_DAYS env > 30-day default;
// 0 disables auto-purge.
func (s *Server) trashRetentionDays() int {
	if v := s.setting("trash_days", ""); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n >= 0 {
			return n
		}
	}
	if v := Env("TRASH_DAYS"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n >= 0 {
			return n
		}
	}
	return 30
}

// startCleanup runs periodic maintenance until stopCleanup is closed.
func (s *Server) startCleanup() {
	// Cancelled once Close signals the stop, so a shutdown does not wait out
	// the update check's network timeout, nor the long steps after it.
	ctx, cancel := context.WithCancel(context.Background())
	s.background.Add(2)
	go func() {
		defer s.background.Done()
		<-s.stopCleanup
		cancel()
	}()
	go func() {
		defer s.background.Done()
		ticker := time.NewTicker(30 * time.Minute)
		defer ticker.Stop()
		for {
			s.runCleanup(ctx)
			select {
			case <-s.stopCleanup:
				return
			case <-ticker.C:
			}
		}
	}()
}

// cleanupStarted lets a test hold the cleanup mid-write (#1360). Atomic,
// because servers of earlier tests may still be running their loops.
var cleanupStarted atomic.Pointer[func(*Server)]

func (s *Server) runCleanup(ctx context.Context) {
	if hook := cleanupStarted.Load(); hook != nil {
		(*hook)(s)
	}
	s.deleteExpiredSessions()
	s.deleteExpiredTasks()
	// Idempotency keys are only useful for a short retry window.
	s.db.Exec(`DELETE FROM idempotency WHERE created_at < ?`, time.Now().UTC().Add(-24*time.Hour).Format(time.RFC3339Nano))
	s.mcpRate.evict()
	s.loginRate.evict()
	s.tokenRate.evict()
	s.formRate.evict()
	s.sharePwRate.evict()
	s.sweepOAuth()
	// Once a day at most, and it returns immediately on the other 47 ticks.
	// Inline rather than in its own goroutine so it cannot outlive shutdown.
	s.checkForUpdate(ctx)
	// Close waits for this pass: the steps below can be long, so a shutdown
	// skips them rather than running into systemd's stop timeout.
	if ctx.Err() != nil {
		return
	}
	if days := s.trashRetentionDays(); days > 0 {
		cutoff := time.Now().UTC().AddDate(0, 0, -days).Format(time.RFC3339Nano)
		s.db.Exec(`DELETE FROM pages WHERE trashed_at IS NOT NULL AND trashed_at < ?`, cutoff)
		s.dropOrphanedTemplates()
	}
	// The activity log is the only table here that nothing ever bounded. It grows
	// with every change forever, which is right by default (see
	// auditRetentionDays) and wrong for an instance that has to promise its
	// people a limit. Off unless an admin sets a period.
	s.pruneAuditLog()
	// Files sent with a public form that no submission claimed (spec 028).
	s.cleanupFormUploads(time.Now())
}

// handleHealth is a readiness probe: it pings the DB so orchestration can tell a
// live-but-broken instance from a healthy one.
func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	if err := s.db.Ping(); err != nil {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusServiceUnavailable)
		w.Write([]byte(`{"status":"unavailable"}`))
		return
	}
	writeJSON(w, map[string]string{"status": "ok", "version": Version})
}

// Env reads an environment variable under its NIGARI_ name.
func Env(name string) string {
	return os.Getenv("NIGARI_" + name)
}

// EnvOr is Env with a default.
func EnvOr(name, fallback string) string {
	if v := Env(name); v != "" {
		return v
	}
	return fallback
}
