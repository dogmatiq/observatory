import { dogmatiqTheme } from "@dogmatiq/design-system/theme/vite";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/**
 * The part of the dev server's proxy that {@link closeStreamsOfLostServer}
 * uses. Vite's own types for it need Node's, which this project doesn't have.
 */
interface Proxy {
	on(
		event: "proxyRes",
		listener: (
			proxyRes: { on(event: "close", listener: () => void): void },
			req: unknown,
			res: { writableEnded: boolean; destroy(): void },
		) => void,
	): void;
}

/**
 * The proxy leaves a stream of server-sent events open when the server behind
 * it goes away. Closing the stream tells the page, as a server without a proxy
 * would.
 */
function closeStreamsOfLostServer(proxy: unknown) {
	(proxy as Proxy).on("proxyRes", (proxyRes, _req, res) => {
		proxyRes.on("close", () => {
			if (!res.writableEnded) {
				res.destroy();
			}
		});
	});
}

/**
 * The beginning of every address that is the Observatory's own, such as those of
 * its API and of the page's files. Every other address is a name.
 */
const ownPrefix = "/-/";

/** A request to the dev server, as {@link pageAtEveryName} reads it. */
interface PageRequest {
	method?: string;
	url?: string;
	headers: { accept?: string };
}

/**
 * pageAtEveryName is a plugin of the dev server that serves the page for every
 * address that a browser asks for a page at and that is not one of the
 * Observatory's own, because the page shows each name that it is given. The
 * dev server serves the page itself only within {@link ownPrefix}, which is
 * where the page's files are, so the plugin asks it for the page there.
 */
function pageAtEveryName() {
	return {
		name: "page-at-every-name",
		configureServer(server: {
			middlewares: {
				use(
					handler: (req: PageRequest, res: unknown, next: () => void) => void,
				): void;
			};
		}) {
			server.middlewares.use((req, _res, next) => {
				const path = req.url ?? "/";
				if (
					(req.method === "GET" || req.method === "HEAD") &&
					req.headers.accept?.includes("text/html") &&
					!path.startsWith(ownPrefix)
				) {
					req.url = ownPrefix;
				}
				next();
			});
		},
	};
}

export default defineConfig({
	root: "web",

	// The page's files are served within the Observatory's own addresses, so that
	// none of them is mistaken for a name.
	base: ownPrefix,

	plugins: [react(), tailwindcss(), dogmatiqTheme(), pageAtEveryName()],
	server: {
		// The Observatory's Go server answers the page's requests for data. In
		// development the page is served by Vite instead, so it forwards them.
		proxy: {
			"/-/api": {
				target: "http://localhost:8080",
				configure: (proxy) => closeStreamsOfLostServer(proxy),
			},
		},
	},
	build: {
		// The makefiles expect the build in this directory. It is relative to
		// the root, which is the "web" directory.
		outDir: "../artifacts/vite/dist",
		emptyOutDir: true,
	},
});
