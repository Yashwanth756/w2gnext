# Watch Together

Mobile-first Flask watch parties for 2–4 people. Join with the four-character room code and your name; rooms may also be protected by an optional password. Invitation links are available for convenience. Any participant can take over movie presentation after confirmation; the selected file stays on that participant's device and streams browser-to-browser through WebRTC. Flask only serves the app and relays signaling. There is no database, Redis, file upload endpoint, or persistent chat.

## Quick start

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
flask --app wsgi run --debug
```

Open `http://localhost:5000`, create a room, then share its code or invitation URL. Participants enter the code and their name to join. Playback commands from any participant are routed to the presenter and synced to the room. Use **Share a movie** for a local file or **Share screen** to present a screen, window, or browser tab. System/tab audio is included only when the browser's sharing picker offers it and audio sharing is selected. Screen sharing uses full-resolution, detail-oriented WebRTC encoding; connection limits can still affect delivered quality. For camera/microphone and screen sharing, use HTTPS or localhost.

## Production

```bash
gunicorn wsgi:app --bind 0.0.0.0:${PORT:-5000} --workers 1 --worker-class gthread --threads 20 --timeout 120 --keep-alive 5
```

Deploy [render.yaml](render.yaml) as one Render Python Web Service. Keep exactly one Gunicorn worker. Room state is process-local and restarts erase sessions.

## Tests

```bash
pytest
npm ci
npx playwright install chromium
npm run test:browser
```

The browser test launches one Gunicorn worker and two Chromium clients with fake microphone/camera devices. It verifies live microphone and movie audio tracks, remote camera and movie video, chat, synchronized playback controls, and movie quality settings. It does not replace testing on physical phones, public networks, or a forced TURN relay.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [WebRTC flow](docs/WEBRTC_FLOW.md)
- [Format support](docs/FORMAT_SUPPORT_MATRIX.md)
- [Mobile test matrix](docs/MOBILE_TEST_MATRIX.md)
- [Performance](docs/PERFORMANCE.md)
- [Render deployment](docs/RENDER_DEPLOYMENT.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md)

## Honest limitations

Native `<video>` codec support and `captureStream()` support vary by browser. The current implementation supports files the browser can decode and capture; local remuxing/transcoding is not implemented. MP4/H.264/AAC is the recommended input. Unsupported files fail with an actionable message instead of being uploaded or silently converted. iOS Safari may not expose `captureStream()`; it has not been verified on a physical iPhone. TURN is needed for restrictive NATs and is a bandwidth-costing external service. No codec, network, or synchronization guarantee is made.