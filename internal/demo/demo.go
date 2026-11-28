// Package demo simulates a cluster of an application that runs on an engine, so
// that the user interface can be developed and tried without one.
//
// The simulated application is the prototype's example: an account aggregate, a
// statement schedule process, a mailer integration and a balances projection.
// Its numbers move the way those of a busy cluster do, and some of its messages
// fail now and then.
package demo

import (
	"context"
	"encoding/binary"
	"fmt"
	"math"
	"math/rand/v2"
	"strings"
	"sync"
	"time"

	"github.com/dogmatiq/protobuf/configpb"
	"github.com/dogmatiq/protobuf/enginegrpc"
	"github.com/dogmatiq/protobuf/identitypb"
	"github.com/dogmatiq/protobuf/metricsgrpc"
	"github.com/dogmatiq/protobuf/uuidpb"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/types/known/durationpb"
	"google.golang.org/protobuf/types/known/timestamppb"

	"github.com/dogmatiq/observatory/internal/observe"
)

const (
	// nodeCount is the number of nodes that the cluster has when they are all up.
	nodeCount = 7

	// workloadCount is the number of workloads that the nodes that are up share.
	workloadCount = 10

	// steadyNodes is how many of the nodes never go down. The others go down and
	// come back, one after another, so that the number of nodes changes.
	steadyNodes = 3

	// engineName and engineVersion are the name and the version of the
	// simulated engine, as its nodes describe it.
	engineName    = "demo"
	engineVersion = "1.0.0"

	// applicationVersion is the version of the simulated application.
	applicationVersion = "2026.11.24"
)

// heartbeatIntervals is how often each node sends a heartbeat. They differ, as
// they do between real nodes, so the heartbeats don't arrive in step.
var heartbeatIntervals = []time.Duration{
	2 * time.Second,
	3 * time.Second,
	5 * time.Second,
	2 * time.Second,
	3 * time.Second,
	4 * time.Second,
	5 * time.Second,
}

const (
	// heartbeatExpiry is how long after a node sends a heartbeat the heartbeat
	// expires. It exceeds the longest of the nodes' intervals.
	heartbeatExpiry = 15 * time.Second

	// measureInterval is how often the cluster's numbers move, and how often a
	// node reports them.
	measureInterval = time.Second
)

// Run simulates a cluster of seven nodes, and connects each of them to o. Four
// of them go down for a while, now and then, and come back, so that the number
// of nodes, and the workloads that each owns, change.
//
// If combinations is true, it also simulates a cluster of one node for each
// combination of what the nodes can report that the events tile is made from, and
// for each that the queues tile is made from, so that each tile can be seen for
// each. Each of those clusters is named by its tile and what its node reports.
//
// It returns when ctx ends, or when a node can't be served.
func Run(ctx context.Context, o *observe.Observer, combinations, universe bool) error {
	// The cluster of the example application is at a site, which the page names
	// wherever it names the application. The others are at none.
	statements := newCluster("statements", nodeCount, nil)
	statements.site = identity("eu-west", uuidpb.Generate())

	clusters := []*cluster{statements}
	if combinations {
		clusters = append(clusters, combinationClusters()...)
	}
	if universe {
		clusters = append(clusters, universeClusters(statements)...)
	}

	ctx, cancel := context.WithCancel(ctx)
	defer cancel()

	var (
		wg   sync.WaitGroup
		once sync.Once
		err  error
	)

	for _, c := range clusters {
		wg.Go(func() { c.run(ctx) })

		for i := range c.nodes {
			wg.Go(func() {
				if e := c.runNode(ctx, o, i); e != nil {
					once.Do(func() { err = e })
					cancel()
				}
			})
		}
	}

	wg.Wait()
	return err
}

// universeClusters returns the clusters of a universe of several sites and
// applications, beside the example application's cluster at eu-west, so that
// the navigation between them can be tried: billing and notifications at
// eu-west, statements and billing at us-east and at staging, and reports at no
// site and at us-east, so that an application runs both at a site and at none.
// Each application has the same key at every site.
func universeClusters(statements *cluster) []*cluster {
	euWest := statements.site
	usEast := identity("us-east", uuidpb.Generate())
	staging := identity("staging", uuidpb.Generate())

	billing := uuidpb.Generate()
	reports := uuidpb.Generate()
	n := uint64(0)
	at := func(name string, key *uuidpb.UUID, site *identitypb.Identity, nodes int, t temper) *cluster {
		n++
		c := newCluster(name, nodes, []proto.Message{})
		c.app.SetIdentity(identity(name, key))
		c.site = site
		c.randomness = rand.New(rand.NewPCG(n, 11))
		t.salt = 100 + n
		c.temper = t
		return c
	}

	// Each has a temper of its own: some fail now and then, on rhythms that
	// don't line up, one never does, and their backlogs are of different sizes.
	return []*cluster{
		at("billing", billing, euWest, 3, temper{period: 110, phase: 30, busy: 30, scale: 3}),
		at("notifications", uuidpb.Generate(), euWest, 2, temper{period: 70, phase: 50, scale: 1, calm: true}),
		at("statements", statements.app.GetIdentity().GetKey(), usEast, 3, temper{period: 160, phase: 90, busy: 40, scale: 8}),
		at("billing", billing, usEast, 3, temper{period: 90, phase: 10, busy: 25, scale: 2}),
		at("statements", statements.app.GetIdentity().GetKey(), staging, 1, temper{period: 240, phase: 200, busy: 20, scale: 1}),
		at("billing", billing, staging, 1, temper{period: 300, phase: 0, scale: 1, calm: true}),
		at("reports", reports, nil, 1, temper{period: 130, phase: 70, busy: 35, scale: 20}),
		at("reports", reports, usEast, 1, temper{period: 150, phase: 20, busy: 30, scale: 5}),
	}
}

