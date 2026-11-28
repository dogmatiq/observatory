import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { HereContext } from "../lib/here.ts";
import { placesOf } from "../lib/places.ts";
import type { Route } from "../lib/route.ts";
import { stubBrowser } from "../test-support.ts";
import { Explorer, useExplorerOpen } from "./Explorer.tsx";

beforeEach(() => {
	stubBrowser();
	window.localStorage.clear();
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

const places = placesOf([
	{ application: { name: "reports", key: "r" } },
	{
		application: { name: "statements", key: "a1" },
		site: { name: "eu-west", key: "s1" },
	},
	{
		application: { name: "billing", key: "a2" },
		site: { name: "eu-west", key: "s1" },
	},
	{
		application: { name: "statements", key: "a1" },
		site: { name: "us-east", key: "s2" },
	},
]);

function explore(here: Route, onHide = () => {}) {
	return render(
		<HereContext.Provider value={here}>
			<Explorer places={places} onHide={onHide} />
		</HereContext.Provider>,
	);
}

const rows = () =>
	within(screen.getByRole("tree"))
		.getAllByRole("treeitem")
		.map((r) => r.textContent);

test("it lists every site, then the applications at no site, then each site", () => {
	explore({ page: "applications" });

	expect(rows()).toEqual(["All applications", "reports", "eu-west", "us-east"]);
});

test("the way to the page that is open is unfolded, and its row is marked as the page", () => {
	explore({ page: "application-at-site", siteKey: "s1", applicationKey: "a2" });

	expect(rows()).toEqual([
		"All applications",
		"reports",
		"eu-west",
		"billing",
		"statements",
		"us-east",
	]);
	const current = screen.getByRole("treeitem", { current: "page" });
	expect(current.textContent).toBe("billing");
	expect(current.getAttribute("href")).toBe("/-/site/s1/app/a2");
});

test("Tab reaches the tree once, at the row of the page that is open, or at its first row if none is", () => {
	explore({ page: "site", siteKey: "s2" });
	expect(
		screen
			.getAllByRole("treeitem")
			.filter((r) => r.tabIndex === 0)
			.map((r) => r.textContent),
	).toEqual(["us-east"]);
	cleanup();

	explore({ page: "cluster", id: "c" });
	expect(
		screen
			.getAllByRole("treeitem")
			.filter((r) => r.tabIndex === 0)
			.map((r) => r.textContent),
	).toEqual(["All applications"]);
	cleanup();

	// An application that the explorer doesn't list yet marks no row.
	explore({ page: "application-at-site", siteKey: "s9", applicationKey: "a9" });
	expect(
		screen
			.getAllByRole("treeitem")
			.filter((r) => r.tabIndex === 0)
			.map((r) => r.textContent),
	).toEqual(["All applications"]);
});

test("on the overview of the sites, Tab reaches the tree at its first row, which is that page", () => {
	explore({ page: "applications" });

	expect(
		screen
			.getAllByRole("treeitem")
			.filter((r) => r.tabIndex === 0)
			.map((r) => r.textContent),
	).toEqual(["All applications"]);
});

test("after a row is followed, the next page's explorer gives the keyboard's focus to that page's row", () => {
	window.sessionStorage.clear();
	explore({ page: "applications" });
	const row = screen.getByRole("treeitem", { name: "reports" });
	row.addEventListener("click", (e) => e.preventDefault());
	fireEvent.click(row);
	cleanup();

	explore({
		page: "application-at-site",
		siteKey: "00000000-0000-0000-0000-000000000000",
		applicationKey: "r",
	});

	expect(document.activeElement?.textContent).toBe("reports");
});

test("a page opened long after a row was followed leaves the keyboard's focus alone", () => {
	vi.useFakeTimers({ toFake: ["Date"] });
	window.sessionStorage.clear();
	explore({ page: "applications" });
	const row = screen.getByRole("treeitem", { name: "reports" });
	row.addEventListener("click", (e) => e.preventDefault());
	fireEvent.click(row);
	cleanup();

	vi.setSystemTime(Date.now() + 60_000);
	explore({
		page: "application-at-site",
		siteKey: "00000000-0000-0000-0000-000000000000",
		applicationKey: "r",
	});

	expect(document.activeElement).toBe(document.body);
	vi.useRealTimers();
});

test("a page that wasn't opened from the tree a moment ago leaves the keyboard's focus alone", () => {
	window.sessionStorage.clear();
	explore({ page: "application-at-site", siteKey: "s1", applicationKey: "a1" });

	expect(document.activeElement).toBe(document.body);
});

test("the arrow keys move between the rows, unfold a row, and move out to the row that holds it", () => {
	explore({ page: "applications" });
	const row = (name: string) => screen.getByRole("treeitem", { name });

	row("All applications").focus();
	fireEvent.keyDown(document.activeElement as Element, { key: "ArrowDown" });
	expect(document.activeElement?.textContent).toBe("reports");

	fireEvent.keyDown(document.activeElement as Element, { key: "ArrowDown" });
	fireEvent.keyDown(document.activeElement as Element, { key: "ArrowRight" });
	expect(row("eu-west").getAttribute("aria-expanded")).toBe("true");

	fireEvent.keyDown(document.activeElement as Element, { key: "ArrowRight" });
	expect(document.activeElement?.textContent).toBe("billing");

	fireEvent.keyDown(document.activeElement as Element, { key: "ArrowLeft" });
	expect(document.activeElement?.textContent).toBe("eu-west");

	fireEvent.keyDown(document.activeElement as Element, { key: "ArrowLeft" });
	expect(row("eu-west").getAttribute("aria-expanded")).toBe("false");

	fireEvent.keyDown(document.activeElement as Element, { key: "End" });
	expect(document.activeElement?.textContent).toBe("us-east");
});

test("its button hides it", () => {
	const onHide = vi.fn();
	explore({ page: "applications" }, onHide);

	fireEvent.click(screen.getByRole("button", { name: "Hide the explorer" }));

	expect(onHide).toHaveBeenCalledOnce();
});

function Toggled({ hasExplorer }: { hasExplorer: boolean }) {
	const [open] = useExplorerOpen(hasExplorer);
	return <p>{open ? "showing" : "hidden"}</p>;
}

test("the E key shows and hides it, but not while a field is typed in, nor on a page without it", () => {
	const { unmount } = render(
		<>
			<Toggled hasExplorer />
			<input aria-label="field" />
		</>,
	);
	expect(screen.getByText("showing")).toBeDefined();

	act(() => {
		fireEvent.keyDown(document.body, { key: "e" });
	});
	expect(screen.getByText("hidden")).toBeDefined();

	act(() => {
		fireEvent.keyDown(screen.getByRole("textbox", { name: "field" }), {
			key: "e",
		});
	});
	expect(screen.getByText("hidden")).toBeDefined();
	unmount();

	render(<Toggled hasExplorer={false} />);
	expect(screen.getByText("hidden")).toBeDefined();
	act(() => {
		fireEvent.keyDown(document.body, { key: "e" });
	});
	expect(screen.getByText("hidden")).toBeDefined();
});
