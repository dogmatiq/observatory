import { useMemo, useRef } from "react";
import type { SkySite } from "../fixtures/sky.ts";
import {
	approach,
	type Box,
	fitView,
	galaxies,
	hash,
	keyOf,
	type SkyStar,
	starsOf,
} from "../lib/sky.ts";
import { type Painter, SkyCanvas } from "./SkyCanvas.tsx";

/**
 * Eyepiece is the universe view as seen through a telescope's eyepiece and
 * drawn by hand, in white on black, in a thick black ring on grey. It is to
 * look at, not to use.
 *
 * Each site is a nebula, a soft cloud of fine grains around its applications,
 * and every handler is a star in it, at a place that comes from its key, so
 * what belongs together is drawn together. The telescope rests on the whole
 * sky. While something is wrong, it turns, slowly, to where the most is wrong,
 * as [troubleOf] finds it, for half a minute, and then draws back to the whole
 * sky for a quarter of a minute, and so on. A star
 * is brighter the busier its handler is. What is wrong breathes, slowly, and is
 * the only color: orange for a handler with failing messages, and red for an
 * application with no signal.
 *
 * Pointing at a star, or tapping it, locks a targeting reticle onto it, with a
 * readout beside it, as a ship's instruments would: the handler's name and
 * kind, its application and site, how many messages it handles per minute, and
 * its state. While the telescope rests on where the most is wrong and nothing
 * is pointed at, it locks onto the worst star there by itself.
 *
 * For a viewer who asks for less motion, the telescope rests on the whole sky.
 */
export function Eyepiece({ sites }: { sites: SkySite[] }) {
	const stars = useMemo(() => starsOf(sites), [sites]);
	const places = useMemo(() => galaxies(sites), [sites]);
	const nebulae = useMemo(() => nebulaeOf(sites, places), [sites, places]);
	const trouble = useMemo(() => troubleOf(stars, places), [stars, places]);
	const facts = useMemo(() => factsOf(sites), [sites]);

	// Where the canvas is pointed at, and the star that the reticle is locked
	// onto, since when.
	const pointer = useRef<{ x: number; y: number } | undefined>(undefined);
	const lock = useRef<{ id: string; since: number } | undefined>(undefined);

	const view = useRef<Box | undefined>(undefined);
	const born = useRef(new Map<string, number>());
	const last = useRef(0);

	const paint: Painter = (g, t, { width, height }, still) => {
		const dt = Math.min(100, t - last.current);
		last.current = t;
		const seconds = still ? 0 : t / 1000;

		// The telescope rests on the whole sky. While something is wrong, it turns,
		// every so often, to where the most is wrong, and stays there for twice as
		// long before it draws back.
		const whole = fitView(stars.map((s) => places.get(s.id) ?? { x: 0, y: 0 }));
		const looking = trouble !== undefined && !still && seconds % 45 >= 15;
		const target = looking ? trouble : whole;
		const v = view.current;
		const slow = dt / 3;
		view.current =
			v === undefined || still
				? target
				: {
						x: approach(v.x, target.x, slow),
						y: approach(v.y, target.y, slow),
						w: approach(v.w, target.w, slow),
						h: approach(v.h, target.h, slow),
					};
		const box = view.current;

		const r = Math.min(width, height) * 0.42;
		const cx = width / 2;
		const cy = height / 2;
		const scale = (r * 1.7) / Math.max(box.w, box.h);
		const at = (p: { x: number; y: number }) => ({
			x: cx + (p.x - (box.x + box.w / 2)) * scale,
			y: cy + (p.y - (box.y + box.h / 2)) * scale,
		});

		g.fillStyle = "#2e2e2e";
		g.fillRect(0, 0, width, height);
		g.fillStyle = "#050505";
		g.beginPath();
		g.arc(cx, cy, r + r * 0.1, 0, Math.PI * 2);
		g.fill();
		g.save();
		g.beginPath();
		g.arc(cx, cy, r, 0, Math.PI * 2);
		g.clip();
		g.fillStyle = "#0a0a0c";
		g.fillRect(0, 0, width, height);

		// The nebulae: fine grains, thickest at their middles.
		g.fillStyle = "#cfd3dc";
		for (const n of nebulae) {
			for (const grain of n.grains) {
				const p = at(grain);
				g.globalAlpha = grain.a;
				g.fillRect(p.x, p.y, 1, 1);
			}
		}

		for (const s of stars) {
			let b = born.current.get(s.id);
			if (b === undefined) {
				b = t;
				born.current.set(s.id, b);
			}
			const fade = still ? 1 : Math.min(1, (t - b) / 3000);
			const p = at(places.get(s.id) ?? { x: 0, y: 0 });
			const breath =
				0.5 + 0.5 * Math.sin(seconds * 1.1 + hash(s.id, "phase") * 6.28);
			g.fillStyle =
				s.state === "out"
					? "#ff7a6e"
					: s.state === "failing"
						? "#fb923c"
						: "#f4f6fb";
			g.globalAlpha =
				fade *
				(s.state === "ok" ? 0.45 + 0.15 * s.activity : 0.6 + 0.4 * breath);
			const size = Math.min(
				2.6,
				(0.7 + 0.45 * s.activity) * Math.max(0.8, scale ** 0.25),
			);
			g.beginPath();
			g.arc(
				p.x,
				p.y,
				s.state === "ok" ? size : size * (1.2 + 0.4 * breath),
				0,
				Math.PI * 2,
			);
			g.fill();
		}
		g.globalAlpha = 1;

		// The star that is pointed at, if one is near enough, or else, while the
		// telescope looks at where the most is wrong, the worst star there.
		let locked: { s: SkyStar; x: number; y: number } | undefined;
		const p0 = pointer.current;
		if (p0 && Math.hypot(p0.x - cx, p0.y - cy) <= r) {
			let best = 16;
			for (const s of stars) {
				const p = at(places.get(s.id) ?? { x: 0, y: 0 });
				const d = Math.hypot(p.x - p0.x, p.y - p0.y);
				if (d < best) {
					best = d;
					locked = { s, ...p };
				}
			}
		}
		if (!locked && looking && trouble) {
			const middle = at({
				x: trouble.x + trouble.w / 2,
				y: trouble.y + trouble.h / 2,
			});
			let best = Number.POSITIVE_INFINITY;
			for (const s of stars) {
				if (s.state === "ok") continue;
				const p = at(places.get(s.id) ?? { x: 0, y: 0 });
				const d = Math.hypot(p.x - middle.x, p.y - middle.y);
				if (d < best) {
					best = d;
					locked = { s, ...p };
				}
			}
		}
		if (locked && lock.current?.id !== locked.s.id) {
			lock.current = { id: locked.s.id, since: t };
		} else if (!locked) {
			lock.current = undefined;
		}

		// The eyepiece darkens toward its edge, as a real one does.
		const edge = g.createRadialGradient(cx, cy, r * 0.7, cx, cy, r);
		edge.addColorStop(0, "rgba(0, 0, 0, 0)");
		edge.addColorStop(1, "rgba(0, 0, 0, 0.55)");
		g.fillStyle = edge;
		g.fillRect(0, 0, width, height);
		g.restore();

		if (locked && lock.current) {
			const f = facts.get(locked.s.id);
			if (f) {
				lockOn(
					g,
					locked.x,
					locked.y,
					locked.s,
					f,
					still ? 10000 : t - lock.current.since,
					width,
				);
			}
		}
	};

	return (
		<SkyCanvas
			label="A view through a telescope of a sky with a star for every handler that the Observatory sees"
			paint={paint}
			onPoint={(at) => {
				pointer.current = at;
			}}
		/>
	);
}

