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

/** Box is a part of the sky, in the units that the sky is laid out in. */
export interface Box {
	x: number;
	y: number;
	w: number;
	h: number;
}

/**
 * galaxies returns where each star is: each site's galaxy is a tilted disc
 * near the middle of the sky, pushed apart from the others by its size; each
 * application's cluster is at a place in it that comes from the application's
 * key; and each handler is a little way from the middle of its cluster.
 */
export function galaxies(
	sites: SkySite[],
): Map<string, { x: number; y: number }> {
	const radius = (s: SkySite) => 30 + 15 * Math.sqrt(s.applications.length);
	const centers = sites.map((s) => ({
		x: (hash(keyOf(s), "x") - 0.5) * 80,
		y: (hash(keyOf(s), "y") - 0.5) * 50,
	}));
	for (let round = 0; round < 120; round++) {
		for (let i = 0; i < centers.length; i++) {
			for (let j = i + 1; j < centers.length; j++) {
				const a = centers[i] as { x: number; y: number };
				const b = centers[j] as { x: number; y: number };
				const dx = b.x - a.x;
				const dy = b.y - a.y;
				const d = Math.max(Math.hypot(dx, dy), 1);
				const gap =
					radius(sites[i] as SkySite) + radius(sites[j] as SkySite) + 30;
				if (d < gap) {
					const push = (gap - d) / 2 / d;
					a.x -= dx * push;
					a.y -= dy * push;
					b.x += dx * push;
					b.y += dy * push;
				}
			}
		}
	}

	const out = new Map<string, { x: number; y: number }>();
	sites.forEach((site, i) => {
		const key = keyOf(site);
		const c = centers[i] as { x: number; y: number };
		const tilt = hash(key, "tilt") * Math.PI;
		const flat = 0.45 + 0.25 * hash(key, "flat");
		for (const app of site.applications) {
			const a = hash(app.key, "angle") * Math.PI * 2;
			const d = radius(site) * hash(app.key, "distance") ** 0.75;
			const x0 = Math.cos(a) * d;
			const y0 = Math.sin(a) * d * flat;
			const ax = c.x + x0 * Math.cos(tilt) - y0 * Math.sin(tilt);
			const ay = c.y + x0 * Math.sin(tilt) + y0 * Math.cos(tilt);
			for (const h of app.handlers) {
				const id = `${key}/${app.key}/${h.name}`;
				const ha = hash(`${app.key}/${h.name}`, "angle") * Math.PI * 2;
				const hd = 16 * Math.sqrt(hash(`${app.key}/${h.name}`, "distance"));
				out.set(id, { x: ax + Math.cos(ha) * hd, y: ay + Math.sin(ha) * hd });
			}
		}
	});
	return out;
}

/**
 * fitView returns the part of the sky to show: the box around the stars, with a
 * margin, no smaller than one application seen up close.
 */
export function fitView(points: { x: number; y: number }[]): Box {
	if (points.length === 0) {
		return { x: -60, y: -40, w: 120, h: 80 };
	}
	const xs = points.map((p) => p.x);
	const ys = points.map((p) => p.y);
	const minX = Math.min(...xs);
	const maxX = Math.max(...xs);
	const minY = Math.min(...ys);
	const maxY = Math.max(...ys);
	const w = Math.max(maxX - minX + 60, 120);
	const h = Math.max(maxY - minY + 60, 80);
	return { x: (minX + maxX) / 2 - w / 2, y: (minY + maxY) / 2 - h / 2, w, h };
}

/**
 * Notable is an application that the survey notes: one with no signal, one
 * with failing messages, or one of the busiest.
 */
export interface Notable {
	/** Its number in the catalogue, from 1. */
	number: number;
	why: "silent" | "failing" | "busiest";
	app: string;
	site: string | undefined;

	/** The IDs of its handlers' stars. */
	stars: string[];
	failing: number;
	perMinute: number;
}

/**
 * notableOf returns the applications that the survey notes, in the order of its
 * catalogue: each with no signal, then each with failing messages, then the
 * busiest, up to `most` in all.
 */
export function notableOf(sites: SkySite[], most: number): Notable[] {
	const apps = sites.flatMap((site) =>
		site.applications.map((app) => ({
			app: app.name,
			site: site.site?.name,
			stars: app.handlers.map((h) => `${keyOf(site)}/${app.key}/${h.name}`),
			silent: app.nodes === 0,
			failing: app.handlers.reduce((n, h) => n + h.failing, 0),
			perMinute: app.handlers.reduce((n, h) => n + h.perMinute, 0),
		})),
	);
	const silent = apps.filter((a) => a.silent);
	const failing = apps.filter((a) => !a.silent && a.failing > 0);
	const busiest = apps
		.filter((a) => !a.silent && a.failing === 0)
		.sort((a, b) => b.perMinute - a.perMinute);
	return [
		...silent.map((a) => ({ ...a, why: "silent" as const })),
		...failing.map((a) => ({ ...a, why: "failing" as const })),
		...busiest.map((a) => ({ ...a, why: "busiest" as const })),
	]
		.slice(0, most)
		.map((a, i) => ({
			number: i + 1,
			why: a.why,
			app: a.app,
			site: a.site,
			stars: a.stars,
			failing: a.failing,
			perMinute: a.perMinute,
		}));
}