// An ingredient is something that a tile is made from, which the nodes of a
// cluster may report, with the metrics that they leave out if they don't.
type ingredient struct {
	name string
	left []proto.Message
}

// combinationClusters returns a cluster for each combination of what the nodes
// report that the events tile is made from, which is the rate of events and the
// length of the event streams, and for each combination of what the queues tile
// is made from, which is the number of messages in the queues that are ready,
// the removal of messages from them, the commands that handlers have handled and
// the deadlines that they have handled. Each cluster has one node, which always
// reports everything else.
func combinationClusters() []*cluster {
	out := combinationsOf("Events", []ingredient{
		{"rate", []proto.Message{new(metricsgrpc.HandlerEventsRecorded)}},
		{"streams", []proto.Message{new(metricsgrpc.EventStreamLength)}},
	})

	return append(out, combinationsOf("Queues", []ingredient{
		{"sizes", []proto.Message{
			new(metricsgrpc.QueueCommandsReady),
			new(metricsgrpc.QueueDeadlinesReady),
		}},
		{"removals", []proto.Message{
			new(metricsgrpc.QueueCommandsRemoved),
			new(metricsgrpc.QueueDeadlinesRemoved),
		}},
		{"commands handled", []proto.Message{new(metricsgrpc.HandlerCommandsHandled)}},
		{"deadlines handled", []proto.Message{new(metricsgrpc.HandlerDeadlinesHandled)}},
	})...)
}

// combinationsOf returns a cluster of one node for each combination of whether
// the node reports each of the parts. A cluster is named for the tile, and then
// the parts that its node reports, such as "Queues: sizes, removals".
func combinationsOf(tile string, parts []ingredient) []*cluster {
	var out []*cluster
	for combination := range 1 << len(parts) {
		var (
			reported []string
			left     = []proto.Message{}
		)
		for i, p := range parts {
			if combination&(1<<i) != 0 {
				reported = append(reported, p.name)
			} else {
				left = append(left, p.left...)
			}
		}

		name := tile + ": nothing"
		if len(reported) > 0 {
			name = tile + ": " + strings.Join(reported, ", ")
		}
		out = append(out, newCluster(name, 1, left))
	}

	return out
}

// cluster is the simulated cluster, which the nodes report on.
type cluster struct {
	id         *uuidpb.UUID
	app        *configpb.Application
	site       *identitypb.Identity
	nodes      []*uuidpb.UUID
	streams    [2]*uuidpb.UUID
	commandsQ  *uuidpb.UUID
	deadlinesQ *uuidpb.UUID
	account    *uuidpb.UUID
	schedule   *uuidpb.UUID
	mailer     *uuidpb.UUID
	balances   *uuidpb.UUID
	archive    *uuidpb.UUID

	// reconciliation is a process that schedules no deadlines.
	reconciliation *uuidpb.UUID

	// openAccount, accountOpened, statementDue and sendStatement are the IDs of
	// the application's message types. The account handles openAccount and
	// records accountOpened. The schedule schedules statementDue and executes
	// sendStatement, which the mailer handles.
	openAccount, accountOpened, statementDue, sendStatement *uuidpb.UUID

	randomness *rand.Rand
	m          sync.Mutex

	// live is whether each node is up. The nodes that are up share the workloads,
	// and changed is closed, and replaced, each time that it changes.
	live         []bool
	workloadKeys []*uuidpb.UUID
	changed      chan struct{}

	ticks       int
	accumulated map[string]float64
	totals      map[string]uint64

	// shares is, for each running total, how much of it each node has counted.
	// A node's share only grows.
	shares map[string][]float64
	state  state

	// profile is the index in [profiles] of what the nodes support now, unless
	// fixed is set.
	profile int

	// fixed, if it is not nil, is what the nodes never support, in place of the
	// profiles.
	fixed []proto.Message

	// temper is how the cluster's failures and backlogs behave.
	temper temper
}

// temper is how a simulated cluster behaves, so that the clusters of a universe
// don't all fail at once, with the same numbers.
type temper struct {
	// period is how many ticks the cluster's failures take to come round again,
	// and phase how far into that round the cluster starts.
	period, phase int

	// calm is true for a cluster that never fails.
	calm bool

	// busy is the share of each period, in percent, in which the cluster's
	// failures come round, from its start; it is quiet for the rest.
	busy int

	// scale is how much larger its backlogs are than the example's.
	scale int

	// salt makes its nodes go down and come back on a rhythm of their own.
	salt uint64
}

// deadlinesReady returns the number of the cluster's deadlines whose scheduled
// time has arrived and that aren't failing, which is a fifth of the deadlines
// that aren't failing, as most are scheduled ahead.
func (c *cluster) deadlinesReady() int {
	return c.state.deadlinesQueued / 5
}

// state is the part of the cluster's state that is a number at a moment, not a
// running total.
type state struct {
	// commandsQueued and deadlinesQueued are the commands and the deadlines that
	// wait and aren't failing, and failing and failingDeadlines are those that
	// are failing, so that each one that waits is counted once.
	commandsQueued, deadlinesQueued int
	failing, failingDeadlines       int

	// failingEvents is the events that the balances projection is failing to
	// handle, which are among the events that it has yet to handle.
	failingEvents int

	eventsPending int

	// reconciling is the number of instances of the reconciliation process that
	// are in progress.
	reconciling int
}

