import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "../lib/cn.ts";
import { isTyping } from "../lib/keyboard.ts";
import type { Places } from "../lib/places.ts";
import {
	applicationAtSitePath,
	applicationsPath,
	sitePath,
} from "../lib/route.ts";
import { Icon, type IconName } from "./Icon.tsx";

/** A result that the search can go to. */
interface SearchResult {
	label: string;
	detail: string;
	href: string;
	icon: IconName;

	/** What a search matches it by, besides its label and detail, such as its key. */
	keys: string[];
}

/** How many of the places that match the search are listed. */
const shownAtMost = 12;

/**
 * Search is the button in the title bar that opens a box to search for a place
 * by its name or its key, and go to it. The "/" key opens it too, anywhere that
 * isn't a field. Typing narrows the places to those that all of its words appear
 * in, the arrow keys move between them, Enter goes to the one that is chosen,
 * and Escape closes the box. It has no other shortcut, because each action has
 * one: a second for the same thing is one more to learn and remember, for
 * nothing.
 *
 * `places` is undefined while they are not known yet.
 */
export function Search({ places }: { places: Places | undefined }) {
	const [open, setOpen] = useState(false);
	const opener = useRef<HTMLElement | null>(null);
	const show = useCallback(() => {
		opener.current =
			document.activeElement instanceof HTMLElement
				? document.activeElement
				: null;
		setOpen(true);
	}, []);

	useEffect(() => {
		const key = (e: KeyboardEvent) => {
			if (
				e.key === "/" &&
				!isTyping(e.target) &&
				!e.metaKey &&
				!e.ctrlKey &&
				!e.altKey
			) {
				e.preventDefault();
				show();
			}
		};
		document.addEventListener("keydown", key);
		return () => document.removeEventListener("keydown", key);
	}, [show]);

	return (
		<>
			<button
				type="button"
				onClick={show}
				aria-keyshortcuts="/"
				className="flex items-center gap-2 rounded-control border border-line-subtle px-2.5 py-1 text-sm text-foreground-subtlest hover:border-line hover:bg-surface-inset"
			>
				Search
				<kbd className="rounded border border-line-subtlest px-1 font-mono text-2xs text-foreground-subtlest">
					/
				</kbd>
			</button>
			{open &&
				createPortal(
					<SearchBox
						places={places}
						onClose={() => {
							setOpen(false);
							// The keyboard's focus goes back to where it was before the
							// box opened.
							opener.current?.focus();
						}}
					/>,
					document.body,
				)}
		</>
	);
}

function SearchBox({
	places,
	onClose,
}: {
	places: Places | undefined;
	onClose: () => void;
}) {
	const [query, setQuery] = useState("");
	const [active, setActive] = useState(0);
	const input = useRef<HTMLInputElement>(null);
	const listId = "search-results";

	useEffect(() => input.current?.focus(), []);

	const all = useMemo(() => placesToSearch(places), [places]);
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	const shown = all
		.filter((p) => {
			const text = [p.label, p.detail, ...p.keys].join(" ").toLowerCase();
			return words.every((w) => text.includes(w));
		})
		.slice(0, shownAtMost);
	const chosen = Math.min(active, Math.max(0, shown.length - 1));

	return (
		<div
			className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 pt-[15vh] backdrop-blur-[2px]"
			onPointerDown={(e) => e.target === e.currentTarget && onClose()}
		>
			<div
				role="dialog"
				aria-label="Search"
				aria-modal="true"
				className="w-[min(36rem,92vw)] overflow-hidden rounded-card border border-line-subtlest bg-surface-raised shadow-2xl"
			>
				<input
					ref={input}
					value={query}
					role="combobox"
					aria-label="A site or an application, by its name or its key"
					aria-expanded="true"
					aria-controls={listId}
					aria-activedescendant={
						shown[chosen] ? `${listId}-${chosen}` : undefined
					}
					onChange={(e) => {
						setQuery(e.target.value);
						setActive(0);
					}}
					onKeyDown={(e) => {
						if (e.key === "Escape") {
							onClose();
						} else if (e.key === "Tab") {
							// The field is all that the box has to focus, as the results are
							// chosen with the arrow keys, so Tab stays in it, and doesn't
							// leave the box for the page behind it.
							e.preventDefault();
						} else if (e.key === "ArrowDown") {
							e.preventDefault();
							setActive(Math.min(chosen + 1, shown.length - 1));
						} else if (e.key === "ArrowUp") {
							e.preventDefault();
							setActive(Math.max(chosen - 1, 0));
						} else if (e.key === "Enter" && shown[chosen]) {
							window.location.assign(shown[chosen].href);
						}
					}}
					placeholder="A site or an application, by its name or its key"
					className="w-full border-b border-line-subtlest bg-transparent px-4 py-3 text-base outline-none"
				/>
				{places === undefined ? (
					<p className="px-4 py-2 text-foreground-subtlest">Loading…</p>
				) : (
					shown.length === 0 && (
						<p className="px-4 py-2 text-foreground-subtlest">
							Nothing has that name or key.
						</p>
					)
				)}
				<div
					id={listId}
					role="listbox"
					aria-label="Places"
					className="max-h-[50vh] overflow-y-auto py-1 empty:hidden"
				>
					{shown.map((p, i) => (
						<a
							key={p.href}
							id={`${listId}-${i}`}
							role="option"
							aria-selected={i === chosen}
							href={p.href}
							tabIndex={-1}
							onPointerEnter={() => setActive(i)}
							className={cn(
								"flex items-center gap-3 px-4 py-2 no-underline hover:no-underline",
								i === chosen
									? "bg-accent-tint text-accent"
									: "text-foreground-subtle",
							)}
						>
							<Icon name={p.icon} className="size-4 flex-none" />
							<span className="font-medium">{p.label}</span>
							<span className="ml-auto text-xs text-foreground-subtlest">
								{p.detail}
							</span>
						</a>
					))}
				</div>
			</div>
		</div>
	);
}

/**
 * placesToSearch returns every place that the search can go to: every site,
 * each site, and each application at its site, or at no site.
 */
function placesToSearch(places: Places | undefined): SearchResult[] {
	if (places === undefined) {
		return [];
	}
	const out: SearchResult[] = [
		{
			label: "All applications",
			detail: "",
			href: applicationsPath(),
			icon: "globe",
			keys: [],
		},
	];
	for (const app of places.unsited) {
		out.push({
			label: app.name,
			detail: "application",
			href: applicationAtSitePath(undefined, app.key),
			icon: "application",
			keys: [app.key],
		});
	}
	for (const { site, applications } of places.sites) {
		out.push({
			label: site.name,
			detail: "site",
			href: sitePath(site.key),
			icon: "site",
			keys: [site.key],
		});
		for (const app of applications) {
			out.push({
				label: app.name,
				detail: `application at ${site.name}`,
				href: applicationAtSitePath(site.key, app.key),
				icon: "application",
				keys: [app.key, site.key],
			});
		}
	}
	return out;
}
