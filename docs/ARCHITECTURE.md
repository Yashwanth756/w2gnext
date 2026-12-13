# Architecture

This is a single Flask monolith. Flask/Jinja serve HTML, CSS, JavaScript, health endpoints, and `/ws`. `/ws` is handled by Flask-Sock and gunicorn's threaded worker. One process owns all ephemeral rooms. A room contains participants, bounded chat, playback authority, and reconnect metadata in a `threading.RLock`-protected dictionary.

## Media topology

The host's browser opens a local object URL for the selected file. It captures decoded video with native media capture and routes movie audio through a Web Audio `MediaStreamDestination` (with native captured audio as fallback):

- Host movie video track and movie audio track
- Host microphone track
- Optional host camera track
- One peer connection for each participant pair

Guests receive remote tracks in a mesh, not seekable media. Seeking is initiated by the host against its local player; the live captured stream follows the host. There is no movie HTTP endpoint and movie bytes never enter Flask.

## Format decision tree

1. The browser decodes the selected local file using native `<video>`.
2. The app waits for an actual decoded frame and verifies that `captureStream()` returns a video track.
3. If decoding or capture fails, the user is told to use a browser-supported file or a desktop browser.

Local remuxing and transcoding are not implemented. The app does not load large files into JavaScript memory and does not upload files.
