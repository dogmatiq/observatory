import {
	type MouseEvent,
	type PointerEvent,
	type RefObject,
	useEffect,
	useRef,
	useState,
} from "react";
import { cn } from "../lib/cn.ts";
import { useDistrusted } from "../lib/distrust.tsx";
import { useGiveReadout } from "../lib/readout.tsx";
import {
	type BarSegment,
	layoutSegments,
	type NodeSegment,
} from "../lib/segments.ts";
import { type Subsystem, subsystemColors } from "./subsystems.ts";

/**
 * How opaque each segment is, by its position, so that the segments of a bar
 * are told apart by shade. The first is the darkest.
 */
const shades = [
	"",
	"opacity-80",
	"opacity-[0.64]",
	"opacity-50",
	"opacity-[0.38]",
	"opacity-[0.28]",
];

/**
 * How long a segment takes to shrink away, in milliseconds, which is the time
 * that its width takes to change.
 */
const leaving = 500;

/**
 * useExtent returns how many segments a bar draws, which is the number that it
 * has, and, for the time that a segment takes to shrink away after the bar has
 * fewer, the number that it had.
 */
function useExtent(count: number): number {
	const [extent, setExtent] = useState(count);

	useEffect(() => {
		if (count > extent) {
			setExtent(count);
			return;
		}

		if (count < extent) {
			const timer = window.setTimeout(() => setExtent(count), leaving + 100);
			return () => window.clearTimeout(timer);
		}
	}, [count, extent]);

	return Math.max(count, extent);
}

/**
 * useKept returns how many segments a bar draws, as [useExtent] does, and the
 * segment that each of them has, or had last, so that a segment that is shrinking
 * away keeps its look until it is gone and doesn't flash in another's.
 */
function useKept<T>(segments: readonly T[]): { extent: number; kept: T[] } {
	const extent = useExtent(segments.length);
	const last = useRef<T[]>([]);

	const kept = Array.from({ length: extent }, (_, i) =>
		i < segments.length ? (segments[i] as T) : (last.current[i] as T),
	);

	last.current = kept;
	return { extent, kept };
}

/**
 * tapTarget makes a segment, which is only as tall as the bar, a finger's height
 * to tap on a screen that is touched, by an area that reaches above and below it.
 * The segment must be positioned.
 */
const tapTarget =
	"pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-2 pointer-coarse:after:content-['']";

/**
 * usePointed returns the position of the segment that is pointed at, if any, and
 * the handlers to give the element of each segment, and gives the card's readout
 * what that segment says, from `segments`, in the color of the bar's `subsystem`.
 *
 * A mouse points at a segment while it is over it. On a screen that is touched,
 * a tap on a segment points at it, a tap on it again ends that, and so does a tap
 * anywhere but the bar, whose element `bar` is. A tap on a segment of a bar inside
 * a card that is a link doesn't follow the link. A segment doesn't lead anywhere,
 * so a tap on it is free to do what pointing does.
 */
function usePointed(
	segments: readonly (BarSegment | NodeSegment | undefined)[],
	subsystem: Subsystem,
	bar: RefObject<HTMLElement | null>,
) {
	const [pointed, setPointed] = useState<number>();
	const tapped = useRef(false);

	const readout =
		pointed === undefined ? undefined : segments[pointed]?.readout;
	useGiveReadout(readout && { ...readout, subsystem });

	// A tap anywhere but the bar ends what a tap on it began.
	useEffect(() => {
		if (pointed === undefined) {
			return;
		}

		const onPointerDown = (event: globalThis.PointerEvent) => {
			if (
				event.pointerType === "touch" &&
				!bar.current?.contains(event.target as Node)
			) {
				setPointed(undefined);
			}
		};
		document.addEventListener("pointerdown", onPointerDown);
		return () => document.removeEventListener("pointerdown", onPointerDown);
	}, [pointed, bar]);

	return {
		pointed,
		handlers: (i: number) => ({
			onPointerEnter: (event: PointerEvent) => {
				if (event.pointerType !== "touch") {
					setPointed(i);
				}
			},
			onPointerLeave: (event: PointerEvent) => {
				// A finger leaves the segment as it lifts, which doesn't end what the
				// tap began.
				if (event.pointerType !== "touch") {
					setPointed((p) => (p === i ? undefined : p));
				}
			},
			onPointerDown: (event: PointerEvent) => {
				tapped.current = event.pointerType === "touch";
				if (tapped.current) {
					setPointed((p) => (p === i ? undefined : i));
				}
			},
			onClick: (event: MouseEvent) => {
				if (tapped.current) {
					event.preventDefault();
				}
			},
		}),
	};
}

/**
 * StackedBar draws a bar like a disk usage bar, whose segments are proportional
 * to their values and are in the given order, with a gap between them.
 *
 * Pointing at a segment gives the card's readout the segment's `readout`, as
 * [usePointed] says, and the segment rises out of the bar by a pixel above and
 * below, at full opacity. The amount and the share in the readout are in the
 * bar's color. The readouts that lib/segments.ts makes name what the segment is
 * of, over its amount and its share of the bar, as "queue 113cbdc3" over "12
 * messages, 63%". A thing that has a name is named before its kind, as "payments
 * application", and a thing that has only an ID by its kind and then the first
 * part of its ID, as "queue 113cbdc3". A bar that has no shares, such as a
 * handler's bar of the streams or the queues that its instances are bound to,
 * and the segment that merges the things that the bar has no room for, give the
 * amount only, as "3 other queues" over "4 messages".
 *
 * Pointing at a segment doesn't open anything, and a bar doesn't offer an ID to
 * copy. The readout is the one place for what is pointed at on every card, and it
 * doesn't cover anything on the card. Keys and IDs are copied from the trail in
 * the title bar.
 *
 * The bar as a whole is described to assistive technology by the titles of all
 * its segments, which give the amounts in words, but not the shares. The readout
 * is hidden from assistive technology, as [ReadoutLines] says.
 *
 * A bar with no segments is an empty track, which keeps its place so that the
 * page does not move when it fills. A bar is empty in a cluster whose numbers are
 * not current.
 *
 * A rising segment reaches outside the bar, so whatever holds the bar must not
 * clip it.
 */
