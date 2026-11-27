import { useEffect, useRef } from "react";
import { cn } from "../lib/cn.ts";
import { cardClasses, raisedClasses } from "./MetricTile.tsx";

/**
 * Painter is what a [SkyCanvas] draws with: it is called for each frame, with
 * the canvas's 2D context, the time in milliseconds since the canvas began, and
 * the size of the canvas in CSS pixels, which the context is already scaled to.
 * `still` is true for a viewer who asks for less motion, for whom it is called
 * once for each change of size, and should draw a frame that doesn't move.
 */
export type Painter = (
	g: CanvasRenderingContext2D,
	t: number,
	size: { width: number; height: number },
	still: boolean,
) => void;

/**
 * SkyCanvas is a canvas as big as the window below the title bar, which the
 * universe view's skies are painted on, one frame each time the browser draws
 * one. It is decoration, so assistive technology reads it as one image, whose
 * label says what it shows.
 *
 * `paint` may change from one render to the next; the next frame uses the
 * newest.
 */
export function SkyCanvas({ label, paint }: { label: string; paint: Painter }) {
	const canvas = useRef<HTMLCanvasElement>(null);
	const painter = useRef(paint);
	painter.current = paint;

	useEffect(() => {
		const c = canvas.current;
		const g = c?.getContext("2d");
		if (!c || !g) {
			return;
		}
		const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		const start = performance.now();
		let size = { width: 0, height: 0 };

		const resize = () => {
			const box = c.getBoundingClientRect();
			const ratio = window.devicePixelRatio || 1;
			c.width = Math.round(box.width * ratio);
			c.height = Math.round(box.height * ratio);
			g.setTransform(ratio, 0, 0, ratio, 0, 0);
			size = { width: box.width, height: box.height };
			if (still) {
				painter.current(g, 0, size, true);
			}
		};
		resize();
		const observer = new ResizeObserver(resize);
		observer.observe(c);

		// The sky is painted only while some of it is on the screen.
		let frame = 0;
		let shown = false;
		const draw = (now: number) => {
			painter.current(g, now - start, size, false);
			frame = requestAnimationFrame(draw);
		};
		const visible = new IntersectionObserver(([entry]) => {
			const now = entry?.isIntersecting ?? false;
			if (now && !shown && !still) {
				frame = requestAnimationFrame(draw);
			}
			if (!now) {
				cancelAnimationFrame(frame);
			}
			shown = now;
		});
		visible.observe(c);
		return () => {
			observer.disconnect();
			visible.disconnect();
			cancelAnimationFrame(frame);
		};
	}, []);

	return (
		<section
			role="img"
			aria-label={label}
			className={cn(
				cardClasses,
				raisedClasses,
				"h-[calc(100dvh-8rem)] min-h-96 bg-[#05070d]",
			)}
		>
			<canvas ref={canvas} className="block size-full" />
		</section>
	);
}

/** The color of the night sky that the skies are painted on. */
export const night = "#05070d";

/**
 * glow returns a small canvas with a soft round light of the given color on it,
 * which is drawn, scaled, for each star, because drawing an image is much
 * cheaper than drawing a gradient or a blur for each one. The lights are kept,
 * one for each color.
 */
export function glow(color: string): HTMLCanvasElement {
	let sprite = sprites.get(color);
	if (sprite) {
		return sprite;
	}
	sprite = document.createElement("canvas");
	sprite.width = 64;
	sprite.height = 64;
	const g = sprite.getContext("2d");
	if (g) {
		const light = g.createRadialGradient(32, 32, 0, 32, 32, 32);
		light.addColorStop(0, color);
		light.addColorStop(0.12, color);
		light.addColorStop(0.3, withAlpha(color, 0.35));
		light.addColorStop(1, withAlpha(color, 0));
		g.fillStyle = light;
		g.fillRect(0, 0, 64, 64);
	}
	sprites.set(color, sprite);
	return sprite;
}

const sprites = new Map<string, HTMLCanvasElement>();

/** withAlpha returns a color given as "#rrggbb" with the given opacity. */
function withAlpha(color: string, alpha: number): string {
	const n = Number.parseInt(color.slice(1), 16);
	return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** The colors of the stars: by handler kind, and for the states that matter. */
export const starColors = {
	aggregate: "#fff4e0",
	process: "#e8ecff",
	integration: "#ffe8f0",
	projection: "#eaffff",
	failing: "#fb923c",
	out: "#ff6b6b",
};
