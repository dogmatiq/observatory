import { useMemo, useRef } from "react";
import type { SkySite } from "../fixtures/sky.ts";
import { approach, hash, keyOf, starsOf } from "../lib/sky.ts";
import {
	glow,
	night,
	type Painter,
	SkyCanvas,
	starColors,
} from "./SkyCanvas.tsx";

/**
 * Pulsars is the universe view as a sky of pulsars: every handler is a star
 * that pulses, faster the busier its handler is. It is to look at, not to use.
 *
 * Each site is a galaxy, each application a cluster of stars in its site's
 * galaxy, and each handler a star in its application's cluster, each at a
 * place that comes from its key, so what belongs together is drawn together,
 * and an outage shows as a red cluster or galaxy. The view is fitted to the
 * stars that there are, so a small installation is seen up close, and the view
 * draws back smoothly as the sky fills. A new star fades in.
 *
 * For a viewer who asks for less motion, the stars don't pulse.
 */
export function Pulsars({
	sites,
	tour = false,
}: {
	sites: SkySite[];

	/**
	 * True to show the sky as through a telescope, which turns from one point of
	 * interest to the next, as [pointsOf] gives them, rather than showing the
	 * whole sky.
	 */
	tour?: boolean;
}) {
	const stars = useMemo(() => starsOf(sites), [sites]);
	const places = useMemo(() => galaxies(sites), [sites]);
	const points = useMemo(() => pointsOf(sites, places), [sites, places]);

	// The part of the sky that is shown, as it is drawn now, which moves toward
	// its target each frame; and when each star was first drawn.
	const view = useRef<Box | undefined>(undefined);
	const born = useRef(new Map<string, number>());
	const moved = useRef(new Map<string, { x: number; y: number }>());
	const last = useRef(0);

	const paint: Painter = (g, t, { width, height }, still) => {
		const dt = Math.min(100, t - last.current);
		last.current = t;
		const whole = fitView(stars.map((s) => places.get(s.id) ?? { x: 0, y: 0 }));
		// The telescope stays on each point of interest for nine seconds, and the
		// first is always the whole sky.
		const point = tour
			? points[Math.floor(t / 9000) % Math.max(points.length, 1)]
			: undefined;
		const target = point?.box ?? whole;
		const v = view.current;
		view.current =
			v === undefined || still
				? target
				: {
						x: approach(v.x, target.x, dt),
						y: approach(v.y, target.y, dt),
						w: approach(v.w, target.w, dt),
						h: approach(v.h, target.h, dt),
					};
		const box = view.current;
		const scale = Math.min(width / box.w, height / box.h);
		const ox = width / 2 - (box.x + box.w / 2) * scale;
		const oy = height / 2 - (box.y + box.h / 2) * scale;
		// Stars are bigger when the view is close, but less than the view is.
		const size = scale ** 0.6;

		g.fillStyle = night;
		g.fillRect(0, 0, width, height);
		for (const s of stars) {
			let b = born.current.get(s.id);
			if (b === undefined) {
				b = t;
				born.current.set(s.id, b);
			}
			const fade = still ? 1 : Math.min(1, (t - b) / 1500);
			// A star glides to its new place when its galaxy grows or moves.
			const goal = places.get(s.id) ?? { x: 0, y: 0 };
			const was = moved.current.get(s.id) ?? goal;
			const p = still
				? goal
				: { x: approach(was.x, goal.x, dt), y: approach(was.y, goal.y, dt) };
			moved.current.set(s.id, p);

			// A pulse is a quick brightening that dies away, as often as the handler
			// is busy: from once in five seconds to about three times a second.
			const rate = 0.2 + 0.8 * s.activity;
			const phase = (t / 1000) * rate + hash(s.id, "phase");
			const pulse = still ? 0.4 : Math.exp(-6 * (phase - Math.floor(phase)));
			const r = (2 + 1.6 * s.activity) * size * (0.7 + 0.6 * pulse);
			const color =
				s.state === "out"
					? starColors.out
					: s.state === "failing"
						? starColors.failing
						: starColors[s.kind];
			g.globalAlpha =
				fade *
				(s.state === "ok" ? 0.25 + 0.15 * s.activity + 0.4 * pulse : 0.9) *
				(s.coverage ?? 1);
			g.drawImage(
				glow(color),
				ox + p.x * scale - r,
				oy + p.y * scale - r,
				r * 2,
				r * 2,
			);
		}
		g.globalAlpha = 1;

		if (tour) {
			eyepiece(g, width, height);
			if (point?.label) {
				g.font = "500 13px 'IBM Plex Sans', sans-serif";
				g.fillStyle = "rgba(220, 228, 240, 0.6)";
				g.textAlign = "center";
				g.fillText(point.label, width / 2, height - 28);
			}
		}
	};

	return (
		<SkyCanvas
			label={
				tour
					? "A telescope that turns from one point of interest to the next, in a sky of every handler that the Observatory sees"
					: "Pulsars, one for every handler that the Observatory sees"
			}
			paint={paint}
		/>
	);
}

