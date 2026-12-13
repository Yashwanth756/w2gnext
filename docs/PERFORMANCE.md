# Performance and adaptation

The target remote qualities are:

- 1080p: 3–6 Mbps
- 720p: 1.5–3 Mbps
- 480p: 0.7–1.5 Mbps
- 360p: approximately 0.4–0.8 Mbps

The host upload is approximately the selected stream bitrate multiplied by all viewers, plus WebRTC and voice overhead. There is no server-side transcoder. The browser must be able to encode and upload enough media. Mobile hosts should begin at 480p/720p and avoid a camera if uplink is weak.

The implementation exposes RTCPeer stats hooks and peer-state events for extension. Actual adaptive quality is intentionally dependent on sender parameter support and does not guarantee throughput.
