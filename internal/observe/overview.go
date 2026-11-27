package observe

import (
	"cmp"
	"math"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/dogmatiq/protobuf/configpb"
	"github.com/dogmatiq/protobuf/enginegrpc"
	"github.com/dogmatiq/protobuf/metricsgrpc"
	"github.com/dogmatiq/protobuf/uuidpb"
	"google.golang.org/protobuf/proto"
)

// chartSpan is how much history the charts of an [Overview] hold. The sparklines
// show the last minute, and the extra seconds let the page scroll them without a
// gap at the left-hand edge.
const chartSpan = 70 * time.Second

// ClusterSummary is one cluster in the list of the clusters that the Observatory
// knows.
type ClusterSummary struct {
	// ID is the ID of the cluster, as a UUID. For an engine that doesn't run as
	// a cluster, it is the ID of the engine. See [Observer].
	ID string `json:"id"`

	Application Application `json:"application"`

	// Site is the site that the cluster is deployed to. It is nil if the
	// cluster's nodes name no site.
	Site *Site `json:"site,omitempty"`

	// Reporting is true if any node of the cluster is reporting. A cluster that
	// the Observatory remembers and has no node of, or none that is reporting,
	// is down.
	Reporting bool `json:"reporting"`
}

// Application is the application that a cluster runs.
type Application struct {
	// Name is the name of the application's identity.
	Name string `json:"name"`

	// Key is the key of the application's identity, as a UUID.
	Key string `json:"key"`
}

// Site is a site that clusters are deployed to. An application at a site is one
// installation of the application. See [Installation].
type Site struct {
	// Name is the name of the site's identity.
	Name string `json:"name"`

	// Key is the key of the site's identity, as a UUID.
	Key string `json:"key"`
}

// Clusters returns the clusters that the given nodes belong to, at the time
// now, sorted by the ID of the cluster. The nodes are those that
// [Observer.Nodes] returns.
func Clusters(now time.Time, nodes []Node) []ClusterSummary {
	var out []ClusterSummary
	for id, members := range clustersOf(nodes) {
		app, _ := applicationOf(now, members)
		out = append(out, ClusterSummary{
			ID:          id,
			Application: app,
			Site:        siteOf(members),
			Reporting:   slices.ContainsFunc(members, func(n Node) bool { return n.Reporting(now) }),
		})
	}

	slices.SortFunc(out, func(a, b ClusterSummary) int {
		return cmp.Compare(a.ID, b.ID)
	})

	return out
}

// Clusters returns the clusters that the Observer sees each installation through,
// as [Observer.ClustersOf] gives them, at the time now, sorted by the ID of the
// cluster: those that it has nodes of, as [Clusters] gives them, and those that
// it remembers and has no node of, which are not reporting. A cluster that a
// newer cluster of its installation has replaced is left out.
func (o *Observer) Clusters(now time.Time) []ClusterSummary {
	out := Clusters(now, o.Nodes())

	live := map[string]bool{}
	for _, c := range out {
		live[c.ID] = true
	}
	for _, rec := range o.Records() {
		if !live[rec.ID] {
			out = append(out, ClusterSummary{
				ID:          rec.ID,
				Application: rec.Application,
				Site:        rec.Site,
			})
		}
	}

	current := map[string]bool{}
	o.m.Lock()
	for _, c := range o.current(now) {
		current[c.ID] = true
	}
	o.m.Unlock()

	out = slices.DeleteFunc(out, func(c ClusterSummary) bool {
		return !current[c.ID]
	})

	slices.SortFunc(out, func(a, b ClusterSummary) int {
		return cmp.Compare(a.ID, b.ID)
	})

	return out
}

// DownView returns the cluster view of a cluster that the Observatory remembers
// and has no node of: its application and site, a cluster with no live nodes, or
// an engine that isn't reporting, and nothing else, because nothing about it is
// current.
func DownView(rec ClusterRecord) ClusterView {
	o := Overview{Handlers: []HandlerCard{}}
	if rec.Clustered {
		o.Cluster = &ClusterTile{Nodes: []Member{}}
	} else {
		o.Engine = &EngineTile{}
	}

	return ClusterView{
		Application: rec.Application,
		Site:        rec.Site,
		Down:        true,
		Overview:    o,
	}
}

// clustersOf groups nodes by the ID of their cluster. See [Observer].
func clustersOf(nodes []Node) map[string][]Node {
	clusters := map[string][]Node{}
	for _, n := range nodes {
		id := clusterOf(n.Preamble)
		clusters[id] = append(clusters[id], n)
	}
	return clusters
}

// clustered returns true if the engine of a cluster's nodes runs as a cluster.
func clustered(nodes []Node) bool {
	return slices.ContainsFunc(nodes, func(n Node) bool {
		return n.Preamble.HasCluster()
	})
}

// everyNode returns true if the preamble of every one of the nodes satisfies
// the predicate, and there is at least one node.
func everyNode(nodes []Node, pred func(*enginegrpc.WatchEngineResponse_Preamble) bool) bool {
	return len(nodes) > 0 && !slices.ContainsFunc(nodes, func(n Node) bool {
		return !pred(n.Preamble)
	})
}

// applicationOf returns the application that a cluster's nodes run, at the
// time now, and the description of it that the cluster view reads handlers
// from.
//
// The nodes of a cluster may run different versions of an application, such as
// during a deploy. The application is the one that the calls that [Combine]
// reads describe, and the first of them to begin decides, because the keys of
// handlers in the samples are those of that call's application. Without such a
// call, it is the application of a node that is reporting, or of any node,
// whichever has the lowest ID.
func applicationOf(now time.Time, nodes []Node) (Application, *configpb.Application) {
	var config *configpb.Application

	r := readingOf(now, nodes)
	var first *Metrics
	if r.cluster != nil {
		first = r.cluster.ClusterMetrics
	}
	if len(r.nodes) > 0 && (first == nil || r.nodes[0].Metrics.Call < first.Call) {
		first = r.nodes[0].Metrics
	}

	if first != nil {
		config = first.Preamble.GetApplication()
	} else {
		sorted := slices.Clone(nodes)
		slices.SortFunc(sorted, func(a, b Node) int {
			if a, b := a.Reporting(now), b.Reporting(now); a != b {
				if a {
					return -1
				}
				return 1
			}
			return cmp.Compare(
				a.Preamble.GetId().AsString(),
				b.Preamble.GetId().AsString(),
			)
		})
		if len(sorted) > 0 {
			config = sorted[0].Preamble.GetApplication()
		}
	}

	identity := config.GetIdentity()
	return Application{
		Name: identity.GetName(),
		Key:  identity.GetKey().AsString(),
	}, config
}

