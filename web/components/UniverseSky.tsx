import {
	type CSSProperties,
	type MouseEvent,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import type { SkyApplication, SkyHandler, SkySite } from "../fixtures/sky.ts";
import { cn } from "../lib/cn.ts";
import { formatCompact, nounFor } from "../lib/format.ts";
import type { Readout } from "../lib/readout.tsx";
import { applicationAtSitePath, sitePath } from "../lib/route.ts";
import type { SiteApplication } from "../model.ts";
import { cardClasses, raisedClasses } from "./MetricTile.tsx";
import { NameLink } from "./NameLink.tsx";
import { ReadoutLines, useReadoutPlace } from "./ReadoutLines.tsx";
import { subsystemColors } from "./subsystems.ts";
import { UniverseView } from "./UniverseView.tsx";

/**
 * How many handlers the universe view draws one by one, at most. Above it, each
 * application is drawn as one star.
 */
const handlerLimit = 400;

/**
 * UniverseSky is the universe view drawn from handlers: each application is a
 * constellation of its handlers, and each site is a cloud of its applications.
 *
 * A handler's star has the color of its kind, as the sticky notes of event
 * storming have, and its size is how many messages it handles per minute. A
 * line joins two handlers of an application when one handles a type of message
 * that the other produces, as the application's configuration says. No line
 * joins handlers of different applications, because nothing says whether one
 * application handles the messages of another. A handler with failing messages has an orange
 * ring. The stars of an application with no signal are red rings, and those of
 * an application with only some nodes sending one are blurred.
 *
 * Where there are more handlers than [handlerLimit], each application is drawn
 * as one star instead, by [UniverseView].
 */
export function UniverseSky({ sites }: { sites: SkySite[] }) {
	const count = sites.reduce(
		(n, s) => n + s.applications.reduce((m, a) => m + a.handlers.length, 0),
		0,
	);
	if (count > handlerLimit) {
		return (
			<UniverseView
				sites={sites.map((s) => ({
					site: s.site,
					applications: s.applications.map(asSiteApplication),
				}))}
			/>
		);
	}
	return <HandlerSky sites={sites} />;
}

/** asSiteApplication returns an application as the site view's figures have it. */
function asSiteApplication(a: SkyApplication): SiteApplication {
	return {
		application: { name: a.name, key: a.key },
		nodes: a.nodes,
		coverage: a.coverage,
		heartbeats: [],
		events: {
			perMinute: a.handlers
				.filter((h) => h.kind === "aggregate")
				.reduce((n, h) => n + h.perMinute, 0),
		},
		queues: {
			messages: 0,
			failing: a.handlers.reduce((n, h) => n + h.failing, 0),
		},
	};
}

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

interface Point {
	x: number;
	y: number;
}

/** routesOf returns the pairs of handlers, by index, where one handles what the other produces. */
function routesOf(handlers: SkyHandler[]): [number, number][] {
	const routes: [number, number][] = [];
	handlers.forEach((from, i) => {
		handlers.forEach((to, j) => {
			if (i !== j && from.produces.some((m) => to.consumes.includes(m))) {
				routes.push([i, j]);
			}
		});
	});
	return routes;
}

/**
 * shapeOf returns where each handler of an application goes, around (0, 0): a
 * few rounds of pulling joined handlers together and pushing every pair apart,
 * from places that are the same each time for the same application.
 */
function shapeOf(app: SkyApplication): Point[] {
	const random = seeded(app.key);
	const n = app.handlers.length;
	const p = app.handlers.map(() => ({
		x: (random() - 0.5) * 60,
		y: (random() - 0.5) * 60,
	}));
	const routes = routesOf(app.handlers);
	for (let round = 0; round < 220; round++) {
		const f = p.map(() => ({ x: 0, y: 0 }));
		for (let i = 0; i < n; i++) {
			for (let j = i + 1; j < n; j++) {
				const a = p[i] as Point;
				const b = p[j] as Point;
				const dx = a.x - b.x;
				const dy = a.y - b.y;
				const d2 = Math.max(dx * dx + dy * dy, 1);
				const push = 900 / d2;
				const d = Math.sqrt(d2);
				(f[i] as Point).x += (dx / d) * push;
				(f[i] as Point).y += (dy / d) * push;
				(f[j] as Point).x -= (dx / d) * push;
				(f[j] as Point).y -= (dy / d) * push;
			}
		}
		for (const [i, j] of routes) {
			const a = p[i] as Point;
			const b = p[j] as Point;
			const dx = b.x - a.x;
			const dy = b.y - a.y;
			const d = Math.max(Math.hypot(dx, dy), 0.01);
			const pull = (d - 26) * 0.04;
			(f[i] as Point).x += (dx / d) * pull;
			(f[i] as Point).y += (dy / d) * pull;
			(f[j] as Point).x -= (dx / d) * pull;
			(f[j] as Point).y -= (dy / d) * pull;
		}
		const step = 1 - round / 260;
		p.forEach((q, i) => {
			q.x += Math.max(-6, Math.min(6, (f[i] as Point).x - q.x * 0.01)) * step;
			q.y += Math.max(-6, Math.min(6, (f[i] as Point).y - q.y * 0.01)) * step;
		});
	}
	const cx = p.reduce((s, q) => s + q.x, 0) / Math.max(n, 1);
	const cy = p.reduce((s, q) => s + q.y, 0) / Math.max(n, 1);
	return p.map((q) => ({ x: q.x - cx, y: q.y - cy }));
}

/** radiusOf returns the radius of a circle around (0, 0) that holds the points. */
function radiusOf(points: Point[], margin: number): number {
	return Math.max(...points.map((q) => Math.hypot(q.x, q.y)), 0) + margin;
}

/**
 * pack returns a center for each circle, around (0, 0), so that no two overlap
 * and they sit close together: the biggest first, and each after it touching
 * one that is placed, at the free place nearest the middle, so that together
 * they are about round.
 */
function pack(radii: number[], gap: number): Point[] {
	const order = radii.map((r, i) => ({ r, i })).sort((a, b) => b.r - a.r);
	const placed: { p: Point; r: number }[] = [];
	const out: Point[] = radii.map(() => ({ x: 0, y: 0 }));
	for (const { r, i } of order) {
		let best: Point = { x: 0, y: 0 };
		if (placed.length > 0) {
			let bestScore = Infinity;
			for (const q of placed) {
				for (let k = 0; k < 36; k++) {
					const a = (k / 36) * Math.PI * 2;
					const d = q.r + r + gap;
					const p = { x: q.p.x + Math.cos(a) * d, y: q.p.y + Math.sin(a) * d };
					const free = placed.every(
						(o) => Math.hypot(p.x - o.p.x, p.y - o.p.y) >= o.r + r + gap - 0.01,
					);
					const score = Math.hypot(p.x, p.y);
					if (free && score < bestScore) {
						best = p;
						bestScore = score;
					}
				}
			}
		}
		placed.push({ p: best, r });
		out[i] = best;
	}
	return out;
}

/** The name of a site, as the view shows it. */
function siteName(site: SkySite): string {
	return site.site?.name ?? "no site";
}

interface Laid {
	site: SkySite;
	cx: number;
	cy: number;

	/** Half the width and half the height of the box around the site's applications. */
	rx: number;
	ry: number;
	apps: {
		app: SkyApplication;
		cx: number;
		cy: number;
		r: number;
		stars: Point[];
	}[];
}

/** layOut returns where each site, application and handler goes. */
function layOut(
	sites: SkySite[],
	aspect: number,
): {
	laid: Laid[];
	box: { x: number; y: number; w: number; h: number };
} {
	const groups = sites.map((site) => {
		const shapes = site.applications.map(shapeOf);
		const radii = shapes.map((s) => radiusOf(s, 22));
		const centers = pack(radii, 10);
		const apps = site.applications.map((app, i) => ({
			app,
			cx: (centers[i] as Point).x,
			cy: (centers[i] as Point).y,
			r: radii[i] as number,
			stars: shapes[i] as Point[],
		}));
		// The applications are moved so that the box around them is centred on
		// (0, 0).
		const left = Math.min(...apps.map((a) => a.cx - a.r));
		const right = Math.max(...apps.map((a) => a.cx + a.r));
		const top = Math.min(...apps.map((a) => a.cy - a.r));
		const bottom = Math.max(...apps.map((a) => a.cy + a.r));
		const mx = (left + right) / 2;
		const my = (top + bottom) / 2;
		return {
			site,
			apps: apps.map((a) => ({ ...a, cx: a.cx - mx, cy: a.cy - my })),
			rx: (right - left) / 2 + 20,
			ry: (bottom - top) / 2 + 20,
		};
	});

	// The sites are side by side, in rows, each row centred. Of the widths of
	// row that could be chosen, the one whose sky fills the most of the view is
	// chosen, given the view's width over its height, `aspect`.
	const widest = Math.max(...groups.map((g) => 2 * g.rx));
	const total = groups.reduce((n, g) => n + 2 * g.rx, 0);
	let best = arrange(groups, widest);
	for (let width = widest + 50; width <= total + 50; width += 50) {
		const next = arrange(groups, width);
		const size = (b: { w: number; h: number }) => Math.max(b.w, aspect * b.h);
		if (size(next.box) < size(best.box)) {
			best = next;
		}
	}
	return best;
}

/** A site's applications, placed around (0, 0), and the half-sizes of the box around them. */
interface Group {
	site: SkySite;
	apps: Laid["apps"];
	rx: number;
	ry: number;
}

/** arrange returns the sites placed in rows no wider than `width`, and the box around them. */
function arrange(
	groups: Group[],
	width: number,
): { laid: Laid[]; box: { x: number; y: number; w: number; h: number } } {
	const rows: Group[][] = [[]];
	let used = 0;
	for (const g of groups) {
		const row = rows[rows.length - 1] as Group[];
		if (used + 2 * g.rx > width && row.length > 0) {
			rows.push([g]);
			used = 2 * g.rx;
		} else {
			row.push(g);
			used += 2 * g.rx;
		}
	}
	const laid: Laid[] = [];
	let top = 0;
	for (const row of rows) {
		const rowWidth = row.reduce((s, g) => s + 2 * g.rx, 0);
		let x = -rowWidth / 2;
		const h = Math.max(...row.map((g) => 2 * g.ry));
		for (const g of row) {
			const cx = x + g.rx;
			const cy = top + h / 2;
			laid.push({
				site: g.site,
				cx,
				cy,
				rx: g.rx,
				ry: g.ry,
				apps: g.apps.map((a) => ({ ...a, cx: cx + a.cx, cy: cy + a.cy })),
			});
			x += 2 * g.rx;
		}
		// Each row leaves room above it for the names of its sites.
		top += h + 70;
	}
	// The sky is cut to what is drawn in it: the applications, and the name of each
	// site above its applications.
	const apps = laid.flatMap((l) => l.apps);
	const named = laid.filter((l) => l.site.site !== undefined);
	const minX = Math.min(...apps.map((a) => a.cx - a.r)) - 20;
	const maxX = Math.max(...apps.map((a) => a.cx + a.r)) + 20;
	const minY =
		Math.min(
			...apps.map((a) => a.cy - a.r),
			...named.map((l) => Math.min(...l.apps.map((a) => a.cy - a.r)) - 40),
		) - 10;
	const maxY = Math.max(...apps.map((a) => a.cy + a.r)) + 10;
	// A small sky is drawn no smaller than a medium one is wide, so that its stars
	// keep their size.
	const w = Math.max(maxX - minX, 560);
	const h = Math.max(maxY - minY, 300);
	return {
		laid,
		box: { x: (minX + maxX) / 2 - w / 2, y: (minY + maxY) / 2 - h / 2, w, h },
	};
}

/**
 * useAspect returns the width over the height of an element, to the nearest
 * tenth, as it is now, and again each time that it changes.
 */
function useAspect(element: { current: HTMLElement | null }): number {
	const [aspect, setAspect] = useState(1.6);
	useEffect(() => {
		const target = element.current;
		if (target === null) {
			return;
		}
		const measure = () => {
			const { width, height } = target.getBoundingClientRect();
			if (width > 0 && height > 0) {
				setAspect(Math.round((width / height) * 10) / 10);
			}
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(target);
		return () => observer.disconnect();
	}, [element]);
	return aspect;
}

/**
 * useEased returns a box that moves from where it was to `target` over 700
 * milliseconds each time that `target` changes, so that the view zooms rather
 * than jumps. For a viewer who asks for less motion it is `target` at once.
 */
function useEased(target: { x: number; y: number; w: number; h: number }) {
	const [box, setBox] = useState(target);
	const from = useRef(target);
	const key = `${target.x} ${target.y} ${target.w} ${target.h}`;

	// biome-ignore lint/correctness/useExhaustiveDependencies: the key stands for the target
	useEffect(() => {
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
			setBox(target);
			from.current = target;
			return;
		}
		const start = performance.now();
		const begin = from.current;
		let frame = requestAnimationFrame(function step(now) {
			const t = Math.min(1, (now - start) / 700);
			const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
			const next = {
				x: begin.x + (target.x - begin.x) * e,
				y: begin.y + (target.y - begin.y) * e,
				w: begin.w + (target.w - begin.w) * e,
				h: begin.h + (target.h - begin.h) * e,
			};
			setBox(next);
			from.current = next;
			if (t < 1) {
				frame = requestAnimationFrame(step);
			}
		});
		return () => cancelAnimationFrame(frame);
	}, [key]);

	return box;
}

/** The color of each kind of handler, as a CSS color. */
const kindColor = {
	aggregate: "var(--color-sticky-aggregate)",
	process: "var(--color-sticky-process)",
	integration: "var(--color-sticky-integration)",
	projection: "var(--color-sticky-projection)",
};

/** HandlerSky draws every handler as a star, as [UniverseSky] says. */
function HandlerSky({ sites }: { sites: SkySite[] }) {
	const { readout, shown, setReadout } = useReadoutPlace();
	// The sky is laid out to fill the view, whose shape is measured.
	const view = useRef<HTMLElement>(null);
	const aspect = useAspect(view);
	const { laid, box: target } = useMemo(
		() => layOut(sites, aspect),
		[sites, aspect],
	);
	const box = useEased(target);
	const busiest = Math.max(
		1,
		...sites.flatMap((s) =>
			s.applications.flatMap((a) => a.handlers.map((h) => h.perMinute)),
		),
	);

	// On a screen that is touched, the first tap on a star shows its readout, and
	// a second tap opens its application. A tap anywhere else ends it.
	const [tapped, setTapped] = useState<string>();
	const touched = useRef(false);
	useEffect(() => {
		if (tapped === undefined) {
			return;
		}
		const onPointerDown = (event: globalThis.PointerEvent) => {
			if (
				event.pointerType === "touch" &&
				!(event.target as Element).closest("[data-star]")
			) {
				setTapped(undefined);
				setReadout(undefined);
			}
		};
		document.addEventListener("pointerdown", onPointerDown);
		return () => document.removeEventListener("pointerdown", onPointerDown);
	}, [tapped, setReadout]);

	return (
		<section
			ref={view}
			aria-label="Universe"
			className={cn(
				cardClasses,
				raisedClasses,
				subsystemColors.cluster,
				// The view is as big as the window below the title bar, whatever is in
				// it, and the sky is fitted inside it.
				"h-[calc(100dvh-8rem)] min-h-96 p-5",
			)}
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
			<svg
				viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
				className="size-full"
			>
				<title>Sites</title>
				<defs>
					<radialGradient id="nebula">
						<stop offset="0%" stopColor="var(--color-fg)" stopOpacity={0.07} />
						<stop offset="70%" stopColor="var(--color-fg)" stopOpacity={0.03} />
						<stop offset="100%" stopColor="var(--color-fg)" stopOpacity={0} />
					</radialGradient>
				</defs>
				{laid.map((l) =>
					l.site.site ? (
						<ellipse
							key={l.site.site.key}
							className="transition-[cx,cy,rx,ry] duration-700 ease-in-out motion-safe:animate-[sky-in_900ms_ease-out_both] motion-reduce:transition-none"
							style={{ cx: l.cx, cy: l.cy, rx: l.rx * 1.1, ry: l.ry * 1.1 }}
							fill="url(#nebula)"
						/>
					) : null,
				)}
				{laid.map((l) => (
					<g key={l.site.site?.key ?? "none"}>
						{l.apps.map((a) => (
							<Constellation
								key={a.app.key}
								site={l.site}
								app={a.app}
								cx={a.cx}
								cy={a.cy}
								r={a.r}
								stars={a.stars}
								busiest={busiest}
								onPoint={(r) => {
									if (!touched.current) {
										setReadout(r);
									}
								}}
								onTouch={() => {
									touched.current = true;
								}}
								onPress={(id, r, event) => {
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
						))}
						<g
							className="transition-transform duration-700 ease-in-out motion-reduce:transition-none"
							style={{
								transform: `translate(${l.cx}px, ${Math.min(...l.apps.map((a) => a.cy - a.r)) - 36}px)`,
							}}
						>
							<SiteName site={l.site} x={0} y={0} />
						</g>
					</g>
				))}
			</svg>
		</section>
	);
}

/**
 * Constellation draws one application: its handlers as stars, joined where one
 * handles what another produces, and its name under them, as the link to its
 * view.
 */
function Constellation({
	site,
	app,
	cx,
	cy,
	r,
	stars,
	busiest,
	onPoint,
	onTouch,
	onPress,
}: {
	site: SkySite;
	app: SkyApplication;
	cx: number;
	cy: number;
	r: number;
	stars: Point[];
	busiest: number;
	onPoint: (r: Readout | undefined) => void;
	onTouch: () => void;
	onPress: (id: string, r: Readout, event: MouseEvent) => void;
}) {
	const out = app.nodes === 0;
	const routes = routesOf(app.handlers);
	const at = (i: number) => stars[i] as Point;
	const blur =
		app.coverage === undefined
			? undefined
			: `blur(${(1 - app.coverage) * 2}px)`;

	// The constellation glides to a new place when the sky is laid out again, and
	// fades in when it first appears.
	return (
		<g
			className="transition-transform duration-700 ease-in-out motion-safe:animate-[sky-in_900ms_ease-out_both] motion-reduce:transition-none"
			style={{ transform: `translate(${cx}px, ${cy}px)`, filter: blur }}
		>
			{routes.map(([i, j]) => {
				const a = at(i);
				const b = at(j);
				return (
					<line
						key={`${i}-${j}`}
						x1={a.x}
						y1={a.y}
						x2={b.x}
						y2={b.y}
						className="stroke-fg"
						strokeOpacity={out ? 0.1 : 0.25}
						strokeWidth={0.7}
					/>
				);
			})}
			{app.handlers.map((h, i) => {
				const p = at(i);
				const size = 1.6 + 4 * Math.sqrt(h.perMinute / busiest);
				const id = `${app.key}-${h.name}`;
				const readout: Readout = out
					? { subject: `${h.name} ${h.kind}`, figure: "no signal" }
					: h.failing > 0
						? {
								subject: `${h.name} ${h.kind}`,
								figure: formatCompact(h.failing),
								unit: "failing",
							}
						: {
								subject: `${h.name} ${h.kind}`,
								figure: formatCompact(h.perMinute),
								unit: "handled/min",
							};
				return (
					<a
						key={h.name}
						data-star=""
						href={applicationAtSitePath(site.site?.key, app.key)}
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
						onClick={(e) => onPress(id, readout, e)}
						className="group/star outline-none"
					>
						<title>{`${h.name} ${h.kind}, in ${app.name}`}</title>
						<circle
							cx={p.x}
							cy={p.y}
							r={Math.max(size + 5, 8)}
							fill="transparent"
						/>
						{out ? (
							<circle
								cx={p.x}
								cy={p.y}
								r={2.6}
								fill="none"
								className="stroke-bad"
								strokeWidth={1.2}
							/>
						) : (
							<>
								{h.failing > 0 && (
									<circle
										cx={p.x}
										cy={p.y}
										r={size + 3}
										fill="none"
										className="stroke-failing"
										strokeWidth={1.4}
									/>
								)}
								<circle
									cx={p.x}
									cy={p.y}
									r={size}
									className="transition-[r] duration-150 group-hover/star:[r:calc(var(--r)*1.6)] group-focus-visible/star:[r:calc(var(--r)*1.6)]"
									style={
										{
											"--r": `${size}px`,
											fill: kindColor[h.kind],
											filter: `drop-shadow(0 0 ${1.5 + size}px ${kindColor[h.kind]})`,
										} as CSSProperties
									}
								/>
							</>
						)}
					</a>
				);
			})}
			<AppName site={site} app={app} x={0} y={r - 18} />
		</g>
	);
}

/** AppName is an application's name, as the link to its view, centred on x. */
function AppName({
	site,
	app,
	x,
	y,
}: {
	site: SkySite;
	app: SkyApplication;
	x: number;
	y: number;
}) {
	const out = app.nodes === 0;
	return (
		<foreignObject x={x - 90} y={y} width={180} height={34}>
			<div className="flex flex-col items-center">
				<NameLink
					href={applicationAtSitePath(site.site?.key, app.key)}
					className="text-[10px] font-semibold tracking-[0.04em] text-fg-soft"
				>
					{app.name}
				</NameLink>
				{out && (
					<span className="text-[9px] font-semibold text-bad">no signal</span>
				)}
			</div>
		</foreignObject>
	);
}

/** SiteName is a site's name, as the link to its view, over how many applications it has, centred on x. */
function SiteName({ site, x, y }: { site: SkySite; x: number; y: number }) {
	if (site.site === undefined) {
		return null;
	}
	const n = site.applications.length;
	return (
		<foreignObject x={x - 110} y={y} width={220} height={36}>
			<div className="flex flex-col items-center">
				<NameLink
					href={sitePath(site.site.key)}
					className="text-[11px] font-bold tracking-[0.08em] uppercase"
				>
					{siteName(site)}
				</NameLink>
				<span className="text-[10px] text-muted">
					{n} {nounFor(n, "application", "applications")}
				</span>
			</div>
		</foreignObject>
	);
}
