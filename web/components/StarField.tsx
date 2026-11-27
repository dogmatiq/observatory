import { type CSSProperties, useEffect, useRef, useState } from "react";
import type { SkySite } from "../fixtures/sky.ts";
import { cn } from "../lib/cn.ts";
import type { HandlerKind } from "../model.ts";
import { cardClasses, raisedClasses } from "./MetricTile.tsx";

/**
 * StarField is a sky of every handler that the Observatory sees, one star for
 * each. It is to look at, not to use: nothing in it can be pointed at or
 * pressed, and it has no names.
 *
 * The stars are where they are for a reason, so that what belongs together is
 * drawn together: each site is a galaxy, each application is a cluster of stars
 * inside its site's galaxy, and each handler is a star inside its
 * application's cluster. Each place comes from the key of what it stands for,
 * so as the installation grows, each star keeps its place among the others:
 * a galaxy spreads out, smoothly, as it gains applications, and the galaxies
 * move apart to make room for a new one. The view is fitted to the stars that
 * there are, so a small installation is seen up close, and the view draws back,
 * smoothly, as the sky fills.
 *
 * A star's size and brightness grow with how many messages its handler handles
 * per minute, on a scale that is the same for every installation. A handler
 * with failing messages is orange, and the handlers of an application with no
 * signal are red, so a site that is down is a red galaxy, and an application
 * that is down is a red cluster.
 */
export function StarField({ sites }: { sites: SkySite[] }) {
	const stars = starsOf(sites);
	const view = useEased(viewOf(stars));
	// Stars are drawn a little bigger, against the sky, when the view is close,
	// and a little smaller when it is far, so that they look about the same.
	const scale = (view.w / width) ** 0.4;

	return (
		<section
			role="img"
			aria-label="A sky of every handler that the Observatory sees"
			className={cn(
				cardClasses,
				raisedClasses,
				// The sky is as big as the window below the title bar.
				"h-[calc(100dvh-8rem)] min-h-96",
			)}
		>
			<svg
				viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
				className="size-full"
				aria-hidden="true"
			>
				{stars.map((s) => (
					<circle
						key={s.id}
						r={s.r * scale}
						className={cn(
							"transition-[cx,cy] duration-1000 ease-in-out motion-safe:animate-[sky-in_1500ms_ease-out_both] motion-reduce:transition-none",
							s.twinkles &&
								"motion-safe:animate-[twinkle_var(--twinkle)_ease-in-out_infinite]",
						)}
						style={
							{
								cx: s.x,
								cy: s.y,
								fill: s.color,
								opacity: s.opacity,
								filter: s.glow
									? `drop-shadow(0 0 ${s.r * scale * 2}px ${s.color})`
									: s.blur,
								"--twinkle": s.period,
								animationDelay: s.delay,
							} as CSSProperties
						}
					/>
				))}
			</svg>
		</section>
	);
}

/** The size of the whole sky, in the units of its SVG. */
const width = 1600;
const height = 1000;

interface Point {
	x: number;
	y: number;
}

/** One star of the sky, as it is drawn. */
interface Star extends Point {
	id: string;
	r: number;
	color: string;
	opacity: number;
	glow: boolean;
	blur?: string;
	twinkles: boolean;
	period: string;
	delay: string;
}

/**
 * hash returns a number from 0 to 1 that is the same each time for the same
 * text and salt, and looks random from one to another.
 */
