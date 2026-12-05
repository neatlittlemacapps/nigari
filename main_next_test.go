package main

import (
	"testing"
	"testing/fstest"
)

// Spec 031: only NIGARI_NEXT=1 turns the second frontend on, and turning it on
// in a binary built without it stops the start instead of serving an empty
// page (FR-002, FR-007).
func TestOnlyOneTurnsTheSecondFrontendOn(t *testing.T) {
	built := fstest.MapFS{"web-next/dist/index.html": {Data: []byte("next")}}
	for _, v := range []string{"", "0", "true", "yes", "on", " 1", "1 "} {
		got, err := nextFrontend(v, built)
		if got != nil || err != nil {
			t.Errorf("NIGARI_NEXT=%q: got %v, %v; want the current frontend, no error", v, got, err)
		}
	}
	got, err := nextFrontend("1", built)
	if err != nil || got == nil {
		t.Fatalf(`NIGARI_NEXT=1 with a build: got %v, %v`, got, err)
	}
}

// The refusal: a checkout that never built web-next/ holds only its .gitkeep.
func TestTheSettingIsRefusedWithoutASecondBuild(t *testing.T) {
	empty := fstest.MapFS{"web-next/dist/.gitkeep": {Data: nil}}
	if got, err := nextFrontend("1", empty); err == nil || got != nil {
		t.Fatalf("NIGARI_NEXT=1 without a build: got %v, %v; want a refusal", got, err)
	}
}
