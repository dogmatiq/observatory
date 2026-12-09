import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Hovercard } from "./Hovercard.tsx";
import { Popover, type Trigger } from "./Popover.tsx";

/** Gives the one child a popover of the words that it explains it with. */
function WithWords({
	text,
	children,
}: {
	text: string;
	children: ReactElement<Trigger>;
}) {
	return (
		<Popover role="tooltip" className="px-2.5 py-1.5" content={text}>
			{children}
		</Popover>
	);
}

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

function target() {
	render(
		<WithWords text="the words">
			<button type="button">the target</button>
		</WithWords>,
	);
	return screen.getByRole("button");
}

test("a popover appears when the pointer has rested on its element for a moment", () => {
	const button = target();

	fireEvent.pointerEnter(button);
	wait(200);
	expect(screen.queryByRole("tooltip")).toBeNull();

	wait(200);
	expect(screen.getByRole("tooltip").textContent).toBe("the words");
	expect(button.getAttribute("aria-describedby")).toBe(
		screen.getByRole("tooltip").id,
	);
});

test("a popover goes when the pointer leaves, and doesn't appear if it left before", () => {
	const button = target();

	fireEvent.pointerEnter(button);
	wait(100);
	fireEvent.pointerLeave(button);
	wait(1000);
	expect(screen.queryByRole("tooltip")).toBeNull();

	fireEvent.pointerEnter(button);
	wait(400);
	fireEvent.pointerLeave(button);
	wait(300);
	expect(screen.queryByRole("tooltip")).toBeNull();
	expect(button.getAttribute("aria-describedby")).toBeNull();
});

test("a popover appears at once when another has just gone", () => {
	render(
		<>
			<WithWords text="first">
				<span>one</span>
			</WithWords>
			<WithWords text="second">
				<span>two</span>
			</WithWords>
		</>,
	);

	fireEvent.pointerEnter(screen.getByText("one"));
	wait(400);
	fireEvent.pointerLeave(screen.getByText("one"));

	fireEvent.pointerEnter(screen.getByText("two"));
	expect(screen.getByRole("tooltip").textContent).toBe("second");
});

test("a popover goes when Escape is pressed, when the element is pressed and when the page scrolls", () => {
	const button = target();

	fireEvent.pointerEnter(button);
	wait(400);
	fireEvent.keyDown(document, { key: "Escape" });
	expect(screen.queryByRole("tooltip")).toBeNull();

	fireEvent.pointerEnter(button);
	wait(400);
	fireEvent.pointerDown(button);
	expect(screen.queryByRole("tooltip")).toBeNull();

	fireEvent.pointerEnter(button);
	wait(400);
	fireEvent.scroll(document.body);
	expect(screen.queryByRole("tooltip")).toBeNull();
});

test("a popover appears when its element has the keyboard's focus, and goes when it loses it", () => {
	const button = target();

	act(() => button.focus());
	expect(screen.getByRole("tooltip").textContent).toBe("the words");

	act(() => button.blur());
	expect(screen.queryByRole("tooltip")).toBeNull();
});

/** Taps an element with a finger, or with another kind of pointer. */
function tap(element: Element, pointerType = "touch") {
	fireEvent.pointerEnter(element, { pointerType });
	fireEvent.pointerDown(element, { pointerType });
	// A finger or a pen leaves the element as it lifts.
	fireEvent.pointerLeave(element, { pointerType });
	fireEvent.click(element);
}

test("a finger shows a popover by a tap, and not as it lands or rests on the element", () => {
	const button = target();

	fireEvent.pointerEnter(button, { pointerType: "touch" });
	fireEvent.pointerDown(button, { pointerType: "touch" });
	wait(1000);
	expect(screen.queryByRole("tooltip")).toBeNull();

	fireEvent.pointerLeave(button, { pointerType: "touch" });
	fireEvent.click(button);
	wait(1000);
	expect(screen.getByRole("tooltip").textContent).toBe("the words");
});

