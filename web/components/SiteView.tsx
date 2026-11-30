import { useId, useMemo } from "react";
import { cn } from "../lib/cn.ts";
import { Covered, Distrusted } from "../lib/distrust.tsx";
import { formatCompact, inUnit, nounFor, shortPer } from "../lib/format.ts";
import { levelOf } from "../lib/levels.ts";
import { useElapsed } from "../lib/live.tsx";
import { applicationAtSitePath } from "../lib/route.ts";
import { applicationSegments } from "../lib/segments.ts";
import type { SiteApplication, SiteData } from "../model.ts";
import { AlertFlag } from "./AlertFlag.tsx";
import { ChartRoom } from "./ChartRoom.tsx";
import { ErrorBoundary } from "./ErrorBoundary.tsx";
import { Explained } from "./Explainer.tsx";
import {
	cardExplainers,
	compactExplainer,
	siteExplainers,
} from "./explainers.tsx";
import { Figure } from "./Figure.tsx";
import { HeartbeatChart } from "./HeartbeatChart.tsx";
import { Icon } from "./Icon.tsx";
import {
	Alarm,
	accentClasses,
	cardClasses,
	Failing,
	MetricTile,
	NoSignal,
	Noun,
	raisedClasses,
} from "./MetricTile.tsx";
import { NameLink } from "./NameLink.tsx";
import { Presence } from "./Presence.tsx";
import { Ramped } from "./Ramped.tsx";
import { Sparkline } from "./Sparkline.tsx";
import { StackedBar } from "./StackedBar.tsx";
import {
	noSignalFromApplications,
	rateStatuses,
	type Status,
	someApplicationNodesReport,
	someApplicationsReport,
} from "./statuses.ts";
import { subsystemColors } from "./subsystems.ts";
import { useRate } from "./useRate.ts";

/**
 * SiteOverview is the site view: the totals of the applications at a site, or at
 * no site, as three tiles across the top, the same size as the cluster view's,
 * and each application below them, in the order of their names, so that an
 * application keeps its place. Each application links to its application view.
 */
export function SiteOverview({ data }: { data: SiteData }) {
	return (
		<div className="grid gap-8">
			<SiteTotals data={data} />
			<SiteBreakdown data={data} />
		</div>
	);
}

/**
 * SiteBreakdown is the part of the site view below its tiles, which is a grid of
 * compact digests, one for each of its applications, with the application's
 * name and figures.
 */
export function SiteBreakdown({ data }: { data: SiteData }) {
	return (
		<section aria-label="Applications">
			<CompactDigests data={data} alert="icon" explained />
		</section>
	);
}

/**
 * SiteTotals is the three tiles of the site view, laid out as the cluster view's
 * are. A tile whose metrics no application's engine supports is not there.
 */
export function SiteTotals({ data }: { data: SiteData }) {
	// There is no signal from any of the applications, so the totals are what they were when
	// a node last reported, and are not trusted.
	const down = data.applications.every((a) => a.nodes === 0);
	const explainers = useMemo(
		() => siteExplainers(data.site?.name),
		[data.site?.name],
	);

	return (
		<section
			className="flex flex-wrap gap-5 [&>*]:min-w-0 [&>*]:flex-[1_1_260px]"
			aria-label="Totals"
		>
			<Presence shape="fade">
				{data.events && (
					<ErrorBoundary>
						<Explained
							spec={
								data.events.rate ? explainers.events : explainers.eventsNoRate
							}
						>
							<Distrusted value={down}>
								<Covered coverage={data.events.coverage ?? 1}>
									<SiteEventsTile data={data} events={data.events} />
								</Covered>
							</Distrusted>
						</Explained>
					</ErrorBoundary>
				)}
			</Presence>
			<Presence shape="fade">
				{data.queues && (
					<ErrorBoundary>
						<Explained spec={explainers.queues}>
							<Distrusted value={down}>
								<Covered coverage={data.queues.coverage ?? 1}>
									<SiteQueuesTile data={data} queues={data.queues} />
								</Covered>
							</Distrusted>
						</Explained>
					</ErrorBoundary>
				)}
			</Presence>
			<ErrorBoundary>
				<Explained spec={explainers.applications}>
					<ApplicationsTile data={data} />
				</Explained>
			</ErrorBoundary>
		</section>
	);
}

/**
 * SiteEventsTile is the site's events tile, whose headline is the events per
 * minute across the applications, whose particulars give the events on the
 * event streams of all the applications together, and how many streams there
 * are, as the cluster view's does, and whose bar shows which
 * applications record the most.
 */