// siteOf returns the site that a cluster's nodes name, or nil if none does. If
// they name different sites, it is the site of the node with the lowest ID that
// names one.
func siteOf(nodes []Node) *Site {
	var (
		site *Site
		from string
	)
	for _, n := range nodes {
		s := siteIn(n.Preamble)
		id := n.Preamble.GetId().AsString()
		if s != nil && (site == nil || id < from) {
			site, from = s, id
		}
	}
	return site
}

// siteIn returns the site that a node names in its preamble, or nil if it names
// none.
func siteIn(p *enginegrpc.WatchEngineResponse_Preamble) *Site {
	if !p.HasSite() {
		return nil
	}
	return &Site{
		Name: p.GetSite().GetName(),
		Key:  p.GetSite().GetKey().AsString(),
	}
}

// ClusterView is everything that the cluster view of one cluster shows.
type ClusterView struct {
	Application Application `json:"application"`

	// Site is the site that the cluster is deployed to. It is nil if the
	// cluster's nodes name no site. Wherever the view refers to the application,
	// it says which site, because an application may run at several.
	Site *Site `json:"site,omitempty"`

	// Down is true if no node of the cluster is reporting now. If the Observer
	// still has nodes of it, Overview is what it was when a node last reported, with
	// every rate unknown and no live node, so that the page keeps its shape, and the
	// numbers in it are not to be trusted. If it has none, the view has nothing but
	// the application and the site.
	Down bool `json:"down,omitempty"`

	Overview Overview `json:"overview"`
}

// Overview is what the cluster view's three tiles and its handler cards show.
type Overview struct {
	// Events is the events tile. It is nil if no node of the cluster supports the
	// length of event streams or the metrics that the rate of events is derived
	// from.
	Events *EventsTile `json:"events,omitempty"`

	// Queues is the queues tile. It is nil if no node of the cluster supports the
	// number of messages in queues or the metrics that the rate of their removal
	// is derived from.
	Queues *QueuesTile `json:"queues,omitempty"`

	// Cluster is the cluster tile. It is nil if the engine doesn't run as a
	// cluster, which has Engine instead.
	Cluster *ClusterTile `json:"cluster,omitempty"`

	// Engine is the engine tile, of an engine that doesn't run as a cluster. It
	// is nil if the engine runs as a cluster, which has Cluster instead.
	Engine *EngineTile `json:"engine,omitempty"`

	// Handlers is a card for each handler of the application, aggregates first,
	// then processes, integrations and projections, each by name.
	Handlers []HandlerCard `json:"handlers"`

	// Software is the software that the nodes that report run: the engine's and
	// the application's, as their preambles give it.
	Software Software `json:"software"`
}

// Software is the software that the nodes of a cluster that report run, as
// their preambles give it.
type Software struct {
	// EngineName is the name of the engine's software, if every node that
	// reports gives the same name. It is empty if two give different names.
	EngineName string `json:"engineName,omitempty"`

	// EngineVersions is the range of the versions of the engine's software that
	// the nodes give, by the precedence of Semantic Versioning, which the spec
	// promises for them. A version that isn't a semantic version is left out of
	// the range. It is nil if no node gives a semantic version, or if the nodes
	// give different engine names, whose versions aren't comparable.
	EngineVersions *VersionRange `json:"engineVersions,omitempty"`

	// ApplicationVersion is the version of the application, if every node that
	// gives one gives the same. It is empty if no node gives one, or if two give
	// different ones, which ApplicationVersionsDiffer says.
	ApplicationVersion string `json:"applicationVersion,omitempty"`

	// ApplicationVersionsDiffer is true if two nodes give different versions of
	// the application. The spec leaves their format to the application, so they
	// can be told apart but not put in order.
	ApplicationVersionsDiffer bool `json:"applicationVersionsDiffer,omitempty"`
}

// VersionRange is the lowest and the highest of some semantic versions. They are
// the same if there is only one.
type VersionRange struct {
	Lowest  string `json:"lowest"`
	Highest string `json:"highest"`
}

// softwareOf returns the software that the nodes that report at the time now
// run. A node that doesn't give a version is left out of the versions, and so is
// an engine version that isn't a semantic version, which the spec doesn't allow.
func softwareOf(now time.Time, nodes []Node) Software {
	var sw Software

	names := map[string]bool{}
	var engines []semver
	apps := map[string]bool{}

	for _, n := range nodes {
		if !n.Reporting(now) {
			continue
		}

		impl := n.Preamble.GetImplementation()
		names[impl.GetName()] = true
		if v, ok := parseSemver(impl.GetVersion()); ok {
			engines = append(engines, v)
		}

		if v := n.Preamble.GetApplication().GetVersion(); v != "" {
			apps[v] = true
		}
	}

	if len(names) == 1 {
		for name := range names {
			sw.EngineName = name
		}

		if len(engines) > 0 {
			lowest, highest := engines[0], engines[0]
			for _, v := range engines[1:] {
				if v.less(lowest) {
					lowest = v
				}
				if highest.less(v) {
					highest = v
				}
			}
			sw.EngineVersions = &VersionRange{
				Lowest:  lowest.text,
				Highest: highest.text,
			}
		}
	}

	switch len(apps) {
	case 0:
	case 1:
		for v := range apps {
			sw.ApplicationVersion = v
		}
	default:
		sw.ApplicationVersionsDiffer = true
	}

	return sw
}

// A part of a tile that no node of the cluster supports the metrics for is
// nil, and the tile leaves it out. A part that the nodes do support, and that
// has no value yet, is present and empty.

// EventsTile is the events tile.
type EventsTile struct {
	// Coverage is the lowest coverage of the metrics that the tile is made from,
	// as [Coverage] gives it, if only some of the nodes support one of them. Its
	// figures are then the sums of the nodes that do, which are too small. It is
	// nil if every node supports every metric of the tile.
	Coverage *float64 `json:"coverage,omitempty"`

	// Rate is how many events per second the cluster records. It is nil if no
	// node supports the metrics that it is derived from.
	Rate *Rate `json:"rate,omitempty"`

	// Streams is the length of each of the cluster's event streams. It is nil if
	// no node supports the length of event streams.
	Streams []Spread `json:"streams"`

	// OneStream is true if every node of the cluster says that its engine
	// appends every event to one event stream, so that a stream in Streams is
	// the only one there is.
	OneStream bool `json:"oneStream,omitempty"`

	// History is how Rate changed over the last minute. It is nil if Rate is.
	History *Chart `json:"history,omitempty"`
}

