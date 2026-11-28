/**
 * Rgb is the red, green and blue of a color, each from 0 to 255.
 */
export type Rgb = [number, number, number];

/** rgbOf returns the red, green and blue of a CSS color. */
export function rgbOf(g: CanvasRenderingContext2D, color: string): Rgb {
	return parseColor(g, color).rgb;
}

/**
 * parseColor returns the red, green and blue of a CSS color, and its opacity,
 * from 0 to 1.
 */
export function parseColor(
	g: CanvasRenderingContext2D,
	color: string,
): { rgb: Rgb; alpha: number } {
	// The canvas gives back a color that it has understood as "#rrggbb", as
	// "rgba(r, g, b, a)" if it isn't opaque, or, for a color that was mixed in a
	// color space, as "color(srgb r g b / a)", whose red, green and blue are from
	// 0 to 1.
	g.fillStyle = color;
	const read = String(g.fillStyle);

	if (read.startsWith("#") && read.length === 7) {
		return {
			rgb: [
				Number.parseInt(read.slice(1, 3), 16),
				Number.parseInt(read.slice(3, 5), 16),
				Number.parseInt(read.slice(5, 7), 16),
			],
			alpha: 1,
		};
	}

	const [r = 0, gr = 0, b = 0, alpha = 1] = (
		read.match(/\d*\.?\d+(e-?\d+)?/g) ?? []
	).map(Number);
	const scale = read.startsWith("color(srgb ") ? 255 : 1;

	return {
		rgb: [Math.round(r * scale), Math.round(gr * scale), Math.round(b * scale)],
		alpha,
	};
}
