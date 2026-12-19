// SPDX-FileCopyrightText: stellasora-cafe contributors
// SPDX-License-Identifier: Apache-2.0

package webclient

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strings"

	"github.com/egoist/mygo"
)

const credentialPath = "/__camp-desktop/credentials"
const credentialPrefix = "camp-sealed-v1:"
const credentialPrompt = "camp-credentials-v1:"
const maxCredentialRequest = 4 << 20

type credentialCipher struct {
	aead              cipher.AEAD
	origin, challenge string
	logoutFile        string
}

func webviewCredentialName(origin, profile string) string {
	identity := sha256.Sum256([]byte(origin + "\x00" + profile))
	return "webview-" + hex.EncodeToString(identity[:])
}

var webviewCredentials = mygo.Secrets.Service("cafe.stellasora.camp.credentials")

func openCredentialCipher(origin, profile string) (*credentialCipher, error) {
	name := webviewCredentialName(origin, profile)
	store := webviewCredentials
	key, err := store.Get(name)
	if errors.Is(err, mygo.ErrSecretNotFound) {
		key = make([]byte, 32)
		if _, err = rand.Read(key); err != nil {
			return nil, err
		}
		if err = store.Set(name, key); err != nil {
			return nil, err
		}
	} else if err != nil {
		return nil, err
	}
	v, err := newCredentialCipher(origin, key)
	if err == nil && runtime.GOOS == "darwin" {
		v.logoutFile = filepath.Join(profile, name+".logout")
	}
	return v, err
}

func newCredentialCipher(origin string, key []byte) (*credentialCipher, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	challenge := make([]byte, 32)
	if _, err := rand.Read(challenge); err != nil {
		return nil, err
	}
	return &credentialCipher{aead: aead, origin: origin, challenge: hex.EncodeToString(challenge)}, nil
}

func (v *credentialCipher) seal(value string) (string, error) {
	nonce := make([]byte, v.aead.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return "", err
	}
	data := v.aead.Seal(nonce, nonce, []byte(value), []byte(v.origin))
	return credentialPrefix + base64.StdEncoding.EncodeToString(data), nil
}

func (v *credentialCipher) open(value string) (string, error) {
	if !strings.HasPrefix(value, credentialPrefix) {
		return "", errors.New("invalid encrypted value")
	}
	data, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(value, credentialPrefix))
	if err != nil || len(data) < v.aead.NonceSize() {
		return "", errors.New("invalid encrypted value")
	}
	plain, err := v.aead.Open(nil, data[:v.aead.NonceSize()], data[v.aead.NonceSize():], []byte(v.origin))
	return string(plain), err
}

func (v *credentialCipher) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.Method != http.MethodPost || r.Header.Get("X-Camp-Credential-Bridge") != v.challenge || (r.Header.Get("Origin") != "" && r.Header.Get("Origin") != v.origin) {
		http.Error(w, "forbidden", http.StatusForbidden)
		return
	}
	data, err := io.ReadAll(io.LimitReader(r.Body, maxCredentialRequest+1))
	if err != nil || len(data) > maxCredentialRequest {
		http.Error(w, "invalid input", 400)
		return
	}
	value, err := v.process(data)
	if err != nil {
		http.Error(w, "credential protection failed", 400)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(value)
}

// Consume even rejected bridge messages: a credential must never appear in a
// dialog. Ordinary prompts are still handled by WebKit's native delegate.
func (v *credentialCipher) prompt(origin string, mainFrame bool, message, data string) (string, bool) {
	if !strings.HasPrefix(message, credentialPrompt) {
		return "", false
	}
	if !mainFrame || !sameOrigin(v.origin, origin) || message != credentialPrompt+v.challenge || len(data) > maxCredentialRequest {
		return "", true
	}
	value, err := v.process([]byte(data))
	if err != nil {
		return "", true
	}
	reply, _ := json.Marshal(value)
	return string(reply), true
}

func (v *credentialCipher) process(data []byte) (string, error) {
	var request struct {
		Action string `json:"action"`
		Value  string `json:"value"`
	}
	if err := json.Unmarshal(data, &request); err != nil {
		return "", err
	}
	switch request.Action {
	case "seal":
		return v.seal(request.Value)
	case "open":
		return v.open(request.Value)
	case "logout", "revoked":
		if v.logoutFile != "" {
			return v.logout(request.Action, request.Value)
		}
	}
	return "", errors.New("invalid action")
}

