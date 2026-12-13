# Format support matrix (not a codec guarantee)

| Input | Current behavior |
|---|---|
| MP4 H.264/AAC | Recommended; browser decode and capture required |
| MP4 HEVC | Browser/device dependent; unverified here |
| MKV, AVI, WMV, FLV, MPEG-TS | May be rejected if the browser cannot decode the container |
| DTS, E-AC-3, TrueHD, FLAC | Works only if the browser/device can decode and capture the audio |
| WebM VP8/Opus | Verified in local Chromium end-to-end testing |
| MOV | Depends on contained codecs and browser support |
| Corrupt or silent video | Decode errors are surfaced; silent video can still be hosted alongside the microphone |

The app tests actual playback by waiting for a decoded frame and verifies that captured video exists; extension and `canPlayType()` alone do not prove compatibility. Remux/transcode, embedded track selection, and subtitle extraction are not implemented. Android Chrome, iOS Safari, Firefox, and physical-device behavior remain unverified.