export function SiteEventsTile({
	data,
	events,
}: {
	data: SiteData;
	events: NonNullable<SiteData["events"]>;
}) {
	const { rate, streams } = events;
	const { scaled, per, state } = useRate(rate?.perMinute, rate?.measuring);

	// The tile shows what the engines can tell it. Its headline is the events per
	// minute, or, if no application's engine supports that, how many events there
	// are, as a cluster's events tile does.
	return (
		<MetricTile
			subsystem="streams"
			label="Events"
			icon="event"
			statuses={[
				...(events.coverage === undefined ? [] : [someApplicationsReport]),
				...(rate ? rateStatuses(state) : []),
			]}
			value={
				rate ? (
					<span>
						<Figure number={scaled?.amount} format={formatCompact} unit={per} />
					</span>
				) : (
					<Ramped value={streams?.events ?? 0} format={formatCompact} />
				)
			}
			particulars={
				rate ? (
					<>
						<span>
							<Noun>{`events per ${per}`}</Noun>
						</span>
						{streams !== undefined && (
							<>
								{", "}
								<Ramped value={streams.events} format={formatCompact} />
								{` ${nounFor(streams.events, "event", "events")} on `}
								<Ramped value={streams.count} format={formatCompact} />
								{` ${nounFor(streams.count, "stream", "streams")}`}
							</>
						)}
					</>
				) : (
					<>
						<Noun>{nounFor(streams?.events ?? 0, "event", "events")}</Noun>
						{streams !== undefined && (
							<>
								{" on "}
								<Ramped value={streams.count} format={formatCompact} />
								{` ${nounFor(streams.count, "stream", "streams")}`}
							</>
						)}
					</>
				)
			}
			bar={
				<StackedBar
					subsystem="streams"
					// The bar is of the applications' rates, or, with no rate, of the
					// events on their streams.
					segments={applicationSegments(
						data.applications.map((a) => ({
							application: a.application,
							amount:
								(rate ? a.events?.perMinute : a.events?.streams?.events) ?? 0,
						})),
						rate ? "events" : "storedEvents",
					)}
				/>
			}
			chart={
				<ChartRoom chart={events.history}>
					{(chart) => (
						<Sparkline
							chart={chart}
							className="h-12"
							describe={(value) => ({
								figure: formatCompact(inUnit(value, per)),
								unit: `events${shortPer[per]}`,
							})}
						/>
					)}
				</ChartRoom>
			}
		/>
	);
}

/**
 * SiteQueuesTile is the site's queues tile, whose headline is the messages that
 * are ready to be delivered now across the applications, with those that are
 * failing beside them, as the cluster view's queues tile has them, whose
 * particulars give the number of queues of all the applications together, and whose
 * bar shows which applications have the most ready.
 */
export function SiteQueuesTile({
	data,
	queues,
}: {
	data: SiteData;
	queues: NonNullable<SiteData["queues"]>;
}) {
	const { scaled, per, state } = useRate(
		queues.throughput?.perMinute,
		queues.throughput?.measuring,
	);

	return (
		<MetricTile
			subsystem="queues"
			label="Queues"
			icon="message"
			statuses={[
				...(queues.coverage === undefined ? [] : [someApplicationsReport]),
				...(queues.throughput ? rateStatuses(state) : []),
			]}
			accent={queues.failing > 0 ? "failing" : undefined}
			value={
				<span>
					<Ramped value={queues.messages} format={formatCompact} />
					<Failing count={queues.failing} size="headline" />
				</span>
			}
			particulars={
				<>
					<Noun>{nounFor(queues.messages, "message", "messages")}</Noun>
					{queues.queues !== undefined && (
						<>
							{" in "}
							<Ramped value={queues.queues} format={formatCompact} />
							{` ${nounFor(queues.queues, "queue", "queues")}`}
						</>
					)}
					{queues.throughput && (
						<>
							{", "}
							<span>
								<Figure
									number={scaled?.amount}
									format={formatCompact}
									unit={per}
								/>
								{shortPer[per]}
							</span>
						</>
					)}
				</>
			}
			bar={
				<StackedBar
					subsystem="queues"
					segments={applicationSegments(
						data.applications.map((a) => ({
							application: a.application,
							amount: a.queues?.messages ?? 0,
						})),
						"messages",
					)}
				/>
			}
			chart={
				<ChartRoom chart={queues.history}>
					{(chart) => (
						<Sparkline
							chart={chart}
							className="h-12"
							describe={(value) => ({
								figure: formatCompact(inUnit(value, per)),
								unit: `handled${shortPer[per]}`,
							})}
						/>
					)}
				</ChartRoom>
			}
		/>
	);
}

