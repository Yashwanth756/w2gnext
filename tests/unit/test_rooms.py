import time

from app.rooms import RoomStore


def test_create_join_host_and_leave_promotes_new_host():
    store = RoomStore(max_participants=4)
    room_id, host_token = store.create(password="secret")
    host, error = store.join(room_id, "A", "secret", object())
    guest, error2 = store.join(room_id, "B", "secret", object())

    assert not error and not error2
    assert store.is_host(room_id, host)
    store.leave(room_id, host)
    assert store.is_host(room_id, guest)
    assert len(host_token) >= 20


def test_room_password_and_capacity():
    store = RoomStore(max_participants=1)
    room_id, _ = store.create(password="password")
    first, error = store.join(room_id, "One", "password", object())
    second, error2 = store.join(room_id, "Two", "password", object())

    assert first and not error
    assert second is None and error2 == "Room is full"

    room_id2, _ = store.create(password="password")
    _, error3 = store.join(room_id2, "One", "wrong", object())
    assert error3 == "Incorrect room password"


def test_chat_is_bounded_and_has_membership():
    store = RoomStore(chat_limit=3)
    room_id, _ = store.create()
    participant, _ = store.join(room_id, "A", "", object())
    for number in range(5):
        store.add_chat(room_id, participant, f"message {number}")

    assert len(store.get(room_id)["chat"]) == 3


def test_cleanup_removes_expired_rooms():
    store = RoomStore(ttl_minutes=1)
    room_id, _ = store.create()
    store.get(room_id)["updated_at"] = time.time() - 61
    assert store.cleanup() == 1
    assert store.get(room_id) is None
