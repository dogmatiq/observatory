import type { ReactElement, ReactNode } from "react";
import { Popover, type Trigger } from "./Popover.tsx";

/**
 * Hovercard gives its one child element a small card about one thing, which
 * appears beside it while it is pointed at or has the keyboard's focus, as
 * [Popover] says. The card may hold links and buttons, which a pointer, a finger
 * or a pen can press. The keyboard can't move into the card yet. The element
 * should be one that does nothing else when it is pressed.
 *
 * `content` lays itself out and sets its own width, of at most 20rem. For words
 * alone, use the design system's `Tooltip`.
 */
export function Hovercard({
	content,
	children,
}: {
	content: ReactNode;
	children: ReactElement<Trigger>;
}) {
	return (
		<Popover role="group" className="p-0" content={content}>
			{children}
		</Popover>
	);
}
