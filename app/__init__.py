import os

from flask import Flask
from flask_sock import Sock


sock = Sock()


def create_app(test_config=None):
    app = Flask(__name__, template_folder="templates", static_folder="static")
    app.config.from_mapping(
        SECRET_KEY=os.environ.get("SECRET_KEY", "development-only-change-me"),
        APP_ORIGIN=os.environ.get("APP_ORIGIN", "http://localhost:5000"),
        MAX_ROOM_SIZE=int(os.environ.get("MAX_ROOM_SIZE", "4")),
        ROOM_TTL_MINUTES=int(os.environ.get("ROOM_TTL_MINUTES", "240")),
        MAX_CHAT_MESSAGES=int(os.environ.get("MAX_CHAT_MESSAGES", "200")),
        STUN_URLS=[x.strip() for x in os.environ.get("STUN_URLS", "stun:stun.l.google.com:19302").split(",") if x.strip()],
        TURN_URLS=[x.strip() for x in os.environ.get("TURN_URLS", "").split(",") if x.strip()],
        TURN_USERNAME=os.environ.get("TURN_USERNAME", ""),
        TURN_CREDENTIAL=os.environ.get("TURN_CREDENTIAL", ""),
    )
    if test_config:
        app.config.update(test_config)

    from . import routes, signaling

    routes.register_routes(app)
    sock.init_app(app)
    signaling.register_signaling(app, sock)
    return app
