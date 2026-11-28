import type { HandlerKind } from "../model.ts";
import type { SkyApplication, SkySite } from "./sky.ts";
import { keyOf } from "./sky.ts";

/**
 * Observation is something that the survey notes about any part of what the
 * Observatory sees, such as a site, an application or a handler. For now, it
 * is a disturbance of an application or a site, a handler with failing
 * messages, or a handler with the rate at which it handles messages.
 *
 * Apart from a disturbance, an observation is of a single handler, whose star
 * it points at. An application has no star of its own.
 */
export type Observation = Disturbance | Failing | Busy;

/**
 * Disturbance is an application, or a whole site, with no signal. It has a
 * number, which it keeps for as long as it lasts, however it grows, and which
 * is never given to another. A disturbance of a whole site always has a site,
 * because the applications at no site are not a site.
 */
export type Disturbance = ApplicationDisturbance | SiteDisturbance;

/** ApplicationDisturbance is an application with no signal. */
export interface ApplicationDisturbance extends DisturbanceFacts {
	/** Its site, which is undefined for an application at no site. */
	site: string | undefined;
	siteKey: string | undefined;

	app: string;
	appKey: string;
}

/** SiteDisturbance is a whole site with no signal from most of its applications. */
export interface SiteDisturbance extends DisturbanceFacts {
	site: string;
	siteKey: string;
	app: undefined;
	appKey: undefined;
}

/** DisturbanceFacts is what every disturbance has. */
interface DisturbanceFacts {
	kind: "disturbance";

	/** The key of its application at its site, or of its site alone. */
	id: string;
	number: number;

	/** The IDs of the stars that it is about. */
	stars: string[];

	/** How many of the site's applications have no signal, and how many it has. */
	silent: number;
	of: number;

	/** True once the signal has returned, while the disturbance is still noted. */
	over: boolean;

	/**
	 * True if the signal has returned and gone again, within the time that a
	 * disturbance is still noted after its signal returns.
	 */
	recurred: boolean;
}

/** Failing is a handler with failing messages. */
export interface Failing {
	kind: "failing";

	/** The ID of the handler's star. */
	id: string;
	site: string | undefined;
	siteKey: string | undefined;
	app: string;
	appKey: string;
	handler: string;
	handlerKind: HandlerKind;
	stars: string[];
	failing: number;
}

/** Busy is one of the busiest handlers, by its rank, from 0. */
export interface Busy {
	kind: "busy";

	/** The ID of the handler's star. */
	id: string;
	site: string | undefined;
	siteKey: string | undefined;
	app: string;
	appKey: string;
	handler: string;
	handlerKind: HandlerKind;
	stars: string[];
	perMinute: number;
	rank: number;

	/** True if it is the only handler in the sky. */
	alone: boolean;
}

/**
 * Register keeps the survey's disturbances from one look at the sky to the next,
 * so that each keeps its number. It favors staying the same over following
 * every change, because the survey is for looking around, and isn't the
 * primary means of monitoring:
 *
 * - The disturbances at a site become one disturbance of the whole site once
 *   at least half of its applications, and at least two, have no signal, and
 *   takes the lowest number of those that it replaces. It stays a disturbance
 *   of the whole site while at least two of them have no signal. When only one
 *   is left, it becomes that application's disturbance again, which keeps the
 *   site's number. The applications at no site are not a site, so each of them
 *   is always a disturbance of its own.
 * - Once the signal returns, a disturbance is still noted, as over, for
 *   `linger` milliseconds. If the signal goes again in that time, it is the
 *   same disturbance, with the same number.
 */
export class Register {
	private next = 1;
	private known = new Map<
		string,
		{ number: number; over?: number; recurred?: boolean }
	>();

	constructor(private readonly linger: number) {}