// QueuesTile is the queues tile.
type QueuesTile struct {
	// Coverage is the lowest coverage of the metrics that the tile is made from,
	// as it is for [EventsTile].
	Coverage *float64 `json:"coverage,omitempty"`

	// Queues is the number of messages in each of the cluster's queues that are
	// ready to be delivered now, commands and deadlines together. It is nil if no
	// node supports the number of messages in queues that are ready.
	Queues []Spread `json:"queues"`

	// OneQueue is true if every node of the cluster says that its engine
	// delivers every message through one queue, so that a queue in Queues is
	// the only one there is.
	OneQueue bool `json:"oneQueue,omitempty"`

	// Failing is the number of messages in the queues whose delivery has failed
	// at least once. It is zero if no node reports it.
	Failing uint64 `json:"failing"`

	// Throughput is how many messages per second the queues get through. It is
	// the commands and deadlines that handlers have handled successfully, if nodes
	// report both, because that is what was done, and is complete. Otherwise it is
	// the commands and deadlines that are removed from the queues, which are
	// complete too, but include those that are removed without being handled, such
	// as the deadlines of a process that has ended. If nodes report neither of
	// those, it is the commands or the deadlines that handlers have handled, if
	// nodes report one of them, which is only a part of the messages, and
	// Counted says which. It is nil if nodes report none of them.
	Throughput *Rate `json:"throughput,omitempty"`

	// Counted is what Throughput counts, which is "handled", "removed", "commands
	// handled" or "deadlines handled". It is empty if Throughput is nil.
	Counted string `json:"counted,omitempty"`

	// History is how Throughput changed over the last minute. It is nil if
	// Throughput is.
	History *Chart `json:"history,omitempty"`
}

// Rate is how often something happens, which the Observatory derives from the
// cumulative counts that the nodes report.
type Rate struct {
	// PerSecond is the number of times per second. It is nil until the
	// Observatory can give it.
	PerSecond *float64 `json:"perSecond,omitempty"`

	// Measuring is true if PerSecond is nil because a node's count has been
	// observed for too short a time to give its rate, as it is for a few seconds
	// after the node joins the cluster or reconnects.
	Measuring bool `json:"measuring,omitempty"`
}

// Spread is one part of a quantity that is spread over several things, such as
// the messages in one of several queues.
type Spread struct {
	// ID is the ID of the thing, as a UUID.
	ID string `json:"id"`

	Size uint64 `json:"size"`
}

// ClusterTile is the cluster tile, of an engine that runs as a cluster.
type ClusterTile struct {
	// Nodes is the cluster's members, sorted by node ID.
	Nodes []Member `json:"nodes"`

	// ReportsWorkloads is true if any node of the cluster says that it reports
	// the workloads that it owns. A cluster whose engine divides its work into
	// workloads, and whose nodes don't report them, is shown as one whose
	// engine doesn't divide its work.
	ReportsWorkloads bool `json:"reportsWorkloads,omitempty"`
}

// EngineTile is the engine tile, of an engine that doesn't run as a cluster.
type EngineTile struct {
	// Node is the engine, which the Observer has as its only node, while it is
	// reporting. It is nil while it isn't.
	Node *Member `json:"node,omitempty"`
}

// Member is one of the nodes that make up a cluster. See [Members].
type Member struct {
	// ID is the ID of the node, as a UUID.
	ID string `json:"id"`

	// Workloads is the number of workloads that the node says it owns. It is nil
	// for a node that doesn't say that it reports its workloads, for one that
	// hasn't reported them yet, and for one that the Observatory isn't connected
	// to.
	Workloads *int `json:"workloads,omitempty"`

	// Heartbeats is when the node's heartbeats arrived in the last ten minutes,
	// in milliseconds before the moment that the view was made, oldest first. It
	// is empty for a node that isn't connected.
	Heartbeats []float64 `json:"heartbeats"`

	// Expiry is how long after its latest heartbeat arrived that heartbeat
	// expires, in milliseconds, which is when the node stops sending a signal
	// unless another arrives first. It is zero if the node's heartbeats give no
	// way to calculate it, or if it isn't connected. See [Node.Reporting].
	Expiry float64 `json:"expiry,omitempty"`

	// Reporting is true if the node is reporting, which is when it is sending a
	// signal. A member that the Observatory has never had a connection from, and
	// knows of only from the other nodes' sets of live nodes, isn't reporting.
	// See [Node.Reporting].
	Reporting bool `json:"reporting"`
}

// Chart is the history of a number, to be drawn as a sparkline.
type Chart struct {
	// End is the time at the right-hand edge of the chart, on the same scale as
	// the points. It is always zero: the moment that the chart was made.
	End float64 `json:"end"`

	// Points is the values of the number, oldest first.
	Points []ChartPoint `json:"points"`
}

// ChartPoint is the value of a number at a moment.
type ChartPoint struct {
	// At is the moment, in milliseconds before the end of the chart. It is
	// never positive.
	At float64 `json:"at"`

	Value float64 `json:"value"`
}

// HandlerCard is the card of one handler.
type HandlerCard struct {
	// Key is the key of the handler's identity, as a UUID.
	Key string `json:"key"`

	Name string `json:"name"`

	// Kind is "aggregate", "process", "integration" or "projection".
	Kind string `json:"kind"`

	Disabled bool `json:"disabled,omitempty"`

	// Coverage is the lowest coverage of the metrics of handlers, as it is for
	// [EventsTile].
	Coverage *float64 `json:"coverage,omitempty"`

	// MinimizesConcurrency is true if the handler asks the engine to minimize
	// concurrency.
	MinimizesConcurrency bool `json:"minimizesConcurrency,omitempty"`

	Summary HandlerSummary `json:"summary"`

	// Nodes is how fast each node handles the messages of the handler, if it is
	// an integration, which handles commands, or a projection, which handles
	// events. It is nil for other handlers, and for one whose messages the nodes
	// don't report the handling of. It is empty if no node has handled any. The
	// rates are smoothed. See [NodeRate].
	Nodes []NodeRate `json:"nodes,omitempty"`

	// History is how the number of messages per second that the handler works
	// with changed, chosen by the routes that the handler's description gives it,
	// which don't change while it runs: the events that an aggregate records, the
	// events that a process or a projection handles, and, for an integration, the
	// events that it records if it produces any type of event, or else the commands
	// that it handles. It is nil for a handler that no node reports that number
	// for.
	History *Chart `json:"history,omitempty"`

	// Charted is the kind of message that History counts, "events" or
	// "commands". It is empty if there is no History.
	Charted string `json:"charted,omitempty"`
}

