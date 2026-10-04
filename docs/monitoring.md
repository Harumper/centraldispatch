# Monitoring & observability

(Back to the [README](../README.md).)

- **Prometheus auto-discovery** — Settings → Monitoring shows a ready-to-paste `http_sd`
  block for `prometheus.yml`: every Traefik instance with a `metricsPort` is discovered
  automatically. The scrape endpoints are fail-closed: set `METRICS_TOKEN` (or the explicit
  `METRICS_PUBLIC=true`) — see [configuration.md](configuration.md).
- **Live canvas metrics** — without any Prometheus, the canvas reads each instance's own
  metrics endpoint for per-edge request rates, status codes and latency
  (see [architecture.md](architecture.md)).
- **World latency (Globalping, opt-in)** — the canvas Internet box can show the latency
  from 5 continents toward a PUBLIC target (Settings → Monitoring; off by default; the API
  container needs outbound access to `api.globalping.io`).
