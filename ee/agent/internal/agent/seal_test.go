// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

package agent

import (
	"crypto"
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"centraldispatch/cd-agent/internal/channel"
	"centraldispatch/cd-agent/internal/reload"
	"centraldispatch/cd-agent/internal/rotate"
)

// testSeal seals plain to pub exactly as CentralDispatch does (agentSeal.ts, contract v1) — the tests' sealer.
func testSeal(t *testing.T, pub *ecdsa.PublicKey, plain, aad []byte, ts int64) *Sealed {
	t.Helper()
	eph, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	ephECDH, _ := eph.ECDH()
	pubECDH, _ := pub.ECDH()
	secret, err := ephECDH.ECDH(pubECDH)
	if err != nil {
		t.Fatal(err)
	}
	key, _ := hkdf.Key(sha256.New, secret, nil, sealInfo, 32)
	block, _ := aes.NewCipher(key)
	gcm, _ := cipher.NewGCM(block)
	nonce := make([]byte, 12)
	_, _ = rand.Read(nonce)
	epk, _ := x509.MarshalPKIXPublicKey(&eph.PublicKey)
	rcpt, _ := rcptOf(pub)
	return &Sealed{V: 1, Rcpt: rcpt, Epk: base64.StdEncoding.EncodeToString(epk), Nonce: base64.StdEncoding.EncodeToString(nonce), Ct: base64.StdEncoding.EncodeToString(gcm.Seal(nil, nonce, plain, aad)), Ts: ts}
}

func testHolder() *rotate.Holder {
	k, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	return rotate.NewHolder(&tls.Certificate{PrivateKey: k})
}

func holderPub(a *Agent) *ecdsa.PublicKey {
	return &a.Opts.Holder.Keys()[0].(*ecdsa.PrivateKey).PublicKey
}

// sealedPush is the frame CentralDispatch pushes: the certificate, its fingerprint, the key SEALED to the agent.
func sealedPush(t *testing.T, a *Agent, deploymentID string, certPEM, keyPEM []byte) channel.Message {
	fp := fingerprint(t, certPEM)
	ts := time.Now().UnixMilli()
	s := testSeal(t, holderPub(a), keyPEM, sealAAD(a.Opts.ConsumerID, deploymentID, fp, ts), ts)
	raw, _ := json.Marshal(s)
	var sealed map[string]any
	_ = json.Unmarshal(raw, &sealed)
	return channel.Message{"deploymentId": deploymentID, "certPem": string(certPEM), "sealed": sealed, "fingerprint": fp}
}

// The shared vector — produced by CentralDispatch's sealForAgent (backend/tests/ee/fixtures/agent-seal-v1.json, the
// same bytes): the agent opens what the server seals (contract v1); another key, another context: refused.
func TestSharedVectorOpens(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("testdata", "seal-v1.json"))
	if err != nil {
		t.Fatal(err)
	}
	var v struct {
		RecipientKeyPem string                                              `json:"recipientKeyPem"`
		Context         struct{ AgentID, DeploymentID, Fingerprint string } `json:"context"`
		Sealed          Sealed                                              `json:"sealed"`
		Plaintext       string                                              `json:"plaintext"`
	}
	if err := json.Unmarshal(raw, &v); err != nil {
		t.Fatal(err)
	}
	block, _ := pem.Decode([]byte(v.RecipientKeyPem))
	k, err := x509.ParsePKCS8PrivateKey(block.Bytes)
	if err != nil {
		t.Fatal(err)
	}
	aad := sealAAD(v.Context.AgentID, v.Context.DeploymentID, v.Context.Fingerprint, v.Sealed.Ts)
	plain, err := openSealed(&v.Sealed, []crypto.PrivateKey{k}, aad)
	if err != nil || string(plain) != v.Plaintext {
		t.Fatalf("the server's seal must open here: %v", err)
	}
	other, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if _, err := openSealed(&v.Sealed, []crypto.PrivateKey{other}, aad); err == nil {
		t.Fatal("another key must not open it")
	}
	if _, err := openSealed(&v.Sealed, []crypto.PrivateKey{k}, sealAAD(v.Context.AgentID, "another-deployment", v.Context.Fingerprint, v.Sealed.Ts)); err == nil {
		t.Fatal("another context must not open it")
	}
	bad := v.Sealed
	bad.V = 2
	if _, err := openSealed(&bad, []crypto.PrivateKey{k}, aad); err == nil {
		t.Fatal("an unknown version is refused")
	}
}