// newCluster returns a cluster of the given number of nodes that runs an
// application of the given name. If fixed is not nil, its nodes never support the
// metrics in it, and all the others, and the profiles are not used.
func newCluster(name string, nodes int, fixed []proto.Message) *cluster {
	c := &cluster{
		fixed:          fixed,
		id:             uuidpb.Generate(),
		streams:        [2]*uuidpb.UUID{uuidpb.Generate(), uuidpb.Generate()},
		commandsQ:      uuidpb.Generate(),
		deadlinesQ:     uuidpb.Generate(),
		account:        uuidpb.Generate(),
		schedule:       uuidpb.Generate(),
		mailer:         uuidpb.Generate(),
		balances:       uuidpb.Generate(),
		archive:        uuidpb.Generate(),
		reconciliation: uuidpb.Generate(),
		openAccount:    uuidpb.Generate(),
		accountOpened:  uuidpb.Generate(),
		statementDue:   uuidpb.Generate(),
		sendStatement:  uuidpb.Generate(),
		randomness:     rand.New(rand.NewPCG(1, 2)),
		accumulated:    map[string]float64{},
		totals:         map[string]uint64{},
		shares:         map[string][]float64{},
		state:          state{deadlinesQueued: 19},
		temper:         temper{period: 40, busy: 100, scale: 1, salt: 7},
	}

	for range nodes {
		c.nodes = append(c.nodes, uuidpb.Generate())
		c.live = append(c.live, true)
	}
	for range workloadCount {
		c.workloadKeys = append(c.workloadKeys, uuidpb.Generate())
	}
	c.changed = make(chan struct{})

	handles := func(id *uuidpb.UUID, t configpb.RouteType) *configpb.Route {
		return configpb.Route_builder{MessageTypeId: id, RouteType: t}.Build()
	}
	c.app = configpb.Application_builder{
		Identity: identity(name, uuidpb.Generate()),
		Version:  applicationVersion,
		Handlers: []*configpb.Handler{
			handler("account", c.account, configpb.HandlerType_HANDLER_TYPE_AGGREGATE,
				handles(c.openAccount, configpb.RouteType_ROUTE_TYPE_HANDLES_COMMAND),
				handles(c.accountOpened, configpb.RouteType_ROUTE_TYPE_RECORDS_EVENT),
			),
			handler("statement-schedule", c.schedule, configpb.HandlerType_HANDLER_TYPE_PROCESS,
				handles(c.accountOpened, configpb.RouteType_ROUTE_TYPE_HANDLES_EVENT),
				handles(c.statementDue, configpb.RouteType_ROUTE_TYPE_SCHEDULES_DEADLINE),
				handles(c.sendStatement, configpb.RouteType_ROUTE_TYPE_EXECUTES_COMMAND),
			),
			minimizingHandler("mailer", c.mailer, configpb.HandlerType_HANDLER_TYPE_INTEGRATION,
				handles(c.sendStatement, configpb.RouteType_ROUTE_TYPE_HANDLES_COMMAND),
			),
			handler("balances", c.balances, configpb.HandlerType_HANDLER_TYPE_PROJECTION,
				handles(c.accountOpened, configpb.RouteType_ROUTE_TYPE_HANDLES_EVENT),
			),
			handler("archive", c.archive, configpb.HandlerType_HANDLER_TYPE_PROJECTION,
				handles(c.accountOpened, configpb.RouteType_ROUTE_TYPE_HANDLES_EVENT),
			),
			handler("reconciliation", c.reconciliation, configpb.HandlerType_HANDLER_TYPE_PROCESS,
				handles(c.accountOpened, configpb.RouteType_ROUTE_TYPE_HANDLES_EVENT),
			),
		},
		MessageTypes: []*configpb.MessageType{
			messageType(c.openAccount, "OpenAccount", configpb.MessageKind_MESSAGE_KIND_COMMAND),
			messageType(c.accountOpened, "AccountOpened", configpb.MessageKind_MESSAGE_KIND_EVENT),
			messageType(c.statementDue, "StatementDue", configpb.MessageKind_MESSAGE_KIND_DEADLINE),
			messageType(c.sendStatement, "SendStatement", configpb.MessageKind_MESSAGE_KIND_COMMAND),
		},
	}.Build()

	return c
}

func identity(name string, key *uuidpb.UUID) *identitypb.Identity {
	return identitypb.Identity_builder{Name: name, Key: key}.Build()
}

func handler(
	name string,
	key *uuidpb.UUID,
	t configpb.HandlerType,
	routes ...*configpb.Route,
) *configpb.Handler {
	return configpb.Handler_builder{
		Identity: identity(name, key),
		Type:     t,
		Routes:   routes,
	}.Build()
}

// minimizingHandler is a handler that asks the engine to minimize concurrency.
func minimizingHandler(
	name string,
	key *uuidpb.UUID,
	t configpb.HandlerType,
	routes ...*configpb.Route,
) *configpb.Handler {
	return configpb.Handler_builder{
		Identity:              identity(name, key),
		Type:                  t,
		Routes:                routes,
		ConcurrencyPreference: configpb.ConcurrencyPreference_CONCURRENCY_PREFERENCE_MINIMIZE,
	}.Build()
}

// messageType describes one of the application's message types, in the
// "statements" package.
func messageType(id *uuidpb.UUID, name string, kind configpb.MessageKind) *configpb.MessageType {
	return configpb.MessageType_builder{
		Id:            id,
		Name:          name,
		QualifiedName: "statements." + name,
		Kind:          kind,
	}.Build()
}

// run moves the cluster's numbers once for each measureInterval, until ctx ends.
func (c *cluster) run(ctx context.Context) {
	ticker := time.NewTicker(measureInterval)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			c.advance()
		}
	}
}

// grow adds an amount that may be a fraction of one to a running total, which
// only counts whole numbers.
func (c *cluster) grow(name string, amount float64) uint64 {
	c.accumulated[name] += amount
	whole := math.Floor(c.accumulated[name])
	c.accumulated[name] -= whole
	c.totals[name] += uint64(whole)

	// Each node that is up counts a part of what happened, in proportion to the
	// workloads that it owns.
	if c.shares[name] == nil {
		c.shares[name] = make([]float64, len(c.nodes))
	}
	weights := c.weights()
	var all int
	for _, w := range weights {
		all += w
	}
	if all > 0 {
		for i, w := range weights {
			c.shares[name][i] += whole * float64(w) / float64(all)
		}
	}

	return uint64(whole)
}

