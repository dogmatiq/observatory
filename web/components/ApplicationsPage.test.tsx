import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { euWest, siteApplications, siteOf } from "../fixtures/site.ts";
import type { SiteData } from "../model.ts";
import { stubBrowser } from "../test-support.ts";
import { ApplicationsPage } from "./ApplicationsPage.tsx";

beforeEach(stubBrowser);
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

const [a, b, c] = siteApplications as [
	(typeof siteApplications)[number],
	(typeof siteApplications)[number],
	(typeof siteApplications)[number],
];
const usEast = { name: "us-east", key: "f1a2b3c4-0000-4000-8000-000000000001" };

function sitesOf(...sites: SiteData[]): Map<string, SiteData> {
	return new Map(sites.map((s) => [s.site?.key ?? "none", s]));
}

test("the applications at no site come first, with no heading, and then each site by its name, headed by a link to it", () => {
	render(
		<ApplicationsPage
			sites={sitesOf(
				siteOf([a], usEast),
				siteOf([b], undefined),
				siteOf([c], euWest),
			)}
		/>,
	);

	const main = screen.getByRole("main");
	const [unsited, first, second] = within(main).getAllByRole("region") as [
		HTMLElement,
		HTMLElement,
		HTMLElement,
	];
	const sections = [unsited, first, second];
	expect(sections.map((s) => s.getAttribute("aria-label"))).toEqual([
		"Applications",
		"eu-west",
		"us-east",
	]);
	expect(within(unsited).queryByRole("heading")).toBeNull();
	expect(
		within(first).getByRole("link", { name: "eu-west" }).getAttribute("href"),
	).toBe(`/-/site/${euWest.key}`);
	expect(
		within(first).getByRole("article", { name: c.application.name }),
	).toBeDefined();
});

test("it says so when no application has connected", () => {
	render(<ApplicationsPage sites={new Map()} />);

	expect(screen.getByText("No application has connected yet.")).toBeDefined();
});
