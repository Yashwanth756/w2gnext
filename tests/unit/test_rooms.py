import time

from app.rooms import RoomStore


def test_host_requires_creation_token_and_is_not_replaced_by_guest():
    store = RoomStore(max_participants=4)
    room_id, host_token = store.create(password="secret")
    guest, guest_error = store.join(room_id, "B", "secret", object())
    host, host_error = store.join(room_id, "A", "secret", object(), host_token=host_token)

    assert not guest_error and not host_error
    assert not guest["is_host"]
    assert host["is_host"]
    assert store.is_host(room_id, host["id"])
    assert not store.is_host(room_id, guest["id"])
    assert len(host_token) >= 20
    assert store.join(room_id, "Intruder", "secret", object(), host_token="wrong")[1]


def test_room_password_and_capacity():
    store = RoomStore(max_participants=1)
    room_id, _ = store.create(password="password")
    first, error = store.join(room_id, "One", "password", object())
    second, error2 = store.join(room_id, "Two", "password", object())

    assert first["id"] and not error
    assert second is None and error2 == "Room is full"

    room_id2, _ = store.create(password="password")
    _, error3 = store.join(room_id2, "One", "wrong", object())
    assert error3 == "Incorrect room password"


def test_chat_is_bounded_and_has_membership():
    store = RoomStore(chat_limit=3)
    room_id, _ = store.create()
    participant, _ = store.join(room_id, "A", "", object())
    for number in range(5):
        store.add_chat(room_id, participant["id"], f"message {number}")

    assert len(store.get(room_id)["chat"]) == 3


def test_reconnect_reuses_identity_and_stale_socket_cannot_disconnect_it():
    store = RoomStore()
    room_id, host_token = store.create()
    old_socket = object()
    joined, error = store.join(room_id, "Host", "", old_socket, host_token=host_token)
    assert not error
    store.leave(room_id, joined["id"], old_socket)

    new_socket = object()
    rejoined, error = store.join(
        room_id,
        "Host",
        "",
        new_socket,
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
    room_id, _ = store.create()
    store.get(room_id)["updated_at"] = time.time() - 61
    assert store.cleanup() == 1
    assert store.get(room_id) is None