// walk moves a number up or down by one or two now and then, within limits.
func (c *cluster) walk(n, low, high int) int {
	switch r := c.randomness.IntN(10); {
	case r < 3:
		n -= 1 + c.randomness.IntN(2)
	case r > 6:
		n += 1 + c.randomness.IntN(2)
	}
	return max(low, min(high, n))
}

// advance moves the cluster's numbers on by one measureInterval.
func (c *cluster) advance() {
	c.m.Lock()
	defer c.m.Unlock()

	c.ticks++
	t := float64(c.ticks)
	if c.fixed == nil {
		c.profile = profileAt(c.ticks)
	}

	// The rate of events swells and falls away over a few minutes.
	events := math.Max(0, 5+3*math.Sin(t/25)+c.randomness.Float64()*2)
	recorded := c.grow("recorded.account", events)
	c.grow("stream.0", float64(recorded)*0.63)
	c.grow("stream.1", float64(recorded)*0.37)

	c.grow("commands.account", events)
	c.grow("handled.schedule", events*0.8)
	c.grow("handled.balances", events)
	c.grow("handled.reconciliation", events*0.5)

	delivered := c.grow("commands.mailer", 0.4+c.randomness.Float64())
	scheduled := c.grow("deadlines.schedule", 0.8+c.randomness.Float64()*0.6)
	canceled := c.grow("canceled.schedule", 0.2*c.randomness.Float64())
	c.grow("ended.schedule", 0.3*c.randomness.Float64())

	c.grow("removed.commands", float64(recorded+delivered))
	c.grow("removed.deadlines", float64(scheduled+canceled))

	k := c.temper.scale
	c.state.commandsQueued = c.walk(c.state.commandsQueued, 0, 4*k)
	c.state.deadlinesQueued = c.walk(c.state.deadlinesQueued, 10, 30*k)
	c.state.eventsPending = c.walk(c.state.eventsPending, 0, 6*k)
	c.state.reconciling = c.walk(c.state.reconciling, 4, 14)

	// The failures come round once in each period of the cluster's temper,
	// which is forty seconds for the example, so that failures begin and end
	// often enough to watch. Commands for the mailer fail for the middle half of
	// it, more of them as it goes on; deadlines for the process fail for its
	// second half, so that the two overlap for a quarter of it and are alone for
	// a quarter each; and an event fails for the balances projection for its
	// first quarter, while nothing else is failing. They come round within the
	// busy share of the period, and the rest of it is quiet. A calm cluster never
	// fails.
	p := c.temper.period * c.temper.busy / 100
	at := (c.ticks + c.temper.phase) % c.temper.period
	c.state.failing, c.state.failingDeadlines, c.state.failingEvents = 0, 0, 0
	if !c.temper.calm && at < p {
		// One more fails every seven fortieths of the period, which is every seven
		// seconds for the example's.
		step := max(1, p*7/40)
		if at >= p/4 && at < 3*p/4 {
			c.state.failing = 1 + (at-p/4)/step
		}
		if at >= p/2 {
			c.state.failingDeadlines = 1 + (at-p/2)/step
		}
		if at < p/4 {
			c.state.failingEvents = 1
		}
	}
}

// supported is the metrics that each node reports, and whether it reports each
// one through WatchClusterMetrics, as a measure of the whole cluster, or through
// WatchNodeMetrics, as a count of its own.
var supported = []struct {
	message proto.Message
	cluster bool
}{
	{new(metricsgrpc.EventStreamLength), true},
	{new(metricsgrpc.QueueCommandsReady), true},
	{new(metricsgrpc.QueueDeadlinesReady), true},
	{new(metricsgrpc.QueueDeadlinesScheduled), true},
	{new(metricsgrpc.QueueCommandsFailing), true},
	{new(metricsgrpc.QueueDeadlinesFailing), true},
	{new(metricsgrpc.QueueCommandsRemoved), false},
	{new(metricsgrpc.QueueDeadlinesRemoved), false},
	{new(metricsgrpc.HandlerCommandsReady), true},
	{new(metricsgrpc.HandlerDeadlinesReady), true},
	{new(metricsgrpc.HandlerDeadlinesScheduled), true},
	{new(metricsgrpc.HandlerEventStreamLag), true},
	{new(metricsgrpc.HandlerCommandsFailing), true},
	{new(metricsgrpc.HandlerDeadlinesFailing), true},
	{new(metricsgrpc.HandlerEventsFailing), true},
	{new(metricsgrpc.HandlerCommandsHandled), false},
	{new(metricsgrpc.HandlerDeadlinesHandled), false},
	{new(metricsgrpc.HandlerDeadlinesCanceled), false},
	{new(metricsgrpc.HandlerEventsRecorded), false},
	{new(metricsgrpc.HandlerEventsHandled), false},
	{new(metricsgrpc.ProcessInstancesEnded), false},
	{new(metricsgrpc.AggregateInstanceEventStreamBindings), true},
	{new(metricsgrpc.ProcessInstanceQueueBindings), true},
}

// A profile is what the nodes support at a time, which is every metric but the
// ones that it leaves out. The cluster moves from one profile to the next, so
// that the user interface can be seen to respond as support begins and ends. A
// node that supports something different ends its call to the metrics API and
// makes it again.
var profiles = [][]proto.Message{
	// Everything.
	nil,

	// Only the rates of events and of removing messages, and no totals of them.
	{
		new(metricsgrpc.EventStreamLength),
		new(metricsgrpc.QueueCommandsReady),
		new(metricsgrpc.QueueDeadlinesReady),
		new(metricsgrpc.QueueDeadlinesScheduled),
	},

	// Only the totals, and none of the rates.
	{
		new(metricsgrpc.HandlerEventsRecorded),
		new(metricsgrpc.QueueCommandsRemoved),
		new(metricsgrpc.QueueDeadlinesRemoved),
	},

	// Nothing about instances, or about what each node handles.
	{
		new(metricsgrpc.AggregateInstanceEventStreamBindings),
		new(metricsgrpc.ProcessInstanceQueueBindings),
		new(metricsgrpc.HandlerCommandsHandled),
		new(metricsgrpc.HandlerEventsHandled),
	},
}