// NodeRate is how fast one node handles the messages of a handler.
type NodeRate struct {
	// Node is the ID of the node, as a UUID.
	Node string `json:"node"`

	// Rate is the number of messages per second that the node handles, smoothed
	// with an exponentially weighted average whose half-life is
	// [nodeRateHalfLife], so that it follows the work of the node and not the
	// moment.
	Rate float64 `json:"rate"`
}

// HandlerSummary is the facts that a handler's card shows.
//
// A field that is a pointer is nil if the handler has no such fact, if no node
// supports the metric that it is derived from, or while the cluster has not
// reported it.
type HandlerSummary struct {
	// Failing is the number of commands or deadlines that wait to be delivered
	// to the handler and whose delivery has failed at least once.
	Failing uint64 `json:"failing"`

	// Instances is the number of an aggregate's instances. It is nil for other
	// handlers.
	Instances *uint64 `json:"instances,omitempty"`

	// QueuedMessages is the number of commands, for an aggregate or an
	// integration, or of deadlines, for a process, that are ready to be delivered
	// to the handler now. It leaves out the failing ones, which Failing counts.
	QueuedMessages *uint64 `json:"queuedMessages,omitempty"`

	// UnhandledEvents is the number of events that a process or a projection has
	// yet to handle or skip, which is its lag summed over the event streams.
	UnhandledEvents *uint64 `json:"unhandledEvents,omitempty"`

	// FailingEvents is the number of events that a process or a projection has
	// yet to handle and whose delivery to it has failed at least once. It is nil
	// for other handlers.
	//
	// They are among UnhandledEvents too, because a handler reaches an offset on
	// an event stream only when it has handled or skipped every event up to it,
	// so a failing event is after the offset that the handler has reached. The
	// engine measures the two at different moments, so for a moment after one
	// changes, FailingEvents can be more than UnhandledEvents.
	FailingEvents *uint64 `json:"failingEvents,omitempty"`

	// SchedulesDeadlines is true for a process that schedules deadlines.
	SchedulesDeadlines bool `json:"schedulesDeadlines,omitempty"`

	// Bindings is how the instances of an aggregate are spread over the event
	// streams, or those of a process over the queues of its deadlines. It is nil
	// for another kind of handler, and if no node supports the metric that it is
	// derived from. It is empty if the handler has no instances.
	Bindings []Binding `json:"bindings"`

	// Unbound is the number of a process's instances that are in progress and
	// bound to no queue. They are not in Bindings.
	Unbound uint64 `json:"unbound,omitempty"`
}

// Binding is the instances of a handler that are bound to one event stream or
// queue.
type Binding struct {
	// ID is the ID of the event stream or queue, as a UUID.
	ID string `json:"id"`

	Instances uint64 `json:"instances"`
}

// summedRate is the sum of the rates of several samples, such as the rates at
// which each handler records events.
//
// It is unknown if no sample has been added, or if any sample that was added has
// no rate yet.
type summedRate struct {
	perSecond float64
	samples   int
	unknown   bool

	// measuring is true if a sample that was added has no rate yet because it
	// is still being measured.
	measuring bool
}

func (r *summedRate) add(s ClusterSample) {
	r.samples++
	if s.PerSecond == nil {
		r.unknown = true
		r.measuring = r.measuring || s.Measuring
		return
	}
	r.perSecond += *s.PerSecond
}

// summed returns the sum as a [Rate].
func (r summedRate) summed() *Rate {
	v := r.rate()
	return &Rate{PerSecond: v, Measuring: v == nil && r.measuring}
}

// rate returns the sum of the rates in times per second, or nil if it is
// unknown.
func (r summedRate) rate() *float64 {
	if r.samples == 0 || r.unknown {
		return nil
	}
	v := r.perSecond
	return &v
}

// handlerFigures is what the samples say about one handler.
type handlerFigures struct {
	// commandsReady and deadlinesReady are the commands and the deadlines that
	// are ready to be delivered to the handler now and have never failed, and
	// eventsUnhandled the events that it has yet to handle or skip. Each is nil
	// if no sample gives it.
	commandsReady, deadlinesReady, eventsUnhandled *uint64

	// eventsFailing is the events that the handler has yet to handle and whose
	// delivery has failed at least once, or nil if no sample gives it. failing
	// is the commands and deadlines that are failing.
	eventsFailing *uint64

	failing                                        uint64
	eventsRecorded, eventsHandled, commandsHandled summedRate

	// bindings is the number of instances bound to each event stream, for an
	// aggregate, or queue, for a process, by ID.
	bindings map[string]uint64

	// unbound is the number of a process's instances that are in progress and
	// bound to no queue.
	unbound uint64
}

// count adds v to the count that c points to, making it first if there is none.
func count(c **uint64, v uint64) {
	if *c == nil {
		*c = new(uint64)
	}
	**c += v
}

// figures is what the combined samples of a cluster say, in the form that an
// [Overview] is made from.
type figures struct {
	streams map[string]uint64

	// readyInQueue is the number of messages in each queue that are ready to be
	// delivered now and have never failed, by its ID, for each queue that a
	// node reports the ready commands or deadlines of.
	readyInQueue map[string]uint64

	failing        uint64
	eventsRecorded summedRate
	removed        summedRate
	handled        summedRate
	handlers       map[string]*handlerFigures
}

