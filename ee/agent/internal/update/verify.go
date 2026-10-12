// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

// Package update replaces the agent binary with a SIGNED release — the riskiest power of the agent
// (remote code execution by design), so every check happens here, on the backend:
//   - the manifest is signed by the RELEASE key (Ed25519), whose public half is pinned at build time
//     (no key pinned = no update at all); neither CentralDispatch's agent CA nor its database key
//     can sign a release;
//   - the manifest names this platform and the binary's SHA-256;
//   - anti-downgrade: the version must be strictly above the running one AND at least the floor (the
//     highest version this machine ever confirmed, raised by a manifest's minVersion);
//   - the new binary must pass `selftest` before the swap; after the swap, if it does not bring the
//     channel up, the previous binary comes back (marker + watchdog).
package update

import (
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"
)

// Manifest is the signed description of one release binary.
type Manifest struct {
	Version    string `json:"version"`
	Platform   string `json:"platform"`
	SHA256     string `json:"sha256"`
	MinVersion string `json:"minVersion,omitempty"`
}

var (
	versionRE = regexp.MustCompile(`^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$`)
	// ErrNoReleaseKey: this build pins no release key — it refuses every update.
	ErrNoReleaseKey = errors.New("this agent build pins no release key: updates are disabled")
	// ErrDowngrade: the release is not above the running version / the floor.
	ErrDowngrade = errors.New("downgrade refused")
)

// ParseKey decodes the pinned public key (base64, 32 bytes).
func ParseKey(b64 string) (ed25519.PublicKey, error) {
	if b64 == "" {
		return nil, ErrNoReleaseKey
	}
	raw, err := base64.StdEncoding.DecodeString(b64)
	if err != nil || len(raw) != ed25519.PublicKeySize {
		return nil, errors.New("invalid pinned release key")
	}
	return ed25519.PublicKey(raw), nil
}

// Compare returns -1, 0 or 1; x.y.z-tag is lower than x.y.z.
func Compare(a, b string) int {
	pa, pb := split(a), split(b)
	for i := 0; i < 3; i++ {
		if pa.n[i] != pb.n[i] {
			if pa.n[i] < pb.n[i] {
				return -1
			}
			return 1
		}
	}
	switch {
	case pa.pre == pb.pre:
		return 0
	case pa.pre == "":
		return 1
	case pb.pre == "":
		return -1
	}
	return comparePre(pa.pre, pb.pre)
}

// comparePre orders pre-release tags as SemVer 2.0 §11 does (lot C3: rc.9 < rc.10 — it was lexical):
// dot-separated identifiers, numeric ones compared as numbers and lower than alphanumeric ones, a
// shorter list lower when all its identifiers are equal.
func comparePre(a, b string) int {
	xa, xb := strings.Split(a, "."), strings.Split(b, ".")
	for i := 0; i < len(xa) && i < len(xb); i++ {
		na, ea := strconv.Atoi(xa[i])
		nb, eb := strconv.Atoi(xb[i])
		switch {
		case ea == nil && eb == nil && na != nb:
			if na < nb {
				return -1
			}
			return 1
		case ea == nil && eb != nil:
			return -1
		case ea != nil && eb == nil:
			return 1
		case ea != nil && xa[i] != xb[i]:
			if xa[i] < xb[i] {
				return -1
			}
			return 1
		}
	}
	switch {
	case len(xa) < len(xb):
		return -1
	case len(xa) > len(xb):
		return 1
	}
	return 0
}

type parsed struct {
	n   [3]int
	pre string
}

func split(v string) parsed {
	core, pre, _ := strings.Cut(v, "-")
	var p parsed
	for i, s := range strings.SplitN(core, ".", 3) {
		p.n[i], _ = strconv.Atoi(s)
	}
	p.pre = pre
	return p
}

// ValidVersion reports whether v looks like x.y.z[-tag].
func ValidVersion(v string) bool { return versionRE.MatchString(v) }

// Verify checks a release against the pinned key, this platform, the running version and the floor.
func Verify(pub ed25519.PublicKey, manifestRaw, sigB64, binary []byte, platform, current, floor string) (Manifest, error) {
	var m Manifest
	if pub == nil {
		return m, ErrNoReleaseKey
	}
	sig, err := base64.StdEncoding.DecodeString(strings.TrimSpace(string(sigB64)))
	if err != nil || !ed25519.Verify(pub, manifestRaw, sig) {
		return m, errors.New("invalid release signature")
	}
	if err := json.Unmarshal(manifestRaw, &m); err != nil || !ValidVersion(m.Version) {
		return m, errors.New("invalid manifest")
	}
	if m.Platform != platform {
		return m, fmt.Errorf("release is for %s, this machine is %s", m.Platform, platform)
	}
	sum := sha256.Sum256(binary)
	if hex.EncodeToString(sum[:]) != m.SHA256 {
		return m, errors.New("binary does not match the signed digest")
	}
	if Compare(m.Version, current) <= 0 || (floor != "" && Compare(m.Version, floor) < 0) {
		return m, fmt.Errorf("%w: %s (running %s, floor %s)", ErrDowngrade, m.Version, current, floor)
	}
	return m, nil
}
