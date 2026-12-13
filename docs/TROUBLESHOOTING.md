# Troubleshooting

- **No microphone:** verify HTTPS/localhost, browser permission, OS permission, and selected device.
- **No remote movie:** verify host file playback and `captureStream()`. MP4/H264/AAC is the preferred fast path.
- **Stuck signaling:** verify `/ws` is not blocked by a proxy and the service has no extra Gunicorn worker.
- **ICE fails:** configure STUN and TURN, then test forced TURN.
- **Room disappeared:** redeploying or restarting the one worker erases process memory.
- **Poor synchronization:** pause and seek on the host; background tabs and thermal throttling can increase delay.
