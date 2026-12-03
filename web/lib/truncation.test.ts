import { expect, test } from "vitest";

/** The source of every component, by its path from this directory. */
const sources = import.meta.glob<string>("../**/*.tsx", {
	query: "?raw",
	import: "default",
	eager: true,
});

/**
 * A class that cuts text short. A selector of one, such as "span.truncate", is
 * not a use of it.
 */
const cutting = /(?<![.\w-])(truncate|text-ellipsis|line-clamp-\d+)(?![\w-])/;

/**
 * The files that still cut text short by hand, on a link or in a hovercard,
 * where it isn't decided yet how the whole text is shown.
 */
const undecided = [
	"../components/Explorer.tsx",
	"../components/InfoCard.tsx",
	"../components/PageTrail.tsx",
	"../components/SiteView.tsx",
];

test("no component cuts text short by hand, but those where it isn't decided how the whole text is shown", () => {
	const byHand = Object.entries(sources)
		.filter(
			([path, source]) =>
				!path.endsWith(".test.tsx") &&
				!path.endsWith("/TruncatedText.tsx") &&
				cutting.test(source),
		)
		.map(([path]) => path)
		.sort();

	expect(byHand).toEqual(undecided);
});
