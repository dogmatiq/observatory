import { FloatingSurface } from "@dogmatiq/design-system/components/primitive";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "../lib/cn.ts";
import { shortId } from "../lib/format.ts";
import { homeOf, topLayerClasses, useTopLayer } from "../lib/topLayer.ts";
import { Icon } from "./Icon.tsx";

/** How long the copy button shows that it has copied, in milliseconds. */
const copiedTime = 1500;

/** The room between the copy button and the note that says what it copied. */
const gap = 6;

/**
 * Identifier shows the ID of a thing that has no name, which is a UUID, in the
 * place of a name and in the style of the text around it, as its first eight
 * characters, with a button that copies the whole ID. `what` says what it is,
 * such as "queue ID", so that the button can say what it copied: "Copied queue
 * ID".
 *
 * It is made to be inside a hovercard.
 */
export function Identifier({ id, what }: { id: string; what: string }) {
	return (
		<span className="inline-flex items-center gap-1.5 align-baseline">
			<span>{shortId(id)}</span>
			<CopyButton value={id} what={what} />
		</span>
	);
}

/**
 * CopyButton is a button that copies `value`, such as a key or an ID, and then
 * says what it copied, as "Copied site key", in a note above it that moves
 * nothing. `what` says what the value is.
 */
export function CopyButton({ value, what }: { value: string; what: string }) {
	// Where the button was when it last copied, while it says that it did.
	const [copied, setCopied] = useState<{ at: DOMRect; home: Element }>();
	const button = useRef<HTMLButtonElement>(null);
	const timer = useRef<number | undefined>(undefined);

	useEffect(() => () => window.clearTimeout(timer.current), []);

	async function copy() {
		try {
			await navigator.clipboard.writeText(value);
		} catch {
			// The page has no permission to write to the clipboard, so there is
			// nothing that it can say about it.
			return;
		}

		const from = button.current;
		if (!from) {
			return;
		}

		setCopied({ at: from.getBoundingClientRect(), home: homeOf(from) });
		window.clearTimeout(timer.current);
		timer.current = window.setTimeout(() => setCopied(undefined), copiedTime);
	}

	return (
		<>
			<button
				ref={button}
				type="button"
				className="-m-1 inline-flex rounded-lg p-1 text-foreground-subtlest transition-colors duration-150 hover:bg-surface-inset hover:text-foreground motion-reduce:transition-none"
				aria-label={copied ? `Copied ${what}` : `Copy ${what}`}
				onClick={copy}
			>
				<Icon name={copied ? "check" : "copy"} className="size-3" />
			</button>
			{copied &&
				createPortal(
					<CopiedNote at={copied.at}>Copied {what}</CopiedNote>,
					copied.home,
				)}
		</>
	);
}

/**
 * CopiedNote is the note that says what was copied, above the button that is
 * `at` the given place. It floats above everything, including the hovercard that
 * may hold the button, so that it moves nothing around it and nothing cuts it
 * off. A press goes through it to whatever is beneath.
 */
function CopiedNote({ at, children }: { at: DOMRect; children: ReactNode }) {
	const ref = useRef<HTMLDivElement>(null);
	useTopLayer(ref);

	return (
		// The design system's `FloatingLayer` isn't used to place the note, because
		// it needs CSS anchor positioning. Safari 18 doesn't have that, and draws
		// the note far from the button.
		<FloatingSurface
			ref={ref}
			role="status"
			className={cn(
				topLayerClasses,
				"pointer-events-none -translate-x-1/2 -translate-y-full px-2.5 py-1.5 text-xs whitespace-nowrap transition-opacity duration-150 starting:opacity-0 motion-reduce:transition-none",
			)}
			style={{ left: at.left + at.width / 2, top: at.top - gap }}
		>
			{children}
		</FloatingSurface>
	);
}
