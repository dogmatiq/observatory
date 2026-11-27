# The frontend's sources live in the "web" directory, rather than in "src".
JS_SOURCE_FILES += $(shell PATH="$(PATH)" git-find web)

# The binaries serve the page that Vite builds, which is embedded into them from
# internal/page/dist. The directory is kept in the repository by an empty
# placeholder, so that the Go code builds without the page, such as for the
# tests. The makefiles read this before the rules below are defined.
GO_EMBEDDED_FILES += internal/page/dist/index.html

# ENVIRONMENT.md describes the environment variables of the observatory command,
# which is the one that a release runs.
GO_FERRITE_BINARY = observatory

-include .makefiles/Makefile
-include .makefiles/pkg/go/v1/Makefile
-include .makefiles/pkg/go/v1/with-ferrite.mk
-include .makefiles/pkg/js/v1/Makefile
-include .makefiles/pkg/js/v1/with-pnpm.mk
-include .makefiles/pkg/js/v1/with-tsc.mk
-include .makefiles/pkg/vscode/v1/Makefile
-include .makefiles/pkg/changelog/v2/Makefile
-include .makefiles/pkg/apm/v1/Makefile

# The Go makefile defines "release" with a single colon, so the Vite makefile's
# "release::" can't be included. Build the frontend in "precommit" and "ci"
# instead.
.PHONY: precommit ci
precommit:: vite-build
ci:: vite-build

internal/page/dist/index.html: artifacts/vite/dist/index.html
	find internal/page/dist -mindepth 1 ! -name .gitkeep -delete
	cp -R artifacts/vite/dist/. internal/page/dist/

.makefiles/%:
	@curl -sfL https://makefiles.dev/v1 | bash /dev/stdin "$@"
