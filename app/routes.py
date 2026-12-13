import json
import os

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
        if app.config["TURN_USERNAME"]:
            server["username"] = app.config["TURN_USERNAME"]
        if app.config["TURN_CREDENTIAL"]:
            server["credential"] = app.config["TURN_CREDENTIAL"]
        servers.append(server)
    return {"iceServers": servers}
