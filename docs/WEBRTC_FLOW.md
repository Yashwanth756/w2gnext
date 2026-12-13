# WebRTC flow

Each participant joins `/ws`, receives a server-issued participant ID and a private reconnect token, and learns the room host and existing participants. Both peers may negotiate when adding local tracks; the WebRTC perfect-negotiation pattern resolves offer collisions. Signaling carries SDP offer/answer, ICE candidates, and per-stream media roles; the server checks that the target belongs to the same room.

Candidates arriving before a remote description are buffered. Remote descriptions, one ICE restart attempt, role-based track routing, and peer cleanup are managed in `webrtc/mesh.js`. Host movie video, Web-Audio-captured movie sound, microphone, and optional camera tracks are distinct. Movie sound and call sound use separate guest audio outputs, and pausing the movie does not pause the microphone.

Voice has the highest priority in UX: echo cancellation, noise suppression, and AGC are requested; the UI provides independent mute and audio unlock. Movie audio and voice are separate tracks so congestion and future codec policy can prioritize voice.
