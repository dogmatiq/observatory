import type { HandlerKind } from "../model.ts";
import { names } from "./site.ts";
import { universe } from "./universe.ts";

/**
 * What the universe view shows, down to each handler, for designing it at three
 * scales: a small installation of three applications at no site, a middling one
 * of one site, and the largest that the Observatory is designed for, of ten
 * sites. It is not live data. The numbers and the routes are made up, and are
 * the same each time.
 */

/** SkyHandler is one handler of an application. */
export interface SkyHandler {
	name: string;
	kind: HandlerKind;

	/** The messages that the handler handles per minute. */
	perMinute: number;

	/** The handler's failing messages. */
	failing: number;

	/** The names of the message types that the handler handles. */
	consumes: string[];

	/** The names of the message types that the handler records or executes. */
	produces: string[];
}

/** SkyApplication is one application, with its handlers. */
export interface SkyApplication {
	name: string;
	key: string;

	/** The application's nodes that are sending a signal. Zero if none is. */
	nodes: number;

	/** The share of its nodes that report its figures, if only some do. */
	coverage?: number;

	handlers: SkyHandler[];
}

/** SkySite is one site, or the applications at no site. */
export interface SkySite {
	site?: { name: string; key: string };
	applications: SkyApplication[];
}

/**
 * random returns a function that returns numbers from 0 to 1 that look random,
 * and are the same each time for the same seed.
 */
