import type { ReactElement, ReactNode } from "react";
import { cn } from "../lib/cn.ts";
import { Popover, type Trigger } from "./Popover.tsx";

/** The room around the words of a tooltip. */
const room = "px-2.5 py-1.5";

/**
 * Tooltip gives its one child element a few words that explain it, which appear
 * beside it while it is pointed at or has the keyboard's focus, as [Popover]
 * says. Each string of `text` is on a line of its own. Assistive technology reads
 * the words as the element's description.
 *
 * A tooltip holds words alone, with nothing to press. A [Hovercard] is for a
 * card with links or buttons.
 *
 * The element should be one that does nothing else when it is pressed, such as an
 * icon or a name that isn't a link. The keyboard opens the tooltip only on an
 * element that the keyboard can focus.
 */
export function Tooltip({
	text,
	children,
}: {
	text: string | readonly string[];
	children: ReactElement<Trigger>;
}) {
	return (
		<Popover
			role="tooltip"
			className={room}
			content={
				typeof text === "string" ? (
					text
				) : (
					<span className="flex flex-col gap-1.5">
						{text.map((line) => (
							<span key={line}>{line}</span>
						))}
					</span>
				)
			}
		>
			{children}
		</Popover>
	);
}

/**
 * TruncatedText shows text on one line, cuts it short when it doesn't fit its
 * place, and then has a [Tooltip] of the whole of it. Text is cut short with
 * this, so that it has the tooltip without being given one. Links and the names
 * in hovercards don't use it yet.
 *
 * `children` draws the text if it is more than plain, such as a name with its
 * punctuation in a quieter color. The tooltip says `text`.
 */
export function TruncatedText({
	text,
	id,
	className,
	children,
}: {
	text: string;
	id?: string;
	className?: string;
	children?: ReactNode;
}) {
	return (
		<Popover role="tooltip" className={room} content={text} shows={isCutShort}>
			<span id={id} className={cn("block min-w-0 truncate", className)}>
				{children ?? text}
			</span>
		</Popover>
	);
}

/** isCutShort returns whether an element's text is wider than the element. */
function isCutShort(element: Element): boolean {
	return element.scrollWidth > element.clientWidth;
}
