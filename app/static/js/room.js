import { MovieManager } from "./movie/movie.js";
import { WebRtcMesh } from "./webrtc/mesh.js";

const shell = document.querySelector(".room-shell");
const roomId = shell.dataset.room;
const iceConfig = JSON.parse(shell.dataset.ice);
const roomVideo = document.querySelector("#movie-video");
const movie = new MovieManager(roomVideo);
const participantTiles = document.querySelector("#participant-tiles");
const stageEmpty = document.querySelector("#stage-empty");
const stageStatus = document.querySelector("#stage-status");
const stageDetail = document.querySelector("#stage-detail");
const hostFileLabel = document.querySelector("#host-file-label");
const controls = document.querySelector("#movie-controls");
const micButton = document.querySelector("#mic-button");
const cameraButton = document.querySelector("#camera-button");
const chatPanel = document.querySelector("#chat-panel");
const chatMessages = document.querySelector("#chat-messages");
const toast = document.querySelector("#toast");
const name = sessionStorage.getItem("watch-name") || prompt("Your name", "Friend")?.slice(0,24) || "Friend";
sessionStorage.setItem("watch-name", name);
const password = sessionStorage.getItem("watch-password") || "";

let socket;
let participantId = null;
let isHost = false;
let micStream = null;
let cameraStream = null;
let movieStream = null;
let seq = 0;
let mesh;
let hostId = null;

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(()=>toast.classList.remove("show"), 3200);
}

function send(payload) {
  if (socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({...payload, seq: ++seq}));
  }
}

function connect() {
  const scheme = location.protocol === "https:" ? "wss" : "ws";
  socket = new WebSocket(`${scheme}://${location.host}/ws`);
  socket.addEventListener("open", () => {
    socket.send(JSON.stringify({
      type:"join",
      room:roomId,
      name,
      password,
      reconnect_token: sessionStorage.getItem(`reconnect-${roomId}`) || undefined,
    }));
  });
  socket.addEventListener("message", event => handleMessage(JSON.parse(event.data)));
  socket.addEventListener("close", () => showToast("Connection lost. Reconnecting..."));
  socket.addEventListener("error", () => showToast("Signaling connection error"));
  setInterval(() => {
    if (socket.readyState === WebSocket.OPEN) send({type:"heartbeat", timestamp:Date.now()});
  }, 15000);
}

function addTile(id, label, stream) {
  let tile = document.querySelector(`[data-participant="${CSS.escape(id)}"]`);
  if (!tile) {
    tile = document.createElement("article");
    tile.className = "participant";
    tile.dataset.participant = id;
    tile.innerHTML = `<video playsinline autoplay></video><span class="participant-name"></span>`;
    participantTiles.append(tile);
  }
  tile.querySelector(".participant-name").textContent = label;
  if (stream) tile.querySelector("video").srcObject = stream;
  return tile;
}

async function startMicrophone() {
  if (!navigator.mediaDevices?.getUserMedia) {
    showToast("Microphone capture is not supported here");
    return;
  }
  try {
    micStream = await navigator.mediaDevices.getUserMedia({
      audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},
      video:false,
    });
    micButton.classList.add("active");
    if (!mesh) return;
    mesh.addLocalTracks(micStream);
  } catch (error) {
    showToast(`Microphone permission denied: ${error.message}`);
  }
}

async function toggleCamera() {
  if (cameraStream) {
    cameraStream.getTracks().forEach(track=>track.stop());
    cameraStream = null;
    cameraButton.classList.remove("active");
    return;
  }
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video:{width:{ideal:640},height:{ideal:360},frameRate:{ideal:15,max:24},facingMode:"user"},
      audio:false,
    });
    cameraButton.classList.add("active");
    mesh?.addLocalTracks(cameraStream);
  } catch (error) {
    showToast(`Camera unavailable: ${error.message}`);
  }
}

async function handleJoined(data) {
  participantId = data.participant_id;
  isHost = data.host;
  hostId = data.host_id;
  sessionStorage.setItem(`reconnect-${roomId}`, participantId);
  hostFileLabel.hidden = !isHost;
  if (isHost) stageStatus.textContent = "Choose a movie";
  else stageStatus.textContent = "Waiting for the host";

  const localStream = micStream ? micStream : new MediaStream();
  mesh = new WebRtcMesh({
    iceConfig,
    localStream,
    participantId,
    send,
  });

  for (const participant of data.participants) {
    addTile(participant.id, participant.name);
  }
  for (const participant of data.participants) {
    if (participant.id === participantId) continue;
    if (participantId < participant.id) {
      mesh.getPeer(participant.id);
    }
  }
  for (const message of data.chat || []) appendChat(message);
  applyPlayback(data.playback);
  await startMicrophone();
}

async function handleMessage(payload) {
  switch (payload.type) {
    case "joined":
      await handleJoined(payload);
      break;
    case "participant_joined":
      addTile(payload.participant.id, payload.participant.name);
      break;
    case "participant_left":
      document.querySelector(`[data-participant="${CSS.escape(payload.participant_id)}"]`)?.remove();
      mesh?.close(payload.participant_id);
      break;
    case "chat":
      appendChat(payload.message);
      break;
    case "offer":
      await mesh?.handleOffer(payload.from, payload.sdp);
      break;
    case "answer":
      await mesh?.handleAnswer(payload.from, payload.sdp);
      break;
    case "ice":
      await mesh?.handleIce(payload.from, payload.candidate);
      break;
    case "playback":
      applyPlayback(payload);
      break;
    case "kicked":
      showToast("The host removed you from the room");
      socket.close();
      break;
    case "error":
      showToast(payload.message || payload.code);
      break;
  }
}

