// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

package mirror

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func entry(p, content string) File {
	sum := sha256.Sum256([]byte(content))
	return File{Path: p, SHA256: hex.EncodeToString(sum[:])}
}

func TestMirrorIsIncrementalAtomicAndPrunes(t *testing.T) {
	o := Options{Root: t.TempDir(), UID: os.Getuid(), GID: os.Getgid()}
	files := []File{entry("traefik.yml", "static"), entry("dynamic/generated.yml", "routers"), entry("certs/cd/a.key", "KEY"), entry("certs/cd/a.crt", "CERT")}
	need, err := o.Missing("traefik-master", files)
	if err != nil || len(need) != 4 {
		t.Fatalf("first pass needs everything: %v %v", need, err)
	}
	contents := map[string][]byte{"traefik.yml": []byte("static"), "dynamic/generated.yml": []byte("routers"), "certs/cd/a.key": []byte("KEY"), "certs/cd/a.crt": []byte("CERT")}
	digest, err := o.Apply("traefik-master", files, contents)
	if err != nil || digest != Digest(files) {
		t.Fatalf("apply: %v", err)
	}
	if info, _ := os.Stat(filepath.Join(o.Root, "traefik-master/certs/cd/a.key")); info.Mode().Perm() != 0o600 {
		t.Fatal("keys must be 0600")
	}
	if need, _ := o.Missing("traefik-master", files); len(need) != 0 {
		t.Fatalf("nothing to fetch on the second pass, got %v", need)
	}
	// a renewal: a.* replaced by b.*, generated.yml changed
	next := []File{entry("traefik.yml", "static"), entry("dynamic/generated.yml", "routers v2"), entry("certs/cd/b.key", "KEY2"), entry("certs/cd/b.crt", "CERT2")}
	need, _ = o.Missing("traefik-master", next)
	if len(need) != 3 {
		t.Fatalf("only the changed files are fetched, got %v", need)
	}
	if _, err := o.Apply("traefik-master", next, map[string][]byte{"dynamic/generated.yml": []byte("routers v2"), "certs/cd/b.key": []byte("KEY2"), "certs/cd/b.crt": []byte("CERT2")}); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(o.Root, "traefik-master/certs/cd/a.key")); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("the stale key must be removed")
	}
}

func TestClosedList(t *testing.T) {
	o := Options{Root: t.TempDir()}
	for _, p := range []string{"../etc/shadow", "certs/cd/../../x.key", "secrets.env", "dynamic/x.sh", "database.sql"} {
		if _, err := o.Missing("traefik-master", []File{entry(p, "x")}); err == nil {
			t.Errorf("%s accepted", p)
		}
	}
	if _, err := o.Missing("../escape", nil); err == nil {
		t.Error("a root escaping the mirror directory was accepted")
	}
	if _, err := (Options{}).Missing("traefik-master", nil); !errors.Is(err, ErrNotAllowed) {
		t.Error("without --mirror-root the agent must refuse")
	}
}

func TestContentMustMatchTheManifest(t *testing.T) {
	o := Options{Root: t.TempDir()}
	files := []File{entry("traefik.yml", "static")}
	if _, err := o.Apply("traefik-master", files, map[string][]byte{"traefik.yml": []byte("tampered")}); err == nil {
		t.Fatal("content not matching its digest accepted")
	}
}

// Lot C4: the certificates land before the dynamic config that points at them, the static config last.
func TestCertificatesAreWrittenFirst(t *testing.T) {
	got := WriteOrder(map[string][]byte{"traefik.yml": nil, "dynamic/tls.yml": nil, "certs/cd/b.crt": nil, "dynamic/generated.yml": nil, "certs/cd/a.key": nil})
	want := []string{"certs/cd/a.key", "certs/cd/b.crt", "dynamic/generated.yml", "dynamic/tls.yml", "traefik.yml"}
	if strings.Join(got, ",") != strings.Join(want, ",") {
		t.Fatalf("order %v, want %v", got, want)
	}
}