interface Box {
	x: number;
	y: number;
	w: number;
	h: number;
}

/**
 * galaxies returns where each star is: each site's galaxy is a tilted disc
 * near the middle of the sky, pushed apart from the others by its size; each
 * application's cluster is at a place in it that comes from the application's
 * key; and each handler is a little way from the middle of its cluster.
 */
function galaxies(sites: SkySite[]): Map<string, { x: number; y: number }> {
	const radius = (s: SkySite) => 30 + 15 * Math.sqrt(s.applications.length);
	const centers = sites.map((s) => ({
		x: (hash(keyOf(s), "x") - 0.5) * 80,
		y: (hash(keyOf(s), "y") - 0.5) * 50,
	}));
	for (let round = 0; round < 120; round++) {
		for (let i = 0; i < centers.length; i++) {
			for (let j = i + 1; j < centers.length; j++) {
				const a = centers[i] as { x: number; y: number };
				const b = centers[j] as { x: number; y: number };
				const dx = b.x - a.x;
				const dy = b.y - a.y;
				const d = Math.max(Math.hypot(dx, dy), 1);
				const gap =
					radius(sites[i] as SkySite) + radius(sites[j] as SkySite) + 30;
				if (d < gap) {
					const push = (gap - d) / 2 / d;
					a.x -= dx * push;
					a.y -= dy * push;
					b.x += dx * push;
					b.y += dy * push;
				}
			}
		}
	}

	const out = new Map<string, { x: number; y: number }>();
	sites.forEach((site, i) => {
		const key = keyOf(site);
		const c = centers[i] as { x: number; y: number };
		const tilt = hash(key, "tilt") * Math.PI;
		const flat = 0.45 + 0.25 * hash(key, "flat");
		for (const app of site.applications) {
			const a = hash(app.key, "angle") * Math.PI * 2;
			const d = radius(site) * hash(app.key, "distance") ** 0.75;
			const x0 = Math.cos(a) * d;
			const y0 = Math.sin(a) * d * flat;
			const ax = c.x + x0 * Math.cos(tilt) - y0 * Math.sin(tilt);
			const ay = c.y + x0 * Math.sin(tilt) + y0 * Math.cos(tilt);
			for (const h of app.handlers) {
				const id = `${key}/${app.key}/${h.name}`;
				const ha = hash(`${app.key}/${h.name}`, "angle") * Math.PI * 2;
				const hd = 16 * Math.sqrt(hash(`${app.key}/${h.name}`, "distance"));
				out.set(id, { x: ax + Math.cos(ha) * hd, y: ay + Math.sin(ha) * hd });
			}
		}
	});
	return out;
}

/**
 * fit returns the part of the sky to show: the box around the stars, with a
 * margin, no smaller than one application seen up close.
 */