function random(seed: number): () => number {
	let a = seed;
	return () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const words = {
	aggregate: [
		"account",
		"customer",
		"card",
		"ledger",
		"order",
		"payment",
		"invoice",
		"transfer",
		"mandate",
		"wallet",
	],
	process: [
		"statement-schedule",
		"settlement",
		"reconciliation",
		"onboarding",
		"dunning",
		"renewal",
	],
	integration: [
		"mailer",
		"sms-gateway",
		"bank-feed",
		"fraud-check",
		"card-network",
		"webhooks",
	],
	projection: [
		"balances",
		"statements",
		"search-index",
		"reports",
		"dashboard",
		"audit-log",
		"history",
	],
};

/** pick returns `n` different words from the list, chosen by `r`. */
function pick(list: string[], n: number, r: () => number): string[] {
	const left = [...list];
	const out: string[] = [];
	while (out.length < n && left.length > 0) {
		out.push(left.splice(Math.floor(r() * left.length), 1)[0] as string);
	}
	return out;
}

/**
 * applicationOf returns an application with a few handlers of each kind, wired
 * as an application usually is: aggregates record events; projections and
 * processes handle them; processes execute commands, which aggregates and
 * integrations handle; and integrations record events of their own.
 */
export function applicationOf(
	name: string,
	key: string,
	seed: number,
	scale = 1,
): SkyApplication {
	const r = random(seed);
	const busy = (0.2 + r() ** 2 * 3) * scale;
	const rate = () => Math.round(busy * (20 + r() * 400));
	const handlers: SkyHandler[] = [];

	const aggregates = pick(words.aggregate, 2 + Math.floor(r() * 4), r);
	// Message types are named within their application, so that two applications
	// share a message type only where the fixture says so.
	const events = aggregates.flatMap((a) => [
		`${name}.${a}.opened`,
		`${name}.${a}.changed`,
	]);
	for (const a of aggregates) {
		handlers.push({
			name: a,
			kind: "aggregate",
			perMinute: rate(),
			failing: 0,
			consumes: [`${name}.${a}.command`],
			produces: [`${name}.${a}.opened`, `${name}.${a}.changed`],
		});
	}

	const integrations = pick(words.integration, Math.floor(r() * 3), r);
	const processes = pick(words.process, Math.floor(r() * 3), r);
	for (const p of processes) {
		const targets = [
			...pick(aggregates, 1 + Math.floor(r() * 2), r),
			...pick(integrations, 1, r),
		];
		handlers.push({
			name: p,
			kind: "process",
			perMinute: rate(),
			failing: 0,
			consumes: pick(events, 1 + Math.floor(r() * 2), r),
			produces: targets.map((t) => `${name}.${t}.command`),
		});
	}
	for (const i of integrations) {
		handlers.push({
			name: i,
			kind: "integration",
			perMinute: rate(),
			failing: 0,
			consumes: [`${name}.${i}.command`],
			produces: [`${name}.${i}.done`],
		});
	}
	for (const p of pick(words.projection, 1 + Math.floor(r() * 4), r)) {
		handlers.push({
			name: p,
			kind: "projection",
			perMinute: rate(),
			failing: 0,
			consumes: pick(events, 1 + Math.floor(r() * 3), r),
			produces: [],
		});
	}

	return { name, key, nodes: 1 + Math.floor(r() * 4), handlers };
}

/** keyOf returns a made-up UUID for the application with the given number. */
function keyOf(n: number): string {
	return `a1${String(n).padStart(6, "0")}-0000-4000-8000-${String(n).padStart(12, "0")}`;
}

/** withFailing returns the application with failing messages at its first process or integration. */
function withFailing(app: SkyApplication, n: number): SkyApplication {
	let done = false;
	return {
		...app,
		handlers: app.handlers.map((h) => {
			if (!done && (h.kind === "process" || h.kind === "integration")) {
				done = true;
				return { ...h, failing: n };
			}
			return h;
		}),
	};
}

/** A small installation: three applications at no site, one with failing messages. */
export const smallSky: SkySite[] = [
	{
		applications: [
			applicationOf("accounts", keyOf(1), 11),
			withFailing(applicationOf("payments", keyOf(2), 23), 3),
			applicationOf("notifications", keyOf(3), 37),
		],
	},
];

/**
 * A middling installation, whose sites are environments rather than places: the
 * same six applications in production and in staging, where they are much
 * quieter, and one application at no site. In staging, one application has no
 * signal and one has only some nodes sending one. An application has the same
 * key at every site, so it is drawn with the same shape at each.
 */
export const middleSky: SkySite[] = [
	{
		site: { name: "production", key: "e0c1f7a2-0b4d-4f6e-9a8c-3d5b7e9f1a2c" },
		applications: [
			applicationOf("accounts", keyOf(1), 11),
			withFailing(applicationOf("payments", keyOf(2), 23), 3),
			applicationOf("notifications", keyOf(3), 37),
			applicationOf("cards", keyOf(4), 41),
			applicationOf("loans", keyOf(5), 53),
			applicationOf("ledger", keyOf(8), 83),
		],
	},
	{
		site: { name: "staging", key: "7b3e9d10-2c4f-4a8e-b1d6-5e0f2a9c3b71" },
		applications: [
			applicationOf("accounts", keyOf(1), 11, 0.08),
			applicationOf("payments", keyOf(2), 23, 0.08),
			applicationOf("notifications", keyOf(3), 37, 0.08),
			{ ...applicationOf("cards", keyOf(4), 41, 0.08), nodes: 0 },
			{ ...applicationOf("loans", keyOf(5), 53, 0.08), coverage: 0.5 },
			applicationOf("ledger", keyOf(8), 83, 0.08),
		],
	},
	{ applications: [applicationOf("sandbox", keyOf(10), 101, 0.3)] },
];

/**
 * The largest installation: the ten sites of the site fixtures, each application
 * with its handlers.
 */
export const largeSky: SkySite[] = universe.map((s, i) => ({
	site: s.site,
	applications: s.applications.map((a, j) => ({
		...applicationOf(
			a.application.name,
			a.application.key,
			i * 1000 + j + 1 + names.indexOf(a.application.name),
		),
		nodes: a.nodes,
		coverage: a.coverage,
	})),
}));

/** The sites that an installation adds as it grows, in order, after production and staging. */
const regions = [
	"eu-west",
	"us-east",
	"ap-south",
	"eu-north",
	"us-west",
	"sa-east",
	"ap-east",
	"af-south",
];

/** siteKeyOf returns a made-up UUID for the site with the given name. */
function siteKeyOf(name: string): string {
	let n = 0;
	for (const c of name) {
		n = (n * 31 + c.charCodeAt(0)) >>> 0;
	}
	const hex = n.toString(16).padStart(8, "0");
	return `${hex}-0000-4000-8000-${hex.padStart(12, "0")}`;
}

/** appAt returns the application with the given name, at a site whose traffic is scaled by `scale`. */
function appAt(i: number, scale: number): SkyApplication {
	const name = names[i % names.length] as string;
	return applicationOf(name, keyOf(1000 + (i % names.length)), 1000 + i, scale);
}

/**
 * installationOf returns an installation of about `count` applications, as one
 * might grow: the first few at no site; then a production site, with one
 * application left at no site; then a staging site that runs the same
 * applications as production, much more quietly; and then a site in each region
 * in turn, each with applications of its own.
 */
export function installationOf(count: number): SkySite[] {
	if (count <= 3) {
		return [
			{
				applications: Array.from({ length: count }, (_, i) => appAt(i, 1)),
			},
		];
	}
	const sandbox: SkySite = { applications: [appAt(names.length - 1, 0.3)] };
	const production = (n: number): SkySite => ({
		site: { name: "production", key: siteKeyOf("production") },
		applications: Array.from({ length: n }, (_, i) => appAt(i, 1)),
	});
	if (count < 12) {
		return [production(count - 1), sandbox];
	}
	const staging = (n: number): SkySite => ({
		site: { name: "staging", key: siteKeyOf("staging") },
		applications: Array.from({ length: n }, (_, i) => appAt(i, 0.08)),
	});
	if (count < 60) {
		const p = Math.ceil((count - 1) * 0.6);
		return [production(p), staging(count - 1 - p), sandbox];
	}
	// Production and staging stop at about forty each, and each new region takes
	// the rest, up to about a hundred applications at a site.
	const p = 40;
	const s = 36;
	let left = count - 1 - p - s;
	const sites: SkySite[] = [production(p), staging(s)];
	let start = p;
	for (const region of regions) {
		if (left <= 0) {
			break;
		}
		// A site has each application once, so no more than there are names.
		const n = Math.min(left, 30 + Math.round(left / 4), 100, names.length);
		sites.push({
			site: { name: region, key: siteKeyOf(region) },
			applications: Array.from({ length: n }, (_, i) => appAt(start + i, 1)),
		});
		start += n;
		left -= n;
	}
	sites.push(sandbox);
	return sites;
}
