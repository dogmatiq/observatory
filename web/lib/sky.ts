import type { SkySite } from "../fixtures/sky.ts";
import type { HandlerKind } from "../model.ts";

/**
 * SkyStar is one handler, as the universe view's skies draw it: what it is,
 * where it belongs, and how busy and how well it is. A sky decides where to
 * put it.
 */
export interface SkyStar {
	/** The keys of its site, its application and its name, which are unique together. */
	id: string;
	site: string;
	app: string;
	kind: HandlerKind;

	/**
	 * How busy the handler is: the base-ten logarithm of one more than the
	 * messages that it handles per minute, which is the same scale for every
	 * installation, from 0 for an idle handler to about 3.5 for the busiest.
	 */
	activity: number;

	/** "failing" while it has failing messages, and "out" while its application has no signal. */
	state: "ok" | "failing" | "out";

	/** The share of its application's nodes that report its figures, if only some do. */
	coverage?: number;
}

/** keyOf returns the key of a site, or of the applications at no site. */
export function keyOf(site: SkySite): string {
	return site.site?.key ?? "no site";
}

/** starsOf returns a star for each handler of each application at each site. */
export function starsOf(sites: SkySite[]): SkyStar[] {
	return sites.flatMap((site) =>
		site.applications.flatMap((app) =>
			app.handlers.map(
				(h): SkyStar => ({
					id: `${keyOf(site)}/${app.key}/${h.name}`,
					site: keyOf(site),
					app: app.key,
					kind: h.kind,
					activity: Math.log10(1 + h.perMinute),
					state: app.nodes === 0 ? "out" : h.failing > 0 ? "failing" : "ok",
					coverage: app.coverage,
				}),
			),
		),
	);
}

/**
 * hash returns a number from 0 to 1 that is the same each time for the same
 * text and salt, and looks random from one to another.
 */
export function hash(text: string, salt: string): number {
	let h = 2166136261;
	for (const c of `${salt}:${text}`) {
		h = Math.imul(h ^ c.charCodeAt(0), 16777619);
	}
	h = Math.imul(h ^ (h >>> 15), 2246822507);
	h = Math.imul(h ^ (h >>> 13), 3266489909);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * approach returns `from` moved part of the way to `to`, by how much time has
 * passed, so that a value that is eased each frame reaches its target in about
 * a second and a half, whatever the frame rate.
 */
export function approach(from: number, to: number, ms: number): number {
	return to + (from - to) * Math.exp(-ms / 400);
}
