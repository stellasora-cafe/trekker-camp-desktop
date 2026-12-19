// SPDX-FileCopyrightText: stellasora-cafe contributors
// SPDX-License-Identifier: Apache-2.0

package webclient

import (
	"bytes"
	"encoding/json"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestCredentialCipherAuthenticationAndOriginIsolation(t *testing.T) {
	v, err := newCredentialCipher("https://camp.test", bytes.Repeat([]byte{1}, 32))
	if err != nil {
		t.Fatal(err)
	}
	value := `{"token":"test-account-secret"}`
	sealed, err := v.seal(value)
	if err != nil || bytes.Contains([]byte(sealed), []byte("test-account-secret")) {
		t.Fatal("plaintext credential persisted")
	}
	if got, err := v.open(sealed); err != nil || got != value {
		t.Fatalf("roundtrip %v", err)
	}
	other, _ := newCredentialCipher("https://other.test", bytes.Repeat([]byte{1}, 32))
	if _, err := other.open(sealed); err == nil {
		t.Fatal("credential accepted by another origin")
	}
	for _, challenge := range []string{"", v.challenge} {
		body, _ := json.Marshal(map[string]string{"action": "seal", "value": value})
		r := httptest.NewRequest("POST", v.origin+credentialPath, bytes.NewReader(body))
		r.Header.Set("X-Camp-Credential-Bridge", challenge)
		w := httptest.NewRecorder()
		v.ServeHTTP(w, r)
		want := 200
		if challenge == "" {
			want = 403
		}
		if w.Code != want {
			t.Fatalf("status %d want %d", w.Code, want)
		}
	}
}

func TestCredentialPrompt(t *testing.T) {
	v, _ := newCredentialCipher("https://camp.test", bytes.Repeat([]byte{2}, 32))
	message := credentialPrompt + v.challenge
	request := `{"action":"seal","value":"本地测试"}`
	if _, handled := v.prompt(v.origin, true, "ordinary prompt", ""); handled {
		t.Fatal("ordinary prompt intercepted")
	}
	for _, tc := range []struct {
		origin        string
		main          bool
		message, body string
	}{
		{"https://other.test", true, message, request},
		{v.origin + ":444", true, message, request},
		{v.origin, false, message, request},
		{v.origin, true, credentialPrompt + "wrong", request},
		{v.origin, true, message, request + strings.Repeat(" ", maxCredentialRequest)},
		{v.origin, true, message, `{"action":"open","value":"invalid"}`},
		{v.origin, true, message, `{"action":"invalid"}`},
	} {
		if result, handled := v.prompt(tc.origin, tc.main, tc.message, tc.body); !handled || result != "" {
			t.Fatal("invalid credential request was accepted or displayed")
		}
	}
	reply, handled := v.prompt(v.origin, true, message, request)
	var sealed string
	if !handled || json.Unmarshal([]byte(reply), &sealed) != nil || !strings.HasPrefix(sealed, credentialPrefix) {
		t.Fatal("missing sealed response")
	}
	if value, err := v.open(sealed); err != nil || value != "本地测试" {
		t.Fatal("invalid sealed response")
	}
}

func TestLogoutOnlyRevokesRemovedCiphertext(t *testing.T) {
	v, _ := newCredentialCipher("https://camp.test", bytes.Repeat([]byte{2}, 32))
	v.logoutFile = filepath.Join(t.TempDir(), "account.logout")
	first, _ := v.seal("fixture")
	next, _ := v.seal("fixture")
	if _, err := v.logout("logout", first); err != nil {
		t.Fatal(err)
	}
	if saved, err := os.ReadFile(v.logoutFile); err != nil || len(saved) != 32 {
		t.Fatal("expected only a digest on disk")
	}
	for value, want := range map[string]string{first: "revoked", next: ""} {
		if result, err := v.logout("revoked", value); err != nil || result != want {
			t.Fatal("logout was lost or prevented signing in again")
		}
	}
}

func TestCredentialPreloadProtectsStorageAndMigratesLegacy(t *testing.T) {
	v, _ := newCredentialCipher("https://camp.test", bytes.Repeat([]byte{2}, 32))
	preloads, _ := json.Marshal(map[string]string{"windows": v.preload("windows"), "darwin": v.preload("darwin")})
	script := `const vm=require('node:vm'),assert=require('node:assert/strict');
for(const [platform,preload] of Object.entries(` + string(preloads) + `)){
class Storage { constructor(){this.values=new Map()}getItem(k){return this.values.get(k)??null}setItem(k,v){this.values.set(k,String(v))}removeItem(k){this.values.delete(k)}clear(){this.values.clear()} }
const storage=new Storage();storage.setItem('account','{"token":"old-token"}');
let fail=false;
function reply(body){const r=JSON.parse(body);return JSON.stringify(r.action==='seal'?'camp-sealed-v1:'+Buffer.from(r.value).toString('base64'):Buffer.from(r.value.slice(15),'base64').toString())}
class XHR {open(method,url,async){assert.equal(platform,'windows');assert.equal(async,false)}setRequestHeader(){}send(body){this.status=fail?400:200;this.responseText=reply(body)}}
function prompt(message,body){assert.equal(platform,'darwin');assert.equal(message,'` + credentialPrompt + v.challenge + `');return fail?'':reply(body)}
const context=vm.createContext({Storage,localStorage:storage,location:{origin:'https://camp.test'},XMLHttpRequest:XHR,prompt});context.window=context;
vm.runInContext(preload,context);
assert.ok(storage.values.get('account').startsWith('camp-sealed-v1:'));
assert.equal(storage.getItem('account'),'{"token":"old-token"}');
storage.setItem('account','{"token":"new-token"}');assert.equal(storage.getItem('account'),'{"token":"new-token"}');
assert.ok(!storage.values.get('account').includes('new-token'));
storage.setItem('theme','light');assert.equal(storage.values.get('theme'),'light');
storage.removeItem('account');assert.equal(storage.getItem('account'),null);
fail=true;
assert.throws(()=>storage.setItem('account','no-fallback'),/无法保护/);
assert.equal(storage.getItem('account'),null);
}
`
	if out, err := exec.Command("node", "-e", script).CombinedOutput(); err != nil {
		t.Fatalf("%v\n%s", err, out)
	}
}
