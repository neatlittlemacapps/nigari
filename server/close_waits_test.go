package server

import (
	"context"
	"errors"
	"testing"
	"testing/fstest"
	"time"
)

// #1360: Close returned while the cleanup loop it started at New was still
// writing. database/sql's Close does not wait for a connection in use, so
// the write kept its lock after Close, and a convert-blocks run right after
// a stop refused, saying a nigari was running on the directory.
func TestCloseWaitsForTheCleanupItStarted(t *testing.T) {
	dir := t.TempDir()
	writing := make(chan struct{})
	hook := func(s *Server) {
		if s.dataDir != dir {
			return // a server another test left running
		}
		defer close(writing)
		tx, err := s.db.Begin()
		if err != nil {
			t.Error(err)
			return
		}
		if _, err := tx.Exec(`INSERT INTO app_settings (key, value) VALUES ('close_test', '1') ON CONFLICT(key) DO UPDATE SET value = excluded.value`); err != nil {
			t.Error(err)
		}
		time.Sleep(300 * time.Millisecond)
		tx.Commit()
	}
	cleanupStarted.Store(&hook)
	t.Cleanup(func() { cleanupStarted.Store(nil) })

	s, err := New(dir, fstest.MapFS{"index.html": {Data: []byte("<html></html>")}})
	if err != nil {
		t.Fatal(err)
	}
	<-writing
	s.Close()
	if _, err := ConvertBlocks(dir); errors.Is(err, errInstanceRunning) {
		t.Fatalf("a run right after Close: %v", err)
	} else if err != nil {
		t.Fatal(err)
	}
}

// An update check cut off by a shutdown stores nothing: marking it checked
// would skip the next start's check for a day (#1360).
func TestAnUpdateCheckCutOffByAShutdownStoresNothing(t *testing.T) {
	s := testServer(t)
	// Stop the loop New started, whose own first check would race this one,
	// and clear what it stored.
	close(s.stopCleanup)
	s.background.Wait()
	s.db.Exec(`DELETE FROM app_settings WHERE key IN (?, ?)`, updateKeyChecked, updateKeyErr)

	stopped, cancel := context.WithCancel(context.Background())
	cancel()
	s.checkForUpdate(stopped)
	if v := s.setting(updateKeyChecked, ""); v != "" {
		t.Errorf("checked at %q after a cut-off check, want nothing stored", v)
	}
	if v := s.setting(updateKeyErr, ""); v != "" {
		t.Errorf("error %q stored after a cut-off check, want nothing", v)
	}
}
