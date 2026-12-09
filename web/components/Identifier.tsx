import {
	FloatingLayer,
	FloatingSurface,
} from "@dogmatiq/design-system/components/primitive";
import { useEffect, useRef, useState } from "react";
import { shortId } from "../lib/format.ts";
import { Icon } from "./Icon.tsx";

/** How long the copy button shows that it has copied, in milliseconds. */
const copiedTime = 1500;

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
	// The button, while it says that it has copied.
	const [copied, setCopied] = useState<HTMLButtonElement>();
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

		setCopied(from);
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
			{copied && (
				<FloatingLayer anchor={copied}>
					<FloatingSurface
						role="status"
						className="px-2.5 py-1.5 text-xs whitespace-nowrap"
					>
						Copied {what}
					</FloatingSurface>
				</FloatingLayer>
			)}
		</>
	);
}
