// Package page serves the Observatory's page: the user interface that a
// browser loads, which is built from the "web" directory.
package page

import (
	"embed"
	"io/fs"
	"net/http"
	"path"
	"strings"
)

// built holds the page as it was built into the binary. The makefile copies
// the build into the dist directory before it builds a binary. A binary built
// without it has no page, only the empty placeholder that keeps the directory
// in the repository.
//
//go:embed all:dist
var built embed.FS

// Built returns the page that was built into the binary.
func Built() fs.FS {
	files, err := fs.Sub(built, "dist")
	if err != nil {
		panic(err)
	}
	return files
}

// Handler returns the handler that serves the page whose built files are in
// files.
//
// The page's own files are within the Observatory's own addresses, which begin
// with "/-/", such as "/-/assets/index.js". Every other address that a browser
// asks for is given the page itself, index.html, because the page shows each
// address that it is given, including the names of sites and applications and
// an address that has nothing at it. Files whose names begin with "." are not
// served.
//
// It responds with the status 503 if files has no index.html, which is so in a
// binary that was built without the page.
func Handler(files fs.FS) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		if req.Method != http.MethodGet && req.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			http.Error(w, "the page can only be read", http.StatusMethodNotAllowed)
			return
		}

		if name, ok := strings.CutPrefix(path.Clean(req.URL.Path), "/-/"); ok && isFile(files, name) {
			// The build names each of its assets after a hash of its content, so a
			// browser can keep one for as long as it likes.
			if strings.HasPrefix(name, "assets/") {
				w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
			}
			http.ServeFileFS(w, req, files, name)
			return
		}

		if !isFile(files, "index.html") {
			http.Error(w, "this binary was built without the page", http.StatusServiceUnavailable)
			return
		}

		// The page itself is read again on each visit, so that a browser loads
		// the assets of the version that is running.
		w.Header().Set("Cache-Control", "no-cache")
		index, err := fs.ReadFile(files, "index.html")
		if err != nil {
			http.Error(w, "the page can't be read", http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Write(index)
	})
}

// isFile returns true if name is a file in files, and not a directory, and none
// of the parts of its path begins with ".".
func isFile(files fs.FS, name string) bool {
	for part := range strings.SplitSeq(name, "/") {
		if strings.HasPrefix(part, ".") {
			return false
		}
	}
	info, err := fs.Stat(files, name)
	return err == nil && !info.IsDir()
}
