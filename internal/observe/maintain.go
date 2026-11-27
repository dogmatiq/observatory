package observe

import (
	"context"
	"time"
)

// Maintain keeps what the Observatory remembers up to date, once a second,
// until ctx is done: it records what o sees in r, for the charts, and forgets
// the clusters that have been idle for too long, as [Observer.ForgetIdle] does.
func Maintain(ctx context.Context, o *Observer, r *Recorder) {
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case now := <-ticker.C:
			r.Record(now, o.Nodes())
			o.ForgetIdle(now)
		}
	}
}
