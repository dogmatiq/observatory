import type { ReactElement } from "react";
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
 * OverflowTooltip is the [Tooltip] of text that is cut short to fit its place,
 * such as a long name. It shows the whole text, and appears only while the text
 * is cut short. Its child is the element that cuts the text short.
 */
export function OverflowTooltip({
	text,
	children,
}: {
	text: string;
	children: ReactElement<Trigger>;
}) {
	return (
		<Popover role="tooltip" className={room} content={text} shows={isCutShort}>
			{children}
		</Popover>
	);
}

/** isCutShort returns whether an element's text is wider than the element. */
function isCutShort(element: Element): boolean {
	return element.scrollWidth > element.clientWidth;
}
