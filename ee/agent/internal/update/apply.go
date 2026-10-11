// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

package update

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"centraldispatch/cd-agent/internal/state"
)

// Files of the update state.
const (
	MarkerFile = "update.json"
	FloorFile  = "update-floor"
	ResultFile = "update-result"
)

// Marker records an update in progress (written just before the swap).
type Marker struct {
	From     string    `json:"from"`
	To       string    `json:"to"`
	Floor    string    `json:"floor"`
	At       time.Time `json:"at"`
	Attempts int       `json:"attempts"`
}

// Floor is the highest version this machine confirmed (anti-downgrade); current when none yet.
func Floor(dir state.Dir, current string) string {
	raw, err := os.ReadFile(dir.Path(FloorFile))
	if f := strings.TrimSpace(string(raw)); err == nil && ValidVersion(f) {
		return f
	}
	return current
}

func get(ctx context.Context, client *http.Client, url string, max int64) ([]byte, error) {
	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	res, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("GET %s: HTTP %d", url, res.StatusCode)
	}
	return io.ReadAll(io.LimitReader(res.Body, max))
}

// Download fetches manifest, signature and binary of a release from CentralDispatch (mTLS).
func Download(ctx context.Context, client *http.Client, base, version, platform string) (manifest, sig, bin []byte, err error) {
	if !ValidVersion(version) {
		return nil, nil, nil, errors.New("invalid version")
	}
	prefix := strings.TrimRight(base, "/") + "/releases/" + version + "/" + platform + "/"
	if manifest, err = get(ctx, client, prefix+"manifest.json", 64<<10); err != nil {
		return
	}
	if sig, err = get(ctx, client, prefix+"manifest.sig", 4<<10); err != nil {
		return
	}
	bin, err = get(ctx, client, prefix+"cd-agent", 256<<20)
	return
}

// Executable is the path of the running binary (symlinks resolved).
func Executable() (string, error) {
	exe, err := os.Executable()
	if err != nil {
		return "", err
	}
	return filepath.EvalSymlinks(exe)
}

// selftest runs the new binary: it must start and print exactly its version.
func selftest(ctx context.Context, path, version string) error {
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, path, "selftest").Output()
	if err != nil {
		return fmt.Errorf("the new binary does not start: %w", err)
	}
	if got := strings.TrimSpace(string(out)); got != version {
		return fmt.Errorf("the new binary reports %q, expected %q", got, version)
	}
	return nil
}

// Swap installs a VERIFIED binary in place of exe (exe.prev kept) after its selftest, and writes
// the marker. It does not restart: the caller execs the new binary (run) or asks for a restart (CLI).
func Swap(ctx context.Context, dir state.Dir, exe string, m Manifest, bin []byte, current string) error {
	newPath := exe + ".new"
	if err := state.WriteFile(newPath, bin, 0o755); err != nil {
		return err
	}
	if err := selftest(ctx, newPath, m.Version); err != nil {
		_ = os.Remove(newPath)
		return err
	}
	floor := m.Version
	if m.MinVersion != "" && Compare(m.MinVersion, floor) > 0 {
		floor = m.MinVersion
	}
	raw, _ := json.Marshal(Marker{From: current, To: m.Version, Floor: floor, At: time.Now()})
	if err := state.WriteFile(dir.Path(MarkerFile), raw, 0o600); err != nil {
		_ = os.Remove(newPath)
		return err
	}
	if err := os.Rename(exe, exe+".prev"); err != nil {
		_ = os.Remove(newPath)
		_ = os.Remove(dir.Path(MarkerFile))
		return err
	}
	if err := os.Rename(newPath, exe); err != nil {
		_ = os.Rename(exe+".prev", exe)
		_ = os.Remove(dir.Path(MarkerFile))
		return err
	}
	return nil
}

// Exec replaces the current process with exe (same arguments and environment).
func Exec(exe string) error { return syscall.Exec(exe, os.Args, os.Environ()) }