// figuresOf sorts the combined samples of a cluster by what they measure.
func figuresOf(samples []ClusterSample) figures {
	f := figures{
		streams:      map[string]uint64{},
		handlers:     map[string]*handlerFigures{},
		readyInQueue: map[string]uint64{},
	}

	handler := func(key *uuidpb.UUID) *handlerFigures {
		id := key.AsString()
		h, ok := f.handlers[id]
		if !ok {
			h = &handlerFigures{bindings: map[string]uint64{}}
			f.handlers[id] = h
		}
		return h
	}

	for _, s := range samples {
		v := valueOf(s.Message)

		switch m := s.Message.(type) {
		case *metricsgrpc.EventStreamLength:
			f.streams[m.GetSubject().GetEventStreamId().AsString()] = v

		// Each message that waits to be delivered is counted in one metric only:
		// as ready, as failing, or, for a deadline, as scheduled for later.
		case *metricsgrpc.QueueCommandsReady:
			f.readyInQueue[m.GetSubject().GetQueueId().AsString()] += v
		case *metricsgrpc.QueueDeadlinesReady:
			f.readyInQueue[m.GetSubject().GetQueueId().AsString()] += v
		case *metricsgrpc.QueueCommandsFailing:
			f.failing += v
		case *metricsgrpc.QueueDeadlinesFailing:
			f.failing += v
		case *metricsgrpc.QueueCommandsRemoved:
			f.removed.add(s)
		case *metricsgrpc.QueueDeadlinesRemoved:
			f.removed.add(s)

		// A handler's counts are added up over the subjects of its samples, which
		// are one for each message type, so that a handler's count is its total.
		case *metricsgrpc.HandlerCommandsReady:
			count(&handler(m.GetSubject().GetHandlerKey()).commandsReady, v)
		case *metricsgrpc.HandlerDeadlinesReady:
			count(&handler(m.GetSubject().GetHandlerKey()).deadlinesReady, v)
		case *metricsgrpc.HandlerEventStreamLag:
			// The events that the handler has yet to reach are its lag on each
			// stream, added up.
			count(&handler(m.GetSubject().GetHandlerKey()).eventsUnhandled, v)
		case *metricsgrpc.HandlerCommandsFailing:
			handler(m.GetSubject().GetHandlerKey()).failing += v
		case *metricsgrpc.HandlerDeadlinesFailing:
			handler(m.GetSubject().GetHandlerKey()).failing += v
		case *metricsgrpc.HandlerEventsFailing:
			count(&handler(m.GetSubject().GetHandlerKey()).eventsFailing, v)
		case *metricsgrpc.HandlerCommandsHandled:
			handler(m.GetSubject().GetHandlerKey()).commandsHandled.add(s)
			f.handled.add(s)
		case *metricsgrpc.HandlerDeadlinesHandled:
			f.handled.add(s)
		case *metricsgrpc.HandlerEventsRecorded:
			handler(m.GetSubject().GetHandlerKey()).eventsRecorded.add(s)
			f.eventsRecorded.add(s)
		case *metricsgrpc.HandlerEventsHandled:
			handler(m.GetSubject().GetHandlerKey()).eventsHandled.add(s)

		case *metricsgrpc.AggregateInstanceEventStreamBindings:
			subject := m.GetSubject()
			handler(subject.GetHandlerKey()).bindings[subject.GetEventStreamId().AsString()] += v
		case *metricsgrpc.ProcessInstanceQueueBindings:
			subject := m.GetSubject()
			if subject.HasQueueId() {
				handler(subject.GetHandlerKey()).bindings[subject.GetQueueId().AsString()] += v
			} else {
				handler(subject.GetHandlerKey()).unbound += v
			}
		}
	}

	return f
}

// metric returns the full name of the message that holds a metric.
func metric(m proto.Message) string {
	return string(proto.MessageName(m))
}

// kinds is how a handler type is named in an [Overview].
var kinds = map[configpb.HandlerType]string{
	configpb.HandlerType_HANDLER_TYPE_AGGREGATE:   "aggregate",
	configpb.HandlerType_HANDLER_TYPE_PROCESS:     "process",
	configpb.HandlerType_HANDLER_TYPE_INTEGRATION: "integration",
	configpb.HandlerType_HANDLER_TYPE_PROJECTION:  "projection",
}

// overviewOf returns the overview of a cluster at the time now, with charts
// that have no points, together with the latest value of each chart's number.
func overviewOf(now time.Time, nodes []Node) (Application, Overview, chartValues) {
	app, config := applicationOf(now, nodes)
	supported := Supported(now, nodes)
	coverage := Coverage(now, nodes)
	f := figuresOf(Combine(now, nodes))

	// coverageOf returns the lowest coverage of the metrics, or nil if every node
	// supports all of them.
	coverageOf := func(metrics ...proto.Message) *float64 {
		var lowest *float64
		for _, m := range metrics {
			if c, ok := coverage[metric(m)]; ok && (lowest == nil || c < *lowest) {
				lowest = &c
			}
		}
		return lowest
	}

	var (
		o Overview
		r = chartValues{handlers: map[string]*float64{}}
	)

	recorded := supported[metric(new(metricsgrpc.HandlerEventsRecorded))]
	streamed := supported[metric(new(metricsgrpc.EventStreamLength))]
	if recorded || streamed {
		o.Events = &EventsTile{}

		if streamed {
			o.Events.Streams = spreadOf(f.streams)
		}
		if recorded {
			o.Events.Rate = f.eventsRecorded.summed()
			o.Events.History = &Chart{Points: []ChartPoint{}}
		}

		o.Events.OneStream = everyNode(nodes, func(p *enginegrpc.WatchEngineResponse_Preamble) bool {
			return p.GetEventStreamModel().HasSingleEventStream()
		})
		o.Events.Coverage = coverageOf(
			new(metricsgrpc.HandlerEventsRecorded),
			new(metricsgrpc.EventStreamLength),
		)
		if o.Events.Rate != nil {
			r.events = o.Events.Rate.PerSecond
		}
	}

	// The tile counts the messages that are ready beside those that are
	// failing, which are counted apart, and the page adds the two.
	ready := supported[metric(new(metricsgrpc.QueueCommandsReady))] ||
		supported[metric(new(metricsgrpc.QueueDeadlinesReady))]
	removed := supported[metric(new(metricsgrpc.QueueCommandsRemoved))] ||
		supported[metric(new(metricsgrpc.QueueDeadlinesRemoved))]
	handledCommands := supported[metric(new(metricsgrpc.HandlerCommandsHandled))]
	handledDeadlines := supported[metric(new(metricsgrpc.HandlerDeadlinesHandled))]
	if ready || removed || handledCommands || handledDeadlines {
		o.Queues = &QueuesTile{Failing: f.failing}

		if ready {
			o.Queues.Queues = spreadOf(f.readyInQueue)
		}
		o.Queues.OneQueue = everyNode(nodes, func(p *enginegrpc.WatchEngineResponse_Preamble) bool {
			return p.GetQueueModel().HasSingleQueue()
		})

		// The messages that have been handled are the throughput, if all kinds of
		// them are reported, and, if not, those that are removed from the queues
		// are, and, if they are not either, the kind of message that is reported.
		switch {
		case handledCommands && handledDeadlines:
			o.Queues.Throughput = f.handled.summed()
			o.Queues.Counted = "handled"
		case removed:
			o.Queues.Throughput = f.removed.summed()
			o.Queues.Counted = "removed"
		case handledCommands:
			o.Queues.Throughput = f.handled.summed()
			o.Queues.Counted = "commands handled"
		case handledDeadlines:
			o.Queues.Throughput = f.handled.summed()
			o.Queues.Counted = "deadlines handled"
		}
		o.Queues.Coverage = coverageOf(
			new(metricsgrpc.QueueCommandsReady),
			new(metricsgrpc.QueueDeadlinesReady),
			new(metricsgrpc.QueueCommandsRemoved),
			new(metricsgrpc.QueueDeadlinesRemoved),
			new(metricsgrpc.QueueCommandsFailing),
			new(metricsgrpc.QueueDeadlinesFailing),
			new(metricsgrpc.HandlerCommandsHandled),
			new(metricsgrpc.HandlerDeadlinesHandled),
		)
		if o.Queues.Throughput != nil {
			o.Queues.History = &Chart{Points: []ChartPoint{}}
			r.throughput = o.Queues.Throughput.PerSecond
		}
	}

	if clustered(nodes) {
		o.Cluster = &ClusterTile{
			Nodes: membersOf(now, nodes),
			ReportsWorkloads: slices.ContainsFunc(nodes, func(n Node) bool {
				return n.Preamble.GetCluster().GetReportsWorkloads()
			}),
		}
	} else {
		// An engine that doesn't run as a cluster is the only node that the
		// Observer has of it.
		o.Engine = &EngineTile{}
		for _, n := range nodes {
			if n.Reporting(now) {
				m := memberOf(now, n)
				o.Engine.Node = &m
			}
		}
	}

	o.Handlers = handlerCards(config, supported, f, r.handlers)

	// A metric of handlers that only some of the nodes support lowers the coverage
	// of every card, because the nodes that don't support it leave it out of the
	// sums of every handler.
	var handlers *float64
	for name, c := range coverage {
		if !strings.HasPrefix(name, "dogma.metrics.v1alpha1.Queue") &&
			name != metric(new(metricsgrpc.EventStreamLength)) &&
			(handlers == nil || c < *handlers) {
			handlers = &c
		}
	}
	for i := range o.Handlers {
		o.Handlers[i].Coverage = handlers
	}

	o.Software = softwareOf(now, nodes)

	return app, o, r
}

