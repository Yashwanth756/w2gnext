import json
import threading
from pydantic import ValidationError

from .rooms import RoomStore
from .routes import room_store
from .security import RateLimiter


class SignalError(ValueError):
    pass


def register_signaling(app, sock):
    limiters = {}
    limit_lock = threading.RLock()

    def origin_allowed():
        origin = app.config.get("APP_ORIGIN")
        return not origin or origin == "*"

    def send(ws, payload):
        try:
            ws.send(json.dumps(payload, separators=(",", ":")))
        except Exception:
            return False
        return True

    def broadcast(room_id, payload, exclude=None):
        room = room_store.get(room_id)
        if not room:
            return
        with room_store.lock:
            targets = [p["ws"] for p in room["participants"].values() if p["ws"] is not exclude]
        for ws in targets:
            send(ws, payload)

    @sock.route("/ws")
    def websocket(ws):
        room_id = None
        participant_id = None
        try:
            while True:
                raw = ws.receive()
                if raw is None:
                    break
                if len(raw) > 16384:
                    send(ws, {"type": "error", "code": "message_too_large"})
                    continue
                try:
                    payload = json.loads(raw)
                    if not isinstance(payload, dict):
                        raise SignalError("Message must be a JSON object")
                    message_type = payload.get("type")

                    if message_type == "join":
                        if room_id:
                            raise SignalError("Already joined")
                        room_id = str(payload.get("room", ""))
                        name = str(payload.get("name", "")).strip()
                        password = str(payload.get("password", ""))
                        if len(name) < 1 or len(name) > 24:
                            raise SignalError("Invalid display name")
                        participant_id, error = room_store.join(
                            room_id, name, password, ws,
                            reconnect_token=payload.get("reconnect_token"),
                        )
                        if error:
                            send(ws, {"type": "error", "code": "join_failed", "message": error})
                            continue
                        with limit_lock:
                            limiters[participant_id] = RateLimiter()
                        room = room_store.get(room_id)
                        send(ws, {
                            "type": "joined",
                            "room": room_id,
                            "participant_id": participant_id,
                            "host": room_store.is_host(room_id, participant_id),
                            "host_id": room["host_id"],
                            "participants": [
                                {"id": pid, "name": p["name"]}
                                for pid, p in room["participants"].items()
                            ],
                            "playback": room["playback"],
                            "chat": list(room["chat"]),
                        })
                        broadcast(room_id, {
                            "type": "participant_joined",
                            "participant": {"id": participant_id, "name": name},
                        }, exclude=ws)
                        continue

                    if not room_id or not participant_id:
                        raise SignalError("Join first")

                    with limit_lock:
                        limiter = limiters.setdefault(participant_id, RateLimiter())
                        if not limiter.allow(participant_id):
                            send(ws, {"type": "error", "code": "rate_limited"})
                            continue

                    if message_type == "chat":
                        text = str(payload.get("text", "")).strip()
                        if not 1 <= len(text) <= 500:
                            raise SignalError("Chat text must be 1-500 characters")
                        message = room_store.add_chat(room_id, participant_id, text)
                        if message:
                            broadcast(room_id, {"type": "chat", "message": message})

                    elif message_type == "heartbeat":
                        room = room_store.get(room_id)
                        if room and participant_id in room["participants"]:
                            room["participants"][participant_id]["heartbeat"] = __import__("time").time()
                        send(ws, {"type": "heartbeat", "timestamp": payload.get("timestamp")})

                    elif message_type == "playback":
                        room = room_store.get(room_id)
                        if not room:
                            raise SignalError("Room unavailable")
                        if not room_store.is_host(room_id, participant_id):
                            raise SignalError("Only the host may control playback")
                        state = payload.get("state")
                        if state not in {"play", "pause", "seek", "change", "stop"}:
                            raise SignalError("Invalid playback state")
                        seq = int(payload.get("seq", 0))
                        position = float(payload.get("position", 0))
                        wall_time = float(payload.get("wall_time", 0))
                        if position < 0 or wall_time < 0:
                            raise SignalError("Invalid playback timestamp")
                        if seq < room["playback"]["seq"]:
                            raise SignalError("Stale playback command")
                        room["playback"] = {
                            "state": state,
                            "position": position,
                            "wall_time": wall_time,
                            "seq": seq,
                            "media_id": str(payload.get("media_id", ""))[:64] or None,
                        }
                        room["updated_at"] = __import__("time").time()
                        broadcast(room_id, {
                            "type": "playback",
                            "sender": participant_id,
                            "seq": seq,
                            "state": state,
                            "position": position,
                            "wall_time": wall_time,
                            "media_id": room["playback"]["media_id"],
                        })

                    elif message_type in {"offer", "answer", "ice", "device_state", "quality"}:
                        target = payload.get("to")
                        if not isinstance(target, str) or len(target) > 64:
                            raise SignalError("Invalid signaling target")
                        room = room_store.get(room_id)
                        if not room or target not in room["participants"]:
                            raise SignalError("Target is not in the room")
                        payload_out = dict(payload)
                        payload_out["from"] = participant_id
                        send(room["participants"][target]["ws"], payload_out)

                    elif message_type == "kick":
                        if not room_store.is_host(room_id, participant_id):
                            raise SignalError("Only the host may kick participants")
                        target = payload.get("target")
                        room = room_store.get(room_id)
                        if not room or target not in room["participants"]:
                            raise SignalError("Invalid kick target")
                        send(room["participants"][target]["ws"], {"type": "kicked"})
                        room_store.leave(room_id, target)
                        broadcast(room_id, {"type": "participant_left", "participant_id": target})
                    else:
                        raise SignalError("Unknown message type")
                except (json.JSONDecodeError, SignalError, ValidationError) as exc:
                    send(ws, {"type": "error", "code": "invalid_message", "message": str(exc)})
        finally:
            if room_id and participant_id:
                room_store.leave(room_id, participant_id)
                broadcast(room_id, {
                    "type": "participant_left",
                    "participant_id": participant_id,
                }, exclude=ws)
