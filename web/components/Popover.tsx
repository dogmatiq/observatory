import {
	cloneElement,
	type FocusEvent,
	type MouseEvent,
	type PointerEvent,
	type ReactElement,
	type ReactNode,
	useEffect,
	useId,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "../lib/cn.ts";
import { homeOf, topLayerClasses, useTopLayer } from "../lib/topLayer.ts";

/**
 * How long a pointer rests on an element before its popover appears, in
 * milliseconds, so that a popover doesn't flash up as the pointer crosses the
 * page.
 */
const showDelay = 300;

/**
 * How soon after one popover has gone another appears without waiting, in
 * milliseconds, so that moving from one thing to the next, such as from one
 * card's alert flag to another's, shows each one's at once.
 */
const followDelay = 500;

/**
 * How long a popover stays after the pointer leaves its element, in milliseconds,
 * so that the pointer can cross to it.
 */
const leaveDelay = 200;

/** When a popover last went, in milliseconds since the epoch. */
let lastHidden = Number.NEGATIVE_INFINITY;

/** The function that closes the popover that is open now, if one is. */
let closeOpen: (() => void) | undefined;

/**
 * What a popover looks like, without its place, for a page that shows one where
 * it stands.
 */
export const popoverClasses =
	"rounded-control border border-line-subtle bg-surface-raised text-xs text-foreground";

/** The room that a popover leaves between itself and the edges of the window. */
const margin = 8;

/** The room that a popover leaves between itself and its element. */
const gap = 8;

/**
 * The props of an element that a popover can be attached to, which are the
 * ones that the popover adds its own handlers to.
 */
export interface Trigger {
	onPointerEnter?: (event: PointerEvent<Element>) => void;
	onPointerLeave?: (event: PointerEvent<Element>) => void;
	onPointerDown?: (event: PointerEvent<Element>) => void;
	onPointerCancel?: (event: PointerEvent<Element>) => void;
	onClick?: (event: MouseEvent<Element>) => void;
	onFocus?: (event: FocusEvent<Element>) => void;
	onBlur?: (event: FocusEvent<Element>) => void;
	"aria-describedby"?: string;
}

/** Where a popover points to: a position on the page, above and below it. */
interface Anchor {
	x: number;
	top: number;
	bottom: number;

	/** The element that the popover is attached to. */
	element: Element;

	/** The element that the popover is put inside. See [homeOf]. */
	home: Element;
}

/**
 * Popover shows `content` beside its one child element while the element is
 * pointed at or has the keyboard's focus. It is what [TruncatedText] and
 * [Hovercard] share, and a page uses one of those two.
 *
 * The popover appears above the element, or below it if there is no room above,
 * and stays inside the window. It is drawn above the rest of the page, and above
 * a modal `<dialog>` if the element is in one. Only one popover is open at a
 * time.
 *
 * It goes when the pointer or the focus leaves the element, when the element is
 * pressed with a mouse, when the page scrolls and when Escape is pressed. That
 * press of Escape closes only the popover, and not a modal `<dialog>` that the
 * element is in.
 *
 * A finger can't point, and a pen can't always, so a tap of either on the element
 * shows the popover, and a tap on the element again, or anywhere but the popover,
 * hides it. Nothing is shown as the finger or the pen lands, so a scroll that
 * starts on the element shows nothing. The element should be one that does
 * nothing else when it is pressed, so that a tap means only this.
 *
 * The pointer can cross to the popover, which stays open while the pointer is
 * on it, and goes a moment after the pointer leaves the element or the popover.
 * A press or a tap inside the popover may take the focus there, and the popover
 * stays until the focus leaves it. The keyboard alone doesn't take the focus
 * there.
 *
 * The child may be an SVG element.
 */
export function Popover({
	content,
	role,
	className,
	shows,
	children,
}: {
	content: ReactNode;

	/** What the popover is to assistive technology. */
	role: "tooltip" | "group";

	/** The classes of the popover besides its look, such as the room in it. */
	className: string;

	/**
	 * Says, at the moment that the element is pointed at or focused, whether the
	 * popover appears this time. It appears every time if this is not given.
	 */
	shows?: (element: Element) => boolean;

	children: ReactElement<Trigger>;
}) {
	const id = useId();
	const [anchor, setAnchor] = useState<Anchor>();
	const timer = useRef<number | undefined>(undefined);
	const shown = anchor !== undefined;

	// Whether a tap showed the popover, which then stays when the pen that made the
	// tap leaves the element.
	const byTap = useRef(false);

	// What the press on the element that is under way was made with, from when it
	// begins until it ends in a click or is given up, as it is for a scroll.
	const pressedWith = useRef<string | undefined>(undefined);

	// Whether the popover has been pressed or tapped since it opened.
	const pressed = useRef(false);

	// What closes this popover. It is the same function for as long as the popover
	// lives, so that it can be told from the one of another popover.
	const closer = useRef<() => void>(undefined);
	if (closer.current === undefined) {
		closer.current = () => {
			lastHidden = Date.now();
			if (closeOpen === closer.current) {
				closeOpen = undefined;
			}
			byTap.current = false;
			setAnchor(undefined);
		};
	}
	const dismiss = closer.current;

	useEffect(() => () => window.clearTimeout(timer.current), []);

	useEffect(() => {
		if (!shown) {
			return;
		}

		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				// The press is used up here, so it doesn't also close a modal dialog.
				event.preventDefault();
				dismiss();
			}
		};

		// A press or a tap anywhere but the element and the popover hides the popover.
		// The element's own handlers see one on the element.
		const onPointerDown = (event: globalThis.PointerEvent) => {
			const target = event.target as Node;
			if (
				anchor?.element.contains(target) ||
				document.getElementById(id)?.contains(target)
			) {
				return;
			}
			dismiss();
		};

		document.addEventListener("keydown", onKeyDown);
		document.addEventListener("pointerdown", onPointerDown);
		// A scroll in any element, which doesn't bubble, so it is caught on the way
		// down.
		window.addEventListener("scroll", dismiss, true);
		return () => {
			document.removeEventListener("keydown", onKeyDown);
			document.removeEventListener("pointerdown", onPointerDown);
			window.removeEventListener("scroll", dismiss, true);
		};
	}, [shown, anchor, dismiss, id]);

	const props = children.props;

	function open(next: Anchor) {
		if (closeOpen !== undefined && closeOpen !== dismiss) {
			closeOpen();
		}
		closeOpen = dismiss;
		pressed.current = false;
		setAnchor(next);
	}

	/**
	 * Opens the popover, at once or after a moment, if it isn't open already.
	 * Returns false if the popover doesn't appear for this element.
	 */
	function show(
		element: Element,
		x: number | undefined,
		wait: boolean,
	): boolean {
		window.clearTimeout(timer.current);
		if (shown) {
			// The pointer is back, from the popover, or while it was about to leave.
			return true;
		}
		if (shows !== undefined && !shows(element)) {
			return false;
		}

		const rect = element.getBoundingClientRect();
		const next: Anchor = {
			// The popover points at where the pointer is, within the element, which is
			// the middle of it for the keyboard.
			x:
				x === undefined
					? rect.left + rect.width / 2
					: Math.min(Math.max(x, rect.left), rect.right),
			top: rect.top,
			bottom: rect.bottom,
			element,
			home: homeOf(element),
		};

		// A popover appears at once if it is soon after another, or while another is
		// open, which is about to close.
		if (
			!wait ||
			closeOpen !== undefined ||
			Date.now() - lastHidden < followDelay
		) {
			open(next);
			return true;
		}
		timer.current = window.setTimeout(() => open(next), showDelay);
		return true;
	}

	/** Closes the popover, at once or, if it can be pointed at, after a moment. */
	function leave(now: boolean) {
		window.clearTimeout(timer.current);
		if (!shown) {
			return;
		}

		if (!now) {
			timer.current = window.setTimeout(dismiss, leaveDelay);
			return;
		}
		dismiss();
	}

	const trigger = cloneElement(children, {
		onPointerEnter: (event: PointerEvent<Element>) => {
			props.onPointerEnter?.(event);
			// A finger can't point, and a pointer that is already pressed as it comes
			// onto the element is landing on it or dragging across it, not pointing
			// at it.
			const pressedAlready = event.buttons > 0;
			if (event.pointerType !== "touch" && !pressedAlready) {
				show(event.currentTarget, event.clientX, true);
			}
		},
		onPointerLeave: (event: PointerEvent<Element>) => {
			props.onPointerLeave?.(event);
			// A finger or a pen leaves the element as it lifts, which doesn't hide a
			// popover that a tap showed.
			if (event.pointerType !== "touch" && !byTap.current) {
				leave(false);
			}
		},
		onPointerDown: (event: PointerEvent<Element>) => {
			props.onPointerDown?.(event);
			pressedWith.current = event.pointerType;
			if (!canTap(event.pointerType)) {
				leave(true);
				return;
			}
			// This may be the start of a scroll, so nothing happens until it makes a
			// tap, and a pen that was over the element doesn't open the popover while it
			// is down.
			window.clearTimeout(timer.current);
		},
		onPointerCancel: (event: PointerEvent<Element>) => {
			props.onPointerCancel?.(event);
			pressedWith.current = undefined;
		},
		onClick: (event: MouseEvent<Element>) => {
			props.onClick?.(event);
			const pointer = pressedWith.current;
			pressedWith.current = undefined;
			if (!canTap(pointer)) {
				return;
			}
			if (shown && byTap.current) {
				leave(true);
				return;
			}
			byTap.current = show(event.currentTarget, event.clientX, false);
		},
		onFocus: (event: FocusEvent<Element>) => {
			props.onFocus?.(event);
			if (hasFocusRing(event.currentTarget)) {
				show(event.currentTarget, undefined, false);
			}
		},
		onBlur: (event: FocusEvent<Element>) => {
			props.onBlur?.(event);
			// A press or a tap inside the popover can take the focus there, which
			// mustn't close the popover before the press lands.
			if (
				pressed.current &&
				document.getElementById(id)?.contains(event.relatedTarget)
			) {
				return;
			}
			leave(true);
		},
		"aria-describedby": shown ? id : props["aria-describedby"],
	});

	return (
		<>
			{trigger}
			{shown &&
				createPortal(
					<PopoverBox
						id={id}
						anchor={anchor}
						role={role}
						className={className}
						onPointerDown={() => {
							pressed.current = true;
						}}
						onBlur={(event) => {
							if (!event.currentTarget.contains(event.relatedTarget)) {
								leave(true);
							}
						}}
						onPointerEnter={() => window.clearTimeout(timer.current)}
						onPointerLeave={(event) => {
							if (event.pointerType !== "touch") {
								leave(false);
							}
						}}
					>
						{content}
					</PopoverBox>,
					anchor.home,
				)}
		</>
	);
}

