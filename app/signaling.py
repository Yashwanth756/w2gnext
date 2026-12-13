import json
import math
import threading
from urllib.parse import urlsplit

from flask import request

from .routes import room_store
from .security import RateLimiter


class SignalError(ValueError):
    pass


def register_signaling(app, sock):
    limiters = {}
    limit_lock = threading.RLock()

    def origin_allowed():
        origin = request.headers.get("Origin", "")
        try:
            parsed = urlsplit(origin)
        except ValueError:
            return False
        return bool(
            parsed.scheme in {"http", "https"}
            and parsed.netloc
            and parsed.netloc.casefold() == request.host.casefold()
            and parsed.path in {"", "/"}
            and not parsed.query
            and not parsed.fragment
            and not parsed.username
            and not parsed.password
        )

    def send(ws, payload):
        try:
            ws.send(json.dumps(payload, separators=(",", ":"), allow_nan=False))
            return True
        except Exception:
            return False

    def broadcast(room_id, payload, exclude=None):
        participants = room_store.connected_sockets(room_id)
        targets = [
            participant["ws"] for participant in participants
            if participant["ws"] is not exclude
        ]
        for ws in targets:
            send(ws, payload)

    @sock.route("/ws")
    def websocket(ws):
        if not origin_allowed():
            send(ws, {"type": "error", "code": "origin_denied"})
            return

        room_id = None
        participant_id = None
        try:
            while True:
                raw = ws.receive()
                if raw is None:
                    break
                if len(raw) > 65536:
                    send(ws, {"type": "error", "code": "message_too_large"})
                    continue
                try:
                    payload = json.loads(raw)
                    if not isinstance(payload, dict):
                        raise SignalError("Message must be a JSON object")
                    message_type = payload.get("type")

                    if message_type == "join":
                        if participant_id:
                            raise SignalError("Already joined")
                        room_id = str(payload.get("room", ""))
                        name = str(payload.get("name", "")).strip()
                        if not 8 <= len(room_id) <= 8 or not 1 <= len(name) <= 24:
                            raise SignalError("Invalid room or display name")
                        joined, error = room_store.join(
                            room_id,
                            name,
                            str(payload.get("password", "")),
                            ws,
                            host_token=payload.get("host_token"),
                            reconnect_token=payload.get("reconnect_token"),
                        )
                        if error:
                            send(ws, {"type": "error", "code": "join_failed", "message": error})
                            room_id = None
                            continue
                        participant_id = joined["id"]
                        with limit_lock:
                            limiters[participant_id] = RateLimiter(limit=120, window_seconds=10)
                        snapshot = room_store.snapshot(room_id)
                        send(ws, {
                            "type": "joined",
                            "room": room_id,
                            "participant_id": participant_id,
                            "reconnect_token": joined["reconnect_token"],
                            "host": joined["is_host"],
                            "host_id": snapshot["host_id"],
                            "participants": snapshot["participants"],
                            "playback": snapshot["playback"],
                            "chat": snapshot["chat"],
                        })
                        broadcast(room_id, {
                            "type": "participant_joined",
                            "participant": {
                                "id": participant_id,
                                "name": name,
                                "host": joined["is_host"],
                            },
                            "host_id": snapshot["host_id"],
                        }, exclude=ws)
                        continue

                    if not room_id or not participant_id:
                        raise SignalError("Join first")
                    if not room_store.participant(room_id, participant_id):
                        raise SignalError("You are no longer in this room")

                    with limit_lock:
                        limiter = limiters.setdefault(participant_id, RateLimiter())
                        if not limiter.allow(participant_id):
                            send(ws, {"type": "error", "code": "rate_limited"})
                            continue

                    if message_type == "chat":
                        text = payload.get("text")
                        if not isinstance(text, str) or not 1 <= len(text.strip()) <= 500:
                            raise SignalError("Chat text must be 1-500 characters")
                        message = room_store.add_chat(room_id, participant_id, text.strip())
                        if message:
                            broadcast(room_id, {"type": "chat", "message": message})

                    elif message_type == "heartbeat":
                        room_store.touch_heartbeat(room_id, participant_id)
                        send(ws, {"type": "heartbeat", "timestamp": payload.get("timestamp")})

                    elif message_type == "playback":
                        state = payload.get("state")
                        if state not in {"play", "pause", "seek", "change", "stop"}:
                            raise SignalError("Invalid playback state")
                        seq = payload.get("seq")
                        position = payload.get("position", 0)
                        wall_time = payload.get("wall_time", 0)
                        if (not isinstance(seq, int) or isinstance(seq, bool) or seq < 1
                                or not isinstance(position, (int, float))
                                or not isinstance(wall_time, (int, float))
                                or not math.isfinite(position) or not math.isfinite(wall_time)
                                or position < 0 or wall_time < 0):
                            raise SignalError("Invalid playback timestamp")
                        playback, error = room_store.update_playback(
                            room_id,
                            participant_id,
                            state,
                            position,
                            wall_time,
                            seq,
                            str(payload.get("media_id", ""))[:64] or None,
                        )
                        if error:
                            raise SignalError(error)
                        broadcast(room_id, {
                            "type": "playback",
                            "sender": participant_id,
                            **playback,
                        })

                    elif message_type in {"offer", "answer", "ice", "media_role"}:
                        target = payload.get("to")
                        if not isinstance(target, str) or len(target) > 128:
                            raise SignalError("Invalid signaling target")
                        recipient = room_store.participant(room_id, target)
                        if not recipient:
                            raise SignalError("Target is not connected to the room")
                        if message_type == "media_role":
                            if not isinstance(payload.get("stream_id"), str) or len(payload["stream_id"]) > 256:
                                raise SignalError("Invalid media stream id")
                            if payload.get("role") not in {"movie", "microphone", "camera"}:
                                raise SignalError("Invalid media role")
                        elif message_type == "ice":
                            candidate = payload.get("candidate")
                            if candidate is not None and not isinstance(candidate, dict):
                                raise SignalError("Invalid ICE candidate")
                        elif not isinstance(payload.get("sdp"), dict):
                            raise SignalError("Invalid session description")
                        payload_out = dict(payload)
                        payload_out["from"] = participant_id
                        send(recipient["ws"], payload_out)

                    elif message_type == "kick":
                        if not room_store.is_host(room_id, participant_id):
                            raise SignalError("Only the host may kick participants")
                        target = payload.get("target")
                        recipient = room_store.participant(room_id, target) if isinstance(target, str) else None
                        if not recipient:
                            raise SignalError("Invalid kick target")
                        send(recipient["ws"], {"type": "kicked"})
                        room_store.leave(room_id, target, recipient["ws"])
                        broadcast(room_id, {"type": "participant_left", "participant_id": target})
                    else:
                        raise SignalError("Unknown message type")
                except (json.JSONDecodeError, SignalError, TypeError, ValueError) as exc:
                    send(ws, {"type": "error", "code": "invalid_message", "message": str(exc)})
        finally:
            if room_id and participant_id and room_store.leave(room_id, participant_id, ws):
                with limit_lock:
                    limiters.pop(participant_id, None)
                broadcast(room_id, {"type": "participant_left", "participant_id": participant_id})
                if room_store.is_host(room_id, participant_id):
                    broadcast(room_id, {"type": "host_disconnected"})
