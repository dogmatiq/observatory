import { describe, expect, test } from "vitest";
import type { SkyApplication, SkySite } from "./sky.ts";
import { type Disturbance, type Observation, Register } from "./survey.ts";

/** app returns an application with one handler, with a signal or without. */
function app(key: string, signal: boolean): SkyApplication {
	return {
		name: key,
		key,
		signal,
		handlers: [
			{
				name: `${key}-handler`,
				kind: "aggregate",
				perMinute: 10,
				failing: 0,
			},
		],
	};
}

/** staging returns a site of six applications, of which those named are silent. */
function staging(...silent: string[]): SkySite[] {
	return [
		{
			site: { name: "staging", key: "staging" },
			applications: ["a", "b", "c", "d", "e", "f"].map((k) =>
				app(k, !silent.includes(k)),
			),
		},
	];
}

/** disturbances returns the disturbances among the observations. */
function disturbances(observations: Observation[]): Disturbance[] {
	return observations.filter((e): e is Disturbance => e.kind === "disturbance");
}

describe("Register", () => {
	test("a disturbance keeps its number while others come and go", () => {
		const register = new Register(1000);
		register.observe(staging("a"), 0);
		register.observe(staging("a", "b"), 1);
		const now = disturbances(register.observe(staging("b"), 2));
		expect(now.find((d) => d.app === "b")?.number).toBe(2);
	});

	test("the disturbances at a site become one of the whole site, with the lowest number", () => {
		const register = new Register(1000);
		register.observe(staging("a"), 0);
		register.observe(staging("a", "b"), 1);
		const now = disturbances(register.observe(staging("a", "b", "c"), 2));
		expect(now.map((d) => [d.app, d.number, d.silent, d.of])).toEqual([
			[undefined, 1, 3, 6],
		]);
	});

	test("a disturbance of the whole site stays whole while two applications are silent", () => {
		const register = new Register(1000);
		register.observe(staging("a", "b", "c"), 0);
		const now = disturbances(register.observe(staging("a", "b"), 1));
		expect(now.map((d) => [d.app, d.number])).toEqual([[undefined, 1]]);
	});

	test("a disturbance of the whole site with one application left becomes that application's, with its number", () => {
		const register = new Register(1000);
		register.observe(staging("a", "b", "c"), 0);
		const now = disturbances(register.observe(staging("c"), 1));
		expect(now.map((d) => [d.app, d.number])).toEqual([["c", 1]]);
	});

	test("the applications at no site are each a disturbance of their own, however many are silent, because they are not a site", () => {
		const register = new Register(1000);
		const unsited: SkySite[] = [
			{ applications: ["a", "b", "c"].map((k) => app(k, false)) },
		];

		const now = disturbances(register.observe(unsited, 0));

		expect(now.map((d) => [d.app, d.number])).toEqual([
			["a", 1],
			["b", 2],
			["c", 3],
		]);
	});

	test("a whole site's disturbance whose signal returned, and then goes from one application, is that application's, noted as gone again", () => {
		const register = new Register(1000);
		register.observe(staging("a", "b", "c"), 0);
		register.observe(staging(), 100);

		const now = disturbances(register.observe(staging("a"), 200));

		expect(now.map((d) => [d.app, d.number, d.over, d.recurred])).toEqual([
			["a", 1, false, true],
		]);
	});

	test("a disturbance whose signal returns is noted as over until it has lingered", () => {
		const register = new Register(1000);
		register.observe(staging("a"), 0);
		const soon = disturbances(register.observe(staging(), 500));
		expect(soon.map((d) => [d.app, d.over])).toEqual([["a", true]]);
		register.observe(staging(), 1500);
		expect(disturbances(register.observe(staging(), 1600))).toEqual([]);
	});

	test("a disturbance whose signal goes again while it lingers is the same one, and has recurred", () => {
		const register = new Register(1000);
		register.observe(staging("a"), 0);
		register.observe(staging(), 100);
		const now = disturbances(register.observe(staging("a"), 200));
		expect(now.map((d) => [d.number, d.over, d.recurred])).toEqual([
			[1, false, true],
		]);
	});

	test("a number is never given to another disturbance", () => {
		const register = new Register(10);
		register.observe(staging("a"), 0);
		register.observe(staging(), 1);
		register.observe(staging(), 100);
		const now = disturbances(register.observe(staging("b"), 200));
		expect(now.map((d) => d.number)).toEqual([2]);
	});
});
