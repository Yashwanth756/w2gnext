import time

from app.rooms import RoomStore


def test_host_requires_creation_token_and_is_not_replaced_by_guest():
    store = RoomStore(max_participants=4)
    room_id, host_token, invite_token = store.create(password="secret")
    guest, guest_error = store.join(
        room_id, "B", "secret", object(), invite_token=invite_token,
    )
    host, host_error = store.join(
        room_id, "A", "secret", object(), invite_token=invite_token, host_token=host_token,
    )

    assert not guest_error and not host_error
    assert not guest["is_host"]
    assert host["is_host"]
    assert store.is_host(room_id, host["id"])
    assert not store.is_host(room_id, guest["id"])
    assert len(host_token) >= 20
    assert store.join(
        room_id, "Intruder", "secret", object(), invite_token=invite_token, host_token="wrong",
    )[1]
    code_join, code_join_error = store.join(room_id, "Code", "secret", object())
    assert not code_join_error
    assert code_join["id"]
    assert store.join(
        room_id, "Intruder", "secret", object(), invite_token="invalid-token",
    )[1] == "Invalid invitation link"


def test_room_password_and_capacity():
    store = RoomStore(max_participants=1)
    room_id, _, invite_token = store.create(password="password")
    first, error = store.join(room_id, "One", "password", object(), invite_token=invite_token)
    second, error2 = store.join(room_id, "Two", "password", object(), invite_token=invite_token)

    assert first["id"] and not error
    assert second is None and error2 == "Room is full"

    room_id2, _, invite_token2 = store.create(password="password")
    _, error3 = store.join(room_id2, "One", "wrong", object(), invite_token=invite_token2)
    assert error3 == "Incorrect room password"


def test_chat_is_bounded_and_has_membership():
    store = RoomStore(chat_limit=3)
    room_id, _, invite_token = store.create()
    participant, _ = store.join(room_id, "A", "", object(), invite_token=invite_token)
    for number in range(5):
        store.add_chat(room_id, participant["id"], f"message {number}")

    assert len(store.get(room_id)["chat"]) == 3


def test_reconnect_reuses_identity_and_stale_socket_cannot_disconnect_it():
    store = RoomStore()
    room_id, host_token, invite_token = store.create()
    old_socket = object()
    joined, error = store.join(
        room_id, "Host", "", old_socket, invite_token=invite_token, host_token=host_token,
    )
    assert not error
    store.leave(room_id, joined["id"], old_socket)

    new_socket = object()
    rejoined, error = store.join(
        room_id,
        "Host",
        "",
        new_socket,
        invite_token=invite_token,
        host_token=host_token,
        reconnect_token=joined["reconnect_token"],
    )

    assert not error
    assert rejoined["id"] == joined["id"]
    assert rejoined["is_host"]
    assert not store.leave(room_id, joined["id"], old_socket)
    assert store.participant(room_id, joined["id"])["ws"] is new_socket


def test_cleanup_removes_expired_rooms():
    store = RoomStore(ttl_minutes=1)
    room_id, _, _ = store.create()
    store.get(room_id)["updated_at"] = time.time() - 61
    assert store.cleanup() == 1
    assert store.get(room_id) is None


def test_presenter_handoff_and_server_sequenced_playback():
    store = RoomStore()
    room_id, _, invite_token = store.create()
    host, _ = store.join(room_id, "Host", "", object(), invite_token=invite_token)
    guest, _ = store.join(room_id, "Guest", "", object(), invite_token=invite_token)

    claim, error = store.claim_presenter(room_id, guest["id"])
    assert not error
    assert claim["presenter_id"] == guest["id"]
    assert claim["previous_id"] is None
    assert not store.is_presenter(room_id, host["id"])

    request, error = store.request_playback(room_id, host["id"])
    assert not error
    assert request["presenter"]["id"] == guest["id"]
    assert request["seq"] > claim["playback"]["seq"]

    playback, error = store.apply_playback(
        room_id, guest["id"], request["seq"], True, 12.5, 120, time.time(),
    )
    assert not error
    assert playback["state"] == "play"
    assert playback["position"] == 12.5

    stale, error = store.request_playback(room_id, host["id"])
    assert not error
    assert store.apply_playback(
        room_id, guest["id"], request["seq"], False, 0, 120, time.time(),
    ) == (None, "Stale playback command")
    assert stale["seq"] > request["seq"]

    assert store.leave(room_id, guest["id"])
    assert not store.is_presenter(room_id, guest["id"])
    assert store.snapshot(room_id)["presenter_id"] is None
