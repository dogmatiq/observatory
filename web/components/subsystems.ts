import type { HandlerKind } from "../model.ts";

/**
 * A subsystem is a part of the engine that has a color: teal for the cluster,
 * blue for queues and the messages in them, purple for event streams and
 * events, and gray for what belongs to none of them.
 */
export type Subsystem = "cluster" | "queues" | "streams" | "neutral";

/**
 * The classes that make an element and everything in it use a subsystem's colors.
 * They set the two custom properties that its charts, icons and bars read.
 *
 * Each class is written out in full, because Tailwind finds a class by reading
 * the source for it.
 */
export const subsystemColors: Record<Subsystem, string> = {
	cluster:
		"[--subsystem:var(--dq-color-concept-cluster)] [--subsystem-soft:var(--dq-color-concept-cluster-tint)]",
	queues:
		"[--subsystem:var(--dq-color-concept-queue)] [--subsystem-soft:var(--dq-color-concept-queue-tint)]",
	streams:
		"[--subsystem:var(--dq-color-concept-stream)] [--subsystem-soft:var(--dq-color-concept-stream-tint)]",
	neutral:
		"[--subsystem:var(--dq-color-foreground-subtlest)] [--subsystem-soft:var(--dq-color-surface-inset)]",
};

/**
 * The class that gives the icon of a kind of handler its color, which is that
 * of the sticky note of the kind in event storming.
 *
 * Each class is written out in full, because Tailwind finds a class by reading
 * the source for it.
 */
export const kindColors: Record<HandlerKind, string> = {
	aggregate: "text-concept-aggregate",
	process: "text-concept-process",
	integration: "text-concept-integration",
	projection: "text-concept-projection",
};

/**
 * handlerSubsystem returns the subsystem whose colors the bars, charts and
 * numbers of a kind of handler's card use, which is that of the messages that
 * the kind produces. Aggregates and integrations record events, processes
 * produce commands and deadlines, and projections produce nothing.
 */
export function handlerSubsystem(kind: HandlerKind): Subsystem {
	switch (kind) {
		case "aggregate":
		case "integration":
			return "streams";
		case "process":
			return "queues";
		case "projection":
			return "neutral";
	}
}
