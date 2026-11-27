import { useMemo, useRef } from "react";
import type { SkySite } from "../fixtures/sky.ts";
import { approach, hash, keyOf, type SkyStar, starsOf } from "../lib/sky.ts";
import {
	glow,
	night,
	type Painter,
	SkyCanvas,
	starColors,
} from "./SkyCanvas.tsx";

/**
 * StarTrails is the universe view as a long-exposure photograph of the night
 * sky: every handler is a star that turns slowly around one pole, leaving a
 * trail. It is to look at, not to use.
 *
 * Each site is a ring around the pole, its own distance from it, in the order of
 * the sites' keys, and the rings share out the sky between them. Each
 * application holds an arc of its site's ring, at an angle that comes from its
 * key, and its handlers are close together in that arc. So what belongs
 * together is drawn together, and an outage shows as a red band. A star's
 * brightness is how busy its handler is, on the same scale for every
 * installation. A new star fades in, and when a site is added the rings move
 * smoothly to share out the sky again.
 *
 * For a viewer who asks for less motion, the trails are drawn once, standing
 * still.
 */
export function StarTrails({ sites }: { sites: SkySite[] }) {
	const stars = useMemo(() => starsOf(sites), [sites]);
	const order = useMemo(() => sites.map(keyOf).sort(), [sites]);

	// Each ring's distance from the pole, as it is drawn now, which moves toward
	// its target each frame; and when each star was first drawn, for fading in.
	const rings = useRef(new Map<string, number>());
	const born = useRef(new Map<string, number>());
	const last = useRef(0);

	const paint: Painter = (g, t, { width, height }, still) => {
		const dt = Math.min(100, t - last.current);
		last.current = t;
		const cx = width / 2;
		const cy = height / 2;
		const reach = Math.hypot(width, height) / 2;

		// The rings share out the sky from a little way from the pole to its edge.
		order.forEach((key, i) => {
			const target = reach * (0.12 + (0.85 * (i + 0.5)) / order.length);
			const now = rings.current.get(key);
			rings.current.set(
				key,
				now === undefined || still ? target : approach(now, target, dt),
			);
		});
		const band = (reach * 0.7) / Math.max(order.length, 1);

		// The sky turns once in ten minutes, and each star draws the arc that it
		// has turned through, fading toward its start, as a long exposure would.
		// Stars are smaller where there are many, so that the rings stay apart.
		const turn = still ? 0 : (t / 600000) * Math.PI * 2;
		const crowd = Math.min(1, Math.sqrt(300 / Math.max(stars.length, 1)));
		g.fillStyle = night;
		g.fillRect(0, 0, width, height);

		// The trails are drawn in batches, one path for each color, busyness and
		// piece of the arc, because one stroke of many arcs is far cheaper than
		// many strokes. Each star's head is drawn after them.
		const batches = new Map<
			string,
			{ s: SkyStar; p: { angle: number; radius: number } }[]
		>();
		const heads: { s: SkyStar; x: number; y: number; fade: number }[] = [];
		for (const s of stars) {
			let b = born.current.get(s.id);
			if (b === undefined) {
				b = t;
				born.current.set(s.id, b);
			}
			const fade = still ? 1 : Math.min(1, (t - b) / 1500);
			const p = place(s);
			const key = `${colorOf(s)}|${Math.round(s.activity)}|${s.state}|${fade < 1 ? "new" : ""}`;
			const batch = batches.get(key) ?? [];
			batch.push({ s, p });
			batches.set(key, batch);
			const head = p.angle + turn;
			heads.push({
				s,
				x: cx + Math.cos(head) * p.radius,
				y: cy + Math.sin(head) * p.radius,
				fade,
			});
		}
		g.lineCap = "round";
		const steps = 4;
		for (const [key, batch] of batches) {
			const [color, level, state, young] = key.split("|");
			const activity = Number(level);
			g.strokeStyle = color as string;
			g.lineWidth = (0.5 + 0.3 * activity) * (0.5 + 0.5 * crowd);
			const length = 0.2 + (0.1 * Math.min(activity, 3)) / 3;
			for (let i = 0; i < steps; i++) {
				g.globalAlpha =
					(young ? 0.3 : 1) *
					(state === "ok" ? 0.1 + 0.07 * activity : 0.5) *
					((i + 1) / steps);
				g.beginPath();
				for (const { p } of batch) {
					const a0 = p.angle + turn - length + (length * i) / steps;
					const a1 = a0 + length / steps + 0.002;
					g.moveTo(cx + Math.cos(a0) * p.radius, cy + Math.sin(a0) * p.radius);
					g.arc(cx, cy, p.radius, a0, a1);
				}
				g.stroke();
			}
		}
		g.globalAlpha = 1;
		for (const h of heads) {
			drawStar(g, h.s, h.x, h.y, h.fade, crowd);
		}
		return;

		function place(s: SkyStar) {
			const ring = rings.current.get(s.site) ?? reach / 2;
			const appAngle = hash(s.app, "angle") * Math.PI * 2;
			return {
				angle: appAngle + (hash(s.id, "angle") - 0.5) * 0.18,
				radius:
					ring +
					(hash(s.app, "lane") - 0.5) * band * 0.8 +
					(hash(s.id, "lane") - 0.5) * band * 0.2,
			};
		}
	};

	return (
		<SkyCanvas
			label="Star trails of every handler that the Observatory sees"
			paint={paint}
		/>
	);
}

/** colorOf returns the color of a star. */
function colorOf(s: SkyStar): string {
	return s.state === "out"
		? starColors.out
		: s.state === "failing"
			? starColors.failing
			: starColors[s.kind];
}

/** drawStar draws a star at (x, y), as bright as its handler is busy. */
function drawStar(
	g: CanvasRenderingContext2D,
	s: SkyStar,
	x: number,
	y: number,
	fade: number,
	crowd: number,
) {
	const size = (2 + 1.4 * s.activity) * (0.5 + 0.5 * crowd);
	g.globalAlpha = fade * (s.state === "ok" ? 0.45 + 0.15 * s.activity : 0.95);
	g.drawImage(glow(colorOf(s)), x - size, y - size, size * 2, size * 2);
	g.globalAlpha = 1;
}
