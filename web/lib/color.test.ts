import { expect, test } from "vitest";
import { parseColor } from "./color.ts";

/**
 * A canvas that gives back each color as it was set, so each color below is
 * written as a browser's canvas gives it back.
 */
const canvas = { fillStyle: "" } as unknown as CanvasRenderingContext2D;

test.each([
	["#2bd4a8", [43, 212, 168], 1],
	["rgba(43, 212, 168, 0.5)", [43, 212, 168], 0.5],
	["color(srgb 0.168627 0.831373 0.658824 / 0.13)", [43, 212, 168], 0.13],
	["color(srgb 0 1 0.5)", [0, 255, 128], 1],
])("%s is read as its red, green, blue and opacity", (color, rgb, alpha) => {
	expect(parseColor(canvas, color)).toEqual({ rgb, alpha });
});