// The profile changes every profileInterval ticks, from the first change at
// profileStart.
const (
	profileStart    = 60
	profileInterval = 40
)

// profileAt returns the index of the profile that the nodes have after the given
// number of ticks.
func profileAt(ticks int) int {
	if ticks < profileStart {
		return 0
	}
	return ((ticks-profileStart)/profileInterval + 1) % len(profiles)
}

// supportedNow returns the metrics of [supported] that the nodes of the cluster
// support, as the indexes of them. c.m must be held.
func (c *cluster) supportedNow() []int {
	if c.fixed != nil {
		return supportedBy(c.fixed)
	}
	return supportedBy(profiles[c.profile])
}

// supportedBy returns the metrics of [supported] that are not in leftOut.
func supportedBy(leftOut []proto.Message) []int {
	var out []int
loop:
	for i, m := range supported {
		for _, left := range leftOut {
			if proto.MessageName(left) == proto.MessageName(m.message) {
				continue loop
			}
		}
		out = append(out, i)
	}
	return out
}

// indexOf returns the index of a metric in [supported].
func indexOf(m proto.Message) uint32 {
	name := proto.MessageName(m)
	for i, s := range supported {
		if proto.MessageName(s.message) == name {
			return uint32(i)
		}
	}
	panic("unsupported metric: " + string(name))
}

// reading is one sample that a node is ready to send.
type reading struct {
	metric  uint32
	subject string
	value   proto.Message
}

