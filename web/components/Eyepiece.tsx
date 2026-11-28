import { Fragment, type ReactNode, useMemo, useRef, useState } from "react";
import { applicationAtSitePath, sitePath } from "../lib/route.ts";
import type { SkySite } from "../lib/sky.ts";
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
import type { Observation } from "../lib/survey.ts";
import { type Painter, SkyCanvas } from "./SkyCanvas.tsx";

/**
 * insideAt is where what sits inside the eyepiece is centred: this share of
 * the eyepiece's radius below its middle.
 */
const insideAt = 0.8;

/**
 * Eyepiece is the view through the Observatory's telescope: a round eyepiece
 * with a hand-drawn sky inside, in graphite on black, and annotations about it
 * scribbled in the margins on either side, as the explainers' annotations are.
 *
 * Each site is a nebula, a soft cloud of fine grains around its applications,
 * and every handler is a star in it, at a place that comes from its key, so
 * what belongs together is drawn together. A star is brighter the busier its
 * handler is. What is wrong breathes, slowly, and is the only color: orange for
 * a handler with failing messages, and red for an application with no signal.
 * Fainter stars behind them are only the sky.
 *
 * Each observation of the survey that is in view has an annotation in the margin, with a
 * hand-drawn arrow to it, and each disturbance is circled. An annotation's names of
 * applications and sites are links to their views. While there is a
 * disturbance, the telescope is trained on it, fitted to all of the
 * disturbances at once. Otherwise, it wanders the sky, slowly and without
 * stopping, a little closer in than the whole of it. Pointing at a star, or
 * tapping it, circles the star and writes an annotation of what it is, and the other
 * annotations fade back.
 *
 * Where there is no room for the margins, nothing is annotated but the star
 * that is pointed at, or tapped, whose annotation is written inside the
 * eyepiece, near its edge, with an arrow to the star. The corner is left out
 * wherever the window is small.
 *
 * For a viewer who asks for less motion, the telescope doesn't wander, and
 * rests on the whole sky.
 */
