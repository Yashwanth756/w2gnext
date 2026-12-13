import base64
import hashlib
import hmac
import json
import time

from flask import jsonify, render_template, request

from .rooms import RoomStore


room_store = RoomStore()


def register_routes(app):
    room_store.max_participants = app.config["MAX_ROOM_SIZE"]
    room_store.chat_limit = app.config["MAX_CHAT_MESSAGES"]
    room_store.ttl_seconds = app.config["ROOM_TTL_MINUTES"] * 60
    @app.post("/api/rooms")
    def create_room():
        password = request.get_json(silent=True) or {}
        room_password = str(password.get("password", ""))[:128]
        room_id, host_token, invite_token = room_store.create(password=room_password)
        return jsonify(
            room_id=room_id,
            host_token=host_token,
            invite_token=invite_token,
        )

    @app.get("/")
    def index():
        return render_template("index.html")

    @app.get("/room/<room_id>")
    def room(room_id):
        return render_template(
            "room.html",
            room_id=room_id,
            ice_config=json.dumps(build_ice_config(app)),
        )

    @app.get("/health")
    def health():
        return jsonify(status="ok")

    @app.get("/ready")
    def ready():
        return jsonify(status="ready", rooms=room_store.room_count())


def build_ice_config(app):
    servers = [{"urls": app.config["STUN_URLS"]}]
    if app.config["TURN_URLS"]:
        server = {
            "urls": app.config["TURN_URLS"],
        }
        shared_secret = app.config["TURN_SHARED_SECRET"]
        if shared_secret:
            username = f"{int(time.time()) + 3600}:w2gnext"
            credential = hmac.new(
                shared_secret.encode("utf-8"),
                username.encode("utf-8"),
                hashlib.sha1,
            ).digest()
            server["username"] = username
            server["credential"] = base64.b64encode(credential).decode("ascii")
        else:
            if app.config["TURN_USERNAME"]:
                server["username"] = app.config["TURN_USERNAME"]
            if app.config["TURN_CREDENTIAL"]:
                server["credential"] = app.config["TURN_CREDENTIAL"]
        servers.append(server)
    return {"iceServers": servers}