// readings returns what a node reports now.
func (c *cluster) readings(node int) []reading {
	c.m.Lock()
	defer c.m.Unlock()

	// The subject of a sample is made of the IDs of what it describes.
	var out []reading
	add := func(m proto.Message, ids ...*uuidpb.UUID) {
		var subject strings.Builder
		for _, id := range ids {
			subject.WriteString(id.AsString())
		}
		out = append(out, reading{indexOf(m), subject.String(), m})
	}
	part := func(name string) uint64 {
		if len(c.shares[name]) == 0 {
			return 0
		}
		return uint64(c.shares[name][node])
	}

	queue := func(id *uuidpb.UUID) *metricsgrpc.QueueSubject {
		return metricsgrpc.QueueSubject_builder{QueueId: id}.Build()
	}
	handlerMessageType := func(key, messageType *uuidpb.UUID) *metricsgrpc.HandlerMessageTypeSubject {
		return metricsgrpc.HandlerMessageTypeSubject_builder{HandlerKey: key, MessageTypeId: messageType}.Build()
	}
	handlerEventStream := func(key, id *uuidpb.UUID) *metricsgrpc.HandlerEventStreamSubject {
		return metricsgrpc.HandlerEventStreamSubject_builder{HandlerKey: key, EventStreamId: id}.Build()
	}

	for i, id := range c.streams {
		add(metricsgrpc.EventStreamLength_builder{
			Subject:   metricsgrpc.EventStreamSubject_builder{EventStreamId: id}.Build(),
			Watermark: new(c.totals[fmt.Sprintf("stream.%d", i)]),
		}.Build(), id)
	}

	// Each command or deadline that waits is counted once: a command as ready
	// or failing, and a deadline as scheduled ahead, ready or failing. None is
	// orphaned, because every message type has its handler.
	ready := c.deadlinesReady()
	scheduled := c.state.deadlinesQueued - ready
	add(metricsgrpc.QueueCommandsReady_builder{Subject: queue(c.commandsQ), CurrentCount: new(uint64(c.state.commandsQueued))}.Build(), c.commandsQ)
	add(metricsgrpc.QueueDeadlinesReady_builder{Subject: queue(c.deadlinesQ), CurrentCount: new(uint64(ready))}.Build(), c.deadlinesQ)
	add(metricsgrpc.QueueDeadlinesScheduled_builder{Subject: queue(c.deadlinesQ), CurrentCount: new(uint64(scheduled))}.Build(), c.deadlinesQ)
	add(metricsgrpc.QueueCommandsFailing_builder{Subject: queue(c.commandsQ), CurrentCount: new(uint64(c.state.failing))}.Build(), c.commandsQ)
	add(metricsgrpc.QueueDeadlinesFailing_builder{Subject: queue(c.deadlinesQ), CurrentCount: new(uint64(c.state.failingDeadlines))}.Build(), c.deadlinesQ)
	add(metricsgrpc.QueueCommandsRemoved_builder{Subject: queue(c.commandsQ), CumulativeCount: new(part("removed.commands"))}.Build(), c.commandsQ)
	add(metricsgrpc.QueueDeadlinesRemoved_builder{Subject: queue(c.deadlinesQ), CumulativeCount: new(part("removed.deadlines"))}.Build(), c.deadlinesQ)

	add(metricsgrpc.HandlerCommandsReady_builder{Subject: handlerMessageType(c.account, c.openAccount), CurrentCount: proto.Uint64(0)}.Build(), c.account, c.openAccount)
	add(metricsgrpc.HandlerCommandsReady_builder{Subject: handlerMessageType(c.mailer, c.sendStatement), CurrentCount: new(uint64(c.state.commandsQueued))}.Build(), c.mailer, c.sendStatement)
	add(metricsgrpc.HandlerCommandsFailing_builder{Subject: handlerMessageType(c.mailer, c.sendStatement), CurrentCount: new(uint64(c.state.failing))}.Build(), c.mailer, c.sendStatement)
	add(metricsgrpc.HandlerDeadlinesReady_builder{Subject: handlerMessageType(c.schedule, c.statementDue), CurrentCount: new(uint64(ready))}.Build(), c.schedule, c.statementDue)
	add(metricsgrpc.HandlerDeadlinesScheduled_builder{Subject: handlerMessageType(c.schedule, c.statementDue), CurrentCount: new(uint64(scheduled))}.Build(), c.schedule, c.statementDue)
	add(metricsgrpc.HandlerDeadlinesFailing_builder{Subject: handlerMessageType(c.schedule, c.statementDue), CurrentCount: new(uint64(c.state.failingDeadlines))}.Build(), c.schedule, c.statementDue)
	add(metricsgrpc.HandlerEventStreamLag_builder{Subject: handlerEventStream(c.schedule, c.streams[0]), Gauge: new(uint64(c.state.eventsPending))}.Build(), c.schedule, c.streams[0])
	add(metricsgrpc.HandlerEventStreamLag_builder{Subject: handlerEventStream(c.balances, c.streams[0]), Gauge: new(uint64(c.state.eventsPending/2 + c.state.failingEvents))}.Build(), c.balances, c.streams[0])
	add(metricsgrpc.HandlerEventsFailing_builder{Subject: handlerMessageType(c.balances, c.accountOpened), CurrentCount: new(uint64(c.state.failingEvents))}.Build(), c.balances, c.accountOpened)
	add(metricsgrpc.HandlerEventsFailing_builder{Subject: handlerMessageType(c.schedule, c.accountOpened), CurrentCount: proto.Uint64(0)}.Build(), c.schedule, c.accountOpened)
	add(metricsgrpc.HandlerEventsFailing_builder{Subject: handlerMessageType(c.reconciliation, c.accountOpened), CurrentCount: proto.Uint64(0)}.Build(), c.reconciliation, c.accountOpened)
	add(metricsgrpc.HandlerEventsFailing_builder{Subject: handlerMessageType(c.archive, c.accountOpened), CurrentCount: proto.Uint64(0)}.Build(), c.archive, c.accountOpened)

	add(metricsgrpc.HandlerCommandsHandled_builder{Subject: handlerMessageType(c.account, c.openAccount), CumulativeCount: new(part("commands.account"))}.Build(), c.account, c.openAccount)
	add(metricsgrpc.HandlerCommandsHandled_builder{Subject: handlerMessageType(c.mailer, c.sendStatement), CumulativeCount: new(part("commands.mailer"))}.Build(), c.mailer, c.sendStatement)
	add(metricsgrpc.HandlerDeadlinesHandled_builder{Subject: handlerMessageType(c.schedule, c.statementDue), CumulativeCount: new(part("deadlines.schedule"))}.Build(), c.schedule, c.statementDue)
	add(metricsgrpc.HandlerDeadlinesCanceled_builder{Subject: handlerMessageType(c.schedule, c.statementDue), CumulativeCount: new(part("canceled.schedule"))}.Build(), c.schedule, c.statementDue)
	add(metricsgrpc.ProcessInstancesEnded_builder{Subject: metricsgrpc.HandlerSubject_builder{HandlerKey: c.schedule}.Build(), CumulativeCount: new(part("ended.schedule"))}.Build(), c.schedule)
	add(metricsgrpc.HandlerEventsRecorded_builder{Subject: handlerMessageType(c.account, c.accountOpened), CumulativeCount: new(part("recorded.account"))}.Build(), c.account, c.accountOpened)
	add(metricsgrpc.HandlerEventsHandled_builder{Subject: handlerMessageType(c.schedule, c.accountOpened), CumulativeCount: new(part("handled.schedule"))}.Build(), c.schedule, c.accountOpened)
	add(metricsgrpc.HandlerEventsHandled_builder{Subject: handlerMessageType(c.balances, c.accountOpened), CumulativeCount: new(part("handled.balances"))}.Build(), c.balances, c.accountOpened)
	add(metricsgrpc.HandlerEventsHandled_builder{Subject: handlerMessageType(c.reconciliation, c.accountOpened), CumulativeCount: new(part("handled.reconciliation"))}.Build(), c.reconciliation, c.accountOpened)
	add(metricsgrpc.HandlerEventStreamLag_builder{Subject: handlerEventStream(c.reconciliation, c.streams[0]), Gauge: new(uint64(c.state.eventsPending / 3))}.Build(), c.reconciliation, c.streams[0])

	// The archive projection never has anything to do, so its chart is empty.
	add(metricsgrpc.HandlerEventsHandled_builder{Subject: handlerMessageType(c.archive, c.accountOpened), CumulativeCount: proto.Uint64(0)}.Build(), c.archive, c.accountOpened)
	add(metricsgrpc.HandlerEventStreamLag_builder{Subject: handlerEventStream(c.archive, c.streams[0]), Gauge: proto.Uint64(0)}.Build(), c.archive, c.streams[0])

	for i, instances := range []uint64{63, 37} {
		add(metricsgrpc.AggregateInstanceEventStreamBindings_builder{
			Subject: handlerEventStream(c.account, c.streams[i]), CurrentCount: new(instances),
		}.Build(), c.account, c.streams[i])
	}
	add(metricsgrpc.ProcessInstanceQueueBindings_builder{
		Subject:      metricsgrpc.HandlerQueueSubject_builder{HandlerKey: c.schedule, QueueId: c.deadlinesQ}.Build(),
		CurrentCount: new(uint64(c.state.deadlinesQueued)),
	}.Build(), c.schedule, c.deadlinesQ)

	// The reconciliation process schedules no deadlines, so its instances in
	// progress are bound to no queue.
	add(metricsgrpc.ProcessInstanceQueueBindings_builder{
		Subject:      metricsgrpc.HandlerQueueSubject_builder{HandlerKey: c.reconciliation}.Build(),
		CurrentCount: new(uint64(c.state.reconciling)),
	}.Build(), c.reconciliation)

	return out
}