test("a finger or a pen that lands on the element and scrolls shows nothing", () => {
	const button = target();

	for (const pointerType of ["touch", "pen"]) {
		fireEvent.pointerEnter(button, { pointerType });
		fireEvent.pointerDown(button, { pointerType });
		fireEvent.pointerCancel(button, { pointerType });
		fireEvent.pointerLeave(button, { pointerType });
		wait(1000);
		expect(screen.queryByRole("tooltip")).toBeNull();
	}
});

test("a pen that lands while another popover is open shows nothing until it taps", () => {
	render(
		<>
			<WithWords text="first">
				<span>one</span>
			</WithWords>
			<WithWords text="second">
				<span>two</span>
			</WithWords>
		</>,
	);

	tap(screen.getByText("one"), "pen");
	fireEvent.pointerEnter(screen.getByText("two"), {
		pointerType: "pen",
		buttons: 1,
	});

	expect(screen.queryByText("second")).toBeNull();
});

test("a pen shows a popover by a tap, which stays as the pen leaves", () => {
	const button = target();

	tap(button, "pen");
	wait(1000);

	expect(screen.getByRole("tooltip")).toBeDefined();
});

test("a pen's tap shows a popover while another is open", () => {
	render(
		<>
			<WithWords text="first">
				<span>one</span>
			</WithWords>
			<WithWords text="second">
				<span>two</span>
			</WithWords>
		</>,
	);

	tap(screen.getByText("one"), "pen");
	fireEvent.pointerDown(screen.getByText("two"), { pointerType: "pen" });
	tap(screen.getByText("two"), "pen");
	wait(1000);

	expect(screen.getByRole("tooltip").textContent).toBe("second");
});

test("a click with a mouse shows nothing", () => {
	const button = target();

	fireEvent.pointerDown(button, { pointerType: "mouse" });
	fireEvent.click(button);
	wait(1000);

	expect(screen.queryByRole("tooltip")).toBeNull();
});

test("a tap on the element again hides a popover that a tap showed", () => {
	const button = target();

	tap(button);
	tap(button);

	expect(screen.queryByRole("tooltip")).toBeNull();
});

test("a tap anywhere but the popover hides a popover that a tap showed", () => {
	const button = target();

	tap(button);
	fireEvent.pointerDown(screen.getByRole("tooltip"), { pointerType: "touch" });
	expect(screen.getByRole("tooltip")).toBeDefined();

	fireEvent.pointerDown(document.body, { pointerType: "touch" });
	expect(screen.queryByRole("tooltip")).toBeNull();
});

test("the child's own handlers still run", () => {
	const entered = vi.fn();
	render(
		<WithWords text="the words">
			<button type="button" onPointerEnter={entered}>
				the target
			</button>
		</WithWords>,
	);

	fireEvent.pointerEnter(screen.getByRole("button"));
	expect(entered).toHaveBeenCalledOnce();
});

/**
 * Gives an element a place on the window, as jsdom, which lays nothing out,
 * doesn't.
 */
function placeAt(
	element: Element,
	rect: { left: number; top: number; width: number; height: number },
) {
	element.getBoundingClientRect = () =>
		({
			...rect,
			right: rect.left + rect.width,
			bottom: rect.top + rect.height,
			x: rect.left,
			y: rect.top,
		}) as DOMRect;
}

