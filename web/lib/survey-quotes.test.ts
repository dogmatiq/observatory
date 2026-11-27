import { expect, test } from "vitest";
import { surveyQuotes } from "./survey-quotes.ts";

const bundledLetters =
	/^[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}]$/u;

test("every quote is in a script that the bundled typefaces have letters for", () => {
	for (const q of surveyQuotes) {
		const unbundled = [...q.text].filter(
			(c) => /\p{L}/u.test(c) && !bundledLetters.test(c),
		);
		expect(unbundled, q.text).toEqual([]);
	}
});

test("every quote says who said it, and where, with a link to the text, and has a published translation if it is not in English", () => {
	const seen = new Set<string>();

	for (const q of surveyQuotes) {
		expect(q.text).not.toBe("");
		expect(q.by).not.toBe("");
		expect(q.work).not.toBe("");
		expect(q.url).toMatch(/^https:\/\//);
		expect(seen.has(q.text), q.text).toBe(false);
		seen.add(q.text);

		if (q.language === "English") {
			expect(q.translation).toBeUndefined();
		} else {
			expect(q.translation?.text, q.text).toBeTruthy();
			// A translation is a published one, with its translator and year.
			expect(q.translation?.by, q.text).toMatch(/, \d{4}$/);
			expect(q.translation?.by, q.text).not.toMatch(/claude|literal/i);
		}
	}
});

test("every quote is short enough to fit in its corner: at most 260 characters of the words shown", () => {
	for (const q of surveyQuotes) {
		const shown = q.translation?.text ?? q.text;
		expect(shown.length, shown).toBeLessThanOrEqual(260);
	}
});
