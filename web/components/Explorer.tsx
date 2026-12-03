import {
	type KeyboardEvent,
	type ReactNode,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { cn } from "../lib/cn.ts";
import { useHere } from "../lib/here.ts";
import { isTyping } from "../lib/keyboard.ts";
import type { PlacedApplication, Places } from "../lib/places.ts";
import {
	applicationAtSitePath,
	applicationsPath,
	sitePath,
} from "../lib/route.ts";
import { Icon, type IconName } from "./Icon.tsx";
import { cardClasses, raisedClasses } from "./MetricTile.tsx";

/**
 * Explorer is a tree of everything that the Observatory sees, in a card beside
 * the page: every site, then the applications at no site, which are not in any
 * site because no site is not a place, and then each site, holding its
 * applications. The way to the page that is open is unfolded, and its row is
 * marked.
 *
 * It is a tree for the keyboard too: Tab reaches it once, at the row of the page
 * that is open, or at its first row if no row is; the up and down arrows move
 * between the rows that are showing; the right arrow unfolds a row, or moves into
 * it; the left arrow folds it, or moves out to the row that holds it; Home and
 * End go to the first and the last row; and Enter follows a row's link. After
 * a row's link is followed, the new page's explorer gives the keyboard's focus
 * to the row of that page, so that moving through the tree carries on from
 * there.
 *
 * `places` is undefined while they are not known yet.
 */
export function Explorer({
	places,
	onHide,
}: {
	places: Places | undefined;
	onHide: () => void;
}) {
	const here = useHere();
	const siteKey =
		here.page === "site" || here.page === "application-at-site"
			? here.siteKey
			: undefined;
	const applicationKey =
		here.page === "application-at-site" ? here.applicationKey : undefined;
	const isCurrent = (app: PlacedApplication) =>
		app.key === applicationKey &&
		app.site?.key ===
			(siteKey === undefined || isNoSite(siteKey) ? undefined : siteKey);

	// Whether a row of the tree is the page that is open, so that Tab reaches the
	// tree there, and otherwise at its first row.
	const marked =
		here.page === "applications" ||
		(places !== undefined &&
			(places.unsited.some(isCurrent) ||
				places.sites.some(
					(s) =>
						(here.page === "site" && s.site.key === siteKey) ||
						s.applications.some(isCurrent),
				)));

	const applicationRow = (app: PlacedApplication, depth: number) => (
		<Row
			key={app.key}
			href={applicationAtSitePath(app.site?.key, app.key)}
			icon="application"
			label={app.name}
			current={isCurrent(app)}
			depth={depth}
		/>
	);

	// When the page was opened from the tree, the row of the page takes the
	// keyboard's focus, as it had it on the page before.
	const tree = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (places === undefined || !takeFocusAfterFollowing()) {
			return;
		}
		tree.current
			?.querySelector<HTMLElement>('[data-tree-row][tabindex="0"]')
			?.focus();
	}, [places]);

	return (
		<nav
			aria-label="Explorer"
			className={cn(
				cardClasses,
				raisedClasses,
				"sticky top-19 max-h-[calc(100dvh-6rem)] w-64 flex-none self-start overflow-y-auto px-2 py-2 text-sm max-narrow:hidden",
			)}
		>
			<div className="mb-1 flex items-center justify-between pr-0.5 pl-2">
				<span className="text-2xs font-medium tracking-[0.08em] text-foreground-subtlest uppercase">
					Explorer
				</span>
				<button
					type="button"
					onClick={onHide}
					aria-label="Hide the explorer"
					title="Hide the explorer (E)"
					className="grid size-6 place-items-center rounded-control text-foreground-subtlest hover:bg-surface-inset hover:text-foreground"
				>
					<Icon name="chevron" className="size-3.5 rotate-180" />
				</button>
			</div>
			<div
				ref={tree}
				role="tree"
				aria-label="Sites and applications"
				onKeyDown={moveThroughTree}
				onClick={(e) => {
					if ((e.target as HTMLElement).closest("a[data-tree-row]")) {
						followedFromTree();
					}
				}}
			>
				<Row
					href={applicationsPath()}
					icon="globe"
					label="All applications"
					current={here.page === "applications"}
					tabbable={here.page === "applications" || !marked}
					depth={0}
				/>
				{places === undefined ? (
					<p className="px-2 py-1 text-foreground-subtlest">
						Loading the sites…
					</p>
				) : (
					<>
						{places.unsited.map((app) => applicationRow(app, 0))}
						{places.sites.map(({ site, applications }) => (
							<Branch
								key={site.key}
								open={site.key === siteKey}
								row={(toggle) => (
									<Row
										href={sitePath(site.key)}
										icon="site"
										label={site.name}
										current={here.page === "site" && site.key === siteKey}
										depth={0}
										toggle={toggle}
									/>
								)}
							>
								{applications.map((app) => applicationRow(app, 1))}
							</Branch>
						))}
					</>
				)}
			</div>
		</nav>
	);
}

