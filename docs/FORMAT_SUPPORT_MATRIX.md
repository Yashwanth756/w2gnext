# Format support matrix

| Input | Desktop Chrome | Desktop Edge | Android Chrome | iOS Safari |
|---|---|---|---|---|
| MP4 H264/AAC | Native/likely capture | Native/likely capture | Native/likely capture | Native/likely capture |
| MP4 HEVC | Codec/browser dependent | Codec dependent | Frequently unsupported | Hardware dependent |
| MKV H264/AAC | Container may need remux | Container may need remux | Container may need remux | Often container unsupported |
| MKV H264/DTS | Remux plus audio conversion | Remux plus audio conversion | CPU/RAM dependent | Limited; desktop recommended |
| MKV HEVC/EAC3 | Expensive local conversion | Expensive local conversion | Often fallback | Often fallback |
| WebM VP9/Opus | Native likely | Native likely | Codec dependent | Container/codec dependent |
| AVI Xvid/MP3 | Local conversion | Local conversion | Desktop recommended | Desktop recommended |
| MOV | Codec dependent | Codec dependent | Codec dependent | Native for supported codecs |

Actual behavior is verified dynamically with browser `canPlayType()`. A selected file is never accepted solely from extension. `captureStream()` availability is also checked. FFmpeg WebAssembly conversion is a fallback, not a promise of real-time conversion. DTS, E-AC3, TrueHD, FLAC, and similar tracks require supported local decoder or conversion.
