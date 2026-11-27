import { useMemo, useRef } from "react";
import type { SkySite } from "../fixtures/sky.ts";
import {
	approach,
	type Box,
	fitView,
	galaxies,
	hash,
	keyOf,
	type Notable,
	type SkyStar,
	starsOf,
} from "../lib/sky.ts";
import { type Painter, SkyCanvas } from "./SkyCanvas.tsx";

/**
 * Turn is where the telescope has turned: to the whole sky, to where the most
 * is wrong, with the objects of the catalogue that are there, or to one of the
 * busiest objects of the catalogue.
 */
export type Turn =
	| { to: "sky" }
	| { to: "trouble"; objects: Notable[] }
	| { to: "object"; object: Notable };

/**
 * Eyepiece is the view through the Observatory's telescope: a round eyepiece
 * with a hand-drawn sky inside, in graphite on black, and notes about it
 * scribbled in the margins on either side, as the explainers' annotations are.
 *
 * Each site is a nebula, a soft cloud of fine grains around its applications,
 * and every handler is a star in it, at a place that comes from its key, so
 * what belongs together is drawn together. A star is brighter the busier its
 * handler is. What is wrong breathes, slowly, and is the only color: orange for
 * a handler with failing messages, and red for an application with no signal.
 * Fainter stars behind them are only the sky.
 *
 * Each object of the survey's catalogue that is in view has a note in the
 * margin, with a hand-drawn arrow to it, and each that is wrong is circled. The
 * telescope rests on the whole sky, and then turns, slowly, to where the most
 * is wrong, as [troubleOf] finds it, and back again. While nothing is wrong, it
 * turns to each of the busiest objects in turn instead. `onTurn` is called each
 * time it turns. Pointing at a star, or tapping it, circles the star and writes
 * a note of what it is, and the other notes fade back.
 *
 * Where there is no room for the margins, the objects are numbered in the sky
 * instead, for a list of them beside it.
 *
 * For a viewer who asks for less motion, the telescope rests on the whole sky.
 */
