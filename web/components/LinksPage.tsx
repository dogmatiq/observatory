import { Link } from "@dogmatiq/design-system/components";
import { Page } from "./Page.tsx";

/**
 * PageLink is one entry of a {@link LinksPage}: a link, and a few words beside
 * it that tell it apart from the others.
 */
export interface PageLink {
	href: string;
	label: string;
	detail?: string;
}

/**
 * LinksPage is a plain page with a heading and a list of links. It stands in
 * for the pages that are not designed yet, such as the page of an application
 * at several sites, and it lists the candidates when an address leads to more
 * than one thing.
 *
 * `stopped` says that the page is no longer being updated, as on any page.
 */
export function LinksPage({
	title,
	intro,
	links,
	stopped,
}: {
	title: string;
	intro?: string;
	links: PageLink[];
	stopped?: string;
}) {
	return (
		<Page stopped={stopped}>
			<h2 className="mb-4 text-lg font-semibold">{title}</h2>
			{intro && <p className="mb-4 text-foreground-subtlest">{intro}</p>}
			<ul
				// biome-ignore lint/a11y/noRedundantRoles: VoiceOver drops the role of a list with no markers
				role="list"
				className="grid gap-2"
			>
				{links.map((link) => (
					<li key={link.href}>
						<Link href={link.href}>{link.label}</Link>
						{link.detail && (
							<span className="ml-2 text-foreground-subtlest">
								{link.detail}
							</span>
						)}
					</li>
				))}
			</ul>
		</Page>
	);
}