/**
 * canTap returns whether a press made with a kind of pointer is a tap, which is
 * one made with a finger or a pen.
 */
export function canTap(pointerType: string | undefined): boolean {
	return pointerType === "touch" || pointerType === "pen";
}

/**
 * hasFocusRing returns whether an element has the focus in the way that shows a
 * ring around it, which is by the keyboard, and not by a click.
 */
function hasFocusRing(element: Element): boolean {
	try {
		return element.matches(":focus-visible");
	} catch {
		return true;
	}
}

/**
 * PopoverBox is the box of a popover. It is placed by the window, so that no
 * card that clips what is inside it can cut it off.
 */
function PopoverBox({
	id,
	anchor,
	role,
	className,
	onPointerDown,
	onBlur,
	onPointerEnter,
	onPointerLeave,
	children,
}: {
	id: string;
	anchor: Anchor;
	role: "tooltip" | "group";
	className: string;
	onPointerDown: () => void;
	onBlur: (event: FocusEvent<Element>) => void;
	onPointerEnter: () => void;
	onPointerLeave: (event: PointerEvent<Element>) => void;
	children: ReactNode;
}) {
	const ref = useRef<HTMLDivElement>(null);

	useTopLayer(ref);

	// The popover is placed after it has its size, and before it is first drawn.
	useLayoutEffect(() => {
		const box = ref.current;
		if (!box) {
			return;
		}

		const { width, height } = box.getBoundingClientRect();
		const left = Math.max(
			margin,
			Math.min(anchor.x - width / 2, window.innerWidth - width - margin),
		);
		const above = anchor.top - gap - height >= margin;

		box.style.left = `${left}px`;
		box.style.top = `${above ? anchor.top - gap - height : anchor.bottom + gap}px`;
	});

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: the popover's role is passed in, and its handlers only watch what happens to it
		<div
			ref={ref}
			id={id}
			role={role}
			// The popover can be given the focus by a press anywhere in it, which tells
			// it from a press elsewhere. Tab passes it by.
			tabIndex={-1}
			onPointerDown={onPointerDown}
			onBlur={onBlur}
			onPointerEnter={onPointerEnter}
			onPointerLeave={onPointerLeave}
			className={cn(
				popoverClasses,
				topLayerClasses,
				"top-0 left-0 w-max max-w-xs transition-opacity duration-150 starting:opacity-0 motion-reduce:transition-none",
				className,
			)}
		>
			{children}
		</div>
	);
}
