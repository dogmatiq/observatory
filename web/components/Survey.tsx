import { useMemo, useRef, useState } from "react";
import type { SkySite } from "../lib/sky.ts";
import { Register } from "../lib/survey.ts";
import { type SurveyQuote, surveyQuotes } from "../lib/survey-quotes.ts";
import { AnnotationText, describe, Eyepiece, totalOf } from "./Eyepiece.tsx";

/**
 * Survey is the survey that the Observatory keeps of everything that it sees.
 * Under its title is the view through its telescope, with annotations about
 * what is observed scribbled in the margins on either side.
 * In the bottom-right corner, beside it, is something that an astronomer said
 * or wrote, picked at random, with where it can be read. The page fills the
 * window without scrolling. Only the hand-lettered annotations speak as the
 * astronomer; the rest of the page is in its ordinary words.
 *
 * Where there is no room for the margins, the annotations are a list under the
 * view instead, with the quote after them, and the page scrolls.
 */
export function Survey({
	sites,
	linger,
}: {
	sites: SkySite[];

	/**
	 * How long, in milliseconds, a disturbance is still annotated after its signal
	 * returns, so that it keeps its number if the signal goes again.
	 */
	linger: number;
}) {
	const register = useRef<Register | undefined>(undefined);
	register.current ??= new Register(linger);
	const observations = useMemo(
		() => register.current?.observe(sites, Date.now()) ?? [],
		[sites],
	);
	const total = useMemo(() => totalOf(sites), [sites]);

	// Without margins, the list has every disturbance, and only the first three
	// observations of single handlers, as the margins have at most three at a
	// time.
	const listed = observations.slice(
		0,
		observations.filter((o) => o.kind === "disturbance").length + 3,
	);
	const [observed] = useState(() => new Date());
	const [quote] = useState<SurveyQuote | undefined>(() => {
		const others = surveyQuotes.filter((q) => q !== lastQuote);
		lastQuote = others[Math.floor(Math.random() * others.length)];
		return lastQuote;
	});

	return (
		<div className="@container">
			{/* The page's chrome, the title bar, the footer and the padding around the page, takes 174px of the window, and the rest is the survey's. */}
			<div className="@min-[40rem]:flex @min-[40rem]:h-[calc(100dvh-174px)] @min-[40rem]:flex-col">
				<header className="text-center">
					<h2 className="text-base font-semibold tracking-[0.3em] text-fg-soft uppercase max-narrow:text-sm">
						A survey of the known universe
					</h2>
					<p className="mt-1.5 text-2xs font-semibold tracking-[0.08em] text-muted uppercase">
						{observed.toLocaleDateString(undefined, {
							day: "numeric",
							month: "long",
							year: "numeric",
						})}
						,{" "}
						{observed.toLocaleTimeString(undefined, {
							hour: "2-digit",
							minute: "2-digit",
						})}
					</p>
				</header>

				<div className="mt-4 aspect-square w-full text-fg-soft @min-[40rem]:aspect-auto @min-[40rem]:min-h-[24rem] @min-[40rem]:flex-1">
					<Eyepiece
						sites={sites}
						observations={observations}
						corner={quote && <Quote quote={quote} align="left" />}
					/>
				</div>

				<ol className="mt-6 grid gap-3 text-[15px] leading-4 tracking-[-0.03em] text-fg-soft [font-family:var(--font-hand)] @min-[40rem]:hidden">
					{listed.map((o) => (
						<li key={o.id} className="-rotate-2">
							<AnnotationText parts={describe(o, total)} />
						</li>
					))}
				</ol>

				{quote && (
					<div className="mt-6 @min-[40rem]:hidden">
						<Quote quote={quote} align="left" />
					</div>
				)}
			</div>
		</div>
	);
}

/** The quote that the page showed last, so that the next differs. */
let lastQuote: SurveyQuote | undefined;

/**
 * Quote shows something that an astronomer said or wrote: the
 * words, and who said them and where, with a link to where they can be read.
 * Words in another language are shown only in their published translation,
 * with its translator, unlike the moon card's quotes, which show the original
 * too.
 */
function Quote({
	quote,
	align,
}: {
	quote: SurveyQuote;
	align: "left" | "right";
}) {
	return (
		// The figure is laid out as blocks, not flex, so that in the survey's
		// corner its lines can wrap around the eyepiece's curve.
		<figure
			className={`text-xs text-muted ${align === "right" ? "text-right" : "text-left"}`}
		>
			<blockquote className="whitespace-pre-line text-fg-soft italic">
				{quote.translation?.text ?? quote.text}
			</blockquote>
			<figcaption className="mt-1.5">
				{quote.by},{" "}
				<a
					href={quote.url}
					target="_blank"
					rel="noreferrer"
					className="text-fg-soft underline decoration-line-strong underline-offset-2 hover:text-fg"
				>
					{quote.work}
				</a>
				{quote.translation && `, translated by ${quote.translation.by}`}
			</figcaption>
		</figure>
	);
}
