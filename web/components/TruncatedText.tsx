import type { ReactNode } from "react";
import { cn } from "../lib/cn.ts";
import { Popover } from "./Popover.tsx";

/** The room around the words of a tooltip. */
const room = "px-2.5 py-1.5";

/**
 * TruncatedText shows text on one line, cuts it short when it doesn't fit its
 * place, and then has a tooltip of the whole of it. Text is cut short with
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