export function Eyepiece({
	sites,
	observations,
	corner,
	onCornerFits,
	inside,
}: {
	sites: SkySite[];
	observations: Observation[];

	/**
	 * What sits inside the eyepiece, centred near the bottom of its circle, over
	 * the sky, such as a way into the pages to move about in.
	 */
	inside?: ReactNode;

	/**
	 * What is tucked into the bottom-right corner, beside the eyepiece, while
	 * there is room for it. The annotations on the right are kept above it.
	 */
	corner?: ReactNode;

	/**
	 * Called with whether there is room for the corner, each time that
	 * changes, so that the page can show what is in it elsewhere when there
	 * isn't.
	 */
	onCornerFits?: (fits: boolean) => void;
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
	const total = useMemo(() => totalOf(sites), [sites]);
	// The telescope stays on a disturbance for as long as it is annotated, which
	// is a while after its signal returns, so that it turns away once, not back
	// and forth between the whole sky and what is wrong.
	const disturbed = useMemo(() => {
		const ids = observations.flatMap((e) =>
			e.kind === "disturbance" ? e.stars : [],
		);
		return ids.length === 0
			? undefined
			: fitView(ids.map((id) => places.get(id) ?? { x: 0, y: 0 }));
	}, [observations, places]);

	const view = useRef<Box | undefined>(undefined);
	const born = useRef(new Map<string, number>());
	const last = useRef(0);
	const pointer = useRef<{ x: number; y: number } | undefined>(undefined);
	const shown = useRef(new Map<string, number>());
	const aims = useRef(new Map<string, number>());
	const elements = useRef(new Map<string, HTMLElement>());
	const rota = useRef(new Map<string, Annotated>());
	const nextAt = useRef(firstAnnotation);
	const goneAt = useRef(Number.NEGATIVE_INFINITY);
	// spots is where each annotation in the margins was written, for the size
	// of the canvas that spotsFor gives.
	const spots = useRef(new Map<string, Spot>());
	const spotsFor = useRef("");
	const lastNoted = useRef(new Map<string, number>());
	const [noting, setNoting] = useState<{ id: string; parts: Part[] }[]>([]);
	const cornerEl = useRef<HTMLDivElement>(null);
	const insideEl = useRef<HTMLDivElement>(null);
	const curveEl = useRef<HTMLDivElement>(null);
	const cornerBody = useRef<HTMLDivElement>(null);
	const placed = useRef<Place | undefined>(undefined);
	const cornerFits = useRef<boolean | undefined>(undefined);
	const tellCorner = useRef(onCornerFits);
	tellCorner.current = onCornerFits;
	const pointedRef = useRef<string | undefined>(undefined);
	const [pointedId, setPointedId] = useState<string | undefined>(undefined);

	const paint: Painter = (g, t, { width, height }, still) => {
		const dt = Math.min(100, t - last.current);
		last.current = t;
		const seconds = still ? 0 : t / 1000;

		const target = disturbed ?? (still ? whole : wander(whole, seconds));
		const v = view.current;
		// The telescope turns to a new part of the sky slowly, in about fifteen
		// seconds, and while it turns, nothing new is annotated, the arrows are
		// lifted and the handlers' annotations fade: an annotation stays where it
		// was written, and what it points at moves under it.
		const slow = dt / 15;
		const turning =
			v !== undefined &&
			!still &&
			Math.max(
				Math.abs(v.x + v.w / 2 - (target.x + target.w / 2)),
				Math.abs(v.y + v.h / 2 - (target.y + target.h / 2)),
				Math.abs(v.w - target.w),
				Math.abs(v.h - target.h),
			) >
				target.w * 0.03;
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
		// annotations on either side of it; without, it fills the canvas.
		const margins = width >= 640;
		const r = margins
			? Math.min(height * 0.44, width * 0.27)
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

		// Where each observation is, and how far its stars reach. A circle around it is
		// a little larger, so that its wobble doesn't cut through a star.
		const objects = observations.map((o) => {
			const ps = o.stars.map((id) => at(places.get(id) ?? { x: 0, y: 0 }));
			const x = ps.reduce((n, p) => n + p.x, 0) / Math.max(1, ps.length);
			const y = ps.reduce((n, p) => n + p.y, 0) / Math.max(1, ps.length);
			const reach =
				Math.max(8, ...ps.map((p) => Math.hypot(p.x - x, p.y - y))) + 7;

			// An annotation's arrow points at the edge of a disturbance's circle, or at
			// the star of the handler that any other annotation is about.
			const tip =
				o.kind === "disturbance"
					? { x, y, reach: reach * 1.08 }
					: { x, y, reach: 4 };
			return { o, x, y, reach, tip };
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

		// The circles, inside the eyepiece, around what is wrong and around the
		// star that is pointed at.
		g.save();
		g.beginPath();
		g.arc(cx, cy, r, 0, Math.PI * 2);
		g.clip();
		g.strokeStyle = sky;
		// A disturbance is circled only while its annotation is shown, or while there
		// are no margins for annotations.
		for (const { o, x, y, reach } of objects) {
			const annotated = !margins || Math.hypot(x - cx, y - cy) < r * 0.95;
			if (o.kind === "disturbance" && annotated) {
				g.globalAlpha = (o.over ? 0.35 : 0.7) * (pointed ? 0.4 : 1);
				handCircle(g, x, y, reach * 1.12, reach * 1.04, o.id);
			}
		}
		if (pointed) {
			g.globalAlpha = 0.95;
			handCircle(g, pointed.x, pointed.y, 9, 8, pointed.f.name);
		}

		g.restore();
		g.globalAlpha = 1;

		// The annotation about the star that is pointed at is written when another
		// star is pointed at.
		const id = pointed?.s.id;
		if (id !== pointedRef.current) {
			pointedRef.current = id;
			setPointedId(id);
		}
		const cursor = pointed ? "pointer" : "";
		if (g.canvas.style.cursor !== cursor) {
			g.canvas.style.cursor = cursor;
		}

		// The annotations in the margins are elements over the canvas: one for each
		// observation that is in view, and one for the star that is pointed at. The
		// others are hidden, as all of them are without margins.
		const room = Math.min(220, cx - rim - 48);
		const annotations: Annotation[] = [];
		// A disturbance's annotation is shown while it is in view. Of the other
		// observations, the observations of single handlers, at most three are annotated
		// at a time, and none at first: each is annotated for a while and then fades,
		// and another that is in view takes its place. Each fades in and out over
		// several seconds and is shown for a minute or more, with a long pause
		// before the next comes; `annotateFor` and the constants after it give
		// the times.
		const inView = (o: { x: number; y: number }) =>
			Math.hypot(o.x - cx, o.y - cy) < r * 0.95;
		// An annotation goes in the left margin unless what it is about is well
		// over to the right, because the right margin has the quote in its
		// corner: a longer arrow is better than a crowded margin.
		const sideOf = (x: number): Side => (x < cx + r * 0.3 ? "left" : "right");
		let changed = false;
		// An annotation's words are written when it comes, and aren't rewritten
		// while it is shown, so that the annotation keeps its place and reads
		// calmly, a little stale, as suits space, where the distances and times
		// are astronomical. If what it says becomes untrue, it fades early
		// instead, once it has been shown long enough to read, and another
		// takes its place in time.
		for (const [id, w] of rota.current) {
			const o = objects.find((b) => b.o.id === id);
			if (!o || t > w.until + fade) {
				rota.current.delete(id);
				changed = true;
				goneAt.current = t;
			} else if (
				t < w.until &&
				(turning ||
					!inView(o) ||
					(t - w.from > fadeIn + readFor && untrue(o.o, w.seen)))
			) {
				w.until = t;
			}
		}
		// Only one annotation comes or goes at a time, except that an annotation
		// that fades early, as above, starts to fade at once, even while another
		// fades. A new annotation waits until no annotation is fading out, for a pause after the last one has gone, and until no
		// annotation is due to fade out while it fades in. Each annotation's time ends at
		// least one whole change, and another pause, after the last one's, so
		// that they leave one by one, each replaced before the next goes.
		const showing = [...rota.current.values()].filter((w) => t < w.until);
		const fading = rota.current.size > showing.length;
		if (
			!still &&
			!turning &&
			margins &&
			showing.length < 3 &&
			!fading &&
			t >= nextAt.current &&
			t >= goneAt.current + pause &&
			showing.every((w) => w.until - t > fadeIn)
		) {
			// The next annotation is about a handler in view on the side of the
			// eyepiece with fewer annotations, of an application that no annotation shown is
			// about, and annotated longest ago, in that order of preference; and
			// then the one earliest in the survey's order. This spreads the
			// annotations across both margins and the sky.
			const appOf = (o: Observation) => `${o.siteKey}/${o.appKey}`;
			const shownNow = objects.filter(
				(b) =>
					(b.o.kind === "disturbance" && inView(b)) ||
					(rota.current.has(b.o.id) &&
						t < (rota.current.get(b.o.id)?.until ?? 0)),
			);
			const leftCount = shownNow.filter(
				(b) => sideOf(b.tip.x) === "left",
			).length;
			const emptier = leftCount * 2 <= shownNow.length ? "left" : "right";
			const apps = new Set(shownNow.map((b) => appOf(b.o)));
			const waiting = objects
				.map((b, order) => ({ b, order }))
				.filter(
					({ b }) =>
						b.o.kind !== "disturbance" &&
						inView(b) &&
						!rota.current.has(b.o.id),
				)
				.sort(
					(a, b) =>
						Number(sideOf(a.b.tip.x) !== emptier) -
							Number(sideOf(b.b.tip.x) !== emptier) ||
						Number(apps.has(appOf(a.b.o))) - Number(apps.has(appOf(b.b.o))) ||
						(lastNoted.current.get(a.b.o.id) ?? Number.NEGATIVE_INFINITY) -
							(lastNoted.current.get(b.b.o.id) ?? Number.NEGATIVE_INFINITY) ||
						a.order - b.order,
				);
			const pick = waiting[0]?.b;
			if (pick) {
				lastNoted.current.set(pick.o.id, t);
				const last = Math.max(0, ...showing.map((w) => w.until));
				changed = true;
				rota.current.set(pick.o.id, {
					from: t,
					until: Math.max(
						t + annotateFor,
						last + fade + pause + fadeIn + pause,
					),
					parts: describe(pick.o, total),
					seen: pick.o,
				});
			}
			nextAt.current = t + annotateEvery;
		}
		// Only the handlers being annotated have elements, so the page is told
		// when they change.
		if (changed) {
			setNoting([...rota.current].map(([id, w]) => ({ id, parts: w.parts })));
		}
		if (margins) {
			for (const { o, x, y, tip } of objects) {
				const el = elements.current.get(o.id);
				const shown =
					o.kind === "disturbance"
						? inView({ x, y })
						: still
							? false
							: rota.current.has(o.id);
				if (el && shown) {
					annotations.push({ id: o.id, el, ...tip, tall: 0, top: 0 });
				}
			}
			// A star whose handler already has an annotation gets no second one.
			const el = elements.current.get("pointed");
			const annotated = annotations.some((n) => n.id === pointed?.s.id);
			if (pointed && el && pointedId === pointed.s.id && !annotated) {
				annotations.push({
					id: "pointed",
					el,
					x: pointed.x,
					y: pointed.y,
					reach: 9,
					tall: 0,
					top: 0,
				});
			}
		}
		// Without margins, the only annotation is the one about the star that is
		// pointed at, which is written inside the eyepiece, beside the star, in
		// the sky's ink.
		const inside =
			!margins && pointed && pointedId === pointed.s.id
				? elements.current.get("pointed")
				: undefined;
		for (const [id, el] of elements.current) {
			if (!annotations.some((n) => n.id === id) && el !== inside) {
				el.style.visibility = "hidden";
				el.style.color = "";
				shown.current.delete(id);
			}
		}
		if (inside && pointed) {
			// The annotation goes near the edge of the eyepiece: near its top or
			// its bottom, as wide as the eyepiece is there, or beside the star,
			// between it and the edge on its left or its right. Of those, it takes
			// the place that weighs covering stars against being far from the
			// star, a star covered counting for as much as a fifth of the
			// eyepiece's radius more of arrow, and an arrow goes from it to the
			// star. The place is chosen once for each star
			// that is pointed at, and for each size of the canvas.
			const style = inside.style;
			style.color = sky;
			style.transform = "";
			style.opacity = "1";
			style.visibility = "visible";
			const key = `${pointed.s.id}@${width}x${height}`;
			if (placed.current?.key !== key) {
				const chord = (y: number) =>
					Math.sqrt(Math.max(0, r * r - (y - cy) ** 2));
				const band = r * 0.86;
				const measure = (w: number, align: string) => {
					style.width = `${w}px`;
					style.textAlign = align;
					return inside.offsetHeight;
				};
				const options: Place[] = [];
				for (const up of [true, false]) {
					const edgeY = up ? cy - band : cy + band;
					const w = Math.min(220, chord(edgeY + (up ? 30 : -30)) * 2 * 0.86);
					const tall = measure(w, "center");
					const top = up ? edgeY : edgeY - tall;
					options.push({
						key,
						left: cx - w / 2,
						top,
						width: w,
						align: "center",
						from: { x: cx, y: up ? top + tall + 4 : top - 4 },
						tall,
					});
				}
				// Beside the star, the words keep well clear of it and lie against
				// the edge of the eyepiece, so that the arrow between them is long
				// enough to read as one.
				const gap = 44;
				for (const left of [true, false]) {
					const reach = chord(pointed.y) * 0.92;
					const w = Math.min(
						200,
						left
							? pointed.x - gap - (cx - reach)
							: cx + reach - (pointed.x + gap),
					);
					if (w < 96) {
						continue;
					}
					const tall = measure(w, left ? "right" : "left");
					const top = Math.min(
						Math.max(pointed.y - tall / 2, cy - chord(pointed.y)),
						cy + chord(pointed.y) - tall,
					);
					const x = left ? cx - reach : cx + reach - w;
					options.push({
						key,
						left: x,
						top,
						width: w,
						align: left ? "right" : "left",
						from: { x: left ? x + w + 6 : x - 6, y: top + tall / 2 },
						tall,
					});
				}
				const covered = (p: Place) =>
					stars.filter((star) => {
						const q = at(places.get(star.id) ?? { x: 0, y: 0 });
						return (
							q.x > p.left - 4 &&
							q.x < p.left + p.width + 4 &&
							q.y > p.top - 4 &&
							q.y < p.top + p.tall + 4
						);
					}).length;
				// A place that would cover what sits inside the eyepiece is taken only
				// if there is no other.
				const inner = insideEl.current;
				const blocks = (p: Place) => {
					if (!inner) {
						return false;
					}
					const w = inner.offsetWidth / 2 + 8;
					const h = inner.offsetHeight / 2 + 8;
					const y = cy + r * insideAt;
					return (
						p.left < cx + w &&
						p.left + p.width > cx - w &&
						p.top < y + h &&
						p.top + p.tall > y - h
					);
				};
				placed.current = options
					.map((p) => ({
						p,
						cost:
							(blocks(p) ? 1000 : 0) +
							covered(p) * 2 +
							(Math.hypot(p.from.x - pointed.x, p.from.y - pointed.y) / r) * 10,
					}))
					.sort((a, b) => a.cost - b.cost)[0]?.p;
			}
			const place = placed.current;
			if (place) {
				style.width = `${place.width}px`;
				style.textAlign = place.align;
				style.left = `${place.left}px`;
				style.top = `${place.top}px`;
			}

			const sx = place?.from.x ?? cx;
			const sy = place?.from.y ?? cy;
			const away = Math.atan2(sy - pointed.y, sx - pointed.x);
			const tx = pointed.x + Math.cos(away) * 12;
			const ty = pointed.y + Math.sin(away) * 12;
			const qx = sx + (tx - sx) * 0.2;
			const qy = sy + (ty - sy) * 0.6;
			const head = Math.atan2(ty - qy, tx - qx);
			g.save();
			g.beginPath();
			g.arc(cx, cy, r, 0, Math.PI * 2);
			g.clip();
			g.strokeStyle = sky;
			g.lineWidth = 1.1;
			g.lineCap = "round";
			g.lineJoin = "round";
			g.globalAlpha = 0.9;
			g.beginPath();
			g.moveTo(sx, sy);
			g.quadraticCurveTo(qx, qy, tx, ty);
			g.moveTo(tx - Math.cos(head - 0.45) * 7, ty - Math.sin(head - 0.45) * 7);
			g.lineTo(tx, ty);
			g.lineTo(tx - Math.cos(head + 0.45) * 7, ty - Math.sin(head + 0.45) * 7);
			g.stroke();
			g.restore();
		}

		// The corner is shown only while there are margins. It reaches from the
		// right-hand edge towards the middle, under the eyepiece's lower-right
		// curve, and its lines wrap around the eyepiece, following its curve, as
		// a float the shape of the eyepiece, with a margin, pushes them aside.
		// The float is as tall as the words; as the words wrap, the corner's
		// height and so the float's place settle over a frame or two.
		// It is left out where the window is too small for it to keep clear of
		// the annotations.
		const c = cornerEl.current;
		const roomy = margins && width >= 960 && height >= 560;
		if (cornerFits.current !== roomy) {
			cornerFits.current = roomy;
			tellCorner.current?.(roomy);
		}
		// The corner's last line is level with the bottom of the eyepiece,
		// wherever that is in the canvas.
		const foot = Math.max(0, height - (cy + rim));

		// What sits inside the eyepiece is centred near the bottom of its circle.
		const inner = insideEl.current;
		if (inner) {
			const left = `${cx.toFixed(1)}px`;
			const top = `${(cy + r * insideAt).toFixed(1)}px`;
			if (inner.style.left !== left || inner.style.top !== top) {
				inner.style.left = left;
				inner.style.top = top;
			}
		}
		if (c) {
			const display = roomy ? "" : "none";
			if (c.style.display !== display) {
				c.style.display = display;
			}
			const boxWidth = Math.max(0, Math.min(440, width / 2 - 8));
			const w = `${boxWidth}px`;
			if (c.style.width !== w) {
				c.style.width = w;
			}
			const b = `${foot.toFixed(1)}px`;
			if (c.style.bottom !== b) {
				c.style.bottom = b;
			}
			const curve = curveEl.current;
			const body = cornerBody.current;
			if (curve && body) {
				const tall = body.offsetHeight;
				const top = height - foot - tall;
				const left = width - boxWidth;
				const shape = `circle(${(rim + 56).toFixed(1)}px at ${(cx - left).toFixed(1)}px ${(cy - top).toFixed(1)}px)`;
				if (curve.style.shapeOutside !== shape) {
					curve.style.shapeOutside = shape;
				}
				const h = `${tall}px`;
				if (curve.style.height !== h) {
					curve.style.height = h;
				}
			}
		}
		if (!margins) {
			return;
		}
		// The annotations on the right keep well clear of the top of the corner,
		// which is as far above the bottom of the eyepiece as the corner is tall,
		// so that the quote reads apart from them. An annotation on the right is
		// tilted down from the eyepiece, so its far end hangs lower than its box
		// by as much as the tilt drops it over its width, and it keeps clear of
		// the corner by that much more.
		const cornerTop = roomy && c ? height - foot - c.offsetHeight : undefined;
		const tilt = room * Math.sin((3 * Math.PI) / 180);

		// Each annotation is as wide as the margin has room for, and its height is
		// read once they all are.
		for (const n of annotations) {
			const w = `${room}px`;
			if (n.el.style.width !== w) {
				n.el.style.width = w;
			}
		}
		for (const n of annotations) {
			n.tall = n.el.offsetHeight;
		}

		// An annotation is written in one place, as a note in a margin is: it
		// stays where it was first put until it fades, and only its arrow
		// follows what it is about as the sky drifts. A new annotation goes on
		// the side of what it is about, as near to level with it as the
		// annotations already there leave room for, or on the other side if
		// there is no room, so that it finds a gap and never pushes another
		// aside. The places are chosen again only when the canvas changes size.
		// An annotation stays put, so that it reads as a note written by hand.
		const gap = 14;
		const quoteClearance = 48;
		const floors = {
			left: height - 8,
			right:
				cornerTop === undefined
					? height - 8
					: cornerTop - quoteClearance - tilt,
		};
		const layout = `${width}x${height}`;
		if (spotsFor.current !== layout) {
			spotsFor.current = layout;
			spots.current.clear();
		}
		for (const id of [...spots.current.keys()]) {
			if (!annotations.some((n) => n.id === id)) {
				spots.current.delete(id);
			}
		}
		const age = (n: Annotation) =>
			n.id === "pointed"
				? Number.POSITIVE_INFINITY
				: (rota.current.get(n.id)?.from ?? Number.NEGATIVE_INFINITY);
		for (const n of [...annotations].sort((a, b) => age(a) - age(b))) {
			const spot = spots.current.get(n.id);
			if (spot) {
				n.side = spot.side;
				n.top = spot.top;
				continue;
			}
			const near = sideOf(n.x);
			const far = near === "left" ? "right" : "left";
			const place = (side: Side) => {
				const floor = floors[side];
				const taken = [...spots.current.values()].filter(
					(p) => p.side === side,
				);
				const want = Math.min(Math.max(n.y - n.tall / 2, 8), floor - n.tall);
				const fits = (top: number) =>
					top >= 8 &&
					top + n.tall <= floor &&
					taken.every(
						(p) => top + n.tall + gap <= p.top || top >= p.top + p.tall + gap,
					);
				const options = [
					want,
					...taken.flatMap((p) => [p.top - gap - n.tall, p.top + p.tall + gap]),
				].filter(fits);
				return options.length
					? options.reduce((a, b) =>
							Math.abs(b - want) < Math.abs(a - want) ? b : a,
						)
					: undefined;
			};
			// Where neither side has room, the annotation goes as near to level
			// with what it is about as its own side allows, over the others.
			const top = place(near);
			const other = top === undefined ? place(far) : undefined;
			n.side = top === undefined && other !== undefined ? far : near;
			n.top =
				top ??
				other ??
				Math.min(Math.max(n.y - n.tall / 2, 8), floors[near] - n.tall);
			spots.current.set(n.id, { side: n.side, top: n.top, tall: n.tall });
		}

		// Annotations fade in as their objects come into view, and fade back while a
		// star is pointed at. The words are tilted by three degrees, as the
		// explainers' are: up toward the eyepiece on the left, and down from it
		// on the right.
		const arrows: { alpha: number; path: Path2D }[] = [];
		for (const n of annotations) {
			// A handler's annotation fades in and out slowly and evenly, over a few
			// seconds. Any annotation fades back, more quickly, while another star is
			// pointed at.
			const w = rota.current.get(n.id);
			const life = w
				? Math.min(
						ease((t - w.from) / fadeIn),
						ease((w.until + fade - t) / fade),
					)
				: 1;
			const goal =
				pointed && n.id !== "pointed" && n.id !== pointed.s.id ? 0.3 : 1;
			const was = shown.current.get(n.id) ?? (w ? 1 : 0);
			const back = still ? goal : approach(was, goal, dt * 1.5);
			shown.current.set(n.id, back);
			const alpha = still ? goal : back * life;

			const left = n.side === "left";
			const ex = left ? cx - rim - 24 : cx + rim + 24;
			const ey = n.top + n.tall / 2;
			const style = n.el.style;
			style.visibility = "visible";
			style.opacity = alpha.toFixed(3);
			style.left = `${left ? ex - room : ex}px`;
			style.top = `${n.top}px`;
			style.textAlign = left ? "right" : "left";
			style.transformOrigin = left ? "right center" : "left center";
			style.transform = `rotate(${left ? -3 : 3}deg)`;

			// The arrow leaves the words nearly level, and bows round to the edge
			// of the object's circle.
			const sx = left ? ex + 6 : ex - 6;
			const away = Math.atan2(ey - n.y, sx - n.x);
			const tx = n.x + Math.cos(away) * (n.reach + 3);
			const ty = n.y + Math.sin(away) * (n.reach + 3);
			// It bows up a little, as a hand draws it, so that even a level arrow
			// isn't dead straight.
			const qx = sx + (tx - sx) * 0.55;
			const qy = ey - Math.abs(tx - sx) * 0.08;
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
			// An arrow goes while what it is about is out of the eyepiece's view,
			// or while the telescope turns, quickly, even while its words take
			// their time to fade, so that it never points outside the eyepiece or
			// sweeps across it.
			const inSight =
				!turning && Math.hypot(n.x - cx, n.y - cy) < r * 0.97 ? 1 : 0;
			const aimed = still
				? inSight
				: approach(aims.current.get(n.id) ?? inSight, inSight, dt * 4);
			aims.current.set(n.id, aimed);
			if (aimed > 0.01) {
				arrows.push({ alpha: alpha * aimed, path });
			}
		}
		for (const id of [...aims.current.keys()]) {
			if (!annotations.some((n) => n.id === id)) {
				aims.current.delete(id);
			}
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

	const pointedFacts =
		pointedId === undefined ? undefined : facts.get(pointedId);
	const pointedStar =
		pointedId === undefined ? undefined : stars.find((s) => s.id === pointedId);
	const keep = (id: string) => (el: HTMLElement | null) => {
		if (el) {
			elements.current.set(id, el);
		} else {
			elements.current.delete(id);
		}
	};

	// Clicking a star goes to the view of its application at its site. On a
	// screen that is touched, the first tap on a star points at it, and a
	// second tap on the same star goes.
	const before = useRef<string | undefined>(undefined);
	const go = (e: React.MouseEvent) => {
		if (!(e.target instanceof HTMLCanvasElement)) {
			return;
		}
		const id = pointedRef.current;
		const f = id === undefined ? undefined : facts.get(id);
		const touched =
			e.nativeEvent instanceof PointerEvent &&
			e.nativeEvent.pointerType === "touch";
		if (f && (!touched || before.current === id)) {
			window.location.assign(applicationAtSitePath(f.siteKey, f.appKey));
		}
	};

	return (
		// biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: a star is also reachable by the links in the annotations and the views it goes to
		<div
			className="relative size-full"
			onPointerDownCapture={() => {
				before.current = pointedRef.current;
			}}
			onClick={go}
		>
			<SkyCanvas
				bare
				label="The view through the Observatory's telescope, of a sky with a star for every handler"
				paint={paint}
				onPoint={(at) => {
					pointer.current = at;
				}}
			/>
			<div className="pointer-events-none absolute inset-0 overflow-hidden">
				{inside && (
					<div
						ref={insideEl}
						className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2"
					>
						{inside}
					</div>
				)}
				{corner && (
					<div
						ref={cornerEl}
						// The padding leaves room for italic letters, which lean out
						// past the end of their line, inside the overlay's clipping.
						className="pointer-events-auto absolute right-0 bottom-0 pr-1"
					>
						<div ref={curveEl} className="float-left w-full" />
						<div ref={cornerBody}>{corner}</div>
					</div>
				)}
				{observations
					.filter((o) => o.kind === "disturbance")
					.map((o) => (
						<p key={o.id} ref={keep(o.id)} className={annotationClasses}>
							<AnnotationText parts={describe(o, total)} />
						</p>
					))}
				{noting.map(({ id, parts }) => (
					<p key={id} ref={keep(id)} className={annotationClasses}>
						<AnnotationText parts={parts} />
					</p>
				))}
				{pointedFacts && pointedStar && (
					<p
						ref={keep("pointed")}
						className={`${annotationClasses} pointer-events-none`}
					>
						{breakable(annotationOf(pointedStar, pointedFacts))}
					</p>
				)}
			</div>
		</div>
	);
}

/**
 * The classes of an annotation in a margin, in the explainers' hand. It is hidden
 * until the eyepiece places it.
 */
const annotationClasses =
	"pointer-events-auto invisible absolute top-0 left-0 text-[15px] leading-[16px] tracking-[-0.03em] text-foreground-subtle [font-family:var(--font-hand)] [overflow-wrap:anywhere]";

/**
 * Part is a piece of an annotation: words, or a name that is a link to its view.
 */
export type Part = string | { text: string; href: string };

/**
 * breakable returns text with a place to break the line after each
 * underscore, hyphen, full stop and slash, so that a long name such as
 * "ledger_reconciliation_projector" wraps between its words rather than
 * running out of its annotation. A name with none of them may still break anywhere,
 * as the annotation's classes allow.
 */
function breakable(text: string): ReactNode {
	const pieces = text.split(/(?<=[_\-./])/);
	return pieces.length === 1
		? text
		: pieces.map((piece, i) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: the pieces are in a fixed order
				<Fragment key={i}>
					{piece}
					{i < pieces.length - 1 && <wbr />}
				</Fragment>
			));
}

/**
 * AnnotationText shows the parts of an annotation, in which each name is a link
 * to its view. A link is marked only by its ink, a shade darker than the words
 * around it on a light ground and lighter on a dark one, and it doesn't have an
 * underline or a highlight. The contrast between a link and the words around it
 * falls short of WCAG AA, which is accepted on the survey. While a link is
 * pointed at or has the keyboard's focus, its strokes thicken a little, as if
 * written with more pressure, which moves none of the words. A long name, such
 * as one with underscores, breaks after its underscores and hyphens.
 *
 * The links are this quiet because the survey is somewhat frivolous, and its
 * annotations should still look written by hand: a highlighter, or an
 * underline on every name and figure, is too much. A link only thickens its
 * strokes, so that it keeps the size of the words around it and a long name
 * can still wrap.
 */
export function AnnotationText({ parts }: { parts: Part[] }): ReactNode {
	return parts.map((part, i) =>
		typeof part === "string" ? (
			// biome-ignore lint/suspicious/noArrayIndexKey: the parts are in a fixed order
			<Fragment key={i}>{breakable(part)}</Fragment>
		) : (
			<a
				// biome-ignore lint/suspicious/noArrayIndexKey: the parts are in a fixed order
				key={i}
				href={part.href}
				className="text-foreground no-underline transition-[-webkit-text-stroke-width] duration-150 ease-out [-webkit-text-stroke:0_currentColor] hover:no-underline hover:[-webkit-text-stroke-width:0.45px] focus-visible:[-webkit-text-stroke-width:0.45px] motion-reduce:transition-none"
			>
				{breakable(part.text)}
			</a>
		),
	);
}

/**
 * Place is where the annotation about a star that is pointed at goes inside
 * the eyepiece, for the star and the size of the canvas that `key` names: its
 * box, how its words are aligned, and where its arrow leaves it.
 */
interface Place {
	key: string;
	left: number;
	top: number;
	width: number;
	tall: number;
	align: string;
	from: { x: number; y: number };
}

/**
 * Annotated is an observation of a handler while it is annotated: when its
 * annotation came and is due to go, in milliseconds on the page's clock, the
 * words that it was written with, and the observation as it was then.
 */
interface Annotated {
	from: number;
	until: number;
	parts: Part[];
	seen: Observation;
}

/**
 * untrue reports whether what an annotation says, written from the observation
 * as it was, is no longer true of the observation as it is: it is now another
 * kind of observation; its failing messages are a different number; its rate
 * is more than double, or less than half; it was the busiest and
 * isn't now; or its rank has moved by two or more, or out of the ranked few.
 * Smaller changes leave the annotation as it is, a little stale.
 */
function untrue(now: Observation, seen: Observation): boolean {
	if (now.kind !== seen.kind) {
		return true;
	}
	if (now.kind === "failing" && seen.kind === "failing") {
		return now.failing !== seen.failing;
	}
	if (now.kind === "busy" && seen.kind === "busy") {
		const ranked = (rank: number) => rank < ordinals.length;
		return (
			now.perMinute > seen.perMinute * 2 ||
			now.perMinute < seen.perMinute / 2 ||
			(seen.rank === 0 && now.rank !== 0) ||
			(ranked(seen.rank) &&
				(!ranked(now.rank) || Math.abs(now.rank - seen.rank) >= 2))
		);
	}
	return false;
}

/** How long after the page opens the first observation of a handler is annotated, in milliseconds. */
const firstAnnotation = 8000;

/** How long each observation of a handler is annotated for, in milliseconds. */
const annotateFor = 75000;

/** How long between one observation of a handler being annotated and the next. */
const annotateEvery = 30000;

/** How long a handler's annotation takes to fade out, in milliseconds. */
const fade = 8000;

/** How long after a handler's annotation has faded out before another fades in. */
const pause = 15000;

/**
 * How long a handler's annotation is shown, once it has faded in, before it
 * may fade early for having become untrue, in milliseconds: long enough to
 * read.
 */
const readFor = 30000;

/** How long a handler's annotation takes to fade in, in milliseconds. */
const fadeIn = 8000;

/**
 * ease returns how far along a fade is, from 0 to 1, for how far along its
 * time it is, from 0 to 1, starting and ending gently.
 */
function ease(x: number): number {
	const v = Math.min(1, Math.max(0, x));
	return v * v * (3 - 2 * v);
}

/** The color of what is drawn by hand on the sky. */
const sky = "#d9dde6";

/** A side of the eyepiece. */
type Side = "left" | "right";

/** Spot is where an annotation is written in a margin. */
interface Spot {
	side: Side;
	top: number;
	tall: number;
}

/** An annotation in a margin, and what it is about. */
interface Annotation {
	id: string;
	el: HTMLElement;

	/** The middle of what the annotation is about, and how far its circle reaches. */
	x: number;
	y: number;
	reach: number;

	side?: Side;
	tall: number;
	top: number;
}

/**
 * describe returns what the margin says of an observation of the survey, in a
 * restrained Victorian scientific register: earnest, dignified and curious.
 * Each remark rests on a figure: that there is no signal, or the share of all
 * the messages handled in the sky that the observation's application handles.
 * `total` is how many messages a minute the whole sky handles.
 */
export function describe(o: Observation, total: number): Part[] {
	switch (o.kind) {
		case "disturbance": {
			const heading = `Disturbance No. ${o.number}: `;
			if (o.app === undefined) {
				const where: Part[] = [
					"the ",
					{ text: o.site, href: sitePath(o.siteKey) },
					" site",
				];
				return o.over
					? [
							heading,
							...where,
							`. The signal has returned from every application: ${returned(o.number)}.`,
						]
					: [
							heading,
							...where,
							`. No signal has reached the Observatory from ${o.silent} of its ${o.of} applications; ${attention(o.silent, o.of, o.id)}.${again(o.recurred)}`,
						];
			}
			return o.over
				? [
						heading,
						...whereOf(o),
						`. The signal has returned: ${returned(o.number)}.`,
					]
				: [
						heading,
						...whereOf(o),
						`. No signal has reached the Observatory; ${attention(o.silent, o.of, o.id)}.${again(o.recurred)}`,
					];
		}
		case "failing":
			return [
				...handlerOf(o),
				`. ${o.failing} ${o.failing === 1 ? "message" : "messages"} failing; of passing interest.`,
			];
		case "busy": {
			if (o.alone) {
				return [
					...handlerOf(o),
					`. The only one in the known sky, ${roughly(o.perMinute, o.id)}.`,
				];
			}
			// Only the five busiest, which `ordinals` has words for, are ranked;
			// the rest are annotated by their rate alone.
			const rank = ordinals[o.rank];
			const busy =
				o.rank === 0
					? `The busiest in the known sky, ${roughly(o.perMinute, o.id)}.`
					: rank
						? `The ${rank} busiest, ${roughly(o.perMinute, o.id)}.`
						: `${capitalize(roughly(o.perMinute, o.id))}.`;
			const part =
				total > 0
					? consequence(o.perMinute / total, o.id, o.rank === 0)
					: undefined;
			return part
				? [...handlerOf(o), `. ${busy} ${part}.`]
				: [...handlerOf(o), `. ${busy}`];
		}
	}
}

/**
 * handlerOf returns a handler's name and kind, then its application's name and
 * its site's, each a link to its view, as "ledger, an aggregate of accounts, at
 * the production site".
 */
function handlerOf(o: {
	handler: string;
	handlerKind: string;
	app: string;
	appKey: string;
	site: string | undefined;
	siteKey: string | undefined;
}): Part[] {
	return [
		`${o.handler}, ${/^[aeiou]/.test(o.handlerKind) ? "an" : "a"} ${o.handlerKind} of `,
		...whereOf(o),
	];
}

/**
 * whereOf returns an application's name and its site's, each a link to its
 * view, as "accounts, at the production site".
 */
function whereOf(o: {
	app?: string;
	appKey?: string;
	site: string | undefined;
	siteKey: string | undefined;
}): Part[] {
	const app: Part = {
		text: o.app ?? "",
		href: applicationAtSitePath(o.siteKey, o.appKey ?? ""),
	};
	return o.site
		? [app, ", at the ", { text: o.site, href: sitePath(o.siteKey) }, " site"]
		: [app];
}

/**
 * portion returns a share as an observer would write it down, as the nearest
 * of a few plain fractions and which way it was rounded, such as "nearly a
 * quarter" or "a little over a third", or nothing for a share of less than a
 * fifth, which is too small to remark on.
 */
function portion(share: number): string | undefined {
	if (share < 0.18) {
		return undefined;
	}
	const fractions: [number, string][] = [
		[1, "the whole"],
		[3 / 4, "three quarters"],
		[2 / 3, "two thirds"],
		[1 / 2, "half"],
		[1 / 3, "a third"],
		[1 / 4, "a quarter"],
		[1 / 5, "a fifth"],
	];
	let [f, words] = fractions[0] as [number, string];
	for (const [g, w] of fractions) {
		if (Math.abs(share - g) < Math.abs(share - f)) {
			[f, words] = [g, w];
		}
	}
	return share > f * 1.05
		? `a little over ${words}`
		: share < f * 0.95
			? `nearly ${words}`
			: `about ${words}`;
}

/** The ordinal words of the few busiest that are ranked, by their index. */
const ordinals = ["first", "second", "third", "fourth", "fifth"];

/** capitalize returns text with its first letter in capitals. */
function capitalize(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * annotationOf returns what the margin says of the star that is pointed at. It has no
 * links, because the annotation is gone once the pointer leaves the star; clicking
 * the star goes to its application instead.
 */
function annotationOf(s: SkyStar, f: Facts): string {
	const where = f.site ? `${f.app}, at the ${f.site} site` : f.app;
	const what = `${f.name}, ${/^[aeiou]/.test(f.kind) ? "an" : "a"} ${f.kind} of ${where}`;
	return s.state === "out"
		? `${what}. No signal has reached the Observatory.`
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
		return pick([`about ${"one"} a minute`, `${"one"} a minute, or near it`]);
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

/**
 * attention returns what an annotation remarks of a disturbance, in words that grow
 * stronger with the share of the applications at its site that have no
 * signal: `silent` of `of`. They understate it, as an earnest observer would,
 * so that the gravest is only "of some consequence". Which of the ways of
 * putting it at each strength comes from `seed`, so it is the same each time.
 */
/**
 * returned returns how an annotation remarks on the return of a disturbance's
 * signal, by the disturbance's number, so that a disturbance always gets the
 * same remark, and disturbances that are numbered one after another, which
 * are annotated at the same time, get different ones.
 */
function returned(number: number): string {
	const ways = [
		"a most gratifying observation",
		"a most welcome development",
		"a decidedly favourable outcome",
		"a particularly pleasing result",
		"a source of considerable encouragement",
		"a most promising indication",
		"a particularly handsome result",
		"a most fortunate convergence of circumstances",
	];
	return ways[(number - 1) % ways.length] ?? "";
}

function attention(silent: number, of: number, seed: string): string {
	const share = of > 0 ? silent / of : 1;
	const ways =
		share >= 1
			? [
					"a matter of some consequence",
					"a detail not altogether insignificant",
					"of no small significance",
				]
			: share >= 1 / 2
				? [
						"a disturbance of some magnitude",
						"an appreciable degree of instability",
						"a development of considerable import",
					]
				: share >= 1 / 4
					? [
							"a departure of some concern",
							"not readily dismissed",
							"a marked deviation from the norm",
						]
					: [
							"a modest perturbation",
							"a curious irregularity",
							"a departure from the expected order",
						];
	return ways[Math.floor(hash(seed, "attention") * ways.length)] ?? "";
}

/**
 * again returns what an annotation adds of a disturbance whose signal returned and
 * then went again, or nothing.
 */
function again(recurred: boolean): string {
	return recurred
		? " The signal returned for a time, and has gone again: a curious thing indeed, which bears further examination."
		: "";
}

/**
 * consequence returns what an annotation says of the share of all the messages
 * handled in the sky that one handler handles, in words that grow stronger
 * with the share, or nothing for a share too small to remark on. Which of the
 * ways of naming the sky's activity comes from `seed`, so it is the same each
 * time. `named` is true if the annotation has already said "in the known sky".
 */
function consequence(
	share: number,
	seed: string,
	named: boolean,
): string | undefined {
	const part = portion(share);
	if (part === undefined) {
		return undefined;
	}
	// When the annotation has already said "in the known sky", as it has of
	// the busiest, the sky's activity is named in a way that doesn't say it
	// again.
	const ways = named
		? [
				"of the sky's activity",
				"of all the sky's activity",
				"of all that stirs there",
			]
		: [
				"of the sky's activity",
				"of all the activity in the known sky",
				"of all that stirs in the known sky",
			];
	const of = ways[Math.floor(hash(seed, "activity") * ways.length)] ?? ways[0];
	return share >= 1 / 3
		? `Not, by any measure, insignificant: ${part} ${of}`
		: `Of no small significance: ${part} ${of}`;
}
/** totalOf returns how many messages a minute all of the handlers handle. */
export function totalOf(sites: SkySite[]): number {
	return sites.reduce(
		(n, s) =>
			n +
			s.applications.reduce(
				(m, a) => m + a.handlers.reduce((k, h) => k + h.perMinute, 0),
				0,
			),
		0,
	);
}

/** What an annotation says about a handler. */
interface Facts {
	name: string;
	kind: string;
	app: string;
	appKey: string;
	site: string | undefined;
	siteKey: string | undefined;
	perMinute: number;
	failing: number;
}

/** factsOf returns what an annotation says about each handler, by its star's ID. */
function factsOf(sites: SkySite[]): Map<string, Facts> {
	const out = new Map<string, Facts>();
	for (const site of sites) {
		for (const app of site.applications) {
			for (const h of app.handlers) {
				out.set(`${keyOf(site)}/${app.key}/${h.name}`, {
					name: h.name,
					kind: h.kind,
					app: app.name,
					appKey: app.key,
					site: site.site?.name,
					siteKey: site.site?.key,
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
 * wander returns where the telescope looks while nothing needs it: a part of
 * the sky three fifths the size of the whole, though never smaller than one
 * application seen up close, whose middle drifts slowly and without stopping
 * across the whole, by the time in seconds. It goes from one side to the other
 * and back in about 25 minutes, and from the top to the bottom and back in
 * about 35, so that it is seen to have moved, not seen moving.
 */
function wander(whole: Box, seconds: number): Box {
	const w = Math.min(whole.w, Math.max(120, whole.w * 0.6));
	const h = Math.min(whole.h, Math.max(80, whole.h * 0.6));
	const x =
		whole.x + whole.w / 2 + ((whole.w - w) / 2) * Math.sin(seconds / 240);
	const y =
		whole.y + whole.h / 2 + ((whole.h - h) / 2) * Math.sin(seconds / 340 + 1);
	return { x: x - w / 2, y: y - h / 2, w, h };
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
 *
 * They stand for nothing, so they are dimmer than any handler's star that has
 * faded in: each is at most 0.38 opaque, and a handler's star is at least
 * 0.45. Each is a square 1 or 1.5 pixels across.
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
