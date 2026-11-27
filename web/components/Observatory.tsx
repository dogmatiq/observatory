import { useMemo, useState } from "react";
import type { SkySite } from "../fixtures/sky.ts";
import { nounFor } from "../lib/format.ts";
import { type Notable, notableOf } from "../lib/sky.ts";
import { describe, Eyepiece, type Turn } from "./Eyepiece.tsx";

/**
 * Observatory is the home page: the survey that the Observatory keeps of
 * everything that it sees. Under its title is the view through its telescope,
 * which turns, slowly, from the whole sky to where the most is wrong, with
 * notes about the objects of note scribbled in the margins on either side.
 * Under it, a line says where the telescope has turned. Everything is written
 * as a record kept on behalf of whoever reads it, not by anyone in particular.
 *
 * Where there is no room for the margins, the notes are a numbered list under
 * the view instead.
 */
export function Observatory({ sites }: { sites: SkySite[] }) {
	const catalogue = useMemo(() => notableOf(sites, 6), [sites]);
	const handlers = sites.reduce(
		(n, s) => n + s.applications.reduce((m, a) => m + a.handlers.length, 0),
		0,
	);
	const [observed] = useState(() => new Date());
	const [turned, setTurned] = useState<Turn>({ to: "sky" });

	return (
		<div className="@container">
			<header className="text-center">
				<h2 className="text-base font-semibold tracking-[0.3em] text-fg-soft uppercase max-narrow:text-sm">
					A survey of the known universe
				</h2>
				<p className="mt-1 text-sm text-muted">
					Observed{" "}
					{observed.toLocaleDateString(undefined, {
						day: "numeric",
						month: "long",
						year: "numeric",
					})}
					, at{" "}
					{observed.toLocaleTimeString(undefined, {
						hour: "2-digit",
						minute: "2-digit",
					})}
				</p>
			</header>

			<div className="mt-4 aspect-square w-full text-fg-soft @min-[40rem]:aspect-auto @min-[40rem]:h-[max(28rem,calc(100dvh-14rem))]">
				<Eyepiece sites={sites} catalogue={catalogue} onTurn={setTurned} />
			</div>

			<p className="mt-2 text-center text-sm text-muted">
				{where(turned, catalogue, handlers)}
			</p>

			<ol className="mt-6 grid gap-2 text-sm text-fg-soft @min-[40rem]:hidden">
				{catalogue.map((o) => (
					<li key={`${o.number}`}>{describe(o, catalogue)}</li>
				))}
			</ol>
		</div>
	);
}

/** where returns what the survey says of where the telescope has turned. */
function where(turn: Turn, catalogue: Notable[], handlers: number): string {
	switch (turn.to) {
		case "sky": {
			const wrong = catalogue.filter((o) => o.why !== "busiest").length;
			return wrong === 0
				? `The whole sky: ${handlers} ${nounFor(handlers, "star", "stars")}, all well.`
				: `The whole sky: ${handlers} ${nounFor(handlers, "star", "stars")}, and ${wrong} ${nounFor(wrong, "object", "objects")} of concern.`;
		}
		case "trouble":
			return turn.objects.length === 0
				? "Turned to where the most is wrong."
				: `Turned to where the most is wrong: ${list(turn.objects.map((o) => `No. ${o.number}`))}.`;
		case "object":
			return `Turned to No. ${turn.object.number}, ${turn.object.app}.`;
	}
}

/** list joins words as a sentence does: "a", "a and b", "a, b and c". */
function list(words: string[]): string {
	return words.length <= 1
		? (words[0] ?? "")
		: `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}
