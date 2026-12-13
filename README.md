# Watch Together

Private, mobile-first Flask watch parties for 2–4 people. Movie files stay on the host device and are streamed browser-to-browser through WebRTC; Flask only serves the app and relays signaling. There is no database, Redis, file upload endpoint, or persistent chat.

## Quick start

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
flask --app wsgi run --debug
```

Open `http://localhost:5000`, create a room, copy the URL, and choose a local movie on the host. For real camera/microphone testing use HTTPS or localhost.

## Production

```bash
gunicorn wsgi:app --bind 0.0.0.0:${PORT:-5000} --workers 1 --worker-class gthread --threads 20 --timeout 120 --keep-alive 5
```

Deploy [render.yaml](render.yaml) as one Render Python Web Service. Keep exactly one Gunicorn worker. Room state is process-local and restarts erase sessions.

## Tests

```bash
pytest
```

Browser tests require Playwright plus real HTTPS/device testing. The repository includes unit and route tests; WebRTC behavior is also described in the test matrix.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [WebRTC flow](docs/WEBRTC_FLOW.md)
- [Format support](docs/FORMAT_SUPPORT_MATRIX.md)
- [Mobile test matrix](docs/MOBILE_TEST_MATRIX.md)
- [Performance](docs/PERFORMANCE.md)
- [Render deployment](docs/RENDER_DEPLOYMENT.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md)

## Honest limitations

Native `<video>` codec support and mobile `captureStream()` support vary by browser. MP4/H.264/AAC is the most reliable path. Unusual containers can use the lazy, local FFmpeg WebAssembly worker, but phone CPU/RAM and real-time transcoding are constrained. iOS Safari may not expose `captureStream()`; a tested desktop tab-sharing fallback should be used only where available. TURN is needed for restrictive NATs and is a bandwidth-costing external service. No codec or synchronization guarantee is made.