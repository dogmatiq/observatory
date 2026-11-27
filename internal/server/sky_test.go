package server_test

import (
	"context"
	"encoding/json"
	"net/http"
	"slices"
	"testing"
	"testing/synctest"
	"time"

	"github.com/dogmatiq/protobuf/identitypb"
	"github.com/dogmatiq/protobuf/uuidpb"

	"github.com/dogmatiq/observatory/internal/observe"
	. "github.com/dogmatiq/observatory/internal/server"
)

func TestServerSky(t *testing.T) {
	const nilUUID = "00000000-0000-0000-0000-000000000000"

	// sky is what the Observatory knows in these tests: the statements
	// application, with the handlers account and ledger, at the eu-west site and
	// at no site.
	type sky struct {
		EuWest *uuidpb.UUID
	}

	withSky := func(t *testing.T, test func(t *testing.T, h http.Handler, s sky)) {
		synctest.Test(t, func(t *testing.T) {
			ctx, cancel := context.WithCancel(t.Context())
			defer cancel()

			o, r := observe.NewObserver(), observe.NewRecorder()
			s := sky{EuWest: uuidpb.Generate()}
			euWest := identitypb.Identity_builder{Name: "eu-west", Key: s.EuWest}.Build()
			statements := application("statements", "account", "ledger")

			connectNodeAt(t, ctx, o, uuidpb.Generate(), uuidpb.Generate(), euWest, statements)
			connectNode(t, ctx, o, uuidpb.Generate(), uuidpb.Generate(), statements)

			test(t, New(o, r), s)
		})
	}

	statements := application("statements").GetIdentity().GetKey().AsString()

	t.Run("GET /-/api/sky", func(t *testing.T) {
		t.Run("it gives each site, each application at it and each of its handlers", func(t *testing.T) {
			withSky(t, func(t *testing.T, h http.Handler, s sky) {
				w := get(h, "/-/api/sky")
				if w.Code != http.StatusOK {
					t.Fatalf("got status %d, want %d", w.Code, http.StatusOK)
				}

				var doc map[string]any
				if err := json.Unmarshal(w.Body.Bytes(), &doc); err != nil {
					t.Fatal(err)
				}

				if got := at(t, doc, "sites", s.EuWest.AsString(), "name"); got != "eu-west" {
					t.Fatalf("got site %v, want eu-west", got)
				}
				app := at(t, doc, "sites", s.EuWest.AsString(), "applications", statements).(map[string]any)
				if app["name"] != "statements" {
					t.Fatalf("got application %v, want statements", app["name"])
				}
				if _, ok := app["noSignal"]; ok {
					t.Fatalf("got noSignal on an application whose node is sending a signal")
				}
				account := at(t, app, "handlers", handlerKey(0).AsString()).(map[string]any)
				if account["name"] != "account" || account["kind"] != "aggregate" || account["failing"] != 0.0 {
					t.Fatalf("got handler %v, want account, an aggregate with nothing failing", account)
				}
				if _, ok := account["rate"]; ok {
					t.Fatalf("got a rate for a handler that no node reports one for")
				}
			})
		})

		t.Run("it gives the applications at no site under the nil UUID, with no name", func(t *testing.T) {
			withSky(t, func(t *testing.T, h http.Handler, _ sky) {
				var doc map[string]any
				if err := json.Unmarshal(get(h, "/-/api/sky").Body.Bytes(), &doc); err != nil {
					t.Fatal(err)
				}

				site := at(t, doc, "sites", nilUUID).(map[string]any)
				if _, ok := site["name"]; ok {
					t.Fatalf("got a name for the applications at no site: %v", site["name"])
				}
				if got := at(t, site, "applications", statements, "name"); got != "statements" {
					t.Fatalf("got application %v, want statements", got)
				}
			})
		})
	})

	t.Run("GET /-/api/sky/watch", func(t *testing.T) {
		t.Run("it is the whole document, then synced", func(t *testing.T) {
			withSky(t, func(t *testing.T, h http.Handler, s sky) {
				ctx, cancel := context.WithCancel(t.Context())
				defer cancel()

				w := startStream(ctx, h, "/-/api/sky/watch")
				synctest.Wait()

				events := w.events(t)
				if got, want := names(events), []string{"changed", "synced"}; !slices.Equal(got, want) {
					t.Fatalf("got events %v, want %v", got, want)
				}
				if got := at(t, events[0].Data, "sites", s.EuWest.AsString(), "name"); got != "eu-west" {
					t.Fatalf("got site %v, want eu-west", got)
				}

				w.Cancel()
				<-w.Done
			})
		})

		t.Run("it sends nothing more while nothing changes", func(t *testing.T) {
			withSky(t, func(t *testing.T, h http.Handler, _ sky) {
				ctx, cancel := context.WithCancel(t.Context())
				defer cancel()

				w := startStream(ctx, h, "/-/api/sky/watch")
				synctest.Wait()
				time.Sleep(3 * time.Second)
				synctest.Wait()

				if got := since(w.events(t), "synced"); len(got) != 0 {
					t.Fatalf("got events %v after synced, want none", names(got))
				}

				w.Cancel()
				<-w.Done
			})
		})
	})
}
