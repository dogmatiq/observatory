import {
	type CSSProperties,
	type MouseEvent,
	type ReactNode,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import type { UniverseSite } from "../fixtures/universe.ts";
import { cn } from "../lib/cn.ts";
import { formatCompact, nounFor } from "../lib/format.ts";
import type { Readout } from "../lib/readout.tsx";
import { applicationAtSitePath, sitePath } from "../lib/route.ts";
import type { SiteApplication } from "../model.ts";
import { cardClasses, raisedClasses } from "./MetricTile.tsx";
import { NameLink } from "./NameLink.tsx";
import { ReadoutLines, useReadoutPlace } from "./ReadoutLines.tsx";
import { subsystemColors } from "./subsystems.ts";

/**
 * UniverseView is the view of every site that the Observatory sees, with each of
 * the site's applications drawn as a star, and each site as a patch of stars,
 * in rows. It is how the universe view is drawn when there are too many
 * handlers to draw one by one.
 *
 * A star's size is how many events its application records per minute. A star
 * is orange while its application has failing messages, and a red ring while
 * there is no signal from it. It is blurred while only some of the application's
 * nodes send a signal. Pointing at a star shows the application's name and a
 * figure in the view's readout, and pressing it opens the application's view. On
 * a screen that is touched, the first tap on a star shows the readout, and a
 * second tap opens the view. Each site's name links to the site's view.
 */
export function UniverseView({ sites }: { sites: UniverseSite[] }) {
	const { readout, shown, setReadout } = useReadoutPlace();

	// The star that a finger has tapped once, whose readout is shown. A second
	// tap on it opens its application's view.
	const [tapped, setTapped] = useState<string>();
	const touched = useRef(false);

	// A tap anywhere but on a star ends what a tap on a star began.
	useEffect(() => {
		if (tapped === undefined) {
			return;
		}
		const onPointerDown = (event: globalThis.PointerEvent) => {
			const target = event.target as Element;
			if (event.pointerType === "touch" && !target.closest("[data-star]")) {
				setTapped(undefined);
				setReadout(undefined);
			}
		};
		document.addEventListener("pointerdown", onPointerDown);
		return () => document.removeEventListener("pointerdown", onPointerDown);
	}, [tapped, setReadout]);

	const busiest = Math.max(
		1,
		...sites.flatMap((s) =>
			s.applications.map((a) => a.events?.perMinute ?? 0),
		),
	);

	const star: StarOf = (site, app, x, y) => {
		const id = `${site.site?.key ?? "none"}-${app.application.key}`;
		return (
			<Star
				key={id}
				site={site}
				app={app}
				x={x}
				y={y}
				busiest={busiest}
				onPoint={(r) => {
					if (!touched.current) {
						setReadout(r);
					}
				}}
				onTouch={() => {
					touched.current = true;
				}}
				onPress={(r, event) => {
					if (!touched.current) {
						return;
					}
					touched.current = false;
					if (tapped !== id) {
						event.preventDefault();
						setTapped(id);
						setReadout(r);
					}
				}}
			/>
		);
	};

	return (
		<section
			aria-label="Universe"
			className={cn(cardClasses, raisedClasses, subsystemColors.cluster, "p-5")}
		>
			<span
				aria-hidden="true"
				className={cn(
					"pointer-events-none absolute top-4 right-5 z-10 grid text-right text-xs leading-snug whitespace-nowrap tabular-nums transition-opacity duration-200",
					readout ? "opacity-100" : "opacity-0",
				)}
			>
				{shown && <ReadoutLines readout={shown} />}
			</span>
			<Constellations sites={sites} star={star} />
		</section>
	);
}

type StarOf = (
	site: UniverseSite,
	app: SiteApplication,
	x: number,
	y: number,
) => ReactNode;

/**
 * seeded returns a function that gives the same numbers between 0 and 1, in the
 * same order, for the same seed.
 */
function seeded(seed: string): () => number {
	let state = 2166136261;
	for (const c of seed) {
		state = Math.imul(state ^ c.charCodeAt(0), 16777619);
	}
	return () => {
		state = Math.imul(state ^ (state >>> 15), 2246822507) >>> 0;
		state = Math.imul(state ^ (state >>> 13), 3266489909) >>> 0;
		return ((state ^ (state >>> 16)) >>> 0) / 4294967296;
	};
}

/** The name of a site, as the view shows it. */
function siteName(site: UniverseSite): string {
	return site.site?.name ?? "no site";
}

/** How many of a site's applications have no signal. */
function outOf(site: UniverseSite): number {
	return site.applications.filter((a) => a.nodes === 0).length;
}

/** Star draws one application as a star in an SVG, at the given place. */
function Star({
	site,
	app,
	x,
	y,
	busiest,
	onPoint,
	onTouch,
	onPress,
}: {
	site: UniverseSite;
	app: SiteApplication;
	x: number;
	y: number;
	busiest: number;
	onPoint: (r: Readout | undefined) => void;
	onTouch: () => void;
	onPress: (r: Readout, event: MouseEvent) => void;
}) {
	const out = app.nodes === 0;
	const failing = (app.queues?.failing ?? 0) > 0;
	const rate = app.events?.perMinute ?? 0;
	// A star that needs attention is never so small that it can't be seen.
	const r = out
		? 3.2
		: Math.max(failing ? 2.8 : 0, 1.1 + 4.2 * Math.sqrt(rate / busiest));
	const subject = `${app.application.name} application`;
	const readout: Readout = out
		? { subject, figure: "no signal" }
		: failing
			? {
					subject,
					figure: formatCompact(app.queues?.failing ?? 0),
					unit: "failing",
				}
			: { subject, figure: formatCompact(rate), unit: "events/min" };
	const blur =
		app.coverage === undefined
			? undefined
			: `blur(${(1 - app.coverage) * 2.5}px)`;
	const glow =
		rate / busiest > 0.25 || failing
			? `drop-shadow(0 0 ${2 + r}px ${failing ? "var(--color-failing)" : "var(--color-fg)"})`
			: undefined;

	return (
		<a
			data-star=""
			href={applicationAtSitePath(site.site?.key, app.application.key)}
			onPointerDown={(e) => {
				if (e.pointerType === "touch") {
					onTouch();
				}
			}}
			onPointerEnter={(e) => {
				if (e.pointerType !== "touch") {
					onPoint(readout);
				}
			}}
			onPointerLeave={(e) => {
				if (e.pointerType !== "touch") {
					onPoint(undefined);
				}
			}}
			onFocus={() => onPoint(readout)}
			onBlur={() => onPoint(undefined)}
			onClick={(e) => onPress(readout, e)}
			className="group/star outline-none"
		>
			<title>{`${app.application.name}, at ${siteName(site)}`}</title>
			<circle cx={x} cy={y} r={Math.max(r + 5, 8)} fill="transparent" />
			{out ? (
				<circle
					cx={x}
					cy={y}
					r={r}
					fill="none"
					className="stroke-bad"
					strokeWidth={1.4}
				/>
			) : (
				<circle
					cx={x}
					cy={y}
					r={r}
					className={cn(
						failing ? "fill-failing" : "fill-fg",
						"transition-[r] duration-150 group-hover/star:[r:calc(var(--r)*1.6)] group-focus-visible/star:[r:calc(var(--r)*1.6)]",
					)}
					style={
						{
							"--r": `${r}px`,
							filter: [blur, glow].filter(Boolean).join(" ") || undefined,
						} as CSSProperties
					}
				/>
			)}
		</a>
	);
}

/** The width and height of a site's name and count, in the units of the SVG. */
const labelWidth = 200;
const labelHeight = 40;

/**
 * SiteLabel is a site's name, as the link to the site's view, over the number
 * of its applications that are sending a signal, with those that aren't set
 * apart in red. Its top is at `y`, and it is aligned on `x` as `align` says.
 */
function SiteLabel({
	site,
	x,
	y,
	align = "center",
}: {
	site: UniverseSite;
	x: number;
	y: number;
	align?: "left" | "center" | "right";
}) {
	const out = outOf(site);
	const total = site.applications.length;
	const left =
		align === "left"
			? x
			: align === "right"
				? x - labelWidth
				: x - labelWidth / 2;
	return (
		<foreignObject x={left} y={y} width={labelWidth} height={labelHeight}>
			<div
				className={cn(
					"flex flex-col",
					align === "left"
						? "items-start"
						: align === "right"
							? "items-end"
							: "items-center",
				)}
			>
				<NameLink
					href={sitePath(site.site?.key)}
					className="text-[11px] font-bold tracking-[0.08em] uppercase"
				>
					{siteName(site)}
				</NameLink>
				<span className="text-[10px] text-muted tabular-nums">
					{total - out}
					{out > 0 && <span className="font-semibold text-bad"> +{out}</span>}{" "}
					{nounFor(total, "application", "applications")}
				</span>
			</div>
		</foreignObject>
	);
}

/**
 * placeIn returns places for `count` stars, scattered inside a circle of radius
 * `r` around (cx, cy), as far apart as `gap` where they can be, the same each
 * time for the same seed.
 */
function placeIn(
	count: number,
	cx: number,
	cy: number,
	r: number,
	gap: number,
	seed: string,
): { x: number; y: number }[] {
	const random = seeded(seed);
	const places: { x: number; y: number }[] = [];
	for (let i = 0; i < count; i++) {
		let best = { x: cx, y: cy };
		let bestGap = -1;
		for (let t = 0; t < 30; t++) {
			const a = random() * Math.PI * 2;
			const d = Math.sqrt(random()) * r;
			const p = { x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d * 0.8 };
			const near = Math.min(
				Infinity,
				...places.map((q) => Math.hypot(p.x - q.x, p.y - q.y)),
			);
			if (near > bestGap) {
				best = p;
				bestGap = near;
			}
			if (near >= gap) {
				break;
			}
		}
		places.push(best);
	}
	return places;
}

/**
 * Dust is faint dots behind the stars, which stand for no application, so that
 * the space between the sites looks like sky.
 */
function Dust({ width, height }: { width: number; height: number }) {
	const dots = useMemo(() => {
		const random = seeded("dust");
		return Array.from({ length: Math.round((width * height) / 6000) }, () => ({
			x: random() * width,
			y: random() * height,
			r: 0.4 + random() * 0.5,
			o: 0.12 + random() * 0.18,
		}));
	}, [width, height]);
	return (
		<g>
			{dots.map((d) => (
				<circle
					key={`${d.x}-${d.y}`}
					cx={d.x}
					cy={d.y}
					r={d.r}
					className="fill-fg"
					opacity={d.o}
				/>
			))}
		</g>
	);
}

/**
 * Constellations draws each site as a patch of stars, one for each of its
 * applications, whose size grows with how many there are, with its busiest few
 * stars joined by faint lines, and the site's name under it. The sites are in
 * rows, in the order given, as many to a row as fit.
 */
function Constellations({
	sites,
	star,
}: {
	sites: UniverseSite[];
	star: StarOf;
}) {
	const width = 1000;
	const radii = sites.map((s) => 24 + 10.5 * Math.sqrt(s.applications.length));
	const boxOf = (r: number) => Math.max(2 * r, labelWidth) + 30;

	// Each site takes a box as wide as its patch or its label, and the boxes
	// fill rows from the left, each row centred.
	const rows: number[][] = [[]];
	let used = 0;
	radii.forEach((r, i) => {
		const w = boxOf(r);
		const row = rows[rows.length - 1] as number[];
		if (used + w > width && row.length > 0) {
			rows.push([i]);
			used = w;
		} else {
			row.push(i);
			used += w;
		}
	});
	const rowHeights = rows.map(
		(row) => Math.max(...row.map((i) => 1.6 * (radii[i] as number))) + 80,
	);
	const height = rowHeights.reduce((a, b) => a + b, 0) + 20;

	const placed: { site: UniverseSite; cx: number; cy: number; r: number }[] =
		[];
	let top = 20;
	rows.forEach((row, k) => {
		const widths = row.map((i) => boxOf(radii[i] as number));
		let x = (width - widths.reduce((a, b) => a + b, 0)) / 2;
		const rowHeight = rowHeights[k] as number;
		row.forEach((i, j) => {
			const w = widths[j] as number;
			placed.push({
				site: sites[i] as UniverseSite,
				cx: x + w / 2,
				cy: top + (rowHeight - 60) / 2 + (j % 2 === 0 ? -6 : 6),
				r: radii[i] as number,
			});
			x += w;
		});
		top += rowHeight;
	});

	return (
		<svg viewBox={`0 0 ${width} ${height}`} className="w-full">
			<title>Sites</title>
			<Dust width={width} height={height} />
			{placed.map(({ site, cx, cy, r }) => {
				const places = placeIn(
					site.applications.length,
					cx,
					cy,
					r,
					11,
					siteName(site),
				);
				// The busiest few are joined, each to the nearest of those before it.
				const figure = site.applications
					.map((a, j) => ({ rate: a.events?.perMinute ?? 0, p: places[j] }))
					.sort((a, b) => b.rate - a.rate)
					.slice(0, Math.min(7, site.applications.length))
					.map((s) => s.p as { x: number; y: number });
				const lines = figure.slice(1).map((p, j) => {
					const before = figure.slice(0, j + 1);
					const q = before.reduce((m, c) =>
						Math.hypot(c.x - p.x, c.y - p.y) < Math.hypot(m.x - p.x, m.y - p.y)
							? c
							: m,
					);
					return { p, q };
				});
				return (
					<g key={site.site?.key ?? "none"}>
						{lines.map(({ p, q }) => (
							<line
								key={`${p.x}-${q.x}`}
								x1={p.x}
								y1={p.y}
								x2={q.x}
								y2={q.y}
								className="stroke-fg"
								strokeOpacity={0.22}
								strokeWidth={0.8}
							/>
						))}
						{site.applications.map((a, j) => {
							const p = places[j] as { x: number; y: number };
							return star(site, a, p.x, p.y);
						})}
						<SiteLabel site={site} x={cx} y={cy + r * 0.8 + 12} />
					</g>
				);
			})}
		</svg>
	);
}
