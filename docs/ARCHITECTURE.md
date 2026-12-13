# Architecture

This is a single Flask monolith. Flask/Jinja serve HTML, CSS, JavaScript, health endpoints, and `/ws`. `/ws` is handled by Flask-Sock and gunicorn's threaded worker. One process owns all ephemeral rooms. A room contains participants, bounded chat, playback authority, and reconnect metadata in a `threading.RLock`-protected dictionary.

## Media topology

The host's browser opens a local object URL for the selected file and uses native capture when available:

- Host movie video track and movie audio track
- Host microphone track
- Optional host camera track
- One peer connection for each participant pair

Guets receive remote tracks in a mesh, not seekable media. Seeking is initiated by the host against its local player and distributed as a playback command. There is no movie HTTP endpoint and movie bytes never enter Flask.

## Format decision tree

1. Native `<video>` playback plus `captureStream()` is the fast path.
2. Supported codecs in unusual containers use a lazy local FFmpeg WebAssembly remux attempt.
3. Unsupported codecs use local audio/video transcoding in a Web Worker.
4. If conversion is not timely or browser capture is unavailable, the UI shows desktop/native/FFmpeg fallback instructions.

The worker holds only browser-side chunks and never uploads them.