/**
 * FoldedExplorer is what is left of the explorer while it is hidden: a narrow
 * card beside the page, whose button shows it again.
 */
export function FoldedExplorer({ onShow }: { onShow: () => void }) {
	return (
		<div
			className={cn(
				cardClasses,
				raisedClasses,
				"sticky top-19 flex w-9 flex-none flex-col items-center self-start py-2 max-narrow:hidden",
			)}
		>
			<button
				type="button"
				onClick={onShow}
				aria-label="Show the explorer"
				title="Show the explorer (E)"
				className="grid size-6 place-items-center rounded-control text-foreground-subtlest hover:bg-surface-inset hover:text-foreground"
			>
				<Icon name="chevron" className="size-3.5" />
			</button>
		</div>
	);
}

const openKey = "observatory-explorer-open";

/**
 * followedKey holds, for the pages that are opened next in the same tab, when a
 * row of the tree was last followed.
 */
const followedKey = "observatory-explorer-followed";

/**
 * followedFor is how long after a row of the tree is followed the explorer of
 * the page that opens gives its row the keyboard's focus. A page can draw its
 * explorer more than once as it loads, such as while it is loading and again
 * once it has its data, so each of them takes the focus in that time.
 */
const followedFor = 10_000;

/** followedFromTree records that a row of the tree is being followed. */
function followedFromTree() {
	try {
		window.sessionStorage.setItem(followedKey, String(Date.now()));
	} catch {
		// The focus starts where the browser puts it.
	}
}

/**
 * takeFocusAfterFollowing returns true if the page was opened by following a
 * row of the tree a moment ago, and nothing else has the keyboard's focus, so
 * that the explorer never takes it from anything.
 */
function takeFocusAfterFollowing(): boolean {
	const free =
		document.activeElement === null || document.activeElement === document.body;
	try {
		const at = Number(window.sessionStorage.getItem(followedKey));
		return free && at > 0 && Date.now() - at < followedFor;
	} catch {
		return false;
	}
}

/**
 * useExplorerOpen returns whether the explorer is showing, and a function that
 * shows or hides it. It is as the person last left it, which is showing at
 * first. The E key shows or hides it, when no field has the keyboard's focus,
 * on a page that has the explorer.
 */
export function useExplorerOpen(hasExplorer: boolean): [boolean, () => void] {
	const [open, setOpen] = useState(() => {
		try {
			return window.localStorage.getItem(openKey) !== "false";
		} catch {
			return true;
		}
	});

	const flip = useCallback(() => {
		setOpen((o) => {
			try {
				window.localStorage.setItem(openKey, String(!o));
			} catch {
				// The choice lasts only as long as the page.
			}
			return !o;
		});
	}, []);

	useEffect(() => {
		if (!hasExplorer) {
			return;
		}
		const key = (e: globalThis.KeyboardEvent) => {
			if (
				e.key === "e" &&
				!isTyping(e.target) &&
				!e.metaKey &&
				!e.ctrlKey &&
				!e.altKey
			) {
				e.preventDefault();
				flip();
			}
		};
		document.addEventListener("keydown", key);
		return () => document.removeEventListener("keydown", key);
	}, [flip, hasExplorer]);

	return [open, flip];
}

/** isNoSite returns true for the key that addresses the applications at no site. */
function isNoSite(key: string): boolean {
	return key === "00000000-0000-0000-0000-000000000000";
}

/**
 * moveThroughTree moves the keyboard's focus between the rows of the tree, and
 * folds and unfolds them, as {@link Explorer} says.
 */
