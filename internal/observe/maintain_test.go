package observe_test

import (
	"context"
	"testing"
	"testing/synctest"
	"time"

	"github.com/dogmatiq/protobuf/metricsgrpc"
	"github.com/dogmatiq/protobuf/uuidpb"
	"google.golang.org/protobuf/proto"

	. "github.com/dogmatiq/observatory/internal/observe"
)

func TestMaintain(t *testing.T) {
	t.Run("it forgets a cluster whose nodes have not reported for three days", func(t *testing.T) {
		synctest.Test(t, func(t *testing.T) {
			ctx, cancel := context.WithCancel(t.Context())
			defer cancel()

			o := NewObserver()
			go Maintain(ctx, o, NewRecorder())

			c := connect(ctx, o)
			send(t, c, preamble(uuidpb.Generate(), uuidpb.Generate(), 0))
			c.Feed.End(nil)
			<-c.Done

			time.Sleep(3*24*time.Hour - time.Second)
			synctest.Wait()
			only(t, o)

			time.Sleep(time.Second)
			synctest.Wait()
			if got := len(o.Nodes()); got != 0 {
				t.Fatalf("unexpected number of nodes: got %d, want 0", got)
			}
		})
	})

	t.Run("it records the nodes' rates for the charts each second", func(t *testing.T) {
		synctest.Test(t, func(t *testing.T) {
			ctx, cancel := context.WithCancel(t.Context())
			defer cancel()

			o, r := NewObserver(), NewRecorder()
			c, q := uuidpb.Generate(), uuidpb.Generate()

			n := startApp(t, ctx, o, c, appOf("statements", uuidpb.Generate()),
				name(new(metricsgrpc.QueueCommandsRemoved)),
			)
			removed := func(v uint64) proto.Message {
				return metricsgrpc.QueueCommandsRemoved_builder{Subject: queueSubject(q), CumulativeCount: new(v)}.Build()
			}
			n.sample(t, 1, removed(0))
			time.Sleep(10 * time.Second)
			n.sample(t, 2, removed(30))

			go Maintain(ctx, o, r)
			time.Sleep(3 * time.Second)
			synctest.Wait()

			if got := len(r.Series(c.AsString()).Throughput); got != 3 {
				t.Fatalf("unexpected number of points: got %d, want 3", got)
			}

			cancel()
			<-n.Engine.Done
		})
	})
}
