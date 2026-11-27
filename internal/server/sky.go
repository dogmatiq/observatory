package server

import (
	"net/http"
	"time"

	"github.com/dogmatiq/observatory/internal/observe"
)

// skyDocumentOf returns the state document of the stream of the sky, which is
// everything that the Observatory sees, as the package documentation describes
// it. An application has a signal while any of its clusters at the site does.
func skyDocumentOf(o *observe.Observer, r *observe.Recorder, now time.Time) map[string]any {
	sites := map[string]any{}

	for _, i := range o.Installations() {
		key, siteKey := noSite, ""
		if i.Site != nil {
			key, siteKey = i.Site.Key, i.Site.Key
		}

		site, ok := sites[key].(map[string]any)
		if !ok {
			site = map[string]any{"applications": map[string]any{}}
			if i.Site != nil {
				site["name"] = i.Site.Name
			}
			sites[key] = site
		}

		signal := false
		handlers := map[string]map[string]any{}
		rates := map[string]float64{}

		for _, c := range o.ClustersOf(now, siteKey, i.Application.Key) {
			view, ok := viewOf(o, r, now, c.ID)
			if !ok {
				continue
			}
			if !view.Down {
				signal = true
			}

			series := r.Series(c.ID)
			for _, card := range view.Overview.Handlers {
				h, ok := handlers[card.Key]
				if !ok {
					h = map[string]any{
						"name":    card.Name,
						"kind":    card.Kind,
						"failing": uint64(0),
					}
					handlers[card.Key] = h
				}
				failing := card.Summary.Failing
				if card.Summary.FailingEvents != nil {
					failing += *card.Summary.FailingEvents
				}
				h["failing"] = h["failing"].(uint64) + failing

				// The rate is the latest point of the handler's chart on the
				// cluster view, which the Observatory derives from the counts that
				// the nodes report, as it does for the card's chart.
				if points := series.Handlers[card.Key]; len(points) > 0 && !view.Down {
					rates[card.Key] += points[len(points)-1].Value
				}
			}
		}

		docs := map[string]any{}
		for k, h := range handlers {
			if rate, ok := rates[k]; ok {
				h["rate"] = significant(rate)
			}
			docs[k] = h
		}

		app := map[string]any{
			"name":     i.Application.Name,
			"handlers": docs,
		}
		if !signal {
			app["noSignal"] = true
		}
		site["applications"].(map[string]any)[i.Application.Key] = app
	}

	return map[string]any{"sites": sites}
}

// serveSkyStream serves the stream of the sky, which has the same events as the
// stream of a cluster, about the document of the survey, but doesn't send any
// charts or heartbeats. See [Stream].
func serveSkyStream(w http.ResponseWriter, req *http.Request, o *observe.Observer, r *observe.Recorder) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming is not supported", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-store")

	s := &stream{
		w:      w,
		flush:  flusher.Flush,
		charts: map[string]time.Time{},
	}

	now := time.Now()
	if s.send(now, skyDocumentOf(o, r, now), nil) != nil {
		return
	}
	if s.write("synced", struct{}{}) != nil {
		return
	}

	ticker := time.NewTicker(updateInterval)
	defer ticker.Stop()

	for {
		select {
		case <-req.Context().Done():
			return

		case <-ticker.C:
			now = time.Now()
			if s.send(now, skyDocumentOf(o, r, now), nil) != nil {
				return
			}
		}
	}
}