/** What the readout says about a handler. */
interface Facts {
	name: string;
	kind: string;
	app: string;
	site: string;
	perMinute: number;
	failing: number;
}

/** factsOf returns what the readout says about each handler, by its star's ID. */
function factsOf(sites: SkySite[]): Map<string, Facts> {
	const out = new Map<string, Facts>();
	for (const site of sites) {
		for (const app of site.applications) {
			for (const h of app.handlers) {
				out.set(`${keyOf(site)}/${app.key}/${h.name}`, {
					name: h.name,
					kind: h.kind,
					app: app.name,
					site: site.site?.name ?? "no site",
					perMinute: h.perMinute,
					failing: h.failing,
				});
			}
		}
	}
	return out;
}

/**
 * lockOn draws the reticle locked onto a star at (x, y), and the readout beside
 * it. The reticle closes in on the star over a quarter of a second, and the
 * readout types itself out after it, as a ship's instruments would; `age` is
 * how long the lock has been held, in milliseconds.
 */
function lockOn(
	g: CanvasRenderingContext2D,
	x: number,
	y: number,
	s: SkyStar,
	f: Facts,
	age: number,
	width: number,
) {
	const color =
		s.state === "out"
			? "#ff7a6e"
			: s.state === "failing"
				? "#fb923c"
				: "#8fe3ff";
	const close = 1 - (1 - Math.min(1, age / 250)) ** 3;
	const size = 26 - 14 * close;

	// Four corners of a square around the star, which close in on it.
	g.strokeStyle = color;
	g.globalAlpha = 0.5 + 0.5 * close;
	g.lineWidth = 1.2;
	const arm = 4;
	for (const [sx, sy] of [
		[-1, -1],
		[1, -1],
		[1, 1],
		[-1, 1],
	] as const) {
		const ex = x + sx * size;
		const ey = y + sy * size;
		g.beginPath();
		g.moveTo(ex - sx * arm, ey);
		g.lineTo(ex, ey);
		g.lineTo(ex, ey - sy * arm);
		g.stroke();
	}

	// A leader from the reticle to the readout, to the right of the star unless
	// that is too near the edge.
	const side = x + 260 > width ? -1 : 1;
	const elbow = { x: x + side * (size + 22), y: y - size - 22 };
	const end = { x: elbow.x + side * 28, y: elbow.y };
	g.globalAlpha = 0.6 * close;
	g.lineWidth = 1;
	g.beginPath();
	g.moveTo(x + side * size * 0.7, y - size * 0.7);
	g.lineTo(elbow.x, elbow.y);
	g.lineTo(end.x, end.y);
	g.stroke();

	// The readout types itself out, a line at a time.
	const state =
		s.state === "out"
			? "NO SIGNAL"
			: s.state === "failing"
				? `${f.failing} FAILING`
				: "NOMINAL";
	const lines: [string, string, string][] = [
		["600 13px", f.name.toUpperCase(), "#eef3fb"],
		[
			"400 10px",
			`${f.kind.toUpperCase()} · ${f.app.toUpperCase()} @ ${f.site.toUpperCase()}`,
			"#9fb0c4",
		],
		["400 10px", `HANDLES  ${Math.round(f.perMinute)}/MIN`, "#9fb0c4"],
		["600 10px", `STATE    ${state}`, color],
	];
	const typed = Math.max(0, (age - 200) / 14);
	let shown = typed;
	g.textAlign = side > 0 ? "left" : "right";
	lines.forEach(([font, text, ink], i) => {
		const n = Math.min(text.length, Math.floor(shown));
		shown -= text.length;
		if (n <= 0) return;
		g.font = `${font} 'JetBrains Mono Variable', monospace`;
		g.fillStyle = ink;
		g.globalAlpha = 0.92;
		g.fillText(text.slice(0, n), end.x + side * 8, end.y + 4 + i * 15);
	});
	g.globalAlpha = 1;
	g.textAlign = "left";
}