// weights returns how many workloads each node owns. c.m must be held.
func (c *cluster) weights() []int {
	var up []int
	for i, ok := range c.live {
		if ok {
			up = append(up, i)
		}
	}

	weights := make([]int, len(c.nodes))
	if len(up) == 0 {
		return weights
	}

	// The workloads are dealt out to the nodes that are up, in turn.
	for w := range c.workloadKeys {
		weights[up[w%len(up)]]++
	}

	return weights
}

// setLive records that a node has come up or gone down, which changes who owns
// each workload, and tells the nodes. A node that comes up counts from zero, as
// a node that starts again does.
func (c *cluster) setLive(node int, up bool) {
	c.m.Lock()
	defer c.m.Unlock()

	if up && !c.live[node] {
		for _, shares := range c.shares {
			shares[node] = 0
		}
	}

	c.live[node] = up
	close(c.changed)
	c.changed = make(chan struct{})
}

// membership returns the nodes that are up, the workloads that a node owns, and a
// channel that is closed when either changes.
func (c *cluster) membership(node int) ([]*enginegrpc.ClusterNode, []*enginegrpc.ClusterWorkload, <-chan struct{}) {
	c.m.Lock()
	defer c.m.Unlock()

	var live []*enginegrpc.ClusterNode
	var up []int
	for i, ok := range c.live {
		if ok {
			live = append(live, enginegrpc.ClusterNode_builder{Id: c.nodes[i]}.Build())
			up = append(up, i)
		}
	}

	var owned []*enginegrpc.ClusterWorkload
	for w, key := range c.workloadKeys {
		if len(up) > 0 && up[w%len(up)] == node && c.live[node] {
			owned = append(owned, enginegrpc.ClusterWorkload_builder{Key: key}.Build())
		}
	}

	return live, owned, c.changed
}

// runNode runs one node of the cluster. A node that is not steady goes down
// after a while, for a while, and then comes back, again and again.
func (c *cluster) runNode(ctx context.Context, o *observe.Observer, node int) error {
	if node < steadyNodes {
		return c.serveNode(ctx, o, node)
	}

	// Each node has a rhythm of its own, which is the same on each run.
	r := rand.New(rand.NewPCG(uint64(node), c.temper.salt))
	seconds := func(from, spread int) time.Duration {
		return time.Duration(from+r.IntN(spread)) * time.Second
	}

	up := seconds(60, 40)

	for {
		upCtx, stop := context.WithTimeout(ctx, up)
		deadline, _ := upCtx.Deadline()
		err := c.serveNode(upCtx, o, node)
		stop()

		// A call that gRPC ends at the deadline can report it a moment before the
		// context does, which is the node going down as planned, and not a failure.
		if !time.Now().Before(deadline) {
			err = nil
		}

		c.setLive(node, false)

		if ctx.Err() != nil {
			return nil
		}
		if err != nil {
			return err
		}

		select {
		case <-ctx.Done():
			return nil
		case <-time.After(seconds(20, 25)):
		}

		up = seconds(45, 45)
		c.setLive(node, true)
	}
}

// serveNode runs one node of the cluster, with its gRPC server in this process,
// and serves it to o until ctx ends.
func (c *cluster) serveNode(ctx context.Context, o *observe.Observer, node int) error {
	listener, dialer := observe.InProcess()

	server := grpc.NewServer()
	enginegrpc.RegisterEngineAPIServer(server, &engineServer{c: c, node: node})
	metricsgrpc.RegisterMetricsAPIServer(server, &metricsServer{c: c, node: node})

	go server.Serve(listener)
	defer server.Stop()

	clients, err := observe.NewClients(dialer)
	if err != nil {
		return err
	}
	defer clients.Close()

	err = o.Serve(ctx, clients)
	if ctx.Err() != nil {
		return nil
	}
	return err
}

type engineServer struct {
	enginegrpc.UnimplementedEngineAPIServer
	c    *cluster
	node int
}

func (s *engineServer) WatchEngine(
	_ *enginegrpc.WatchEngineRequest,
	stream grpc.ServerStreamingServer[enginegrpc.WatchEngineResponse],
) error {
	c := s.c

	// The simulated engine runs as a cluster whose nodes divide its work into
	// workloads, and report them. It uses several event streams and several
	// queues.
	err := stream.Send(enginegrpc.WatchEngineResponse_builder{
		Preamble: enginegrpc.WatchEngineResponse_Preamble_builder{
			Id:          c.nodes[s.node],
			Description: "simulated node",
			Implementation: enginegrpc.WatchEngineResponse_Preamble_Implementation_builder{
				Name:    engineName,
				Version: engineVersion,
			}.Build(),
			Site:              c.site,
			Application:       c.app,
			HeartbeatInterval: durationpb.New(heartbeatIntervals[s.node]),
			Cluster: enginegrpc.WatchEngineResponse_Preamble_Cluster_builder{
				Id: c.id,
				Model: enginegrpc.ClusterModel_builder{
					SelfAssigningNodes: &enginegrpc.ClusterModel_SelfAssigningNodes{},
				}.Build(),
				ReportsLiveNodes: true,
				ReportsWorkloads: true,
			}.Build(),
			QueueModel: enginegrpc.QueueModel_builder{
				MultipleQueues: &enginegrpc.QueueModel_MultipleQueues{},
			}.Build(),
			EventStreamModel: enginegrpc.EventStreamModel_builder{
				MultipleEventStreams: &enginegrpc.EventStreamModel_MultipleEventStreams{},
			}.Build(),
		}.Build(),
	}.Build())
	if err != nil {
		return err
	}

	// membership tells the page which nodes are up, and which workloads this
	// node owns, now and each time that they change.
	changed, err := s.sendMembership(stream)
	if err != nil {
		return err
	}

	// The nodes start their heartbeats at different moments, so that they are
	// out of step from the first.
	select {
	case <-stream.Context().Done():
		return stream.Context().Err()
	case <-time.After(heartbeatIntervals[s.node] * time.Duration(s.node) / time.Duration(len(s.c.nodes))):
	}

	ticker := time.NewTicker(heartbeatIntervals[s.node])
	defer ticker.Stop()

	for {
		beat := enginegrpc.WatchEngineResponse_builder{
			Heartbeat: enginegrpc.WatchEngineResponse_Heartbeat_builder{
				SentAt:       timestamppb.Now(),
				ExpiresAfter: durationpb.New(heartbeatExpiry),
			}.Build(),
		}.Build()
		if err := stream.Send(beat); err != nil {
			return err
		}

		for waiting := true; waiting; {
			select {
			case <-stream.Context().Done():
				return stream.Context().Err()
			case <-changed:
				if changed, err = s.sendMembership(stream); err != nil {
					return err
				}
			case <-ticker.C:
				waiting = false
			}
		}
	}
}

