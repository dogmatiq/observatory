import { type RefObject, useLayoutEffect } from "react";

/**
 * The classes of an element that {@link useTopLayer} draws. They undo the place,
 * the margin and the clipping that the browser gives such an element, so that the
 * page places it. The z-index is for a browser that has no top layer.
 */
export const topLayerClasses = "fixed inset-auto z-50 m-0 overflow-visible";

/**
 * useTopLayer draws an element in the browser's "top layer", above everything
 * else on the page, from when the element appears. A modal `<dialog>` is in that
 * layer too, so an element that is to be seen over one is drawn there, and put
 * inside the dialog, as {@link homeOf} says. Of two elements there, the one that
 * appeared later is above.
 */
export function useTopLayer(ref: RefObject<HTMLElement | null>) {
	// The element is shown as one of the browser's own popovers. Where there are no
	// such popovers it is left as an ordinary element, because the "popover"
	// attribute without a way to show the element would only hide it.
	useLayoutEffect(() => {
		const element = ref.current;
		if (!element?.showPopover) {
			return;
		}
		element.popover = "manual";
		element.showPopover();
		return () => element.hidePopover();
	}, [ref]);
}

/**
 * homeOf returns the element to put something inside that floats beside
 * `element`: the `<dialog>` that holds it, or else the body of the page.
 * Everything outside an open modal dialog can't be pointed at or pressed.
 */
export function homeOf(element: Element): Element {
	return element.closest("dialog") ?? document.body;
}
