import type { SkyApplication, SkySite } from "../fixtures/sky.ts";
import type { HandlerKind } from "../model.ts";
import { keyOf } from "./sky.ts";

/**
 * Observation is something that the survey notes about any part of what the
 * Observatory sees, such as a site, an application or a handler. For now, it
 * is a disturbance of an application or a site, a handler with failing
 * messages, or a handler with the rate at which it handles messages.
 */
export type Observation = Disturbance | Failing | Busy;

/**
 * Disturbance is an application, or a whole site, with no signal. It has a
 * number, which it keeps for as long as it lasts, however it grows, and which
 * is never given to another.
 */
export interface Disturbance {
	kind: "disturbance";

	/** The key of its application at its site, or of its site alone. */
	id: string;
	number: number;
	site: string | undefined;
	siteKey: string | undefined;

	/** Its application's name, or nothing for a disturbance of a whole site. */
	app: string | undefined;
	appKey: string | undefined;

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
 * every change, because the survey is for looking at, not for monitoring:
 *
 * - The disturbances at a site become one disturbance of the whole site once
 *   at least half of its applications, and at least two, have no signal, and
 *   takes the lowest number of those that it replaces. It stays a disturbance
 *   of the whole site while at least two of them have no signal. When only one
 *   is left, it becomes that application's disturbance again, which keeps the
 *   site's number.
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
			const silent = site.applications.filter((a) => a.nodes === 0);
			const wide =
				silent.length >= 2 &&
				(this.known.has(key) || silent.length * 2 >= site.applications.length);

			// A disturbance of the whole site with only one application left
			// without a signal becomes that application's, with the site's number.
			const whole = this.known.get(key);
			const [last] = silent;
			if (whole && silent.length === 1 && last) {
				this.known.delete(key);
				this.known.set(`${key}/${last.key}`, { number: whole.number });
			}

			const disturbance = (
				id: string,
				app: SkyApplication | undefined,
				apps: SkyApplication[],
			): Disturbance => ({
				kind: "disturbance",
				id,
				number: 0,
				site: site.site?.name,
				siteKey: site.site?.key,
				app: app?.name,
				appKey: app?.key,
				stars: apps.flatMap((a) =>
					a.handlers.map((h) => `${key}/${a.key}/${h.name}`),
				),
				silent: silent.length,
				of: site.applications.length,
				over: false,
				recurred: false,
			});

			if (wide) {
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
				seen.set(key, disturbance(key, undefined, silent));
			} else {
				for (const app of silent) {
					const id = `${key}/${app.key}`;
					seen.set(id, disturbance(id, app, [app]));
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
			const d = lastOf(sites, id);
			if (d) {
				over.push({
					...d,
					number: k.number,
					over: true,
					recurred: k.recurred ?? false,
				});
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
						app.nodes > 0 &&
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
 * it: its application, or its whole site, if it is still in the sky.
 */
function lastOf(
	sites: SkySite[],
	id: string,
): Omit<Disturbance, "number" | "over" | "recurred"> | undefined {
	for (const site of sites) {
		const key = keyOf(site);
		const of = site.applications.length;
		const silent = site.applications.filter((a) => a.nodes === 0).length;
		if (id === key) {
			return {
				kind: "disturbance",
				id,
				site: site.site?.name,
				siteKey: site.site?.key,
				app: undefined,
				appKey: undefined,
				stars: site.applications.flatMap((a) =>
					a.handlers.map((h) => `${key}/${a.key}/${h.name}`),
				),
				silent,
				of,
			};
		}
		for (const app of site.applications) {
			if (id === `${key}/${app.key}`) {
				return {
					kind: "disturbance",
					id,
					site: site.site?.name,
					siteKey: site.site?.key,
					app: app.name,
					appKey: app.key,
					stars: app.handlers.map((h) => `${key}/${app.key}/${h.name}`),
					silent,
					of,
				};
			}
		}
	}
	return undefined;
}
