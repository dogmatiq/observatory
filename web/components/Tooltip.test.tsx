import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { OverflowTooltip, Tooltip } from "./Tooltip.tsx";

beforeEach(() => {
	vi.useFakeTimers();

	// A popover appears at once soon after another has gone, so each test starts
	// long after the last one's.
	vi.advanceTimersByTime(10_000);
});

afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

/** Points at an element for long enough for its tooltip to appear. */
function pointAt(element: Element) {
	fireEvent.pointerEnter(element);
	act(() => {
		vi.advanceTimersByTime(400);
	});
}

test("a tooltip has each of its lines, and describes its element", () => {
	render(
		<Tooltip text={["the first line", "the second line"]}>
			<span>the target</span>
		</Tooltip>,
	);

	const target = screen.getByText("the target");
	pointAt(target);

	const tooltip = screen.getByRole("tooltip");
	expect(screen.getByText("the first line")).toBeDefined();
	expect(screen.getByText("the second line")).toBeDefined();
	expect(target.getAttribute("aria-describedby")).toBe(tooltip.id);
});

/** Renders text in a place of the given width, and with the given width itself. */
function cutShort(textWidth: number, placeWidth: number) {
	render(
		<OverflowTooltip text="a long name">
			<span>a long na…</span>
		</OverflowTooltip>,
	);

	// jsdom lays nothing out, so the widths are given to it.
	const place = screen.getByText("a long na…");
	Object.defineProperty(place, "scrollWidth", { value: textWidth });
	Object.defineProperty(place, "clientWidth", { value: placeWidth });
	return place;
}

test("text that is cut short has a tooltip of the whole of it", () => {
	pointAt(cutShort(200, 100));

	expect(screen.getByRole("tooltip").textContent).toBe("a long name");
});

test("text that fits has no tooltip", () => {
	pointAt(cutShort(100, 100));

	expect(screen.queryByRole("tooltip")).toBeNull();
});
