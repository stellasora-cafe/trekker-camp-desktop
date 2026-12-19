// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: Apache-2.0

package webclient

import (
	"bytes"
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"

	"github.com/egoist/mygo"
)

// Run AppKit on the main thread only in the WebView test's child processes.
func TestMain(m *testing.M) {
	if os.Getenv("CAMP_MAC_TEST_PHASE") == "" {
		os.Exit(m.Run())
	}
	mygo.App.SetPath(mygo.PathUserData, os.Getenv("CAMP_MAC_TEST_PROFILE"))
	mygo.App.OnWindowAllClosed(func() {}) // keep AppKit running between probes
	status := make(chan int, 1)
	mygo.App.WhenReady(func() {
		go func() {
			status <- m.Run()
			mygo.App.Quit()
		}()
	})
	if err := mygo.App.Run(); err != nil {
		panic(err)
	}
	os.Exit(<-status)
}

// CAMP_MAC_E2E=1 go test ./internal/webclient -run TestMacWebView -count=1
// Requires a desktop and persistent WKWebsiteDataStore (macOS 14+).
func TestMacWebView(t *testing.T) {
	if os.Getenv("CAMP_MAC_E2E") != "1" {
		t.Skip("requires a macOS desktop session")
	}
	if phase := os.Getenv("CAMP_MAC_TEST_PHASE"); phase != "" {
		checkMacSession(t, phase)
		return
	}
	site := func() *httptest.Server {
		s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == credentialPath || r.URL.Path == startupSessionPath {
				t.Errorf("local-only request reached server: %s", r.URL.Path)
			}
			w.Header().Set("Content-Type", "text/html")
			fmt.Fprint(w, `<!doctype html><title>Local test</title>`)
		}))
		t.Cleanup(s.Close)
		return s
	}
	profile, origin := t.TempDir(), site().URL
	run := func(phase, dir, url string) {
		t.Helper()
		cmd := exec.CommandContext(t.Context(), os.Args[0], "-test.run=^TestMacWebView$", "-test.timeout=45s")
		cmd.Env = append(os.Environ(), "CAMP_MAC_TEST_PHASE="+phase, "CAMP_MAC_TEST_PROFILE="+dir, "CAMP_MAC_TEST_SITE="+url)
		if out, err := cmd.CombinedOutput(); err != nil {
			t.Fatalf("%s: %v\n%s", phase, err, out)
		}
	}
	run("write", profile, origin)
	run("guest", t.TempDir(), origin)
	run("guest", profile, site().URL)
	run("restore", profile, origin)
	run("guest", profile, origin)
}

func checkMacSession(t *testing.T, phase string) {
	origin, profile := os.Getenv("CAMP_MAC_TEST_SITE"), os.Getenv("CAMP_MAC_TEST_PROFILE")
	// A deterministic test key exercises transport and storage without touching
	// the user's Keychain. Each launch still gets a fresh bridge challenge.
	v, err := newCredentialCipher(origin, bytes.Repeat([]byte{1}, 32))
	if err != nil {
		t.Fatal(err)
	}
	v.logoutFile = filepath.Join(profile, webviewCredentialName(origin, profile)+".logout")
	c := client{origin: origin, credentials: v, session: mygo.NewSession(origin + profile)}
	ctx, cancel := context.WithTimeout(t.Context(), 30*time.Second)
	defer cancel()
	checkMacProbe(t, ctx, &c, phase == "restore")
	if phase == "guest" {
		return
	}
	options := c.pageOptions(true, false, func() bool { return true })
	w := mygo.NewWindow(mygo.WindowOptions{Hidden: true, Page: options})
	defer w.Destroy()
	p := w.Page()
	loaded := make(chan struct{}, 1)
	p.OnDidFinishLoad(func() {
		if p.URL() == origin+"/desktop-auth" {
			loaded <- struct{}{}
		}
	})
	if err := p.LoadURL(origin + "/desktop-auth"); err != nil {
		t.Fatal(err)
	}
	select {
	case <-loaded:
	case <-ctx.Done():
		t.Fatal("auth page did not load")
	}
	script := `const account='{"id":"test","token":"fixture"}';`
	if phase == "write" {
		script += `localStorage.setItem("account",account);localStorage.setItem("pizzax::test","测试");`
	}
	script += `const ok=localStorage.account.startsWith("camp-sealed-v1:") &&
		localStorage.getItem("account")===account && localStorage.getItem("pizzax::test")==="测试";`
	if phase == "restore" {
		script += `localStorage.removeItem("account");`
	}
	got, err := p.EvalContext(ctx, "(()=>{"+script+"return ok})()")
	if err != nil || got != true {
		t.Fatalf("credential roundtrip: %v, %v", got, err)
	}
	// Wait for a second WebView to observe the change before quitting the
	// process, just as the main window follows the login window.
	checkMacProbe(t, ctx, &c, phase == "write")
}

func checkMacProbe(t *testing.T, ctx context.Context, c *client, authenticated bool) {
	t.Helper()
	options := c.mainWindowOptions(&frontendWindow{})
	options.Page.PreloadScript = c.credentials.preload("darwin")
	w := mygo.NewWindow(options)
	defer w.Destroy()
	p := w.Page()
	result := make(chan string, 1)
	target := c.origin + startupSessionPath
	p.OnWillNavigate(func(e *mygo.NavigateEvent) {
		e.PreventDefault()
		if p.URL() == target {
			result <- e.URL
		}
	})
	p.LoadHTML(macStartupDocument, target)
	want := "0"
	if authenticated {
		want = "1"
	}
	select {
	case got := <-result:
		if got != "camp-desktop://startup-session?authenticated="+want {
			t.Fatalf("unexpected startup result: %s", got)
		}
	case <-ctx.Done():
		t.Fatalf("no startup result at %q", p.URL())
	}
}