function fitView(points: { x: number; y: number }[]): Box {
	if (points.length === 0) {
		return { x: -60, y: -40, w: 120, h: 80 };
	}
	const xs = points.map((p) => p.x);
	const ys = points.map((p) => p.y);
	const minX = Math.min(...xs);
	const maxX = Math.max(...xs);
	const minY = Math.min(...ys);
	const maxY = Math.max(...ys);
	const w = Math.max(maxX - minX + 60, 120);
	const h = Math.max(maxY - minY + 60, 80);
	return { x: (minX + maxX) / 2 - w / 2, y: (minY + maxY) / 2 - h / 2, w, h };
}

/** PointOfInterest is a part of the sky that the telescope turns to. */
interface PointOfInterest {
	/** The part of the sky to show, or nothing for the whole sky, which grows. */
	box?: Box;

	/** What it is, said under the eyepiece, or nothing for the whole sky. */
	label?: string;
}

/**
 * pointsOf returns the points of interest of a sky, in the order that the
 * telescope visits them: the whole sky; then each application with no signal,
 * and each with failing messages, because they need attention; then the three
 * busiest applications; then each site's galaxy.
 */
function pointsOf(
	sites: SkySite[],
	places: Map<string, { x: number; y: number }>,
): PointOfInterest[] {
	const where = (ids: string[]) =>
		fitView(ids.map((id) => places.get(id) ?? { x: 0, y: 0 }));
	const apps = sites.flatMap((site) =>
		site.applications.map((app) => ({
			site,
			app,
			ids: app.handlers.map((h) => `${keyOf(site)}/${app.key}/${h.name}`),
			rate: app.handlers.reduce((n, h) => n + h.perMinute, 0),
			failing: app.handlers.reduce((n, h) => n + h.failing, 0),
		})),
	);
	const at = (site: SkySite) => (site.site ? ` at ${site.site.name}` : "");
	const points: PointOfInterest[] = [{}];
	for (const a of apps.filter((a) => a.app.nodes === 0)) {
		points.push({
			box: where(a.ids),
			label: `${a.app.name}${at(a.site)}: no signal`,
		});
	}
	for (const a of apps.filter((a) => a.app.nodes > 0 && a.failing > 0)) {
		points.push({
			box: where(a.ids),
			label: `${a.app.name}${at(a.site)}: ${a.failing} failing`,
		});
	}
	for (const a of [...apps].sort((x, y) => y.rate - x.rate).slice(0, 3)) {
		points.push({
			box: where(a.ids),
			label: `${a.app.name}${at(a.site)}: ${Math.round(a.rate)} handled/min`,
		});
	}
	if (sites.length > 1) {
		for (const site of sites) {
			points.push({
				box: where(
					site.applications.flatMap((app) =>
						app.handlers.map((h) => `${keyOf(site)}/${app.key}/${h.name}`),
					),
				),
				label: site.site ? site.site.name : "no site",
			});
		}
	}
	return points;
}

/**
 * eyepiece darkens the view outside a round eyepiece in its middle, with a soft
 * edge and a thin rim, as a telescope's view is.
 */
function eyepiece(g: CanvasRenderingContext2D, width: number, height: number) {
	const r = Math.min(width, height) * 0.47;
	const cx = width / 2;
	const cy = height / 2;
	const edge = g.createRadialGradient(cx, cy, r * 0.88, cx, cy, r);
	edge.addColorStop(0, "rgba(5, 7, 13, 0)");
	edge.addColorStop(1, "rgba(5, 7, 13, 1)");
	g.fillStyle = edge;
	g.fillRect(0, 0, width, height);
	g.fillStyle = night;
	g.beginPath();
	g.rect(0, 0, width, height);
	g.arc(cx, cy, r, 0, Math.PI * 2, true);
	g.fill();
	g.strokeStyle = "rgba(220, 228, 240, 0.12)";
	g.lineWidth = 1;
	g.beginPath();
	g.arc(cx, cy, r, 0, Math.PI * 2);
	g.stroke();
}
