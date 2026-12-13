from app import create_app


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
