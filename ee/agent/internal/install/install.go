// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

// Package install puts a certificate in place for a service WITHOUT ever breaking it:
//  1. the paths must lie under this machine's --install-root (CentralDispatch cannot write elsewhere);
//  2. the pair is checked before anything is touched (key matches, not expired, names covered);
//  3. both files are swapped atomically (temp + fsync + rename), the previous content kept in memory;
//  4. the service is reloaded; if the reload fails — or, when a check address is set, the service
//     does not present the new certificate within the timeout — the previous files are put back and
//     the service reloaded again on them. A failed install leaves the running service as it was.
package install

import (
	"context"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"encoding/hex"
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"strings"
	"time"

	"centraldispatch/cd-agent/internal/state"
)

// Target is one deployment on this machine.
type Target struct {
	Names        []string
	CertPath     string
	KeyPath      string
	CheckAddress string
	CheckTimeout time.Duration
	Reload       func(context.Context) error
}

// Result of a successful install.
type Result struct {
	Fingerprint string
	NotAfter    time.Time
}

// ErrOutsideRoot: the path is not under an allowed install root.
var ErrOutsideRoot = errors.New("path outside the agent's install roots")

// Allowed reports whether path is strictly under one of roots.
func Allowed(roots []string, path string) bool {
	clean := filepath.Clean(path)
	if !filepath.IsAbs(clean) || clean != path {
		return false
	}
	// lot C3: never through a symlink — the file itself must not be one, and the REAL path (symlinked
	// directories resolved) must stay under the REAL install root.
	if fi, err := os.Lstat(clean); err == nil && fi.Mode()&os.ModeSymlink != 0 {
		return false
	}
	real, err := realPath(clean)
	if err != nil {
		return false
	}
	sep := string(filepath.Separator)
	for _, r := range roots {
		r = filepath.Clean(r)
		if r == "/" || !strings.HasPrefix(clean, r+sep) {
			continue
		}
		if rr, err := realPath(r); err == nil && strings.HasPrefix(real, rr+sep) {
			return true
		}
	}
	return false
}

// realPath resolves the symlinks of p's deepest existing ancestor (what does not exist yet cannot be a link).
func realPath(p string) (string, error) {
	rest, cur := "", p
	for {
		r, err := filepath.EvalSymlinks(cur)
		if err == nil {
			return filepath.Join(r, rest), nil
		}
		if !errors.Is(err, os.ErrNotExist) {
			return "", err
		}
		parent := filepath.Dir(cur)
		if parent == cur {
			return p, nil
		}
		rest = filepath.Join(filepath.Base(cur), rest)
		cur = parent
	}
}

// Check validates a chain + key pair for names (pure).
func Check(certPEM, keyPEM []byte, names []string, now time.Time) (*x509.Certificate, error) {
	pair, err := tls.X509KeyPair(certPEM, keyPEM)
	if err != nil {
		return nil, fmt.Errorf("certificate and key do not match: %w", err)
	}
	leaf, err := x509.ParseCertificate(pair.Certificate[0])
	if err != nil {
		return nil, err
	}
	if now.After(leaf.NotAfter) || now.Before(leaf.NotBefore) {
		return nil, errors.New("certificate is not valid now")
	}
	for _, n := range names {
		// lot C3: a wildcard name needs the wildcard SAN itself — an apex certificate does not cover *.x
		if strings.HasPrefix(n, "*.") {
			if !contains(leaf.DNSNames, n) {
				return nil, fmt.Errorf("certificate does not cover %s", n)
			}
			continue
		}
		if leaf.VerifyHostname(n) != nil {
			return nil, fmt.Errorf("certificate does not cover %s", n)
		}
	}
	return leaf, nil
}

func contains(list []string, v string) bool {
	for _, x := range list {
		if x == v {
			return true
		}
	}
	return false
}

// Fingerprint is the SHA-256 of the leaf DER, lower-case hex.
func Fingerprint(leaf *x509.Certificate) string {
	sum := sha256.Sum256(leaf.Raw)
	return hex.EncodeToString(sum[:])
}

