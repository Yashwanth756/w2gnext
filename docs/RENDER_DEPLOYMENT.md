# Render deployment

Create one Python Web Service from `render.yaml`. Use the start command with one Gunicorn worker and gthread. Persistent WebSockets use the same origin and port. The WebSocket endpoint validates the browser `Origin` against the request host, so a stale configured origin cannot block a same-origin connection and cross-origin hosts are rejected.

The free tier may sleep, then lose all rooms. Always-on is recommended for a dependable 2–4 person session.

Configure an external TURN service; Render's normal web service is not a reliable public TURN/UDP relay. In the Render service's Environment settings, set:

- `TURN_URLS` to the relay URLs supplied by your TURN provider, comma-separated when there is more than one. Include the provider's recommended UDP and TLS/TCP options where available.
- For coturn configured with `use-auth-secret`, set `TURN_SHARED_SECRET` to its `static-auth-secret`. The app creates coturn-compatible, one-hour credentials for the browser. Do not set this to a provider API key unless the provider explicitly documents coturn REST shared-secret authentication.
- Otherwise, use the provider's `TURN_USERNAME` and `TURN_CREDENTIAL` values and leave `TURN_SHARED_SECRET` empty.

Save the environment settings and redeploy/restart the service. Participants already in a room must reload and rejoin to receive the new ICE configuration. Keep secrets in the deployment's secret environment settings, not source control. TURN carries relayed media and may incur bandwidth charges.

To confirm relay use, inspect the active call in `chrome://webrtc-internals` and check that the selected candidate pair uses `relay` candidates. If it does not, verify the TURN URL, credentials, firewall reachability, and provider limits. STUN by itself can discover routes but cannot relay media when direct connectivity is blocked.
