/**
 * isTyping returns true if the target of a key is a field that is typed in, so
 * that a key that the page has a shortcut for is left to the field.
 */
export function isTyping(target: EventTarget | null): boolean {
	return (
		target instanceof HTMLInputElement ||
		target instanceof HTMLTextAreaElement ||
		(target instanceof HTMLElement && target.isContentEditable)
	);
}
