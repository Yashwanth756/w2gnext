# WebRTC flow

Each participant joins `/ws`, receives a server-issued participant ID, and learns the room host and existing participants. For WebRTC negotiation, participants with the lexicographically smaller ID initiate. Signaling carries SDP offer/answer and ICE candidate envelopes; the recipient is checked against room membership.

Candidate gathering, remote descriptions, ICE restarts, track replacement, and peer cleanup are managed in `webrtc/mesh.js`. Host media is added when the file is selected. Microphone and camera tracks are added independently and remain live across movie pauses.

Voice has the highest priority in UX: echo cancellation, noise suppression, and AGC are requested; the UI provides independent mute and audio unlock. Movie audio and voice are separate tracks so congestion and future codec policy can prioritize voice.