/**
 * troubleOf returns the part of the sky where the most is wrong: the box around
 * the stars that are failing or have no signal and are near the one that has
 * the most such stars near it. Because the stars of an application, and the
 * applications of a site, are drawn together, this is where an outage is. It
 * returns nothing while nothing is wrong.
 */
function troubleOf(
	stars: SkyStar[],
	places: Map<string, { x: number; y: number }>,
): Box | undefined {
	const wrong = stars
		.filter((s) => s.state !== "ok")
		.map((s) => places.get(s.id) ?? { x: 0, y: 0 });
	if (wrong.length === 0) {
		return undefined;
	}
	const reach = 60;
	const near = (p: { x: number; y: number }) =>
		wrong.filter((q) => Math.hypot(p.x - q.x, p.y - q.y) <= reach);
	let most = near(wrong[0] as { x: number; y: number });
	for (const p of wrong) {
		const n = near(p);
		if (n.length > most.length) {
			most = n;
		}
	}
	return fitView(most);
}

/** A site's nebula: the box around it, and its grains. */
interface Nebula {
	box: Box;
	grains: { x: number; y: number; a: number }[];
}

/**
 * nebulaeOf returns each site's nebula: grains scattered around each of its
 * applications, more of them near the middle, as many as its handlers make
 * room for, the same each time for the same site.
 */
function nebulaeOf(
	sites: SkySite[],
	places: Map<string, { x: number; y: number }>,
): Nebula[] {
	return sites.map((site) => {
		const key = keyOf(site);
		const points = site.applications.flatMap((a) =>
			a.handlers.map(
				(h) => places.get(`${key}/${a.key}/${h.name}`) ?? { x: 0, y: 0 },
			),
		);
		const grains: Nebula["grains"] = [];
		points.forEach((p, i) => {
			for (let k = 0; k < 24; k++) {
				const id = `${key}/${i}/${k}`;
				const angle = hash(id, "a") * Math.PI * 2;
				// Two uniform numbers make a spread that is thickest in the middle.
				const d =
					22 * (hash(id, "d") + hash(id, "e")) - 22 + 22 * hash(id, "f");
				grains.push({
					x: p.x + Math.cos(angle) * Math.abs(d),
					y: p.y + Math.sin(angle) * Math.abs(d) * 0.8,
					a: 0.05 + 0.12 * hash(id, "g"),
				});
			}
		});
		return { box: fitView(points), grains };
	});
}