function appendChat(message) {
  const item = document.createElement("div");
  item.className = "chat-message";
  item.innerHTML = `<strong></strong><p></p>`;
  item.querySelector("strong").textContent = message.name || "Guest";
  item.querySelector("p").textContent = message.text;
  chatMessages.append(item);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return "0:00";
  const total = Math.floor(seconds);
  return `${Math.floor(total/60)}:${String(total%60).padStart(2,"0")}`;
}

function applyPlayback(playback) {
  if (!playback) return;
  if (playback.state === "play") {
    if (!isHost) {
      if (playback.position && Math.abs(roomVideo.currentTime-playback.position)>1.5) roomVideo.currentTime=playback.position;
      roomVideo.play().catch(()=>showToast("Tap Enable Audio to unlock playback"));
    }
  } else if (playback.state === "pause") {
    if (!isHost) {
      if (playback.position) roomVideo.currentTime=playback.position;
      roomVideo.pause();
    }
  } else if (playback.state === "seek") {
    if (!isHost) roomVideo.currentTime=playback.position;
  }
  document.querySelector("#play-button").textContent = playback.state === "play" ? "Ⅱ" : "▶";
}

async function broadcastMovie(file) {
  stageDetail.textContent = "Inspecting and preparing local playback...";
  const {info, advice} = await movie.load(file);
  const compatibility = document.querySelector("#compatibility");
  compatibility.hidden = false;
  document.querySelector("#compatibility-title").textContent = `${info.name} selected`;
  document.querySelector("#compatibility-detail").textContent = advice;
  setTimeout(()=>compatibility.hidden=true, 9000);

  try {
    movieStream = await movie.capture();
  } catch (error) {
    showToast(error.message);
    return;
  }
  stageEmpty.hidden = true;
  controls.hidden = false;
  roomVideo.muted = false;
  roomVideo.volume = 1;
  await roomVideo.play().catch(()=>{});
  mesh?.addLocalTracks(movieStream);
  seq++;
  send({type:"playback", state:"change", position:0, wall_time:Date.now()/1000, media_id:crypto.randomUUID(), seq});
  showToast("Local playback is ready");
}

document.querySelector("#host-file").addEventListener("change", event=>{
  if (event.target.files[0]) broadcastMovie(event.target.files[0]);
});

document.querySelector("#play-button").addEventListener("click", ()=>{
  if (!isHost || !movieStream) return;
  if (roomVideo.paused) {
    movie.play();
    seq++;
    send({type:"playback", state:"play", position:roomVideo.currentTime, wall_time:Date.now()/1000, seq});
  } else {
    movie.pause();
    seq++;
    send({type:"playback", state:"pause", position:roomVideo.currentTime, wall_time:Date.now()/1000, seq});
  }
});

document.querySelector("#seek-bar").addEventListener("change", event=>{
  if (!isHost) return;
  const position = roomVideo.duration * (Number(event.target.value)/100);
  movie.seek(position);
  seq++;
  send({type:"playback", state:"seek", position, wall_time:Date.now()/1000, seq});
});

roomVideo.addEventListener("timeupdate", ()=>{
  if (roomVideo.duration) {
    document.querySelector("#seek-bar").value = String(roomVideo.currentTime/roomVideo.duration*100);
    document.querySelector("#time-label").textContent = `${formatTime(roomVideo.currentTime)} / ${formatTime(roomVideo.duration)}`;
  }
});

micButton.addEventListener("click", ()=>{
  if (!micStream) return startMicrophone();
  const enabled = micStream.getAudioTracks()[0]?.enabled;
  micStream.getAudioTracks().forEach(track=>track.enabled=!enabled);
  micButton.classList.toggle("active", !enabled);
});
cameraButton.addEventListener("click", toggleCamera);
document.querySelector("#chat-button").addEventListener("click", ()=>chatPanel.hidden=false);
document.querySelector("#chat-close").addEventListener("click", ()=>chatPanel.hidden=true);
document.querySelector("#chat-form").addEventListener("submit", event=>{
  event.preventEvent?.();
  event.preventDefault();
  const input=document.querySelector("#chat-input");
  const text=input.value.trim();
  if (text) send({type:"chat", text});
  input.value="";
});
document.querySelector("#audio-button").addEventListener("click", async ()=>{
  if (isHost) await roomVideo.play();
  else await roomVideo.play();
  showToast("Audio unlocked");
});
document.querySelector("#invite-button").addEventListener("click", async ()=>{
  await navigator.clipboard?.writeText(location.href);
  showToast("Invitation link copied");
});

window.addEventListener("remote-stream", event=>{
  const stream = event.detail.stream;
  const cameraLike = event.detail.track?.kind === "video" &&
    /camera|front|back|user/i.test(event.detail.track.label || "");
  if (!isHost && event.detail.peerId === hostId &&
      event.detail.track?.kind === "video" && !cameraLike) {
    roomVideo.srcObject = stream;
    roomVideo.muted = false;
  }
  const peerId = event.detail.peerId;
  if (stream.getTracks().length) addTile(peerId, `Participant ${peerId.slice(0,5)}`, stream);
});

window.addEventListener("peer-state", event=>{
  if (event.detail.state==="failed") showToast("Peer connection failed; retrying ICE");
});

document.addEventListener("visibilitychange", ()=>{
  if (!document.hidden) send({type:"heartbeat", timestamp:Date.now()});
});

connect();
