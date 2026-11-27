// Command observatory runs the Dogma Observatory: it accepts the tunnels of the
// engines that it observes, and serves its page and the API that the page
// reads.
//
// It serves plain HTTP, on the port that the HTTP_LISTEN_PORT environment
// variable gives; ENVIRONMENT.md describes it. A proxy or load balancer in front
// of it terminates TLS, so that an engine's tunnel and a browser both reach it
// over HTTPS. It serves:
//
//   - the engines' tunnels, at /-/tunnel;
//   - the API, at /-/api/;
//   - the page, at every other address.
package main

import (
	"context"
	"errors"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/dogmatiq/ferrite"

	"github.com/dogmatiq/observatory/internal/observe"
	"github.com/dogmatiq/observatory/internal/page"
	"github.com/dogmatiq/observatory/internal/server"
	"github.com/dogmatiq/observatory/internal/tunnel"
)

// version is the version of the Observatory, which the makefile sets when it
// builds a binary.
var version = "(unknown)"

var httpListenPort = ferrite.
	NetworkPort("HTTP_LISTEN_PORT", "the port to listen on for HTTP requests").
	WithDefault("8080").
	Required()

func main() {
	ferrite.Init()

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	if err := run(ctx); err != nil {
		log.Fatal(err)
	}
}

func run(ctx context.Context) error {
	observer := observe.NewObserver()
	recorder := observe.NewRecorder()
	go observe.Maintain(ctx, observer, recorder)

	address := net.JoinHostPort("", httpListenPort.Value())

	mux := http.NewServeMux()
	mux.Handle("/-/tunnel", tunnel.Handler(ctx, observer))
	mux.Handle("/-/api/", server.New(observer, recorder))
	mux.Handle("/", page.Handler(page.Built()))

	srv := &http.Server{
		Addr:    address,
		Handler: mux,

		// The requests of the tunnels and of the page's streams last as long as
		// the Observatory runs, and end with it.
		BaseContext: func(net.Listener) context.Context { return ctx },

		// A client that is slow to send its request's headers is dropped, so
		// that it can't hold a connection open for ever.
		ReadHeaderTimeout: 10 * time.Second,
	}

	// On shutdown, the requests that are under way are given a few seconds to
	// end, which the tunnels and the streams do at once, because they end with
	// ctx. Any that are still open after that are closed.
	go func() {
		<-ctx.Done()
		stopped, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if srv.Shutdown(stopped) != nil {
			srv.Close()
		}
	}()

	log.Printf("the Observatory %s is serving HTTP on %s", version, address)
	if err := srv.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		return err
	}

	return nil
}