// sendMembership sends the nodes that are up and the workloads that the node
// owns, and returns a channel that is closed when either changes.
func (s *engineServer) sendMembership(
	stream grpc.ServerStreamingServer[enginegrpc.WatchEngineResponse],
) (<-chan struct{}, error) {
	live, owned, changed := s.c.membership(s.node)

	for _, b := range []enginegrpc.WatchEngineResponse_builder{
		{LiveClusterNodes: enginegrpc.LiveClusterNodes_builder{Nodes: live}.Build()},
		{ClusterWorkloads: enginegrpc.ClusterWorkloads_builder{Workloads: owned}.Build()},
	} {
		if err := stream.Send(b.Build()); err != nil {
			return nil, err
		}
	}

	return changed, nil
}

type metricsServer struct {
	metricsgrpc.UnimplementedMetricsAPIServer
	c    *cluster
	node int
}

// WatchNodeMetrics reports the counts that the node has made of its own work.
func (s *metricsServer) WatchNodeMetrics(
	_ *metricsgrpc.WatchNodeMetricsRequest,
	stream grpc.ServerStreamingServer[metricsgrpc.WatchMetricsResponse],
) error {
	return s.watch(stream, false)
}

// WatchClusterMetrics reports the measures of the whole cluster.
func (s *metricsServer) WatchClusterMetrics(
	_ *metricsgrpc.WatchClusterMetricsRequest,
	stream grpc.ServerStreamingServer[metricsgrpc.WatchMetricsResponse],
) error {
	return s.watch(stream, true)
}

// watch reports the metrics that the node supports now, of those that it
// reports through WatchClusterMetrics if cluster is true, and through
// WatchNodeMetrics if it is false.
func (s *metricsServer) watch(
	stream grpc.ServerStreamingServer[metricsgrpc.WatchMetricsResponse],
	cluster bool,
) error {
	c := s.c

	c.m.Lock()
	profile := c.profile
	now := c.supportedNow()
	c.m.Unlock()

	// The metrics that the call reports, and the index of each in the list that
	// its preamble gives.
	var metrics []string
	indexes := map[uint32]uint32{}
	for _, i := range now {
		m := supported[i]
		if m.cluster != cluster {
			continue
		}
		indexes[uint32(i)] = uint32(len(metrics))
		metrics = append(metrics, string(proto.MessageName(m.message)))
	}

	err := stream.Send(metricsgrpc.WatchMetricsResponse_builder{
		Preamble: metricsgrpc.WatchMetricsResponse_Preamble_builder{
			Id:               c.nodes[s.node],
			ClusterId:        c.id,
			Application:      c.app,
			SupportedMetrics: metrics,
		}.Build(),
	}.Build())
	if err != nil {
		return err
	}

	// A node sends a sample only when the value changes.
	type series struct {
		metric  uint32
		subject string
	}
	sent := map[series][]byte{}

	ticker := time.NewTicker(measureInterval)
	defer ticker.Stop()

	for {
		revision := make([]byte, 8)
		binary.BigEndian.PutUint64(revision, uint64(time.Now().UnixNano()))

		// A node that supports something else now says so by making its call again.
		c.m.Lock()
		changed := c.profile != profile
		c.m.Unlock()
		if changed {
			return status.Error(codes.Unavailable, "the supported metrics changed")
		}

		for _, r := range c.readings(s.node) {
			index, ok := indexes[r.metric]
			if !ok {
				continue
			}

			value, err := proto.MarshalOptions{Deterministic: true}.Marshal(r.value)
			if err != nil {
				return err
			}

			k := series{index, r.subject}
			if old, ok := sent[k]; ok && string(old) == string(value) {
				continue
			}
			sent[k] = value

			sample := metricsgrpc.WatchMetricsResponse_Sample_builder{Revision: revision}.Build()
			if err := setMetric(sample, r.value); err != nil {
				return err
			}

			err = stream.Send(metricsgrpc.WatchMetricsResponse_builder{Sample: sample}.Build())
			if err != nil {
				return err
			}
		}

		select {
		case <-stream.Context().Done():
			return stream.Context().Err()
		case <-ticker.C:
		}
	}
}

// setMetric sets the case of a sample's metric oneof that holds messages of
// the type of m to m.
func setMetric(sample *metricsgrpc.WatchMetricsResponse_Sample, m proto.Message) error {
	r := sample.ProtoReflect()
	fields := r.Descriptor().Oneofs().ByName("metric").Fields()
	for i := range fields.Len() {
		f := fields.Get(i)
		if f.Message() != nil && f.Message().FullName() == m.ProtoReflect().Descriptor().FullName() {
			r.Set(f, protoreflect.ValueOfMessage(m.ProtoReflect()))
			return nil
		}
	}
	return fmt.Errorf("a sample has no case for %s", m.ProtoReflect().Descriptor().FullName())
}