// chartValues is the latest value of each number that a chart of an [Overview]
// shows the history of, at the moment that the overview was made.
type chartValues struct {
	// events is the events per second, or nil if it is unknown.
	events *float64

	// throughput is the messages per second that are removed from the queues, or
	// handled, or nil if it is unknown.
	throughput *float64

	// handlers is the events recorded or handled per second, for each handler
	// that has a chart, by key. It is nil for a handler whose rate is unknown.
	handlers map[string]*float64
}

// spreadOf returns the parts of a spread, sorted by ID.
func spreadOf(sizes map[string]uint64) []Spread {
	out := make([]Spread, 0, len(sizes))
	for id, size := range sizes {
		out = append(out, Spread{id, size})
	}
	slices.SortFunc(out, func(a, b Spread) int { return cmp.Compare(a.ID, b.ID) })
	return out
}

// membersOf returns the members of a cluster, sorted by node ID.
func membersOf(now time.Time, nodes []Node) []Member {
	byID := map[string]Node{}
	for _, n := range nodes {
		byID[n.Preamble.GetId().AsString()] = n
	}

	out := []Member{}
	for _, id := range Members(now, nodes) {
		key := id.AsString()
		live := Member{ID: key, Heartbeats: []float64{}}
		if n, ok := byID[key]; ok {
			live = memberOf(now, n)
		}
		out = append(out, live)
	}

	slices.SortFunc(out, func(a, b Member) int { return cmp.Compare(a.ID, b.ID) })
	return out
}

// memberOf returns what the cluster view shows of a node that the Observer
// has.
func memberOf(now time.Time, n Node) Member {
	m := Member{
		ID:         n.Preamble.GetId().AsString(),
		Heartbeats: []float64{},
		Reporting:  n.Reporting(now),
	}

	if n.Preamble.GetCluster().GetReportsWorkloads() && n.Workloads != nil {
		owned := len(n.Workloads.GetWorkloads())
		m.Workloads = &owned
	}

	if n.Connected {
		for _, at := range n.Heartbeats {
			m.Heartbeats = append(m.Heartbeats, millisecondsBefore(now, at))
		}
		if !n.Deadline.IsZero() {
			m.Expiry = float64(n.Deadline.Sub(n.HeartbeatAt)) / float64(time.Millisecond)
		}
	}

	return m
}

// millisecondsBefore returns how long before now the time at was, in
// milliseconds. It is never negative.
func millisecondsBefore(now, at time.Time) float64 {
	return float64(max(0, now.Sub(at))) / float64(time.Millisecond)
}

// handlerCards returns the cards of the handlers of an application, and adds to
// handlerRates the latest value of each card's chart's number.
func handlerCards(
	app *configpb.Application,
	supported map[string]bool,
	f figures,
	handlerRates map[string]*float64,
) []HandlerCard {
	// The types are numbered in the order that the handlers are listed in.
	handlers := slices.SortedStableFunc(slices.Values(app.GetHandlers()), func(a, b *configpb.Handler) int {
		return cmp.Or(
			cmp.Compare(a.GetType(), b.GetType()),
			cmp.Compare(a.GetIdentity().GetName(), b.GetIdentity().GetName()),
		)
	})

	cards := []HandlerCard{}
	for _, h := range handlers {
		kind, ok := kinds[h.GetType()]
		if !ok {
			continue
		}

		key := h.GetIdentity().GetKey().AsString()
		figs := f.handlers[key]
		if figs == nil {
			figs = &handlerFigures{bindings: map[string]uint64{}}
		}

		card := HandlerCard{
			Key:      key,
			Name:     h.GetIdentity().GetName(),
			Kind:     kind,
			Disabled: h.GetIsDisabled(),

			MinimizesConcurrency: h.GetConcurrencyPreference() ==
				configpb.ConcurrencyPreference_CONCURRENCY_PREFERENCE_MINIMIZE,
			Summary: HandlerSummary{Failing: figs.failing},
		}
		s := &card.Summary

		var recorded *summedRate
		charted := "events"
		switch h.GetType() {
		case configpb.HandlerType_HANDLER_TYPE_AGGREGATE:
			s.QueuedMessages = figs.commandsReady
			recorded = &figs.eventsRecorded
			if supported[metric(new(metricsgrpc.AggregateInstanceEventStreamBindings))] {
				s.Bindings = bindingsOf(figs.bindings)

				var n uint64
				for _, b := range s.Bindings {
					n += b.Instances
				}
				s.Instances = &n
			}

		case configpb.HandlerType_HANDLER_TYPE_PROCESS:
			s.QueuedMessages = figs.deadlinesReady
			s.UnhandledEvents = figs.eventsUnhandled
			s.FailingEvents = figs.eventsFailing
			recorded = &figs.eventsHandled
			s.SchedulesDeadlines = routes(h, configpb.RouteType_ROUTE_TYPE_SCHEDULES_DEADLINE)
			if supported[metric(new(metricsgrpc.ProcessInstanceQueueBindings))] {
				s.Bindings = bindingsOf(figs.bindings)
				s.Unbound = figs.unbound
			}

		case configpb.HandlerType_HANDLER_TYPE_INTEGRATION:
			s.QueuedMessages = figs.commandsReady

			// An integration that records events has its events recorded charted,
			// and one that records none has its commands handled charted.
			recorded, charted = &figs.commandsHandled, "commands"
			if routes(h, configpb.RouteType_ROUTE_TYPE_RECORDS_EVENT) {
				recorded, charted = &figs.eventsRecorded, "events"
			}

		case configpb.HandlerType_HANDLER_TYPE_PROJECTION:
			s.UnhandledEvents = figs.eventsUnhandled
			s.FailingEvents = figs.eventsFailing
			recorded = &figs.eventsHandled
		}

		if recorded.samples > 0 {
			card.History = &Chart{Points: []ChartPoint{}}
			card.Charted = charted
			handlerRates[key] = recorded.rate()
		}

		cards = append(cards, card)
	}

	return cards
}