/**
 * ApplicationsTile is the site's applications tile, whose headline is the number
 * of applications sending a signal, followed by the number with no signal, set
 * apart in red, such as "94 +2", as the queues tile sets apart its failing
 * messages. When there is no signal from any of the applications, the headline
 * is a red "0" alone. Its chart is the heartbeat of each application that is
 * sending a signal, which drains to the application's deadline if it has one.
 * It has no bar.
 *
 * While there is no signal from any application, the tile has the red accent,
 * because an application with no signal is one that nothing shows to be working,
 * unlike a node, whose cluster's other nodes carry on.
 */
export function ApplicationsTile({ data }: { data: SiteData }) {
	const live = data.applications.filter((a) => a.nodes > 0);
	const out = data.applications.length - live.length;

	// The levels drain between updates, so they are worked out again with each
	// frame from the time that has passed.
	const elapsed = useElapsed();
	const sections = live.map((a) => ({
		id: a.application.key,
		level: levelOf(a, elapsed),
	}));

	return (
		<MetricTile
			subsystem="cluster"
			label="Applications"
			icon="application"
			statuses={live.length === 0 ? [noSignalFromApplications] : []}
			accent={out > 0 ? "bad" : undefined}
			value={
				<span>
					{live.length === 0 ? (
						<Alarm>
							<Ramped value={0} format={String} />
						</Alarm>
					) : (
						<Ramped value={live.length} format={String} />
					)}
					{/* When there is no signal from any of the applications, there is
						nothing to set them apart from, so the headline is the red zero
						alone, as the cluster tile's is when there is no signal from any of
						the nodes. */}
					<NoSignal count={live.length === 0 ? 0 : out} of="applications" />
				</span>
			}
			particulars={
				<span>
					<Noun>
						{nounFor(data.applications.length, "application", "applications")}
					</Noun>
				</span>
			}
			chart={<HeartbeatChart sections={sections} />}
		/>
	);
}

/**
 * DigestAlert is how a compact digest says that there is no signal from its application: by an
 * alert icon at the right of its name, whose tooltip says what is wrong, or by
 * words beside its name.
 */
export type DigestAlert = "icon" | { words: string };

/**
 * CompactDigests is the breakdown of the site view as a grid of compact
 * digests, one for each application, in the order of the applications. Each
 * compact digest names its application, gives its events per minute and its messages
 * waiting, and links to its application view.
 */
export function CompactDigests({
	data,
	alert,
	explained = false,
}: {
	data: SiteData;

	/** How a compact digest says that there is no signal from its application. */
	alert: DigestAlert;

	/**
	 * True if each compact digest has the "?" that opens its explainer, as on the
	 * site view, and not in the copy of a compact digest that an explainer draws.
	 */
	explained?: boolean;
}) {
	const explainers = useMemo(
		() => (explained ? cardExplainers({ name: "", key: "" }) : undefined),
		[explained],
	);

	return (
		<ul
			// biome-ignore lint/a11y/noRedundantRoles: VoiceOver drops the role of a list with no markers
			role="list"
			className="grid grid-cols-[repeat(auto-fill,minmax(212px,1fr))] gap-3"
		>
			{data.applications.map((a) => (
				<li key={a.application.key} className="min-w-0">
					<ErrorBoundary>
						{explainers ? (
							<Explained spec={compactExplainer(explainers, a, data.site)}>
								<CompactDigest site={data.site} app={a} alert={alert} />
							</Explained>
						) : (
							<CompactDigest site={data.site} app={a} alert={alert} />
						)}
					</ErrorBoundary>
				</li>
			))}
		</ul>
	);
}

/**
 * CompactDigest is the compact digest of one application in [CompactDigests]. Its
 * name is the link to its application view, and is the only part of it that is a
 * link. An
 * application with no signal has the red accent along its top, and says so in
 * red at the right of its name, as `alert` says. Its figures keep their places,
 * as zeros that are not available, which glitch when the signal stops, so that
 * the blur alone says how far a figure is trusted and the red alone says that
 * there is no signal. An application with failing messages in its queues,
 * or with handlers that are failing to handle events, has the orange accent.
 * While only some of its nodes are sending a signal, its figures are
 * blurred by how few are, by the coverage rule.
 */
