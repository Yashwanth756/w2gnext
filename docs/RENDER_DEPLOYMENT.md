# Render deployment

Create one Python Web Service from `render.yaml`. Use the start command with one Gunicorn worker and gthread. Persistent WebSockets use the same origin and port. Set `APP_ORIGIN` to the exact Render HTTPS origin.

The free tier may sleep, then lose all rooms. Always-on is recommended for a dependable 2–4 person session.

Configure an external TURN service. Render's normal web service is not a reliable public TURN/UDP relay. Keep TURN credentials short-lived. Shared-secret username/credential generation belongs in server configuration; never put a TURN shared secret in the browser bundle.