	/**
	 * observe returns what the survey notes of the sky at the time `now`, in
	 * milliseconds: its disturbances, by number, then the applications with
	 * failing messages, then the rest, busiest first.
	 */
	observe(sites: SkySite[], now: number): Observation[] {
		const seen = new Map<string, Disturbance>();

		for (const site of sites) {
			const key = keyOf(site);
			const silent = site.applications.filter((a) => !a.signal);
			const wide =
				site.site !== undefined &&
				silent.length >= 2 &&
				(this.known.has(key) || silent.length * 2 >= site.applications.length);

			// A disturbance of the whole site with only one application left
			// without a signal becomes that application's, with all that is known
			// of the site's: its number, and whether its signal had returned, so
			// that a signal that returned and has gone again is noted as such.
			const whole = this.known.get(key);
			const [last] = silent;
			if (whole && silent.length === 1 && last) {
				this.known.delete(key);
				this.known.set(`${key}/${last.key}`, { ...whole });
			}

			const facts = (id: string, apps: SkyApplication[]): DisturbanceFacts => ({
				kind: "disturbance",
				id,
				number: 0,
				stars: apps.flatMap((a) =>
					a.handlers.map((h) => `${key}/${a.key}/${h.name}`),
				),
				silent: silent.length,
				of: site.applications.length,
				over: false,
				recurred: false,
			});

			if (wide && site.site !== undefined) {
				// The whole site takes the lowest number of the disturbances of
				// its applications that it replaces.
				const replaced = [...this.known.entries()].filter(([id]) =>
					id.startsWith(`${key}/`),
				);
				if (!this.known.has(key) && replaced.length > 0) {
					const lowest = Math.min(...replaced.map(([, k]) => k.number));
					this.known.set(key, { number: lowest });
				}
				for (const [id] of replaced) {
					this.known.delete(id);
				}
				seen.set(key, {
					...facts(key, silent),
					site: site.site.name,
					siteKey: site.site.key,
					app: undefined,
					appKey: undefined,
				});
			} else {
				for (const app of silent) {
					const id = `${key}/${app.key}`;
					seen.set(id, {
						...facts(id, [app]),
						site: site.site?.name,
						siteKey: site.site?.key,
						app: app.name,
						appKey: app.key,
					});
				}
			}
		}

		// Each disturbance keeps its number. One whose signal has returned is
		// noted as over until it has lingered, and then forgotten.
		for (const [id, d] of seen) {
			const k = this.known.get(id) ?? { number: this.next++ };
			if (k.over !== undefined) {
				k.recurred = true;
			}
			k.over = undefined;
			this.known.set(id, k);
			d.number = k.number;
			d.recurred = k.recurred ?? false;
		}
		const over: Disturbance[] = [];
		for (const [id, k] of this.known) {
			if (seen.has(id)) {
				continue;
			}
			k.over ??= now;
			if (now - k.over >= this.linger) {
				this.known.delete(id);
				continue;
			}
			const d = lastOf(sites, id, k);
			if (d) {
				over.push(d);
			}
		}

		const disturbances = [...seen.values(), ...over].sort(
			(a, b) => a.number - b.number,
		);
		const disturbed = new Set(disturbances.map((d) => d.id));

		// The handlers of the applications that have a signal, which are not
		// part of a disturbance.
		const handlers = sites.flatMap((site) =>
			site.applications
				.filter(
					(app) =>
						app.signal &&
						!disturbed.has(keyOf(site)) &&
						!disturbed.has(`${keyOf(site)}/${app.key}`),
				)
				.flatMap((app) =>
					app.handlers.map((h) => ({
						id: `${keyOf(site)}/${app.key}/${h.name}`,
						site: site.site?.name,
						siteKey: site.site?.key,
						app: app.name,
						appKey: app.key,
						handler: h.name,
						handlerKind: h.kind,
						stars: [`${keyOf(site)}/${app.key}/${h.name}`],
						failing: h.failing,
						perMinute: h.perMinute,
					})),
				),
		);
		const all = sites.reduce(
			(n, s) => n + s.applications.reduce((m, a) => m + a.handlers.length, 0),
			0,
		);
		const failing: Failing[] = handlers
			.filter((h) => h.failing > 0)
			.map(({ perMinute: _, ...h }) => ({ kind: "failing", ...h }));
		const busy: Busy[] = handlers
			.filter((h) => h.failing === 0)
			.sort((a, b) => b.perMinute - a.perMinute)
			.map(({ failing: _, ...h }, rank) => ({
				kind: "busy",
				...h,
				rank,
				alone: all === 1,
			}));

		return [...disturbances, ...failing, ...busy];
	}
}

/**
 * lastOf returns a disturbance whose signal has returned, as the sky now has
 * it, with the number that it is known by: its application, or its whole site,
 * if it is still in the sky.
 */
function lastOf(
	sites: SkySite[],
	id: string,
	known: { number: number; recurred?: boolean },
): Disturbance | undefined {
	for (const site of sites) {
		const key = keyOf(site);
		const of = site.applications.length;
		const silent = site.applications.filter((a) => !a.signal).length;
		const facts = (stars: string[]): DisturbanceFacts => ({
			kind: "disturbance",
			id,
			number: known.number,
			stars,
			silent,
			of,
			over: true,
			recurred: known.recurred ?? false,
		});
		if (id === key && site.site !== undefined) {
			return {
				...facts(
					site.applications.flatMap((a) =>
						a.handlers.map((h) => `${key}/${a.key}/${h.name}`),
					),
				),
				site: site.site.name,
				siteKey: site.site.key,
				app: undefined,
				appKey: undefined,
			};
		}
		for (const app of site.applications) {
			if (id === `${key}/${app.key}`) {
				return {
					...facts(app.handlers.map((h) => `${key}/${app.key}/${h.name}`)),
					site: site.site?.name,
					siteKey: site.site?.key,
					app: app.name,
					appKey: app.key,
				};
			}
		}
	}
	return undefined;
}
