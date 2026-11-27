import type { SiteApplication } from "../model.ts";
import {
	applicationAt,
	euWest,
	names,
	siteApplications,
	withSignal,
} from "./site.ts";

/**
 * What the universe view shows, for designing it at the scale that the
 * Observatory is designed for, which is about ten sites of up to about a
 * hundred applications each. It is not live data. The numbers are made up, and
 * are the same each time.
 */

/** UniverseSite is one site of the universe view, or the applications at no site. */
export interface UniverseSite {
	/** The site, which is absent for the applications at no site. */
	site?: { name: string; key: string };
	applications: SiteApplication[];
}

/**
 * some returns `count` applications, from the positions in the list of names
 * that start at `from` and go up by `step`, in the order of their names.
 */
function some(from: number, count: number, step: number): SiteApplication[] {
	// Each position is taken once, so that no application is twice at a site.
	const positions = new Set<number>();
	for (let i = 0; positions.size < Math.min(count, names.length); i++) {
		let at = (from + i * step) % names.length;
		while (positions.has(at)) {
			at = (at + 1) % names.length;
		}
		positions.add(at);
	}
	return [...positions]
		.map(applicationAt)
		.sort((a, b) => a.application.name.localeCompare(b.application.name));
}

/** withFailing returns the given applications, with failing messages at the named ones. */
function withFailing(
	applications: SiteApplication[],
	failing: Record<string, number>,
): SiteApplication[] {
	return applications.map((a) => {
		const n = failing[a.application.name];
		return n === undefined || a.queues === undefined
			? a
			: {
					...a,
					queues: { ...a.queues, messages: a.queues.messages + n, failing: n },
				};
	});
}

/** keyOf returns a made-up UUID for the site with the given number. */
function keyOf(n: number): string {
	return `5173${String(n).padStart(4, "0")}-0000-4000-8000-${String(n).padStart(12, "0")}`;
}

/**
 * The sites of the fixture: ten sites, from about a hundred applications down
 * to about ten, and a few applications at no site. Some applications have no
 * signal, some have only some nodes sending one, and some have failing
 * messages.
 */
export const universe: UniverseSite[] = [
	{
		site: euWest,
		applications: withSignal(siteApplications, {
			out: ["kyc", "payroll"],
			partly: { orders: 0.5 },
		}),
	},
	...(
		[
			["us-east", 90, 3, { out: ["billing"] }, {}],
			["ap-south", 80, 5, {}, { claims: 2 }],
			["eu-north", 70, 7, {}, {}],
			["us-west", 60, 11, { partly: { loans: 0.5 } }, {}],
			["sa-east", 50, 13, {}, { invoices: 1 }],
			["ap-east", 40, 17, { out: ["wallets"] }, {}],
			["eu-south", 30, 19, {}, {}],
			["af-south", 20, 23, {}, {}],
			["me-central", 10, 29, {}, {}],
		] as [
			string,
			number,
			number,
			{ out?: string[]; partly?: Record<string, number> },
			Record<string, number>,
		][]
	).map(([name, count, step, signal, failing], i) => ({
		site: { name, key: keyOf(i + 1) },
		applications: withFailing(
			withSignal(some(i * 7, count, step), signal),
			failing,
		),
	})),
	{ applications: some(11, 4, 13) },
];