// During a rotation overlap the push may be sealed to the PREVIOUS client key: still opens.
func TestPreviousKeyDuringRotation(t *testing.T) {
	h := testHolder()
	prev := h.Keys()[0].(*ecdsa.PrivateKey)
	next, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	h.Set(&tls.Certificate{PrivateKey: next})
	aad := sealAAD("a", "d", "f", 1)
	if plain, err := openSealed(testSeal(t, &prev.PublicKey, []byte("KEY"), aad, 1), h.Keys(), aad); err != nil || string(plain) != "KEY" {
		t.Fatalf("the previous key must open a seal addressed to it: %v", err)
	}
	if plain, err := openSealed(testSeal(t, &next.PublicKey, []byte("KEY"), aad, 1), h.Keys(), aad); err != nil || string(plain) != "KEY" {
		t.Fatalf("the current key opens: %v", err)
	}
}

// The push path: a key in clear is refused (no fallback), as are a fingerprint naming another certificate and a
// certificate older than the installed one; nothing is written then. A sealed, coherent push installs.
func TestPushRefusesClearMismatchAndOlder(t *testing.T) {
	root := t.TempDir()
	a := newAgent([]string{root}, reload.Options{})
	cd := &fakeCD{online: true}
	a.send = cd.send
	d := Deployment{ID: "d1", Custody: "CENTRAL", Names: []string{"app.example.test"}, CertPath: filepath.Join(root, "app.crt"), KeyPath: filepath.Join(root, "app.key")}
	a.cfg = &Config{Deployments: []Deployment{d}}
	c, k := ca.Pair([]string{"app.example.test"}, time.Now().Add(60*24*time.Hour))

	a.onCertificate(channel.Message{"deploymentId": "d1", "certPem": string(c), "keyPem": string(k), "fingerprint": fingerprint(t, c)}) // the old clear frame
	clearWithSeal := sealedPush(t, a, "d1", c, k)
	clearWithSeal["keyPem"] = string(k)
	a.onCertificate(clearWithSeal)
	mismatch := sealedPush(t, a, "d1", c, k)
	other, _ := ca.Pair([]string{"app.example.test"}, time.Now().Add(61*24*time.Hour))
	mismatch["certPem"] = string(other) // the fingerprint (and the seal's AAD) name the first certificate
	a.onCertificate(mismatch)
	if _, err := os.Stat(d.CertPath); !os.IsNotExist(err) {
		t.Fatal("nothing may be installed from a clear key or a mismatching frame")
	}
	if got := cd.types(); len(got) != 3 || got[0] != "status:ko" || got[2] != "status:ko" {
		t.Fatalf("each refusal is reported: %v", got)
	}

	a.onCertificate(sealedPush(t, a, "d1", c, k)) // sealed and coherent: installed
	if _, err := os.Stat(d.CertPath); err != nil {
		t.Fatal("a sealed push installs", err)
	}
	older, olderKey := ca.Pair([]string{"app.example.test"}, time.Now().Add(10*24*time.Hour))
	a.onCertificate(sealedPush(t, a, "d1", older, olderKey))
	installed, _ := os.ReadFile(d.CertPath)
	if string(installed) != string(c) {
		t.Fatal("a certificate older than the installed one is refused")
	}
	if got := cd.types(); !strings.HasSuffix(strings.Join(got, ","), "status:ok,status:ko") {
		t.Fatalf("installed, then the older one refused: %v", got)
	}
}
