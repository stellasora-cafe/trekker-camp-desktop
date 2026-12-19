// SPDX-FileCopyrightText: stellasora-cafe contributors
// SPDX-License-Identifier: Apache-2.0

package webclient

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/egoist/mygo"
)

func TestApplicationDirectories(t *testing.T) {
	profile := t.TempDir()
	app := filepath.Join(profile, "application")
	bundle := filepath.Join(t.TempDir(), "Camp.app", "Contents", "Resources")
	mygo.App.SetPath(mygo.PathResources, bundle)
	t.Cleanup(func() { mygo.App.SetPath(mygo.PathResources, "") })
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	install := filepath.Dir(exe)
	for _, test := range []struct {
		platform         string
		development      bool
		cache, resources string
	}{
		{"darwin", false, app, filepath.Join(bundle, "resources")},
		{"windows", false, install, filepath.Join(install, "resources")},
		{"darwin", true, app, filepath.Join(app, "resources")},
		{"windows", true, app, filepath.Join(app, "resources")},
	} {
		cache, resources, err := applicationDirectories(profile, test.platform, test.development)
		if err != nil || cache != test.cache || resources != test.resources {
			t.Errorf("%s dev=%t: cache=%q resources=%q err=%v; want %q and %q", test.platform, test.development, cache, resources, err, test.cache, test.resources)
		}
	}
}

func TestMigrateApplicationCachePreservesProfileAndInstalledFiles(t *testing.T) {
	profile, root := t.TempDir(), t.TempDir()
	for name, data := range map[string]string{"resources/index.json": "old", "frontend/test.zip": "frontend", "credentials": "private"} {
		p := filepath.Join(profile, name)
		if err := os.MkdirAll(filepath.Dir(p), 0700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(data), 0600); err != nil {
			t.Fatal(err)
		}
	}
	dest := siteResourceDirectory(root, "https://camp.test")
	if err := os.MkdirAll(dest, 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dest, "index.json"), []byte("new"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := migrateApplicationCache(profile, root, "https://camp.test"); err != nil {
		t.Fatal(err)
	}
	for name, want := range map[string]string{filepath.Join(dest, "index.json"): "new", filepath.Join(profile, "credentials"): "private", filepath.Join(profile, "frontend", "test.zip"): "frontend"} {
		data, err := os.ReadFile(name)
		if err != nil || string(data) != want {
			t.Fatalf("%s: %q %v", name, data, err)
		}
	}
	if _, err := os.Stat(filepath.Join(root, "credentials")); !os.IsNotExist(err) {
		t.Fatal("credentials moved into installation")
	}
	if dest == siteResourceDirectory(root, "https://other.test") {
		t.Fatal("origins share assets")
	}
}
