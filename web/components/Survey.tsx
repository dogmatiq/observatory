import { Fragment, useMemo, useRef, useState } from "react";
import { applicationsPath } from "../lib/route.ts";
import type { SkySite } from "../lib/sky.ts";
import { Register } from "../lib/survey.ts";
import { type SurveyQuote, surveyQuotes } from "../lib/survey-quotes.ts";
import { Eyepiece } from "./Eyepiece.tsx";

/**
 * Survey is the survey that the Observatory keeps of everything that it sees.
 * Under its title is the view through its telescope, with annotations about
 * what is observed scribbled in the margins on either side.
 * In the bottom-right corner, beside it, is something that an astronomer said
 * or wrote, with where it can be read. The quote is picked at random each time
 * the page opens, and differs from the one that the page showed last. Where
 * the corner has no room for it, the quote is under the eyepiece, centered. The
 * page fills the window without scrolling. Only the hand-lettered annotations
 * speak as the astronomer; the rest of the page is in its ordinary words.
 *
 * The page doesn't show any counts of what it sees, because a line of counts
 * reads as a log, and it has no epigraph, because an epigraph reads as a
 * preface. Real words from astronomers suit the page better than lines written
 * for it.
 *
 * Where there is no room for the margins, nothing is annotated but the star
 * that is pointed at, or tapped, and the page doesn't list the observations
 * anywhere else.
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
	const [observed] = useState(() => new Date());
	const [cornerFits, setCornerFits] = useState(true);
	const [quote] = useState<SurveyQuote | undefined>(() => {
		const others = surveyQuotes.filter((q) => q !== lastQuote);
		lastQuote = others[Math.floor(Math.random() * others.length)];
		return lastQuote;
	});

	return (
		<div className="@container">
			{/* The page's chrome, the title bar and the padding around the page, takes 125px of the window, and the rest is the survey's. */}
			<div className="@min-[40rem]:flex @min-[40rem]:h-[calc(100dvh-125px)] @min-[40rem]:flex-col">
				<header className="text-center">
					{/* The title is on two lines: a smaller "A survey of" over "the known universe". */}
					<h2 className="font-semibold tracking-[0.3em] text-foreground-subtle uppercase">
						<span className="block text-2xs">A survey of</span>{" "}
						<span className="mt-1 block text-base max-narrow:text-sm">
							the known universe
						</span>
					</h2>
					{/* Beneath the title, as on the title page of an old pamphlet, a line says at length what it holds. */}
					<p className="mx-auto mt-1.5 max-w-md text-xs text-foreground-subtlest italic [text-wrap:balance]">
						Being an Account of the Sites, Applications &amp; Handlers within
						Sight of the Observatory, with Remarks upon their Industry
					</p>
					<p className="mx-auto mt-2 w-fit border-t border-line-subtlest pt-1.5 text-2xs font-semibold tracking-[0.08em] text-foreground-subtlest uppercase">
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

				<div className="mt-4 aspect-square w-full text-foreground-subtle @min-[40rem]:mt-6 @min-[40rem]:aspect-auto @min-[40rem]:min-h-[16rem] @min-[40rem]:flex-1">
					<Eyepiece
						sites={sites}
						observations={observations}
						corner={quote && <Quote quote={quote} />}
						onCornerFits={setCornerFits}
						inside={
							// The way from the survey into the pages to move about in.
							<a
								href={applicationsPath()}
								className="inline-flex items-center gap-1.5 rounded-control bg-accent px-4 py-2 text-sm font-semibold text-surface no-underline shadow-lg hover:bg-[color-mix(in_srgb,var(--dq-color-accent)_85%,var(--dq-color-foreground))] hover:no-underline"
							>
								Explore
								<span aria-hidden="true">→</span>
							</a>
						}
					/>
				</div>

				{/* Where there is no room in the corner, the quote is under the eyepiece, centred. */}
				{quote && !cornerFits && (
					<div className="mx-auto mt-4 max-w-md text-center">
						<Quote quote={quote} centred />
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
 * It is in the page's ordinary type, not the annotations' hand.
 * Words in another language are shown only in their published translation,
 * with its translator, unlike the moon card's quotes, which show the original
 * too.
 */
function Quote({
	quote,
	centred = false,
}: {
	quote: SurveyQuote;

	/** True to centre the quote and its attribution, as under the eyepiece. */
	centred?: boolean;
}) {
	return (
		// The figure is laid out as blocks, not flex, so that in the survey's
		// corner its lines can wrap around the eyepiece's curve.
		<figure className="text-xs text-foreground-subtlest">
			{/* The quote's last line is never one word on its own: the space before each paragraph's last word doesn't break, and the browser evens out the lines before it. */}
			<blockquote className="whitespace-pre-line text-foreground-subtle italic [text-wrap:pretty]">
				{withoutWidows(quote.translation?.text ?? quote.text)}
			</blockquote>
			{/* The attribution is right-aligned in the corner, and centered under the eyepiece. It breaks only between its parts, such as before "translated by", and never inside a name or a short part such as "1874". */}
			<figcaption
				className={`mt-1.5 [text-wrap:balance] ${centred ? "text-center" : "text-right"}`}
			>
				<span className="whitespace-nowrap">{quote.by},</span>{" "}
				<a
					href={quote.url}
					target="_blank"
					rel="noreferrer"
					className="text-foreground-subtle underline decoration-line-subtle underline-offset-2 hover:text-foreground"
				>
					<Parts text={quote.work} />
				</a>
				{quote.translation && (
					<>
						,{" "}
						<span className="whitespace-nowrap">
							translated by {quote.translation.by}
						</span>
					</>
				)}
			</figcaption>
		</figure>
	);
}

/**
 * Parts shows the parts of a work's title and where in it, which are separated
 * by commas, as "Personal Recollections, 1874, page 47". A part short enough
 * to fit on a line is kept whole, so that the line breaks between parts and
 * not in the middle of one.
 */
function Parts({ text }: { text: string }) {
	const parts = text.split(", ");
	return parts.map((part, i) => (
		// biome-ignore lint/suspicious/noArrayIndexKey: the parts are in a fixed order
		<Fragment key={i}>
			<span className={part.length <= 32 ? "whitespace-nowrap" : undefined}>
				{part}
				{i < parts.length - 1 && ","}
			</span>
			{i < parts.length - 1 && " "}
		</Fragment>
	));
}

/**
 * withoutWidows returns text with the space before the last word of each
 * paragraph made one that the line doesn't break at, so that no paragraph
 * ends with one word on a line of its own, however its lines wrap.
 */
function withoutWidows(text: string): string {
	return text.replace(/ (\S+)(?=\n|$)/g, "\u00a0$1");
}
