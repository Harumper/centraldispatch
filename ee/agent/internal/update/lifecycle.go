// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

package update

import (
	"encoding/json"
	"fmt"
	"log"
	"os"
	"strings"
	"time"

	"centraldispatch/cd-agent/internal/state"
)

// MaxAttempts: starts of a new version allowed without confirmation before rolling back.
const MaxAttempts = 3

// Pending is the update this process must confirm (nil when none).
type Pending struct{ Marker }

func readMarker(dir state.Dir) (*Marker, error) {
	raw, err := os.ReadFile(dir.Path(MarkerFile))
	if err != nil {
		return nil, err
	}
	var m Marker
	return &m, json.Unmarshal(raw, &m)
}

// Rollback puts exe.prev back in place and records why; the caller execs exe again.
func Rollback(dir state.Dir, exe string, m Marker, why string) error {
	if err := os.Rename(exe+".prev", exe); err != nil {
		return fmt.Errorf("rollback impossible: %w", err)
	}
	_ = os.Remove(dir.Path(MarkerFile))
	_ = state.WriteFile(dir.Path(ResultFile), []byte(fmt.Sprintf("update to %s rolled back to %s: %s", m.To, m.From, why)), 0o600)
	log.Printf("[update] %s → rolled back to %s (%s)", m.To, m.From, why)
	return nil
}

// Startup inspects the marker when the agent starts. It returns the pending update to confirm, or
// rolls back (and returns rollback=true: the caller must exec the restored binary) after too many
// unconfirmed starts.
func Startup(dir state.Dir, exe, version string) (pending *Pending, rollback bool, err error) {
	m, err := readMarker(dir)
	if err != nil {
		return nil, false, nil // no update in progress
	}
	switch version {
	case m.To:
		m.Attempts++
		if m.Attempts > MaxAttempts {
			return nil, true, Rollback(dir, exe, *m, fmt.Sprintf("not confirmed after %d starts", MaxAttempts))
		}
		raw, _ := json.Marshal(m)
		_ = state.WriteFile(dir.Path(MarkerFile), raw, 0o600)
		return &Pending{*m}, false, nil
	case m.From:
		// the swap did not happen or was undone outside of us: forget it
		_ = os.Remove(dir.Path(MarkerFile))
	}
	return nil, false, nil
}

// Confirm: the new version brought the channel up — it becomes the floor, the previous binary goes.
func Confirm(dir state.Dir, exe string, p *Pending) error {
	if err := state.WriteFile(dir.Path(FloorFile), []byte(p.Floor), 0o600); err != nil {
		return err
	}
	_ = os.Remove(exe + ".prev")
	_ = os.Remove(dir.Path(MarkerFile))
	log.Printf("[update] %s confirmed (floor %s)", p.To, p.Floor)
	return nil
}

// TakeResult returns (and clears) the outcome of a rolled-back update, to report to CentralDispatch.
func TakeResult(dir state.Dir) string {
	raw, err := os.ReadFile(dir.Path(ResultFile))
	if err != nil {
		return ""
	}
	_ = os.Remove(dir.Path(ResultFile))
	return strings.TrimSpace(string(raw))
}

// Watchdog rolls back (and execs the previous binary) if confirmed() is still false after d.
func Watchdog(dir state.Dir, exe string, p *Pending, d time.Duration, confirmed func() bool) {
	time.AfterFunc(d, func() {
		if confirmed() {
			return
		}
		if err := Rollback(dir, exe, p.Marker, fmt.Sprintf("channel not up within %s", d)); err != nil {
			log.Printf("[update] %v", err)
			return
		}
		if err := Exec(exe); err != nil {
			log.Printf("[update] exec after rollback failed: %v", err)
		}
	})
}
