import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Hovercard } from "./Hovercard.tsx";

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

/** Lets the given time pass. */
function wait(ms: number) {
	act(() => {
		vi.advanceTimersByTime(ms);
	});
}

/**
 * Renders a hovercard with a button in it, and focuses the button that it
 * belongs to, which opens it.
 */
function openByFocus() {
	render(
		<>
			<Hovercard content={<button type="button">copy</button>}>
				<button type="button">the target</button>
			</Hovercard>
			<button type="button">elsewhere</button>
		</>,
	);
	act(() => screen.getByRole("button", { name: "the target" }).focus());
	return screen.getByRole("button", { name: "copy" });
}

test("a hovercard stays while a press in it takes the focus there, until the focus leaves it", () => {
	const copy = openByFocus();

	fireEvent.pointerDown(copy, { pointerType: "touch" });
	act(() => copy.focus());
	expect(screen.getByRole("group")).toBeDefined();

	act(() => screen.getByRole("button", { name: "elsewhere" }).focus());
	expect(screen.queryByRole("group")).toBeNull();
});

test("a hovercard goes when the keyboard moves the focus from its element, even to what is in it", () => {
	const copy = openByFocus();

	act(() => copy.focus());

	expect(screen.queryByRole("group")).toBeNull();
});

test("a hovercard is a group that the pointer can cross to, to press what is in it", () => {
	const pressed = vi.fn();
	render(
		<Hovercard
			content={
				<button type="button" onClick={pressed}>
					copy
				</button>
			}
		>
			<span>the target</span>
		</Hovercard>,
	);

	const target = screen.getByText("the target");
	fireEvent.pointerEnter(target);
	wait(400);

	fireEvent.pointerLeave(target);
	wait(100);
	fireEvent.pointerEnter(screen.getByRole("group"));
	wait(1000);
	fireEvent.click(screen.getByRole("button", { name: "copy" }));
	expect(pressed).toHaveBeenCalledOnce();

	fireEvent.pointerLeave(screen.getByRole("group"));
	wait(300);
	expect(screen.queryByRole("group")).toBeNull();
});
