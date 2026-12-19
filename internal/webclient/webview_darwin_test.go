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
	"github.com/egoist/mygo/ui"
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
		if phase == "windows" {
			checkMacToolWindow(t)
			return
		}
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
		cmd := exec.CommandContext(t.Context(), os.Args[0], "-test.run=^TestMacWebView$", "-test.timeout=45s", "-test.v")
		cmd.Env = append(os.Environ(), "CAMP_MAC_TEST_PHASE="+phase, "CAMP_MAC_TEST_PROFILE="+dir, "CAMP_MAC_TEST_SITE="+url)
		if out, err := cmd.CombinedOutput(); err != nil {
			t.Fatalf("%s: %v\n%s", phase, err, out)
		} else if phase == "windows" {
			t.Logf("%s", out)
		}
	}
	run("write", profile, origin)
	run("guest", t.TempDir(), origin)
	run("guest", profile, site().URL)
	run("restore", profile, origin)
	run("guest", profile, origin)
	run("windows", t.TempDir(), origin)
}

func TestMacWelcomeCancel(t *testing.T) {
	panel := newGuestPanel(t.Context(), "http://localhost:3000", t.TempDir(), guestCallbacks{})
	defer panel.Close()
	ctx, cancel := context.WithCancel(panel.ctx)
	panel.loadingPath, panel.cancelLoad = "/desktop-auth?mode=signin", cancel
	tester := ui.NewTester(panel.View, 420, 460)
	if err := tester.Click("取消"); err != nil || ctx.Err() == nil {
		t.Fatalf("cancel pending login: %v", err)
	}
}

func checkMacToolWindow(t *testing.T) {
	ctx, cancel := context.WithTimeout(t.Context(), 30*time.Second)
	defer cancel()
	release := make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		select {
		case <-release:
			fmt.Fprint(w, `<!doctype html><html data-camp-connection="online"><body><div id="misskey_app"></div></body></html>`)
		case <-r.Context().Done():
		}
	}))
	defer server.Close()
	c := client{ctx: ctx, origin: server.URL, session: mygo.NewEphemeralSession(), guest: true,
		tools: make(map[*mygo.Window]struct{}), toolReady: make(map[*mygo.Window]chan error)}
	c.frontendLoops.Do(func() {}) // no background downloads in this test
	start := time.Now()
	w, ready := c.openToolPage(server.URL + "/desktop-auth?mode=signin")
	defer w.Destroy()
	loaded, shown := make(chan struct{}, 1), make(chan struct{}, 1)
	w.Page().OnDidFinishLoad(func() { loaded <- struct{}{} })
	w.OnShow(func() { shown <- struct{}{} })
	visible := w.IsVisible()
	close(release)
	if visible {
		t.Fatal("tool shown before response")
	}
	select {
	case <-loaded:
	case <-ctx.Done():
		t.Fatal("hidden page failed to load")
	}
	if w.IsVisible() {
		t.Fatal("tool shown before application mounted")
	}
	t.Log("document loaded after", time.Since(start))
	if _, err := w.Page().EvalContext(ctx, `document.getElementById("misskey_app").innerHTML="<p>Ready</p>"`); err != nil {
		t.Fatal(err)
	}
	select {
	case err := <-ready:
		if err != nil {
			t.Fatal(err)
		}
	case <-ctx.Done():
		t.Fatal("no ready signal from hidden page")
	}
	select {
	case <-shown:
		t.Log("ready window shown after", time.Since(start))
	case <-ctx.Done():
		t.Fatal("ready tool remained hidden")
	}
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
