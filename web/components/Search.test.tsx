import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { placesOf } from "../lib/places.ts";
import { stubBrowser } from "../test-support.ts";
import { Search } from "./Search.tsx";

beforeEach(stubBrowser);
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

const places = placesOf([
	{ application: { name: "reports", key: "r-key" } },
	{
		application: { name: "statements", key: "a1-key" },
		site: { name: "eu-west", key: "s1-key" },
	},
	{
		application: { name: "billing", key: "a2-key" },
		site: { name: "eu-west", key: "s1-key" },
	},
]);

const options = () => screen.queryAllByRole("option").map((o) => o.textContent);

function type(text: string) {
	fireEvent.change(screen.getByRole("combobox"), { target: { value: text } });
}

test("the / key opens it, anywhere that isn't a field", () => {
	render(
		<>
			<Search places={places} />
			<input aria-label="field" />
		</>,
	);

	fireEvent.keyDown(screen.getByRole("textbox", { name: "field" }), {
		key: "/",
	});
	expect(screen.queryByRole("dialog", { name: "Search" })).toBeNull();

	act(() => {
		fireEvent.keyDown(document.body, { key: "/" });
	});
	expect(screen.getByRole("dialog", { name: "Search" })).toBeDefined();
});

test("it finds a site or an application by its name, with all of the words typed", () => {
	render(<Search places={places} />);
	fireEvent.click(screen.getByRole("button", { name: /Search/ }));

	type("statements eu");

	expect(options()).toEqual(["statementsapplication at eu-west"]);
});

test("it finds a site or an application by its key", () => {
	render(<Search places={places} />);
	fireEvent.click(screen.getByRole("button", { name: /Search/ }));

	type("a2-key");
	expect(options()).toEqual(["billingapplication at eu-west"]);

	type("r-key");
	expect(options()).toEqual(["reportsapplication at no site"]);
});

test("the arrow keys choose a place, and Enter goes to it", () => {
	const assign = vi.fn();
	vi.stubGlobal("location", { ...window.location, assign });
	render(<Search places={places} />);
	fireEvent.click(screen.getByRole("button", { name: /Search/ }));

	type("eu-west");
	expect(options()).toEqual([
		"eu-westsite",
		"billingapplication at eu-west",
		"statementsapplication at eu-west",
	]);
	fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });
	fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });

	expect(assign).toHaveBeenCalledWith("/-/site/s1-key/app/a2-key");
});

test("Escape closes it, and the keyboard's focus goes back to where it was", () => {
	render(<Search places={places} />);
	const button = screen.getByRole("button", { name: /Search/ });
	button.focus();
	fireEvent.click(button);
	expect(document.activeElement).toBe(screen.getByRole("combobox"));

	fireEvent.keyDown(screen.getByRole("combobox"), { key: "Escape" });

	expect(screen.queryByRole("dialog", { name: "Search" })).toBeNull();
	expect(document.activeElement).toBe(button);
});

test("Tab doesn't leave the box for the page behind it", () => {
	render(<Search places={places} />);
	fireEvent.click(screen.getByRole("button", { name: /Search/ }));

	const tab = new KeyboardEvent("keydown", {
		key: "Tab",
		bubbles: true,
		cancelable: true,
	});
	screen.getByRole("combobox").dispatchEvent(tab);

	expect(tab.defaultPrevented).toBe(true);
});
