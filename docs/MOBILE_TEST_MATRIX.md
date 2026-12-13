# Mobile test matrix

Manual acceptance matrix:

| Scenario | Android Chrome | iOS Safari | Desktop |
|---|---|---|---|
| 320 px portrait layout | Required | Required | Not required |
| Native MP4 host | Required | Required | Required |
| Join by invitation | Required | Required | Required |
| Microphone permission/echo | Required | Required | Required |
| Optional camera | Required | Required | Required |
| Forced TURN | Required | Required | Required |
| Screen lock/background | Mark limitations | Mark limitations | Mark limitations |
| 4G handoff | Required | Required | Optional |
| MKV unusual audio | Desktop preferred | Desktop fallback | Required |

Phone locking, incoming calls, battery saver, and iOS background suspension can stop capture. The app responds to visibility changes and requests a heartbeat on return, but cannot override OS suspension.
