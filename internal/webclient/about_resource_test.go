// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: Apache-2.0

package webclient

import (
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/egoist/mygo"
)

func TestAboutPageOptions(t *testing.T) {
	root := t.TempDir()
	origin, page, err := aboutPageOptions("windows", root, "1.2.3")
	if err != nil || origin != aboutOrigin || !page.Untrusted || page.ResourceHandler == nil ||
		page.ResourceFilter == nil || !page.ResourceFilter(origin+"/about.css") || page.ResourceFilter("https://example.com/") ||
		!strings.Contains(page.PreloadScript, origin) {
		t.Fatalf("unexpected Windows about page: %q (err=%v)", origin, err)
	}

	t.Cleanup(func() { mygo.Protocol.Unhandle(aboutScheme) })
	origin, page, err = aboutPageOptions("darwin", root, "1.2.3")
	if err != nil || origin != "camp-about://localhost" || !mygo.Protocol.IsHandled(aboutScheme) ||
		!page.Untrusted || page.ResourceFilter != nil || page.ResourceHandler != nil {
		t.Fatalf("unexpected macOS about page: %q (err=%v)", origin, err)
	}
}

func TestAboutLocalResources(t *testing.T) {
	root := t.TempDir()
	for file, content := range map[string]string{
		"about/camp-icon.png":                       "local-icon",
		"camp/fonts/misans-v1/MiSans-Regular.woff2": "local-font",
	} {
		name := filepath.Join(root, file)
		if err := os.MkdirAll(filepath.Dir(name), 0700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(name, []byte(content), 0600); err != nil {
			t.Fatal(err)
		}
	}
	handler := aboutLocalHandler(root, "1.2.3<script>")
	request := func(method, raw string) *httptest.ResponseRecorder {
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, httptest.NewRequest(method, raw, nil))
		return response
	}
	for _, test := range []struct {
		path, mime, content string
	}{
		{"/", "text/html", "1.2.3&lt;script&gt;"},
		{"/about.css", "text/css", "font-weight:400"},
		{"/about.js", "text/javascript", "window-control"},
		{"/images/camp-icon.png", "image/png", "local-icon"},
		{"/fonts/regular.woff2", "font/woff2", "local-font"},
	} {
		response := request("GET", aboutLocalOrigin+test.path)
		if response.Code != 200 || !strings.HasPrefix(response.Header().Get("Content-Type"), test.mime) ||
			!strings.Contains(response.Body.String(), test.content) || strings.Contains(response.Body.String(), ".invalid") {
			t.Errorf("%s: expected %s containing %q (HTTP %d)", test.path, test.mime, test.content, response.Code)
		}
	}
	doc := request("GET", aboutLocalOrigin+"/")
	for _, link := range []string{"camp-desktop://font-license", "camp-desktop://about-misskey", "https://github.com/stellasora-cafe/trekker-camp"} {
		if !strings.Contains(doc.Body.String(), `href="`+link+`"`) {
			t.Errorf("missing link: %s", link)
		}
	}
	if !strings.Contains(doc.Header().Get("Content-Security-Policy"), "connect-src 'none'") {
		t.Fatal("network access not disabled")
	}
	if head := request("HEAD", aboutLocalOrigin+"/about.css"); head.Code != 200 || head.Body.Len() != 0 {
		t.Fatal("unexpected HEAD response")
	}
	if request("POST", aboutLocalOrigin+"/").Code != 404 {
		t.Fatal("accepted POST")
	}
	for _, raw := range []string{aboutOrigin + "/", "camp-about://other/", "camp-about://user@localhost/",
		"camp-about://localhost:123/", aboutLocalOrigin + "/images/../release.json", aboutLocalOrigin + "/api/i"} {
		if request("GET", raw).Code != 404 {
			t.Errorf("accepted %s", raw)
		}
	}
}

func TestAboutOfflineDocumentAndResources(t *testing.T) {
	root := t.TempDir()
	if err := os.MkdirAll(filepath.Join(root, "about"), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "about", "organization.png"), []byte("local-avatar"), 0600); err != nil {
		t.Fatal(err)
	}
	handler := aboutHandler(root, "1.2.3<script>")
	for _, test := range []struct {
		path    string
		status  int
		content string
	}{
		{"/", 200, "1.2.3&lt;script&gt;"},
		{"/about.css", 200, "font-weight:400"},
		{"/about.js", 200, "window-control"},
		{"/images/organization.png", 200, "local-avatar"},
		{"/images/camp-icon.png", 404, ""},
		{"/images/../release.json", 404, ""},
		{"/api/i", 404, ""},
	} {
		t.Run(test.path, func(t *testing.T) {
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, httptest.NewRequest("GET", aboutOrigin+test.path, nil))
			if response.Code != test.status {
				t.Fatalf("status %d", response.Code)
			}
			if !strings.Contains(response.Body.String(), test.content) {
				t.Fatalf("missing expected content %q", test.content)
			}
			if !strings.Contains(response.Header().Get("Content-Security-Policy"), "connect-src 'none'") {
				t.Fatal("network access not disabled")
			}
		})
	}
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequest("GET", "https://example.com/", nil))
	if response.Code != 404 {
		t.Fatal("foreign origin accepted")
	}
}

func TestAboutCaptionUsesSharedNativeAssets(t *testing.T) {
	response := httptest.NewRecorder()
	aboutHandler(t.TempDir(), "1.0.0").ServeHTTP(response, httptest.NewRequest("GET", aboutOrigin+"/", nil))
	for _, name := range []string{"minimize", "maximize", "restore", "close"} {
		if !strings.Contains(response.Body.String(), string(captionAsset(name))) {
			t.Fatalf("caption %s does not use shared SVG", name)
		}
	}
	script, err := aboutFiles.ReadFile("about/about.js")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(script), "camp-window-state-change") {
		t.Fatal("caption not observing maximize/restore state")
	}
}