function CompactDigest({
	site,
	app,
	alert,
}: {
	site: SiteData["site"];
	app: SiteApplication;
	alert: DigestAlert;
}) {
	const out = app.nodes === 0;
	// The accent counts the failing events of the application's handlers as
	// well as the failing messages in its queues, though only the queues'
	// figure is shown.
	const failing = (app.queues?.failing ?? 0) + (app.failingEvents ?? 0);
	const accent = out ? "bad" : failing > 0 ? "failing" : undefined;

	const nameId = useId();

	// With no signal, the figures are the last ones, so the flag says only that.
	// Otherwise it says whether only some of the application's nodes report its
	// figures, and whether the rate of events can be given, if the engine
	// reports one.
	const { state } = useRate(app.events?.perMinute, app.events?.measuring);
	const statuses: Status[] = out
		? [{ text: noSignalText, tone: "bad" }]
		: [
				...(app.coverage === undefined ? [] : [someApplicationNodesReport]),
				...(app.events ? rateStatuses(state) : []),
			];

	return (
		<article
			aria-labelledby={nameId}
			className={cn(
				cardClasses,
				accent ? accentClasses[accent] : raisedClasses,
				"group/digest flex flex-col gap-1.5 px-3.5 pt-3 pb-2.5 text-foreground",
			)}
		>
			<span className="relative flex items-center gap-2">
				<NameLink
					id={nameId}
					href={applicationAtSitePath(site?.key, app.application.key)}
					className="text-xs font-semibold tracking-[0.04em] uppercase"
				>
					<span className="min-w-0 truncate">{app.application.name}</span>
				</NameLink>
				{alert === "icon" ? (
					// The flag is always placed, so that it can fade out.
					<span className="ml-auto flex flex-none self-center">
						<AlertFlag statuses={statuses} />
					</span>
				) : (
					out && (
						<span className="ml-auto flex-none text-xs text-critical">
							{alert.words}
						</span>
					)
				)}
			</span>
			<Distrusted value={out}>
				<Covered coverage={app.coverage ?? 1}>
					<ApplicationFigures app={app} />
				</Covered>
			</Distrusted>
		</article>
	);
}

/**
 * noSignalText is the tooltip of the alert flag of a compact digest whose
 * application has no signal, in the form of the engine card's status, about
 * the application.
 */
export const noSignalText =
	"There is no signal from the application, so it's unknown whether it is working.";

/**
 * ApplicationFigures is what one application's compact digest counts, each in
 * the colors of its subsystem, for whichever of them the application's engine
 * supports: its events, under one icon, as the events recorded per minute and
 * the events that its processes and projections have yet to handle, with the
 * failing ones set apart; and the messages that are ready in its queues, with
 * the failing ones set apart. The rate of events is a whole number, per minute,
 * or per hour or per day if it is less than one per minute, as the events
 * tile's is, and is held while it is being measured, as [useRate] says.
 *
 * Each figure stays on one line, and every figure is always shown while the
 * engine supports it, so that the digest doesn't change height as its numbers
 * change, and the digests in a row stay level.
 * The events waiting have a figure of their own, and aren't counted among the
 * messages, because the messages are those in the queues, and a total of both
 * wouldn't be true of either.
 */
function ApplicationFigures({ app }: { app: SiteApplication }) {
	const { scaled, per } = useRate(app.events?.perMinute, app.events?.measuring);
	const { unhandledEvents, failingEvents = 0 } = app;

	return (
		<span className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm whitespace-nowrap tabular-nums">
			{(app.events || unhandledEvents !== undefined) && (
				<span
					className={cn(
						"inline-flex items-baseline gap-1",
						subsystemColors.streams,
					)}
				>
					<Icon
						name="event"
						className="size-3.5 self-center text-(--subsystem)"
					/>
					{app.events && (
						<span>
							<Figure
								number={scaled?.amount}
								format={formatCompact}
								unit={per}
							/>
							<span className="text-foreground-subtlest">{shortPer[per]}</span>
						</span>
					)}
					{unhandledEvents !== undefined && (
						<>
							{app.events && (
								<span
									className="px-0.5 text-foreground-obscured"
									aria-hidden="true"
								>
									·
								</span>
							)}
							{/* The failing events are among those yet to handle, because the
							    handlers haven't got past them, so they are taken out of the
							    number and set apart after it. */}
							<span>
								<Figure
									number={Math.max(0, unhandledEvents - failingEvents)}
									format={formatCompact}
								/>
								<Failing count={failingEvents} size="compact" />
							</span>
						</>
					)}
				</span>
			)}
			{app.queues && (
				<span
					data-queues
					className={cn(
						"inline-flex items-baseline gap-1",
						subsystemColors.queues,
					)}
				>
					<Icon
						name="message"
						className="size-3.5 self-center text-(--subsystem)"
					/>
					<span>
						<Figure number={app.queues.messages} format={formatCompact} />
						<Failing count={app.queues.failing} size="compact" />
					</span>
				</span>
			)}
		</span>
	);
}
