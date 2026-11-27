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
export function SkyCanvas({
	label,
	paint,
	onPoint,
	bare = false,
}: {
	label: string;
	paint: Painter;

	/**
	 * True to draw the canvas alone, filling what holds it, rather than in a
	 * card as big as the window.
	 */
	bare?: boolean;

	/**
	 * Called with where the canvas is pointed at, in CSS pixels from its top
	 * left, or with nothing when the pointer leaves it. On a screen that is
	 * touched, a tap points at a place until another tap.
	 */
	onPoint?: (at: { x: number; y: number } | undefined) => void;
}) {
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

	const drawn = (
		<canvas
			ref={canvas}
			className="block size-full"
			onPointerMove={(e) => {
				if (onPoint && e.pointerType !== "touch") {
					const box = e.currentTarget.getBoundingClientRect();
					onPoint({ x: e.clientX - box.left, y: e.clientY - box.top });
				}
			}}
			onPointerDown={(e) => {
				if (onPoint && e.pointerType === "touch") {
					const box = e.currentTarget.getBoundingClientRect();
					onPoint({ x: e.clientX - box.left, y: e.clientY - box.top });
				}
			}}
			onPointerLeave={(e) => {
				if (onPoint && e.pointerType !== "touch") {
					onPoint(undefined);
				}
			}}
		/>
	);
	if (bare) {
		return (
			<div role="img" aria-label={label} className="size-full">
				{drawn}
			</div>
		);
	}
	return (
		<section
			role="img"
			aria-label={label}
			className={cn(
				cardClasses,
				raisedClasses,
				"h-[calc(100dvh-8rem)] min-h-96 bg-[#2e2e2e]",
			)}
		>
			{drawn}
		</section>
	);
}