function moveThroughTree(e: KeyboardEvent<HTMLElement>) {
	const rows = [
		...e.currentTarget.querySelectorAll<HTMLElement>("[data-tree-row]"),
	];
	const row = (e.target as HTMLElement).closest<HTMLElement>("[data-tree-row]");
	const i = row === null ? -1 : rows.indexOf(row);
	if (row === null || i < 0) {
		return;
	}

	const focus = (r: HTMLElement | undefined) => r?.focus();
	const depth = Number(row.dataset.depth);
	const expanded = row.getAttribute("aria-expanded");
	const toggle = () =>
		row.parentElement
			?.querySelector<HTMLButtonElement>("button[aria-expanded]")
			?.click();

	switch (e.key) {
		case "ArrowDown":
			focus(rows[i + 1]);
			break;
		case "ArrowUp":
			focus(rows[i - 1]);
			break;
		case "Home":
			focus(rows[0]);
			break;
		case "End":
			focus(rows.at(-1));
			break;
		case "ArrowRight":
			if (expanded === "false") {
				toggle();
			} else if (expanded === "true") {
				focus(rows[i + 1]);
			}
			break;
		case "ArrowLeft":
			if (expanded === "true") {
				toggle();
			} else {
				focus(
					rows
						.slice(0, i)
						.reverse()
						.find((r) => Number(r.dataset.depth) < depth),
				);
			}
			break;
		default:
			return;
	}
	e.preventDefault();
}

type Toggle = { open: boolean; flip: () => void };

/** Branch is a row that can be unfolded to show the rows under it. */
function Branch({
	open: initiallyOpen,
	row,
	children,
}: {
	open: boolean;
	row: (toggle: Toggle) => ReactNode;
	children: ReactNode;
}) {
	const [open, setOpen] = useState(initiallyOpen);
	return (
		<div>
			{row({ open, flip: () => setOpen((o) => !o) })}
			{open && (
				// biome-ignore lint/a11y/useSemanticElements: a tree's rows under an item are a group, as the ARIA tree pattern has them, and not the fields of a form
				<div role="group">{children}</div>
			)}
		</div>
	);
}

/**
 * Row is one line of the tree: a link, which is the tree's item, with a button
 * to unfold it if it has rows under it.
 */
function Row({
	href,
	icon,
	label,
	current,
	tabbable = current,
	depth,
	toggle,
}: {
	href: string;
	icon: IconName;
	label: string;
	current: boolean;

	/** True for the row that Tab reaches the tree at. */
	tabbable?: boolean;

	depth: number;
	toggle?: Toggle;
}) {
	return (
		<div
			className={cn(
				"flex items-center gap-1 rounded-control pr-2 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-accent [&_a]:outline-none",
				current
					? "bg-accent-tint font-semibold text-accent"
					: "hover:bg-surface-inset",
			)}
			style={{ paddingLeft: `${depth * 14 + 2}px` }}
		>
			{toggle ? (
				<button
					type="button"
					tabIndex={-1}
					aria-label={toggle.open ? `Fold ${label}` : `Unfold ${label}`}
					aria-expanded={toggle.open}
					onClick={toggle.flip}
					className="grid size-5 flex-none place-items-center rounded text-foreground-subtlest hover:text-foreground"
				>
					<Icon
						name="chevron"
						className={cn(
							"size-3 transition-transform motion-reduce:transition-none",
							toggle.open && "rotate-90",
						)}
					/>
				</button>
			) : (
				<span className="size-5 flex-none" />
			)}
			<a
				href={href}
				role="treeitem"
				aria-level={depth + 1}
				aria-expanded={toggle?.open}
				aria-selected={current}
				aria-current={current ? "page" : undefined}
				data-tree-row
				data-depth={depth}
				// Only one row is in the page's tab order; the arrow keys move between
				// the rest.
				tabIndex={tabbable ? 0 : -1}
				className={cn(
					"flex min-w-0 flex-1 items-center gap-1.5 py-1 no-underline hover:no-underline",
					current ? "text-accent" : "text-foreground-subtle",
				)}
			>
				<Icon name={icon} className="size-4 flex-none" />
				<span className="truncate">{label}</span>
			</a>
		</div>
	);
}