// WebKit can lose a pending localStorage deletion on an immediate quit.
// Remember only a digest of the removed ciphertext, never an account or
// token. A subsequent login gets a fresh nonce, even for the same account.
func (v *credentialCipher) logout(action, sealed string) (string, error) {
	sum := sha256.Sum256([]byte(sealed))
	if action == "logout" {
		if err := os.WriteFile(v.logoutFile+".tmp", sum[:], 0600); err != nil {
			return "", err
		}
		return "", os.Rename(v.logoutFile+".tmp", v.logoutFile)
	}
	last, err := os.ReadFile(v.logoutFile)
	if errors.Is(err, os.ErrNotExist) {
		return "", nil
	}
	if err != nil || len(last) != len(sum) || string(last) == string(sum[:]) {
		return "revoked", nil
	}
	return "", nil
}

func (v *credentialCipher) preload(platform string) string {
	if v == nil {
		return ""
	}
	origin, _ := json.Marshal(v.origin)
	challenge, _ := json.Marshal(v.challenge)
	transport := `const XHR=window.XMLHttpRequest;
const request=(action,value)=>{
 const xhr=new XHR();xhr.open('POST','` + credentialPath + `',false);
 xhr.setRequestHeader('Content-Type','application/json');
 xhr.setRequestHeader('X-Camp-Credential-Bridge',` + string(challenge) + `);
 xhr.send(JSON.stringify({action,value}));
 if(xhr.status!==200)throw new Error('无法保护本地凭证，请重新打开客户端。');
 return JSON.parse(xhr.responseText);
};`
	logoutGuard := ""
	if platform == "darwin" {
		// Capture prompt at document start. A synchronous result is required by
		// Storage.getItem/setItem; never send this request over HTTP on WebKit.
		transport = `const prompt=window.prompt.bind(window);
const request=(action,value)=>{
 const reply=prompt('` + credentialPrompt + `'+` + string(challenge) + `,JSON.stringify({action,value}));
 if(!reply)throw new Error('无法保护本地凭证，请重新打开客户端。');
 return JSON.parse(reply);
};`
		if v.logoutFile != "" {
			logoutGuard = `
const remove=Storage.prototype.removeItem,clear=Storage.prototype.clear;
const revoke=()=>{
 const value=get.call(localStorage,'account');
 if(value!==null)request('logout',value);
};
Storage.prototype.removeItem=function(key){
 key=String(key);
 if(this===localStorage&&key==='account')revoke();
 return remove.call(this,key);
};
Storage.prototype.clear=function(){
 if(this===localStorage)revoke();
 return clear.call(this);
};
const stored=get.call(localStorage,'account');
if(stored!==null&&request('revoked',stored)==='revoked')remove.call(localStorage,'account');
`
		}
	}
	return `;(()=>{
if(location.origin!==` + string(origin) + `)return;
` + transport + `
const prefix='` + credentialPrefix + `';
const codec=Object.freeze({seal:value=>request('seal',value),open:value=>request('open',value),isSealed:value=>typeof value==='string'&&value.startsWith(prefix)});
Object.defineProperty(window,'__campCredentialStorage',{value:codec,configurable:false,writable:false});
const get=Storage.prototype.getItem,set=Storage.prototype.setItem;
const sensitive=key=>key==='account'||key.startsWith('pizzax::')||key.startsWith('idbfallback::pizzax::');
Storage.prototype.getItem=function(key){
 key=String(key);const value=get.call(this,key);
 if(this!==localStorage||!sensitive(key)||value===null)return value;
 if(codec.isSealed(value))return codec.open(value);
 set.call(this,key,codec.seal(value));return value;
};
Storage.prototype.setItem=function(key,value){
 key=String(key);value=String(value);
 return set.call(this,key,this===localStorage&&sensitive(key)?codec.seal(value):value);
};` + logoutGuard + `
// Migrate the current login before any page script observes it.
if(get.call(localStorage,'account')!==null)localStorage.getItem('account');
})();`
}