test("a popover is above its element, centered on the pointer, and inside the window", () => {
	const button = target();
	vi.stubGlobal("innerWidth", 1000);

	// The popover is 100 wide and 30 high, wherever it is.
	vi.spyOn(HTMLDivElement.prototype, "getBoundingClientRect").mockReturnValue({
		width: 100,
		height: 30,
	} as DOMRect);

	placeAt(button, { left: 400, top: 200, width: 200, height: 20 });
	fireEvent.pointerEnter(button, { clientX: 450 });
	wait(400);
	let popover = screen.getByRole("tooltip");
	expect([popover.style.left, popover.style.top]).toEqual(["400px", "162px"]);

	fireEvent.pointerLeave(button);
	wait(300);
	placeAt(button, { left: 0, top: 200, width: 200, height: 20 });
	fireEvent.pointerEnter(button, { clientX: 10 });
	popover = screen.getByRole("tooltip");
	expect(popover.style.left).toBe("8px");

	fireEvent.pointerLeave(button);
	wait(300);
	placeAt(button, { left: 950, top: 200, width: 50, height: 20 });
	fireEvent.pointerEnter(button, { clientX: 990 });
	popover = screen.getByRole("tooltip");
	expect(popover.style.left).toBe("892px");

	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

test("a popover is below its element when there is no room above", () => {
	const button = target();

	vi.spyOn(HTMLDivElement.prototype, "getBoundingClientRect").mockReturnValue({
		width: 100,
		height: 30,
	} as DOMRect);

	placeAt(button, { left: 400, top: 10, width: 200, height: 20 });
	fireEvent.pointerEnter(button, { clientX: 500 });
	wait(400);

	expect(screen.getByRole("tooltip").style.top).toBe("38px");

	vi.restoreAllMocks();
});

test("a popover goes a moment after the pointer leaves its element, and not before", () => {
	render(
		<WithWords text="words">
			<span>the target</span>
		</WithWords>,
	);

	const target = screen.getByText("the target");
	fireEvent.pointerEnter(target);
	wait(400);
	fireEvent.pointerLeave(target);

	wait(100);
	expect(screen.queryByRole("tooltip")).not.toBeNull();
	wait(200);
	expect(screen.queryByRole("tooltip")).toBeNull();
});

test("the pointer can cross to a popover, which stays while it is on it", () => {
	const button = target();
	fireEvent.pointerEnter(button);
	wait(400);

	fireEvent.pointerLeave(button);
	wait(100);
	fireEvent.pointerEnter(screen.getByRole("tooltip"));
	wait(1000);
	expect(screen.getByRole("tooltip")).toBeDefined();

	fireEvent.pointerLeave(screen.getByRole("tooltip"));
	wait(300);
	expect(screen.queryByRole("tooltip")).toBeNull();
});

test("only one popover is open at a time", () => {
	render(
		<>
			<Hovercard content="first">
				<span>one</span>
			</Hovercard>
			<WithWords text="second">
				<span>two</span>
			</WithWords>
		</>,
	);

	fireEvent.pointerEnter(screen.getByText("one"));
	wait(400);
	fireEvent.pointerLeave(screen.getByText("one"));
	fireEvent.pointerEnter(screen.getByText("two"));

	expect(screen.queryByRole("group")).toBeNull();
	expect(screen.getByRole("tooltip").textContent).toBe("second");
});

test("a popover is inside the modal dialog that holds its element, or else in the body of the page", () => {
	render(
		<>
			<dialog open>
				<WithWords text="in the dialog">
					<span>inside</span>
				</WithWords>
			</dialog>
			<WithWords text="in the body">
				<span>outside</span>
			</WithWords>
		</>,
	);

	fireEvent.pointerEnter(screen.getByText("inside"));
	wait(400);
	expect(screen.getByRole("tooltip").parentElement).toBe(
		screen.getByRole("dialog"),
	);

	fireEvent.pointerEnter(screen.getByText("outside"));
	expect(screen.getByRole("tooltip").parentElement).toBe(document.body);
});

test("a press of Escape that closes a popover is used up, so that it closes nothing else", () => {
	const button = target();

	// fireEvent returns false when the event's default action was prevented.
	expect(fireEvent.keyDown(document, { key: "Escape" })).toBe(true);

	fireEvent.pointerEnter(button);
	wait(400);
	expect(fireEvent.keyDown(document, { key: "Escape" })).toBe(false);
	expect(screen.queryByRole("tooltip")).toBeNull();

	expect(fireEvent.keyDown(document, { key: "Escape" })).toBe(true);
});
