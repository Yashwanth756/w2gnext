import threading
import time
from collections import deque

from .security import random_room_id, random_token


class RoomStore:
    def __init__(self, max_rooms=1000, max_participants=4, chat_limit=200, ttl_minutes=240):
        self.lock = threading.RLock()
        self.rooms = {}
        self.max_rooms = max_rooms
        self.max_participants = max_participants
        self.chat_limit = chat_limit
        self.ttl_seconds = ttl_minutes * 60

    def create(self, password="", display_name="Host"):
        with self.lock:
            if len(self.rooms) >= self.max_rooms:
                self.cleanup()
            room_id = random_room_id()
            while room_id in self.rooms:
                room_id = random_room_id()
            host_token = random_token()
            reconnect_token = random_token()
            self.rooms[room_id] = {
                "id": room_id,
                "password": password,
                "host_token": host_token,
                "host_id": None,
                "participants": {},
                "chat": deque(maxlen=self.chat_limit),
                "playback": {"state": "pause", "position": 0, "wall_time": 0, "seq": 0, "media_id": None},
                "created_at": time.time(),
                "updated_at": time.time(),
            }
            return room_id, host_token

    def get(self, room_id):
        with self.lock:
            return self.rooms.get(room_id)

    def room_count(self):
        with self.lock:
            return len(self.rooms)

    def cleanup(self):
        cutoff = time.time() - self.ttl_seconds
        with self.lock:
            expired = [rid for rid, room in self.rooms.items() if room["updated_at"] < cutoff]
            for rid in expired:
                del self.rooms[rid]
            return len(expired)

    def join(self, room_id, display_name, password, ws, reconnect_token=None):
        with self.lock:
            room = self.rooms.get(room_id)
            if not room:
                return None, "Room not found"
            if room["password"] and room["password"] != password:
                return None, "Incorrect room password"
            if len(room["participants"]) >= self.max_participants:
                return None, "Room is full"
            participant_id = reconnect_token or random_token()
            room["participants"][participant_id] = {
                "id": participant_id,
                "name": display_name[:24],
                "ws": ws,
                "joined_at": time.time(),
                "heartbeat": time.time(),
                "connected": True,
                "rate": None,
            }
            if room["host_id"] is None:
                room["host_id"] = participant_id
            room["updated_at"] = time.time()
            return participant_id, None

    def leave(self, room_id, participant_id):
        with self.lock:
            room = self.rooms.get(room_id)
            if not room:
                return
            participant = room["participants"].pop(participant_id, None)
            room["updated_at"] = time.time()
            if room["host_id"] == participant_id:
                room["host_id"] = None
                for pid in room["participants"]:
                    room["host_id"] = pid
                    break

    def is_host(self, room_id, participant_id):
        with self.lock:
            room = self.rooms.get(room_id)
            return bool(room and room["host_id"] == participant_id)

    def add_chat(self, room_id, participant_id, text):
        with self.lock:
            room = self.rooms.get(room_id)
            if not room or participant_id not in room["participants"]:
                return None
            message = {
                "sender": participant_id,
                "name": room["participants"][participant_id]["name"],
                "text": text,
                "timestamp": time.time(),
            }
            room["chat"].append(message)
            room["updated_at"] = time.time()
            return message
