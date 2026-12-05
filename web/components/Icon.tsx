import {
	DogmaApplicationIcon,
	DogmaClusterIcon,
	DogmaClusterNodeIcon,
	DogmaConcurrencyPreferenceIcon,
	DogmaEngineIcon,
	DogmaEventStreamIcon,
	DogmaHandlerKindIcon,
	DogmaMessageIcon,
	DogmaMessageKindIcon,
	DogmaQueueIcon,
	DogmaSiteIcon,
	DogmaWorkloadIcon,
} from "@dogmatiq/design-system/components";
import {
	ChartLine,
	Check,
	ChevronRight,
	Copy,
	Globe,
	LoaderCircle,
	type LucideProps,
	Moon,
	TriangleAlert,
} from "lucide-react";
import type { ComponentType } from "react";

/**
 * The names of the icons.
 *
 * An icon stands for a kind of thing in the engine, such as an event or a
 * queue, and its name is the name of that thing, or for an action or a state,
 * such as copying or working.
 */
export type IconName =
	| "aggregate"
	| "alert"
	| "application"
	| "chart"
	| "check"
	| "chevron"
	| "cluster"
	| "command"
	| "copy"
	| "deadline"
	| "engine"
	| "event"
	| "event-stream"
	| "globe"
	| "integration"
	| "message"
	| "minimize-concurrency"
	| "moon"
	| "node"
	| "process"
	| "projection"
	| "queue"
	| "site"
	| "spinner"
	| "workload";

/**
 * The icons. The design system draws those of Dogma's concepts, so that every
 * Dogmatiq interface draws a concept the same way. The others are Lucide's, as
 * the design system's are.
 */
const icons: Record<IconName, ComponentType<LucideProps>> = {
	aggregate: (props) => <DogmaHandlerKindIcon kind="aggregate" {...props} />,
	alert: TriangleAlert,
	application: DogmaApplicationIcon,
	chart: ChartLine,
	check: Check,
	chevron: ChevronRight,
	cluster: DogmaClusterIcon,
	command: (props) => <DogmaMessageKindIcon kind="command" {...props} />,
	copy: Copy,
	deadline: (props) => <DogmaMessageKindIcon kind="deadline" {...props} />,
	engine: DogmaEngineIcon,
	event: (props) => <DogmaMessageKindIcon kind="event" {...props} />,
	"event-stream": DogmaEventStreamIcon,
	globe: Globe,
	integration: (props) => (
		<DogmaHandlerKindIcon kind="integration" {...props} />
	),
	message: DogmaMessageIcon,
	"minimize-concurrency": (props) => (
		<DogmaConcurrencyPreferenceIcon preference="minimize" {...props} />
	),
	moon: Moon,
	node: DogmaClusterNodeIcon,
	process: (props) => <DogmaHandlerKindIcon kind="process" {...props} />,
	projection: (props) => <DogmaHandlerKindIcon kind="projection" {...props} />,
	queue: DogmaQueueIcon,
	site: DogmaSiteIcon,
	spinner: LoaderCircle,
	workload: DogmaWorkloadIcon,
};

/**
 * Icon draws the icon for a kind of thing. It is decoration, so it is hidden
 * from assistive technology. Its size and color come from the `className`, and
 * it is drawn in the text color by default.
 */
export function Icon({ name, ...props }: { name: IconName } & LucideProps) {
	const Component = icons[name];
	return <Component {...props} />;
}