function hash(text: string, salt: string): number {
	let h = 2166136261;
	for (const c of `${salt}:${text}`) {
		h = Math.imul(h ^ c.charCodeAt(0), 16777619);
	}
	h = Math.imul(h ^ (h >>> 15), 2246822507);
	h = Math.imul(h ^ (h >>> 13), 3266489909);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** The key of a site, or of the applications at no site. */
function keyOf(site: SkySite): string {
	return site.site?.key ?? "no site";
}

/**
 * siteCenters returns the middle of each site's galaxy. Each starts near the
 * middle of the sky, in a direction that comes from the site's key, and
 * galaxies that are closer than their sizes allow are pushed apart, so that
 * the galaxies of a few sites sit close together, and those of many spread
 * across the sky.
 */
function siteCenters(sites: SkySite[]): Point[] {
	const radii = sites.map(galaxyRadius);
	const p = sites.map((s) => ({
		x: width / 2 + (hash(keyOf(s), "x") - 0.5) * 80,
		y: height / 2 + (hash(keyOf(s), "y") - 0.5) * 50,
	}));
	for (let round = 0; round < 120; round++) {
		for (let i = 0; i < p.length; i++) {
			for (let j = i + 1; j < p.length; j++) {
				const a = p[i] as Point;
				const b = p[j] as Point;
				const dx = b.x - a.x;
				const dy = b.y - a.y;
				const d = Math.max(Math.hypot(dx, dy), 1);
				const gap = (radii[i] as number) + (radii[j] as number) + 30;
				if (d < gap) {
					const push = (gap - d) / 2 / d;
					a.x -= dx * push;
					a.y -= dy * push;
					b.x += dx * push;
					b.y += dy * push;
				}
			}
		}
		for (const q of p) {
			q.x = Math.min(width * 0.9, Math.max(width * 0.1, q.x));
			q.y = Math.min(height * 0.88, Math.max(height * 0.12, q.y));
		}
	}
	return p;
}

/** galaxyRadius returns the radius of a site's galaxy, which grows with its applications. */
function galaxyRadius(site: SkySite): number {
	return 30 + 15 * Math.sqrt(site.applications.length);
}

/**
 * The color of a star by its handler's kind: white, warmed or cooled a little,
 * so that the sky has the colors of a real one.
 */
const tint: Record<HandlerKind, string> = {
	aggregate: "#fff4e0",
	process: "#e8ecff",
	integration: "#ffe8f0",
	projection: "#eaffff",
};

/**
 * starsOf returns a star for each handler. A site's galaxy is a tilted disc,
 * whose tilt comes from the site's key; each application's cluster is at a
 * place in it that comes from the application's key, more of them nearer the
 * middle; and each handler is a little way from the middle of its cluster, in a
 * direction and at a distance that come from its name.
 */
function starsOf(sites: SkySite[]): Star[] {
	const centers = siteCenters(sites);
	return sites.flatMap((site, i) => {
		const key = keyOf(site);
		const center = centers[i] as Point;
		const tilt = hash(key, "tilt") * Math.PI;
		const flat = 0.45 + 0.25 * hash(key, "flat");
		return site.applications.flatMap((app) => {
			const a = hash(app.key, "angle") * Math.PI * 2;
			const d = galaxyRadius(site) * hash(app.key, "distance") ** 0.75;
			const x0 = Math.cos(a) * d;
			const y0 = Math.sin(a) * d * flat;
			const ax = center.x + x0 * Math.cos(tilt) - y0 * Math.sin(tilt);
			const ay = center.y + x0 * Math.sin(tilt) + y0 * Math.cos(tilt);
			const out = app.nodes === 0;
			return app.handlers.map((h): Star => {
				const id = `${key}/${app.key}/${h.name}`;
				const ha = hash(`${app.key}/${h.name}`, "angle") * Math.PI * 2;
				const hd = 16 * Math.sqrt(hash(`${app.key}/${h.name}`, "distance"));
				// The same scale for every installation, so that a quiet handler is
				// a faint star however quiet the rest of the sky is.
				const activity = Math.log10(1 + h.perMinute);
				const color = out
					? "var(--color-bad)"
					: h.failing > 0
						? "var(--color-failing)"
						: tint[h.kind];
				return {
					id,
					x: ax + Math.cos(ha) * hd,
					y: ay + Math.sin(ha) * hd,
					r: 0.5 + 0.45 * activity,
					color,
					opacity: out ? 0.8 : 0.5 + 0.2 * activity,
					glow: activity > 1.8 || out || h.failing > 0,
					blur:
						app.coverage === undefined
							? undefined
							: `blur(${(1 - app.coverage) * 1.5}px)`,
					twinkles: hash(id, "twinkle") < 0.3,
					period: `${2 + 4 * hash(id, "period")}s`,
					delay: `${-6 * hash(id, "delay")}s`,
				};
			});
		});
	});
}

/**
 * viewOf returns the part of the sky to show: the box around the stars, with a
 * margin, no smaller than a fourteenth of the sky's width, so that one
 * application is seen up close, about a third of the view across.
 */
function viewOf(stars: Star[]): { x: number; y: number; w: number; h: number } {
	if (stars.length === 0) {
		return { x: 0, y: 0, w: width, h: height };
	}
	const minX = Math.min(...stars.map((s) => s.x));
	const maxX = Math.max(...stars.map((s) => s.x));
	const minY = Math.min(...stars.map((s) => s.y));
	const maxY = Math.max(...stars.map((s) => s.y));
	const w = Math.max(maxX - minX + 60, width / 14);
	const h = Math.max(maxY - minY + 60, height / 14);
	return { x: (minX + maxX) / 2 - w / 2, y: (minY + maxY) / 2 - h / 2, w, h };
}

/**
 * useEased returns a box that moves from where it was to `target` over a
 * second and a half each time that `target` changes, so that the view draws
 * back rather than jumps. For a viewer who asks for less motion it is `target`
 * at once.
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
			const t = Math.min(1, (now - start) / 1500);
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
