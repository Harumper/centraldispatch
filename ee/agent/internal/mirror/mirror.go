// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

// Package mirror keeps, on a STANDBY host, a copy of a Master's data plane (étape 5): its static
// config, its dynamic directory and the certificate files it serves — a closed list of paths,
// nothing else (never a database, a CA key or ENCRYPTION_KEY). Only with --mirror-root (consent of
// the standby host's operator). Incremental (only what differs by SHA-256 is fetched), atomic
// (temp + rename, so Traefik's directory watcher reloads whole files), stale files removed; keys
// 0600 owned by the standby replicas' user.
package mirror

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"

	"centraldispatch/cd-agent/internal/state"
)

// File is one entry of CentralDispatch's manifest.
type File struct {
	Path   string `json:"path"`
	SHA256 string `json:"sha256"`
	Mode   int    `json:"mode"`
}

// Options are the local limits.
type Options struct {
	Root     string // --mirror-root
	UID, GID int    // owner of the mirrored files (the standby replicas' user)
}

var (
	pathRE = regexp.MustCompile(`^(?:traefik\.yml|dynamic/[A-Za-z0-9._-]+\.yml|certs/cd/[A-Za-z0-9._-]+\.(?:crt|key))$`)
	rootRE = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$`)
	// ErrNotAllowed: this agent was not started with --mirror-root.
	ErrNotAllowed = errors.New("mirroring is not allowed on this machine (start the agent with --mirror-root)")
)

// Digest is order-independent, the same as CentralDispatch's.
func Digest(files []File) string {
	sorted := append([]File(nil), files...)
	sort.Slice(sorted, func(i, j int) bool { return sorted[i].Path < sorted[j].Path })
	var b strings.Builder
	for _, f := range sorted {
		b.WriteString(f.Path + "\x00" + f.SHA256 + "\n")
	}
	sum := sha256.Sum256([]byte(b.String()))
	return hex.EncodeToString(sum[:])
}

func (o Options) dir(root string) (string, error) {
	if o.Root == "" {
		return "", ErrNotAllowed
	}
	if !rootRE.MatchString(root) {
		return "", fmt.Errorf("invalid mirror root %q", root)
	}
	return filepath.Join(o.Root, root), nil
}

// Validate refuses a manifest with a path outside the closed list.
func Validate(files []File) error {
	for _, f := range files {
		if !pathRE.MatchString(f.Path) || len(f.SHA256) != 64 {
			return fmt.Errorf("refused mirror entry %q", f.Path)
		}
	}
	return nil
}

// Missing lists the manifest entries whose local copy differs.
func (o Options) Missing(root string, files []File) ([]string, error) {
	dir, err := o.dir(root)
	if err != nil {
		return nil, err
	}
	if err := Validate(files); err != nil {
		return nil, err
	}
	var need []string
	for _, f := range files {
		data, err := os.ReadFile(filepath.Join(dir, f.Path))
		sum := sha256.Sum256(data)
		if err != nil || hex.EncodeToString(sum[:]) != f.SHA256 {
			need = append(need, f.Path)
		}
	}
	return need, nil
}

// Apply writes the fetched contents (each checked against the manifest digest), then removes the
// files the manifest no longer lists. It returns the digest of what is now held.
func (o Options) Apply(root string, files []File, contents map[string][]byte) (string, error) {
	dir, err := o.dir(root)
	if err != nil {
		return "", err
	}
	want := map[string]File{}
	for _, f := range files {
		want[f.Path] = f
	}
	paths := WriteOrder(contents)
	for _, p := range paths { // every content checked BEFORE anything is written
		f, ok := want[p]
		sum := sha256.Sum256(contents[p])
		if !ok || hex.EncodeToString(sum[:]) != f.SHA256 {
			return "", fmt.Errorf("content of %q does not match the manifest", p)
		}
	}
	for _, p := range paths {
		data := contents[p]
		target := filepath.Join(dir, p)
		if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
			return "", err
		}
		mode := os.FileMode(0o644)
		if strings.HasSuffix(p, ".key") {
			mode = 0o600
		}
		if err := state.WriteFile(target, data, mode); err != nil {
			return "", err
		}
		_ = os.Chown(target, o.UID, o.GID)
	}
	if err := o.prune(dir, want); err != nil {
		return "", err
	}
	return Digest(files), nil
}

// WriteOrder: the certificates first, then the dynamic config, then the rest (traefik.yml) — lot C4:
// a tls.yml (or a router) written before the files it points at made the standby serve its default
// certificate (map order is random). Deterministic within each group.
func WriteOrder(contents map[string][]byte) []string {
	rank := func(p string) int {
		switch {
		case strings.HasPrefix(p, "certs/"):
			return 0
		case strings.HasPrefix(p, "dynamic/"):
			return 1
		}
		return 2
	}
	paths := make([]string, 0, len(contents))
	for p := range contents {
		paths = append(paths, p)
	}
	sort.Slice(paths, func(i, j int) bool {
		if ri, rj := rank(paths[i]), rank(paths[j]); ri != rj {
			return ri < rj
		}
		return paths[i] < paths[j]
	})
	return paths
}

// prune removes mirrored files the manifest no longer lists (closed list only: nothing else is touched).
func (o Options) prune(dir string, want map[string]File) error {
	for _, sub := range []string{"dynamic", "certs/cd"} {
		entries, _ := os.ReadDir(filepath.Join(dir, sub))
		for _, e := range entries {
			rel := sub + "/" + e.Name()
			if _, keep := want[rel]; !keep && pathRE.MatchString(rel) {
				if err := os.Remove(filepath.Join(dir, rel)); err != nil {
					return err
				}
			}
		}
	}
	return nil
}
