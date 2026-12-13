# Troubleshooting

- **No microphone:** verify HTTPS/localhost, browser permission, OS permission, and selected device.
- **No remote movie:** verify presenter file playback and `captureStream()`. MP4/H264/AAC is the preferred fast path.
- **Cannot join with the room code:** check that the four characters are entered correctly and include the room password if one was set.
- **Stuck signaling:** verify `/ws` is not blocked by a proxy and the service has no extra Gunicorn worker.
- **ICE fails:** configure STUN and TURN, then test forced TURN.
- **Room disappeared:** redeploying or restarting the one worker erases process memory.
- **Poor synchronization:** pause and seek on the host; background tabs and thermal throttling can increase delay.