export function StackedBar({
	segments: given,
	subsystem,
}: {
	segments: BarSegment[];
	subsystem: Subsystem;
}) {
	// What a bar spreads is not current if the numbers around it are not, so it is
	// an empty track, as the segments shrink away. See [Distrusted].
	const segments = useDistrusted() ? [] : given;
	const rects = layoutSegments(segments);
	const described = segments.length > 0;
	const { extent, kept } = useKept(segments);
	const bar = useRef<HTMLDivElement>(null);
	const { pointed, handlers } = usePointed(segments, subsystem, bar);

	// A segment that has no width, or has gone, is drawn with none, where it
	// would begin, so that it can shrink away and grow back.
	let cursor = 0;
	const drawn = Array.from({ length: extent }, (_, i) => {
		const rect = rects[i];
		if (rect === undefined) {
			return { x: cursor, width: 0 };
		}

		cursor = rect.x + rect.width;
		return rect;
	});

	return (
		<div
			ref={bar}
			className={cn(
				"relative block h-2 w-full rounded bg-surface-inset",
				subsystemColors[subsystem],
			)}
			{...(described
				? { role: "img", "aria-label": segments.map((s) => s.title).join("; ") }
				: { "aria-hidden": true })}
		>
			{drawn.map((rect, i) => {
				const s = segments[i];
				const look = kept[i];

				return (
					<div
						// A segment has no identity but its position.
						// biome-ignore lint/suspicious/noArrayIndexKey: see above
						key={i}
						className={cn(
							"absolute transition-[left,width,top,bottom,opacity] duration-500 ease-out motion-safe:animate-[bar-in_0.5s_ease-out] motion-reduce:transition-none",
							tapTarget,
							look?.isOther ? "bg-foreground-obscured" : "bg-(--subsystem)",
							// The segments at the two ends of the bar have its rounded
							// ends, which stay as round as the segment is high when it
							// rises.
							rect.x < 0.001 && "rounded-l-full",
							rect.x + rect.width > 99.999 && "rounded-r-full",
							// A segment rises out of the bar, and then has no shade.
							pointed === i
								? "-top-px -bottom-px opacity-100 duration-200"
								: cn("top-0 bottom-0", !look?.isOther && shades[i]),
						)}
						style={{
							left: `${rect.x.toFixed(3)}%`,
							width: `${rect.width.toFixed(3)}%`,
						}}
						{...(s ? handlers(i) : {})}
					/>
				);
			})}
		</div>
	);
}

/**
 * NodeBar draws a bar with one segment for each live node, whose width is the
 * node's share of the workloads, with a gap between the segments.
 *
 * A node that owns no workloads has a small square segment instead. The
 * segments shrink in proportion to make room for the gaps and the squares.
 *
 * Pointing at a segment gives the card's readout what the segment is of, as
 * [usePointed] says, and the segment rises out of the bar by a pixel above and
 * below, at full opacity, so whatever holds the bar must not clip it. It opens
 * nothing, as a segment of a [StackedBar] doesn't. The readouts that
 * lib/segments.ts makes name the node, over its amount and its share, as "node
 * 113cbdc3" over "4 workloads, 25%". A node whose workloads are unknown, while
 * other nodes report theirs, is "node 113cbdc3" over "workloads unknown".
 *
 * Each segment is described to assistive technology by its title, which gives
 * the amount in words, but not the share. The readout is hidden from assistive
 * technology, as [ReadoutLines] says.
 */
export function NodeBar({ segments }: { segments: NodeSegment[] }) {
	// A segment that has gone shrinks away before it is removed.
	const { extent, kept } = useKept(segments);
	const bar = useRef<HTMLDivElement>(null);
	const { pointed, handlers } = usePointed(segments, "cluster", bar);

	return (
		<div ref={bar} className="flex h-2 gap-0.5 rounded bg-surface-inset">
			{Array.from({ length: extent }, (_, i) => {
				const s = segments[i];

				return (
					<div
						// A segment has no identity but its position.
						// biome-ignore lint/suspicious/noArrayIndexKey: see above
						key={i}
						className={cn(
							"relative min-w-0",
							tapTarget,
							s?.faint ? "bg-foreground-obscured" : "bg-concept-cluster",
							s === undefined || s.percent !== undefined
								? "flex-initial"
								: "flex-none",
							// The segments at the two ends of the bar have its rounded
							// ends, which stay as round as the segment is high when it
							// rises.
							i === 0 && "rounded-l-full",
							i === segments.length - 1 && "rounded-r-full",
							// A segment grows and shrinks as its share changes, and a new one
							// grows from nothing.
							"transition-[width,margin,opacity] duration-500 ease-out motion-safe:animate-[bar-in_0.5s_ease-out]",
							s === undefined && "-ml-0.5",
							// A segment rises out of the bar, by the room that a negative
							// margin gives a segment that stretches to the bar's height.
							pointed === i && "-my-px duration-200",
						)}
						style={{
							width:
								s === undefined
									? 0
									: s.percent === undefined
										? 8
										: `${s.percent.toFixed(3)}%`,
							opacity: pointed === i ? 1 : kept[i]?.opacity,
						}}
						{...(s
							? { role: "img", "aria-label": s.title, ...handlers(i) }
							: { "aria-hidden": true })}
					/>
				);
			})}
		</div>
	);
}