// bindingsOf returns the bindings of a handler that hold instances, sorted by
// ID.
func bindingsOf(instances map[string]uint64) []Binding {
	out := []Binding{}
	for id, n := range instances {
		if n > 0 {
			out = append(out, Binding{id, n})
		}
	}
	slices.SortFunc(out, func(a, b Binding) int { return cmp.Compare(a.ID, b.ID) })
	return out
}

// Recorder keeps the history that the charts of the cluster views show.
//
// The charts of a cluster view show how a number changed over the last minute,
// but the nodes report only its latest value, so the Observatory records it as
// the nodes report. Call [Recorder.Record] regularly, such as once a second, and
// ask for a view with [Recorder.View]. It is safe to use from several
// goroutines.
type Recorder struct {
	m        sync.Mutex
	clusters map[string]*history
}

// history is the charts of one cluster.
type history struct {
	events     *Trail
	throughput *Trail
	handlers   map[string]*Trail

	// nodeRates is the smoothed rate of each node, by the key of the handler.
	nodeRates map[string]map[string]float64

	// last is the overview of the latest moment at which a node of the cluster was
	// reporting, which is what a cluster whose nodes have all stopped shows. It is
	// nil if none has been.
	last *Overview

	// lastAt is the time at which last was recorded.
	lastAt time.Time
}

func newHistory() *history {
	return &history{
		events:     NewTrail(chartSpan),
		throughput: NewTrail(chartSpan),
		handlers:   map[string]*Trail{},

		nodeRates: map[string]map[string]float64{},
	}
}

// NewRecorder returns a Recorder that has recorded nothing.
func NewRecorder() *Recorder {
	return &Recorder{clusters: map[string]*history{}}
}

// Record adds the clusters' numbers at the time now to their histories, and
// forgets the history of a cluster that none of the nodes belong to. The nodes
// are those that [Observer.Nodes] returns. Times that are recorded must not go
// backward.
func (r *Recorder) Record(now time.Time, nodes []Node) {
	r.m.Lock()
	defer r.m.Unlock()

	clusters := clustersOf(nodes)

	for id := range r.clusters {
		if _, ok := clusters[id]; !ok {
			delete(r.clusters, id)
		}
	}

	for id, members := range clusters {
		_, o, rs := overviewOf(now, members)

		h, ok := r.clusters[id]
		if !ok {
			h = newHistory()
			r.clusters[id] = h
		}

		if readingOf(now, members).reads() {
			last := o
			h.last = &last
			h.lastAt = now
		}

		if rs.events != nil {
			h.events.Add(now, *rs.events)
		}
		if rs.throughput != nil {
			h.throughput.Add(now, *rs.throughput)
		}
		for key, rate := range rs.handlers {
			if rate == nil {
				continue
			}
			t, ok := h.handlers[key]
			if !ok {
				t = NewTrail(chartSpan)
				h.handlers[key] = t
			}
			t.Add(now, *rate)
		}

		h.smoothNodeRates(now, members, o.Handlers)
	}
}

// nodeRateHalfLife is the time in which the smoothed rate of a node closes half
// of its distance to the rate that the node has now.
const nodeRateHalfLife = 30 * time.Second

// smoothNodeRates moves the smoothed rate of each node of each integration and
// projection towards the rate that it has at the time now. A node that has no
// rate, such as one that has gone, moves towards zero.
func (h *history) smoothNodeRates(now time.Time, nodes []Node, cards []HandlerCard) {
	commands, events := handledByNode(now, nodes)

	// The Recorder is called once a second, so each call moves the rates by the
	// share of a half-life that a second is.
	alpha := 1 - math.Pow(0.5, float64(time.Second)/float64(nodeRateHalfLife))

	for _, card := range cards {
		var raw map[string]float64
		switch card.Kind {
		case "integration":
			raw = commands[card.Key]
		case "projection":
			raw = events[card.Key]
		default:
			continue
		}

		smoothed := h.nodeRates[card.Key]
		if smoothed == nil {
			smoothed = map[string]float64{}
			h.nodeRates[card.Key] = smoothed
		}

		for node, rate := range raw {
			if old, ok := smoothed[node]; ok {
				smoothed[node] = old + alpha*(rate-old)
			} else {
				smoothed[node] = rate
			}
		}

		for node, old := range smoothed {
			if _, ok := raw[node]; ok {
				continue
			}
			if smoothed[node] = old * (1 - alpha); smoothed[node] < 1e-9 {
				delete(smoothed, node)
			}
		}
	}
}

