package page_test

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"testing/fstest"

	. "github.com/dogmatiq/observatory/internal/page"
)

func TestHandler(t *testing.T) {
	files := fstest.MapFS{
		"index.html":      {Data: []byte("<html>the page</html>")},
		"assets/index.js": {Data: []byte("console.log('the script')")},
		"favicon.svg":     {Data: []byte("<svg/>")},
		".gitkeep":        {},
	}

	get := func(files fstest.MapFS, method, path string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		Handler(files).ServeHTTP(w, httptest.NewRequest(method, path, nil))
		return w
	}

	t.Run("it gives the page itself at every address that isn't one of its files", func(t *testing.T) {
		for _, path := range []string{
			"/",
			"/eu-west/statements",
			"/-/cluster/5f1e2a7c-8d3b-4c6e-9a0f-2b7d4e1c3a58",
			"/-/survey",
			"/-/assets/missing.js",
		} {
			w := get(files, http.MethodGet, path)
			if w.Code != http.StatusOK || w.Body.String() != "<html>the page</html>" {
				t.Fatalf("%s: got %d %q, want the page", path, w.Code, w.Body.String())
			}
			if got := w.Header().Get("Cache-Control"); got != "no-cache" {
				t.Fatalf("%s: got Cache-Control %q, want no-cache", path, got)
			}
		}
	})

	t.Run("it gives the page's files within the Observatory's own addresses", func(t *testing.T) {
		w := get(files, http.MethodGet, "/-/favicon.svg")
		if w.Code != http.StatusOK || w.Body.String() != "<svg/>" {
			t.Fatalf("got %d %q, want the icon", w.Code, w.Body.String())
		}
	})

	t.Run("it lets a browser keep an asset for as long as it likes", func(t *testing.T) {
		w := get(files, http.MethodGet, "/-/assets/index.js")
		if w.Code != http.StatusOK || w.Body.String() != "console.log('the script')" {
			t.Fatalf("got %d %q, want the script", w.Code, w.Body.String())
		}
		if got := w.Header().Get("Cache-Control"); got != "public, max-age=31536000, immutable" {
			t.Fatalf("got Cache-Control %q", got)
		}
	})

	t.Run("it doesn't give a file whose name begins with a dot", func(t *testing.T) {
		w := get(files, http.MethodGet, "/-/.gitkeep")
		if w.Body.String() != "<html>the page</html>" {
			t.Fatalf("got %q, want the page", w.Body.String())
		}
	})

	t.Run("it gives only the page's files outside the Observatory's own addresses as the page", func(t *testing.T) {
		w := get(files, http.MethodGet, "/favicon.svg")
		if w.Body.String() != "<html>the page</html>" {
			t.Fatalf("got %q, want the page", w.Body.String())
		}
	})

	t.Run("it refuses a request that isn't to read", func(t *testing.T) {
		w := get(files, http.MethodPost, "/")
		if w.Code != http.StatusMethodNotAllowed {
			t.Fatalf("got status %d, want %d", w.Code, http.StatusMethodNotAllowed)
		}
	})

	t.Run("it says so when the binary was built without the page", func(t *testing.T) {
		w := get(fstest.MapFS{".gitkeep": {}}, http.MethodGet, "/")
		if w.Code != http.StatusServiceUnavailable {
			t.Fatalf("got status %d, want %d", w.Code, http.StatusServiceUnavailable)
		}
	})
}