export function Eyepiece({
	sites,
	catalogue,
	onTurn,
}: {
	sites: SkySite[];
	catalogue: Notable[];
	onTurn?: (turn: Turn) => void;
}) {
	const stars = useMemo(() => starsOf(sites), [sites]);
	const places = useMemo(() => galaxies(sites), [sites]);
	const nebulae = useMemo(() => nebulaeOf(sites, places), [sites, places]);
	const facts = useMemo(() => factsOf(sites), [sites]);
	const whole = useMemo(
		() => fitView(stars.map((s) => places.get(s.id) ?? { x: 0, y: 0 })),
		[stars, places],
	);
	const backdrop = useMemo(() => backdropOf(whole), [whole]);
	const trouble = useMemo(() => troubleOf(stars, places), [stars, places]);
	const troubled = useMemo(
		() =>
			trouble
				? catalogue.filter(
						(o) =>
							o.why !== "busiest" &&
							o.stars.some((id) => inside(places.get(id), trouble)),
					)
				: [],
		[catalogue, places, trouble],
	);
	const busiest = useMemo(
		() => catalogue.filter((o) => o.why === "busiest"),
		[catalogue],
	);

	const view = useRef<Box | undefined>(undefined);
	const born = useRef(new Map<string, number>());
	const last = useRef(0);
	const pointer = useRef<{ x: number; y: number } | undefined>(undefined);
	const turned = useRef<string | undefined>(undefined);
	const sides = useRef(new Map<string, Side>());
	const shown = useRef(new Map<string, number>());
	const turn = useRef(onTurn);
	turn.current = onTurn;

	const paint: Painter = (g, t, { width, height }, still) => {
		const dt = Math.min(100, t - last.current);
		last.current = t;
		const seconds = still ? 0 : t / 1000;

		// The whole sky for twenty seconds, then where the most is wrong, or one
		// of the busiest objects, for twenty-five, and so on.
		const round = Math.floor(seconds / 45);
		const away = !still && seconds % 45 >= 20;
		const object =
			away && !trouble && busiest.length > 0
				? busiest[round % busiest.length]
				: undefined;
		const now: Turn =
			away && trouble
				? { to: "trouble", objects: troubled }
				: object
					? { to: "object", object }
					: { to: "sky" };
		const target =
			now.to === "trouble" && trouble
				? trouble
				: object
					? fitView(object.stars.map((id) => places.get(id) ?? { x: 0, y: 0 }))
					: whole;

		const key = now.to === "object" ? `object/${now.object.number}` : now.to;
		if (key !== turned.current) {
			turned.current = key;
			turn.current?.(now);
		}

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

		// With room for the margins, the eyepiece is in the middle, with the
		// notes on either side of it; without, it fills the canvas.
		const margins = width >= 640;
		const r = margins
			? Math.min(height * 0.47, width * 0.27)
			: Math.min(width, height) * 0.47;
		const cx = width / 2;
		const cy = height / 2;
		const rim = r * 1.06;
		const scale = (r * 1.6) / Math.max(box.w, box.h);
		const at = (p: { x: number; y: number }) => ({
			x: cx + (p.x - (box.x + box.w / 2)) * scale,
			y: cy + (p.y - (box.y + box.h / 2)) * scale,
		});

		g.clearRect(0, 0, width, height);
		g.fillStyle = "#050505";
		g.beginPath();
		g.arc(cx, cy, rim, 0, Math.PI * 2);
		g.fill();
		g.save();
		g.beginPath();
		g.arc(cx, cy, r, 0, Math.PI * 2);
		g.clip();
		g.fillStyle = "#0a0a0c";
		g.fillRect(0, 0, width, height);

		// The sky behind: faint stars of a few tints, which are nothing in
		// particular.
		for (const s of backdrop) {
			const p = at(s);
			g.globalAlpha = s.a;
			g.fillStyle = s.tint;
			g.fillRect(p.x, p.y, s.size, s.size);
		}

		// The nebulae: fine grains, thickest at their middles.
		for (const n of nebulae) {
			for (const grain of n.grains) {
				const p = at(grain);
				g.globalAlpha = grain.a;
				g.fillStyle = grain.tint;
				g.fillRect(p.x, p.y, grain.size, grain.size);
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

		const edge = g.createRadialGradient(cx, cy, r * 0.7, cx, cy, r);
		edge.addColorStop(0, "rgba(0, 0, 0, 0)");
		edge.addColorStop(1, "rgba(0, 0, 0, 0.55)");
		g.fillStyle = edge;
		g.fillRect(0, 0, width, height);
		g.restore();

		// Where each object of the catalogue is, and how far its stars reach.
		const objects = catalogue.map((o) => {
			const ps = o.stars.map((id) => at(places.get(id) ?? { x: 0, y: 0 }));
			const x = ps.reduce((n, p) => n + p.x, 0) / Math.max(1, ps.length);
			const y = ps.reduce((n, p) => n + p.y, 0) / Math.max(1, ps.length);
			const reach =
				Math.max(8, ...ps.map((p) => Math.hypot(p.x - x, p.y - y))) + 7;
			return { o, x, y, reach };
		});

		// The star that is pointed at, if one is near enough.
		let pointed: { s: SkyStar; f: Facts; x: number; y: number } | undefined;
		const p0 = pointer.current;
		if (p0 && Math.hypot(p0.x - cx, p0.y - cy) <= r) {
			let best = 16;
			for (const s of stars) {
				const p = at(places.get(s.id) ?? { x: 0, y: 0 });
				const d = Math.hypot(p.x - p0.x, p.y - p0.y);
				const f = facts.get(s.id);
				if (d < best && f) {
					best = d;
					pointed = { s, f, ...p };
				}
			}
		}

		const margin = getComputedStyle(g.canvas).color;
		const hand = (size: number) => {
			g.font = `${size}px Gaegu, cursive`;
			if ("letterSpacing" in g) {
				g.letterSpacing = `${(-0.03 * size).toFixed(2)}px`;
			}
		};

		// The circles, inside the eyepiece, around what is wrong and around the
		// star that is pointed at.
		g.save();
		g.beginPath();
		g.arc(cx, cy, r, 0, Math.PI * 2);
		g.clip();
		g.strokeStyle = sky;
		for (const { o, x, y, reach } of objects) {
			if (o.why !== "busiest") {
				g.globalAlpha = 0.7 * (pointed ? 0.4 : 1);
				handCircle(g, x, y, reach, reach * 0.88, o.app);
			}
		}
		if (pointed) {
			g.globalAlpha = 0.95;
			handCircle(g, pointed.x, pointed.y, 9, 8, pointed.f.name);
		}

		// Without margins, the objects are numbered beside them instead.
		if (!margins) {
			hand(16);
			g.fillStyle = sky;
			g.textAlign = "center";
			g.textBaseline = "middle";
			for (const { o, x, y, reach } of objects) {
				const lx = x + reach * 0.8 + 6;
				const ly = y - reach * 0.8 - 4;
				g.globalAlpha = 0.9;
				g.lineWidth = 4;
				g.strokeStyle = "#0a0a0c";
				g.strokeText(`${o.number}`, lx, ly);
				g.fillText(`${o.number}`, lx, ly);
			}
			g.textAlign = "left";
			g.textBaseline = "alphabetic";
		}
		g.restore();
		g.globalAlpha = 1;

		if (!margins) {
			return;
		}

		// The notes in the margins: one for each object of the catalogue that is
		// in view, and one for the star that is pointed at.
		const leading = 16;
		const room = Math.min(220, cx - rim - 48);
		hand(15);
		const notes: Note[] = objects
			.filter(({ x, y }) => Math.hypot(x - cx, y - cy) < r * 0.95)
			.map(({ o, x, y, reach }) => ({
				id: `${o.number}`,
				lines: wrap(g, describe(o, catalogue), room),
				x,
				y,
				reach,
			}));
		if (pointed) {
			notes.push({
				id: "pointed",
				lines: wrap(g, note(pointed.s, pointed.f), room),
				x: pointed.x,
				y: pointed.y,
				reach: 9,
			});
		}

		// Each note is on the side of its object, and stays there until the
		// object is well over to the other side, so that it doesn't flip back and
		// forth.
		for (const n of notes) {
			const was = sides.current.get(n.id);
			n.side =
				was === "left" && n.x < cx + r * 0.15
					? "left"
					: was === "right" && n.x > cx - r * 0.15
						? "right"
						: n.x < cx
							? "left"
							: "right";
			sides.current.set(n.id, n.side);
		}

		// The notes on each side are kept apart, from the top down, and then
		// moved up from the bottom if they run off it.
		const gap = 14;
		for (const side of ["left", "right"] as const) {
			const column = notes
				.filter((n) => n.side === side)
				.sort((a, b) => a.y - b.y);
			let bottom = 8 - gap;
			for (const n of column) {
				const tall = n.lines.length * leading;
				n.top = Math.max(n.y - tall / 2, bottom + gap);
				bottom = n.top + tall;
			}
			let top = height - 8 + gap;
			for (const n of column.reverse()) {
				const tall = n.lines.length * leading;
				n.top = Math.min(n.top ?? 0, top - gap - tall);
				top = n.top;
			}
		}

		// Notes fade in as their objects come into view, and fade back while a
		// star is pointed at.
		const seen = new Set(notes.map((n) => n.id));
		for (const id of [...shown.current.keys()]) {
			if (!seen.has(id)) {
				shown.current.delete(id);
			}
		}

		const arrows: { alpha: number; path: Path2D }[] = [];
		for (const n of notes) {
			const goal = pointed && n.id !== "pointed" ? 0.3 : 1;
			const was = shown.current.get(n.id) ?? 0;
			const alpha = still ? goal : approach(was, goal, dt * 1.5);
			shown.current.set(n.id, alpha);

			const left = n.side === "left";
			const tall = n.lines.length * leading;
			const ex = left ? cx - rim - 24 : cx + rim + 24;
			const ey = (n.top ?? 0) + tall / 2;

			// The words, tilted by three degrees, as the explainers' are: up
			// toward the eyepiece on the left, and down from it on the right.
			g.save();
			g.globalAlpha = alpha;
			g.fillStyle = margin;
			g.translate(ex, ey);
			g.rotate(((left ? -3 : 3) * Math.PI) / 180);
			g.textAlign = left ? "right" : "left";
			g.textBaseline = "middle";
			n.lines.forEach((line, i) => {
				g.fillText(line, 0, (i - (n.lines.length - 1) / 2) * leading);
			});
			g.restore();

			// The arrow leaves the words level, and bows round to the edge of
			// the object's circle.
			const sx = left ? ex + 6 : ex - 6;
			const away = Math.atan2(ey - n.y, sx - n.x);
			const tx = n.x + Math.cos(away) * (n.reach + 3);
			const ty = n.y + Math.sin(away) * (n.reach + 3);
			const qx = sx + (tx - sx) * 0.55;
			const qy = ey;
			const head = Math.atan2(ty - qy, tx - qx);
			const path = new Path2D();
			path.moveTo(sx, ey);
			path.quadraticCurveTo(qx, qy, tx, ty);
			path.moveTo(
				tx - Math.cos(head - 0.45) * 7,
				ty - Math.sin(head - 0.45) * 7,
			);
			path.lineTo(tx, ty);
			path.lineTo(
				tx - Math.cos(head + 0.45) * 7,
				ty - Math.sin(head + 0.45) * 7,
			);
			arrows.push({ alpha, path });
		}

		// An arrow is in the margin's ink where it crosses the margin, and in
		// the sky's where it crosses the sky.
		g.lineWidth = 1.1;
		g.lineCap = "round";
		g.lineJoin = "round";
		for (const inSky of [false, true]) {
			g.save();
			g.beginPath();
			if (inSky) {
				g.arc(cx, cy, r, 0, Math.PI * 2);
				g.clip();
			} else {
				g.rect(0, 0, width, height);
				g.arc(cx, cy, r, 0, Math.PI * 2);
				g.clip("evenodd");
			}
			g.strokeStyle = inSky ? sky : margin;
			for (const a of arrows) {
				g.globalAlpha = a.alpha;
				g.stroke(a.path);
			}
			g.restore();
		}
		g.globalAlpha = 1;
	};

	return (
		<SkyCanvas
			bare
			label="The view through the Observatory's telescope, of a sky with a star for every handler"
			paint={paint}
			onPoint={(at) => {
				pointer.current = at;
			}}
		/>
	);
}

/** The color of what is drawn by hand on the sky. */
const sky = "#d9dde6";

/** A side of the eyepiece. */
type Side = "left" | "right";

/** A note in a margin, and what it is about. */
interface Note {
	id: string;
	lines: string[];

	/** The middle of what the note is about, and how far its circle reaches. */
	x: number;
	y: number;
	reach: number;

	side?: Side;
	top?: number;
}

/** describe returns what the margin says of an object of the catalogue. */
export function describe(o: Notable, catalogue: Notable[]): string {
	const where = o.site ? `${o.app}, at ${o.site}` : `${o.app}, at no site`;
	switch (o.why) {
		case "silent":
			return `No. ${o.number}, ${where}. No signal received.`;
		case "failing":
			return `No. ${o.number}, ${where}. ${o.failing} ${o.failing === 1 ? "message" : "messages"} failing.`;
		case "busiest":
			return o === catalogue.find((c) => c.why === "busiest")
				? `No. ${o.number}, ${where}. The busiest in the sky, ${roughly(o.perMinute, o.app)}.`
				: `No. ${o.number}, ${where}. ${capitalize(roughly(o.perMinute, o.app))}.`;
	}
}

/** note returns what the margin says of the star that is pointed at. */
function note(s: SkyStar, f: Facts): string {
	const what = `${f.name}, ${/^[aeiou]/.test(f.kind) ? "an" : "a"} ${f.kind} of ${f.app}${f.site ? `, at ${f.site}` : ""}`;
	return s.state === "out"
		? `${what}. No signal received.`
		: s.state === "failing"
			? `${what}. ${f.failing} failing.`
			: `${what}; ${roughly(f.perMinute, f.name)}.`;
}

/**
 * roughly returns how many messages a minute, in round words, as an observer
 * would write it down: "some 90 a minute", "nearly 3,200 a minute". Which of
 * the ways of putting it comes from `seed`, so it is the same each time.
 */
function roughly(perMinute: number, seed: string): string {
	const pick = (ways: string[]): string =>
		ways[Math.floor(hash(seed, "roughly") * ways.length)] ?? "";
	if (perMinute < 0.5) {
		return pick(["scarcely a message a minute", "hardly stirring"]);
	}
	if (perMinute < 1.5) {
		return pick(["about one a minute", "one a minute, or near it"]);
	}
	if (perMinute < 10) {
		return `${pick(["some", "about", "perhaps"])} ${Math.round(perMinute)} a minute`;
	}
	if (perMinute < 18) {
		return "a dozen or so a minute";
	}
	const digits = 10 ** (Math.floor(Math.log10(perMinute)) - 1);
	const round = Math.round(perMinute / digits) * digits;
	const n = round.toLocaleString("en");
	const off = (perMinute - round) / round;
	if (off > 0.01) {
		return `${pick(["a little over", "upwards of", "somewhat above"])} ${n} a minute`;
	}
	if (off < -0.01) {
		return `${pick(["nearly", "close on", "not quite"])} ${n} a minute`;
	}
	return `${pick(["some", "about", "in the region of"])} ${n} a minute`;
}

function capitalize(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}

/** wrap breaks text into lines no wider than `width`, in the canvas's font. */
function wrap(g: CanvasRenderingContext2D, text: string, width: number) {
	const lines: string[] = [];
	let line = "";
	for (const word of text.split(" ")) {
		const next = line ? `${line} ${word}` : word;
		if (line && g.measureText(next).width > width) {
			lines.push(line);
			line = word;
		} else {
			line = next;
		}
	}
	if (line) {
		lines.push(line);
	}
	return lines;
}

/** inside reports whether p is inside box. */
function inside(p: { x: number; y: number } | undefined, box: Box): boolean {
	return (
		p !== undefined &&
		p.x >= box.x &&
		p.x <= box.x + box.w &&
		p.y >= box.y &&
		p.y <= box.y + box.h
	);
}

/** What a note says about a handler. */
interface Facts {
	name: string;
	kind: string;
	app: string;
	site: string | undefined;
	perMinute: number;
	failing: number;
}

/** factsOf returns what a note says about each handler, by its star's ID. */
function factsOf(sites: SkySite[]): Map<string, Facts> {
	const out = new Map<string, Facts>();
	for (const site of sites) {
		for (const app of site.applications) {
			for (const h of app.handlers) {
				out.set(`${keyOf(site)}/${app.key}/${h.name}`, {
					name: h.name,
					kind: h.kind,
					app: app.name,
					site: site.site?.name,
					perMinute: h.perMinute,
					failing: h.failing,
				});
			}
		}
	}
	return out;
}

/**
 * handCircle draws a loose ring around (x, y), as a pencil would: a little
 * wobbly, and overshooting where it began. Its wobble comes from `seed`, so it
 * is the same each frame.
 */
function handCircle(
	g: CanvasRenderingContext2D,
	x: number,
	y: number,
	rx: number,
	ry: number,
	seed: string,
) {
	g.lineWidth = 1.2;
	g.lineCap = "round";
	g.beginPath();
	const start = hash(seed, "start") * Math.PI * 2;
	const phase = hash(seed, "wobble") * 6;
	for (let i = 0; i <= 48; i++) {
		const a = start + (i / 48) * Math.PI * 2.12;
		const wobble = 1 + 0.06 * Math.sin(a * 3 + phase) + 0.04 * (i / 48);
		const px = x + Math.cos(a) * rx * wobble;
		const py = y + Math.sin(a) * ry * wobble;
		if (i === 0) {
			g.moveTo(px, py);
		} else {
			g.lineTo(px, py);
		}
	}
	g.stroke();
}

/**
 * troubleOf returns the part of the sky where the most is wrong: the box around
 * the largest group of failing or silent stars that are near each other, or
 * nothing if nothing is wrong.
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

/** The tints of the grains and of the faint stars behind. */
const tints = ["#cfd3dc", "#b8c6e8", "#e6dccb", "#c9d8f0"];

/** A grain of a nebula, or a faint star behind. */
interface Grain {
	x: number;
	y: number;
	a: number;
	size: number;
	tint: string;
}

/** A site's nebula: its grains. */
interface Nebula {
	grains: Grain[];
}

/**
 * nebulaeOf returns each site's nebula: grains scattered around each of its
 * handlers, more of them near the middle, of a few sizes and tints, the same
 * each time for the same site.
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
		const grains: Grain[] = [];
		points.forEach((p, i) => {
			for (let k = 0; k < 24; k++) {
				const id = `${key}/${i}/${k}`;
				const angle = hash(id, "a") * Math.PI * 2;
				const d = 22 * Math.abs(hash(id, "d") + hash(id, "e") - 1) * 1.6;
				grains.push({
					x: p.x + Math.cos(angle) * d,
					y: p.y + Math.sin(angle) * d * 0.8,
					a: 0.07 + 0.17 * hash(id, "g"),
					size: hash(id, "s") < 0.12 ? 1.6 : 1,
					tint: tints[Math.floor(hash(id, "t") * tints.length)] ?? "#cfd3dc",
				});
			}
		});
		return { grains };
	});
}

/**
 * backdropOf returns the faint stars behind the whole sky, and a way past it,
 * so that there are some wherever the telescope turns. There are more of them
 * the larger the sky is, up to a thousand.
 */
function backdropOf(whole: Box): Grain[] {
	const w = whole.w * 1.6;
	const h = whole.h * 1.6;
	const count = Math.min(1000, Math.round((w * h) / 250));
	const out: Grain[] = [];
	for (let i = 0; i < count; i++) {
		const id = `backdrop/${i}`;
		const bright = hash(id, "b");
		out.push({
			x: whole.x + whole.w / 2 + (hash(id, "x") - 0.5) * w,
			y: whole.y + whole.h / 2 + (hash(id, "y") - 0.5) * h,
			a: 0.08 + 0.3 * bright ** 3,
			size: bright > 0.92 ? 1.5 : 1,
			tint: tints[Math.floor(hash(id, "t") * tints.length)] ?? "#cfd3dc",
		});
	}
	return out;
}