// handledByNode returns how many commands and how many events per second each
// node handles for each handler, by the key of the handler and then the ID of
// the node. A node reports a handler's count of each message type apart, so
// its rate for the handler is the sum of them. A node is left out of a
// handler's rates while the rate of any of those counts isn't known yet, as
// [Combine] leaves the sum of the nodes' rates unknown.
//
// The counts that the nodes report through WatchNodeMetrics are their own, so
// the rates are too. See [Combine], which adds them up.
func handledByNode(now time.Time, nodes []Node) (commands, events map[string]map[string]float64) {
	commands = map[string]map[string]float64{}
	events = map[string]map[string]float64{}

	for _, n := range contributors(now, nodes) {
		nodeCommands, nodeEvents := nodeRates{}, nodeRates{}

		for _, s := range n.Metrics.Samples {
			switch m := s.Message.(type) {
			case *metricsgrpc.HandlerCommandsHandled:
				nodeCommands.add(now, m.GetSubject().GetHandlerKey().AsString(), s)
			case *metricsgrpc.HandlerEventsHandled:
				nodeEvents.add(now, m.GetSubject().GetHandlerKey().AsString(), s)
			}
		}

		id := n.Preamble.GetId().AsString()
		nodeCommands.into(commands, id)
		nodeEvents.into(events, id)
	}

	return commands, events
}

// nodeRates is one node's rate for each handler, by the key of the handler.
// The rate is nil while the rate of any count that it adds up isn't known yet.
type nodeRates map[string]*float64

// add adds the rate of s to the rate of the handler with the given key.
func (r nodeRates) add(now time.Time, key string, s Sample) {
	rate, ok := s.perSecond(now)
	sum, seen := r[key]
	switch {
	case !ok:
		r[key] = nil
	case !seen:
		r[key] = &rate
	case sum != nil:
		*sum += rate
	}
}

// into puts each rate that is known into m, by the key of the handler and
// then the ID of the node.
func (r nodeRates) into(m map[string]map[string]float64, node string) {
	for key, rate := range r {
		if rate == nil {
			continue
		}
		if m[key] == nil {
			m[key] = map[string]float64{}
		}
		m[key][node] = *rate
	}
}

// View returns the cluster view of the cluster that has the given ID, at the
// time now. The nodes are those that [Observer.Nodes] returns. It returns false
// if none of the nodes belong to the cluster.
func (r *Recorder) View(now time.Time, nodes []Node, cluster string) (ClusterView, bool) {
	members := clustersOf(nodes)[cluster]
	if len(members) == 0 {
		return ClusterView{}, false
	}

	app, o, _ := overviewOf(now, members)
	supported := Supported(now, members)

	r.m.Lock()
	defer r.m.Unlock()

	h := r.clusters[cluster]
	if h == nil {
		h = newHistory()
	}

	// A cluster whose nodes have all stopped reporting keeps its shape, with what
	// it showed when a node last reported, and nothing in it current.
	down := false

	// The charts are drawn as of the time that they were recorded until, which is now
	// unless the cluster is down. A cluster that is down has charts that stand still,
	// as they were when a node last reported, so that they don't scroll away.
	chartAt := now
	if h.last != nil && !readingOf(now, members).reads() {
		o, down = downOf(*h.last), true
		chartAt = h.lastAt
	}

	if o.Events != nil && o.Events.History != nil {
		c := chartOf(chartAt, h.events)
		o.Events.History = &c
	}
	if o.Queues != nil && o.Queues.History != nil {
		c := chartOf(chartAt, h.throughput)
		o.Queues.History = &c
	}
	for i, card := range o.Handlers {
		if card.History != nil {
			if t, ok := h.handlers[card.Key]; ok {
				c := chartOf(chartAt, t)
				o.Handlers[i].History = &c
			}
		}

		var handled string
		switch card.Kind {
		case "integration":
			handled = metric(new(metricsgrpc.HandlerCommandsHandled))
		case "projection":
			handled = metric(new(metricsgrpc.HandlerEventsHandled))
		default:
			continue
		}
		if !supported[handled] {
			continue
		}

		rates := []NodeRate{}
		for node, rate := range h.nodeRates[card.Key] {
			rates = append(rates, NodeRate{node, rate})
		}
		slices.SortFunc(rates, func(a, b NodeRate) int { return cmp.Compare(a.Node, b.Node) })
		o.Handlers[i].Nodes = rates
	}

	return ClusterView{Application: app, Site: siteOf(members), Down: down, Overview: o}, true
}

// downOf returns the overview of a cluster that has no node reporting, from the
// overview that it had when a node last reported: every rate is unknown, because
// none can be derived any more, and no node is live. The result shares nothing
// that the caller changes with last.
func downOf(last Overview) Overview {
	if last.Events != nil {
		e := *last.Events
		if e.Rate != nil {
			e.Rate = &Rate{}
		}
		last.Events = &e
	}
	if last.Queues != nil {
		q := *last.Queues
		if q.Throughput != nil {
			q.Throughput = &Rate{}
		}
		last.Queues = &q
	}

	if last.Cluster != nil {
		last.Cluster = &ClusterTile{
			Nodes:            []Member{},
			ReportsWorkloads: last.Cluster.ReportsWorkloads,
		}
	}
	if last.Engine != nil {
		last.Engine = &EngineTile{}
	}
	last.Handlers = slices.Clone(last.Handlers)

	return last
}

// Series is what the charts of one cluster have recorded, oldest first.
type Series struct {
	// Events is the chart of the events tile, and Throughput that of the queues
	// tile.
	Events, Throughput []TrailPoint

	// Handlers is the chart of each handler that has one, by the handler's key.
	Handlers map[string][]TrailPoint
}

// Series returns what the charts of the cluster that has the given ID have
// recorded. It is empty if the Recorder has recorded nothing for the cluster.
func (r *Recorder) Series(cluster string) Series {
	r.m.Lock()
	defer r.m.Unlock()

	s := Series{Handlers: map[string][]TrailPoint{}}

	h := r.clusters[cluster]
	if h == nil {
		return s
	}

	s.Events = h.events.Points()
	s.Throughput = h.throughput.Points()
	for key, t := range h.handlers {
		s.Handlers[key] = t.Points()
	}

	return s
}

// chartOf returns the chart of a trail, as it is at the time now.
func chartOf(now time.Time, t *Trail) Chart {
	points := t.Points()

	c := Chart{Points: make([]ChartPoint, 0, len(points))}
	for _, p := range points {
		c.Points = append(c.Points, ChartPoint{
			At:    -millisecondsBefore(now, p.At),
			Value: p.Value,
		})
	}

	return c
}

// routes reports whether the handler has a route of the given type, such as
// one that records an event.
func routes(h *configpb.Handler, t configpb.RouteType) bool {
	for _, r := range h.GetRoutes() {
		if r.GetRouteType() == t {
			return true
		}
	}
	return false
}
