import type { Installation, Site } from "../model.ts";

/** An application at a site, or at no site, as the navigation lists it. */
export interface PlacedApplication {
	name: string;
	key: string;

	/** The site, which is absent for an application at no site. */
	site?: Site;
}

/**
 * Places is everything that the navigation lists: the applications at no site,
 * which are not in any site, because no site is not a place, and each site with
 * the applications at it.
 */
export interface Places {
	unsited: PlacedApplication[];
	sites: { site: Site; applications: PlacedApplication[] }[];
}

/**
 * placesOf returns the places that the installations are at: the applications
 * at no site by name, and the sites by name, each with its applications by
 * name. Two with the same name are in the order of their keys.
 */
export function placesOf(installations: Installation[]): Places {
	const byName = <T extends { name: string; key: string }>(a: T, b: T) =>
		a.name.localeCompare(b.name) || a.key.localeCompare(b.key);

	const unsited: PlacedApplication[] = [];
	const sites = new Map<
		string,
		{ site: Site; applications: PlacedApplication[] }
	>();

	for (const i of installations) {
		const app = { ...i.application, site: i.site };
		if (i.site === undefined) {
			unsited.push(app);
			continue;
		}
		const s = sites.get(i.site.key) ?? { site: i.site, applications: [] };
		s.applications.push(app);
		sites.set(i.site.key, s);
	}

	return {
		unsited: unsited.sort(byName),
		sites: [...sites.values()]
			.sort((a, b) => byName(a.site, b.site))
			.map((s) => ({ ...s, applications: s.applications.sort(byName) })),
	};
}
