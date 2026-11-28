import { expect, test } from "vitest";
import { placesOf } from "./places.ts";

test("the applications at no site are apart from the sites, and each is in the order of its name", () => {
	const places = placesOf([
		{
			application: { name: "statements", key: "a1" },
			site: { name: "us-east", key: "s2" },
		},
		{ application: { name: "reports", key: "a3" } },
		{
			application: { name: "billing", key: "a2" },
			site: { name: "eu-west", key: "s1" },
		},
		{
			application: { name: "statements", key: "a1" },
			site: { name: "eu-west", key: "s1" },
		},
		{ application: { name: "audit", key: "a4" } },
	]);

	expect(places.unsited.map((a) => a.name)).toEqual(["audit", "reports"]);
	expect(places.sites.map((s) => s.site.name)).toEqual(["eu-west", "us-east"]);
	expect(places.sites[0]?.applications.map((a) => a.name)).toEqual([
		"billing",
		"statements",
	]);
	expect(places.sites[0]?.applications[0]?.site?.key).toBe("s1");
});

test("two sites with the same name are in the order of their keys", () => {
	const places = placesOf([
		{ application: { name: "a", key: "a" }, site: { name: "prod", key: "s2" } },
		{ application: { name: "a", key: "a" }, site: { name: "prod", key: "s1" } },
	]);

	expect(places.sites.map((s) => s.site.key)).toEqual(["s1", "s2"]);
});