type saved struct {
	path   string
	data   []byte
	mode   os.FileMode
	exists bool
}

func snapshot(path string) (saved, error) {
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return saved{path: path}, nil
	}
	if err != nil {
		return saved{}, err
	}
	info, _ := os.Stat(path)
	return saved{path: path, data: data, mode: info.Mode().Perm(), exists: true}, nil
}

func restore(s saved) error {
	if !s.exists {
		return os.Remove(s.path)
	}
	return state.WriteFile(s.path, s.data, s.mode)
}

// probe waits until the service presents the certificate with fingerprint want.
func probe(ctx context.Context, addr, serverName, want string, timeout time.Duration) error {
	deadline := time.Now().Add(timeout)
	last := "no answer"
	for time.Now().Before(deadline) {
		d := &tls.Dialer{NetDialer: &net.Dialer{Timeout: 3 * time.Second}, Config: &tls.Config{ServerName: serverName, InsecureSkipVerify: true}} //nolint:gosec // only the fingerprint is compared
		if conn, err := d.DialContext(ctx, "tcp", addr); err == nil {
			got := conn.(*tls.Conn).ConnectionState().PeerCertificates
			conn.Close()
			if len(got) > 0 && Fingerprint(got[0]) == want {
				return nil
			}
			last = "an older certificate is still served"
		} else {
			last = err.Error()
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(time.Second):
		}
	}
	return fmt.Errorf("check %s failed: %s", addr, last)
}

// Apply installs certPEM/keyPEM for t, atomically, with rollback.
func Apply(ctx context.Context, roots []string, t Target, certPEM, keyPEM []byte) (Result, error) {
	for _, p := range []string{t.CertPath, t.KeyPath} {
		if !Allowed(roots, p) {
			return Result{}, fmt.Errorf("%w: %s", ErrOutsideRoot, p)
		}
	}
	leaf, err := Check(certPEM, keyPEM, t.Names, time.Now())
	if err != nil {
		return Result{}, err
	}
	res := Result{Fingerprint: Fingerprint(leaf), NotAfter: leaf.NotAfter}
	prevCert, err := snapshot(t.CertPath)
	if err != nil {
		return Result{}, err
	}
	prevKey, err := snapshot(t.KeyPath)
	if err != nil {
		return Result{}, err
	}
	for _, d := range []string{filepath.Dir(t.CertPath), filepath.Dir(t.KeyPath)} {
		if err := os.MkdirAll(d, 0o755); err != nil {
			return Result{}, err
		}
	}
	// key first: a reader never sees a new certificate with the old key
	if err := state.WriteFile(t.KeyPath, keyPEM, 0o600); err != nil {
		return Result{}, err
	}
	if err := state.WriteFile(t.CertPath, certPEM, 0o644); err != nil {
		_ = restore(prevKey)
		return Result{}, err
	}
	failure := t.reload(ctx)
	if failure == nil && t.CheckAddress != "" {
		failure = probe(ctx, t.CheckAddress, strings.TrimPrefix(t.Names[0], "*."), res.Fingerprint, t.timeout())
	}
	if failure == nil {
		return res, nil
	}
	// rollback: the previous files, and the service reloaded on them
	rbErr := errors.Join(restore(prevCert), restore(prevKey))
	if prevCert.exists {
		rbErr = errors.Join(rbErr, t.reload(ctx))
	}
	if rbErr != nil {
		return Result{}, fmt.Errorf("install failed (%v) and the rollback reported: %v", failure, rbErr)
	}
	return Result{}, fmt.Errorf("install failed, previous certificate restored: %w", failure)
}

func (t Target) reload(ctx context.Context) error {
	if t.Reload == nil {
		return nil
	}
	return t.Reload(ctx)
}

func (t Target) timeout() time.Duration {
	if t.CheckTimeout > 0 {
		return t.CheckTimeout
	}
	return 20 * time.Second
}
