import base64
import hashlib
import hmac
import time

from app import create_app
from app.routes import build_ice_config


def test_health_ready_and_create_room():
    app = create_app({"TESTING": True, "ROOM_TTL_MINUTES": 10})
    client = app.test_client()

    assert client.get("/health").status_code == 200
    assert client.get("/ready").json["status"] == "ready"
    response = client.post("/api/rooms", json={"password": "secret"})
    assert response.status_code == 200
    room_id = response.json["room_id"]
    assert len(room_id) == 4
    assert len(response.json["invite_token"]) >= 40
    assert client.get(f"/room/{room_id}").status_code == 200


def test_turn_shared_secret_generates_time_limited_coturn_credentials():
    app = create_app({
        "TESTING": True,
        "TURN_URLS": ["turn:turn.example.test:3478?transport=udp"],
        "TURN_SHARED_SECRET": "test-shared-secret",
    })

    turn_server = build_ice_config(app)["iceServers"][-1]
    username = turn_server["username"]
    expiry, identity = username.split(":", 1)
    expected_credential = base64.b64encode(
        hmac.new(
            b"test-shared-secret",
            username.encode("utf-8"),
            hashlib.sha1,
        ).digest()
    ).decode("ascii")

    assert identity == "w2gnext"
    assert int(expiry) >= int(time.time()) + 3599
    assert turn_server["credential"] == expected_credential
