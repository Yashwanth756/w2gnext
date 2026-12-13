async function createRoom() {
  const button = document.querySelector("#create-room");
  button.disabled = true;
  try {
    const response = await fetch("/api/rooms", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({password: document.querySelector("#room-password").value})
    });
    if (!response.ok) throw new Error("Could not create room");
    const data = await response.json();
    sessionStorage.setItem(`room-host-${data.room_id}`, data.host_token);
    sessionStorage.setItem("watch-name", document.querySelector("#display-name").value || "Host");
    sessionStorage.setItem("watch-password", document.querySelector("#room-password").value);
    location.href = `/room/${data.room_id}`;
  } catch (error) {
    alert(error.message);
    button.disabled = false;
  }
}

document.querySelector("#create-room").addEventListener("click", createRoom);
