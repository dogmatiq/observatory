import { sitePath } from "../lib/route.ts";
import type { SiteData } from "../model.ts";
import { ErrorBoundary } from "./ErrorBoundary.tsx";
import { Icon } from "./Icon.tsx";
import { Page } from "./Page.tsx";
import { CompactDigests } from "./SiteView.tsx";

/**
 * ApplicationsPage is the overview of every application, "All applications",
 * where the pages to move about in begin, which the survey's "Explore" leads
 * to. It has the site view's compact digests: first those of the applications
 * at no site, with no heading, because no site is not a place, and so that they
 * can't be taken for part of a site above them; then each site, in the order of
 * their names, as a section headed by the site's name, which links to its site
 * view. It has no title, as the other pages have none, and is made of the site
 * view's parts, so that it looks like every other page.
 *
 * `sites` is each site's site view, by the site's key.
 */
export function ApplicationsPage({
	sites,
	stopped,
}: {
	sites: Map<string, SiteData>;
	stopped?: string;
}) {
	const all = [...sites.values()];
	const unsited = all.find((s) => s.site === undefined);
	const sited = all
		.filter((s) => s.site !== undefined)
		.sort(
			(a, b) =>
				(a.site?.name ?? "").localeCompare(b.site?.name ?? "") ||
				(a.site?.key ?? "").localeCompare(b.site?.key ?? ""),
		);

	return (
		<Page stopped={stopped}>
			{all.length === 0 ? (
				<p className="text-foreground-subtlest">
					No application has connected yet.
				</p>
			) : (
				<div className="grid gap-8">
					{unsited && (
						<section aria-label="Applications">
							<ErrorBoundary>
								<CompactDigests data={unsited} alert="icon" explained />
							</ErrorBoundary>
						</section>
					)}
					{sited.map((data) => (
						<section key={data.site?.key} aria-label={data.site?.name}>
							<h2 className="mb-3">
								<a
									href={sitePath(data.site?.key)}
									className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-[0.08em] text-foreground-subtlest uppercase no-underline hover:text-foreground hover:no-underline"
								>
									<Icon name="site" className="size-3.5" />
									{data.site?.name}
								</a>
							</h2>
							<ErrorBoundary>
								<CompactDigests data={data} alert="icon" explained />
							</ErrorBoundary>
						</section>
					))}
				</div>
			)}
		</Page>
	);
}
