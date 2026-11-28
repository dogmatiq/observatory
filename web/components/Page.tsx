import { type ReactNode, useCallback, useMemo } from "react";
import { fetchInstallations } from "../lib/api.ts";
import { placesOf } from "../lib/places.ts";
import { usePolled } from "../lib/poll.ts";
import { AlertFlag } from "./AlertFlag.tsx";
import { ErrorBoundary } from "./ErrorBoundary.tsx";
import { Explorer, FoldedExplorer, useExplorerOpen } from "./Explorer.tsx";
import { Search } from "./Search.tsx";
import { type NavItem, TitleBar } from "./TitleBar.tsx";

/**
 * Page is what every page of the Observatory has: the title bar along the top,
 * with the search in it, the explorer beside the main part of the page, and the
 * main part of the page. Each of them fails on its own.
 *
 * A page about one cluster gives the `trail` that says where it is.
 * `stopped` says that the page is no longer being updated, and why. While it is
 * given, the title bar has a red alert flag, which glitches as it appears and
 * whose tooltip says it, as a card's flag says its statuses, and a screen reader
 * announces it.
 *
 * A page whose `titleBarHidden` is true, such as the survey, is a picture more
 * than a page to move about from: its title bar is hidden, and it has no
 * explorer, so that nothing shows and hides over the picture. On every other page the explorer is a card within the page's width,
 * lined up with the brand, because a card reads as part of the product where a
 * sidebar fixed to the window's edge doesn't.
 *
 * The explorer and the search list the sites and the applications that the
 * Observatory knows, which the page asks for every few seconds, as it asks which
 * page an address shows, so that no page holds a stream open for them.
 */
export function Page({
	trail,
	nav,
	stopped,
	aside,
	titleBarHidden = false,
	children,
}: {
	/** Where the page is, as a trail of links, for the title bar. */
	trail?: ReactNode;
	nav?: NavItem[][];
	stopped?: string;

	/** What the title bar shows at its right, before the search. */
	aside?: ReactNode;

	/** True for a title bar that is hidden. See {@link TitleBar}. */
	titleBarHidden?: boolean;

	children: ReactNode;
}) {
	const withExplorer = !titleBarHidden;
	const [explorerOpen, flipExplorer] = useExplorerOpen(withExplorer);

	const read = useCallback(
		(signal: AbortSignal) => fetchInstallations({}, signal),
		[],
	);
	const polled = usePolled(read);
	const installations =
		polled.status === "ready" || polled.status === "stale"
			? polled.data
			: undefined;
	// An answer that isn't a list of installations leaves the explorer and the
	// search with nothing to list, and not the page broken.
	const places = useMemo(
		() =>
			Array.isArray(installations)
				? attempt(() => placesOf(installations))
				: undefined,
		[installations],
	);

	const heading = (
		<>
			<h1 className="sr-only">Dogma Observatory</h1>
			<p role="status" className="sr-only">
				{stopped}
			</p>
		</>
	);

	return (
		<>
			<ErrorBoundary>
				<TitleBar
					trail={trail}
					nav={nav}
					hidden={titleBarHidden}
					aside={
						<>
							{aside}
							<ErrorBoundary>
								<Search places={places} />
							</ErrorBoundary>
							<AlertFlag
								statuses={
									stopped === undefined ? [] : [{ text: stopped, tone: "bad" }]
								}
							/>
						</>
					}
				/>
			</ErrorBoundary>
			{withExplorer ? (
				// The explorer is inside the page's width, so that it lines up with
				// the brand in the title bar, and the page is beside it.
				<div className="mx-auto flex max-w-page items-start gap-6 px-6 pt-6 pb-12 max-narrow:px-4 max-narrow:pt-4">
					<ErrorBoundary>
						{explorerOpen ? (
							<Explorer places={places} onHide={flipExplorer} />
						) : (
							<FoldedExplorer onShow={flipExplorer} />
						)}
					</ErrorBoundary>
					<main className="min-w-0 flex-1">
						{heading}
						{children}
					</main>
				</div>
			) : (
				<main className="mx-auto max-w-page px-6 pt-6 pb-12 max-narrow:px-4 max-narrow:pt-4 max-narrow:pb-10">
					{heading}
					{children}
				</main>
			)}
		</>
	);
}

/** attempt returns what make returns, or undefined if it throws. */
function attempt<T>(make: () => T): T | undefined {
	try {
		return make();
	} catch {
		return undefined;
	}
}
