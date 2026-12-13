import { MovieManager } from "./movie/movie.js";
import { WebRtcMesh } from "./webrtc/mesh.js";

const shell = document.querySelector(".room-shell");
const roomId = shell.dataset.room;
const iceConfig = JSON.parse(shell.dataset.ice);
const roomVideo = document.querySelector("#movie-video");
const remoteAudio = document.querySelector("#remote-audio");
const remoteMovieAudio = document.querySelector("#movie-audio");
const remoteAudioStream = new MediaStream();
const remoteMovieAudioStream = new MediaStream();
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
const name = (sessionStorage.getItem("watch-name") || prompt("Your name", "Friend") || "Friend")
  .trim().slice(0, 24) || "Friend";
const password = sessionStorage.getItem("watch-password") || "";

sessionStorage.setItem("watch-name", name);
roomVideo.muted = true;
roomVideo.playsInline = true;
remoteAudio.srcObject = remoteAudioStream;
remoteMovieAudio.srcObject = remoteMovieAudioStream;

let socket;
let participantId = null;
let isHost = false;
let hostId = null;
let micStream = null;
let cameraStream = null;
let movieStream = null;
let mesh = null;
let seq = 0;
let reconnectDelay = 1000;
let manuallyClosed = false;
const participantNames = new Map();
const remoteAudioRouting = new Map();
const remoteAudioByPeer = new Map();
const heartbeatTimer = setInterval(() => send({type:"heartbeat", timestamp:Date.now()}), 15000);

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(()=>toast.classList.remove("show"), 4000);
}

function removeRemoteAudio(peerId) {
  for (const trackId of [...(remoteAudioByPeer.get(peerId) || [])]) removeRemoteTrack(trackId);
}

function removeRemoteTrack(trackId) {
  const routing = remoteAudioRouting.get(trackId);
  if (!routing) return;
  routing.stream.removeTrack(routing.track);
  remoteAudioRouting.delete(trackId);
  const tracks = remoteAudioByPeer.get(routing.peerId);
  tracks?.delete(trackId);
  if (!tracks?.size) remoteAudioByPeer.delete(routing.peerId);
}

function routeRemoteAudio(peerId, track, role) {
  const stream = role === "movie" ? remoteMovieAudioStream : remoteAudioStream;
  const player = role === "movie" ? remoteMovieAudio : remoteAudio;
  const previous = remoteAudioRouting.get(track.id);
  if (previous?.stream !== stream) {
    previous?.stream.removeTrack(track);
    if (!stream.getTracks().some(item=>item.id === track.id)) stream.addTrack(track);
    remoteAudioRouting.set(track.id, {peerId, track, stream});
  }
  const tracks = remoteAudioByPeer.get(peerId) || new Set();
  tracks.add(track.id);
  remoteAudioByPeer.set(peerId, tracks);
  if (!previous) track.addEventListener("ended", ()=>removeRemoteTrack(track.id), {once:true});
  player.play().catch(()=>{});
}

function send(payload) {
  if (socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({...payload, seq:++seq}));
  }
}

function connect() {
  const protocol = location.protocol === "https:" ? "wss:" : "ws:";
  const currentSocket = new WebSocket(`${protocol}//${location.host}/ws`);
  socket = currentSocket;
  currentSocket.addEventListener("open", () => {
    reconnectDelay = 1000;
    currentSocket.send(JSON.stringify({
      type:"join",
      room:roomId,
      name,
      password,
      host_token:sessionStorage.getItem(`room-host-${roomId}`) || undefined,
      reconnect_token:sessionStorage.getItem(`reconnect-${roomId}`) || undefined,
    }));
  });
  currentSocket.addEventListener("message", event => {
    try {
      handleMessage(JSON.parse(event.data)).catch(error=>{
        console.error("Could not process room message", error);
        showToast("A room message could not be processed");
      });
    } catch (error) {
      console.error("Could not process room message", error);
      showToast("A room message could not be processed");
    }
  });
  currentSocket.addEventListener("close", () => {
    if (manuallyClosed || socket !== currentSocket) return;
    showToast("Connection lost. Reconnecting...");
    setTimeout(connect, reconnectDelay);
    reconnectDelay = Math.min(reconnectDelay * 2, 15000);
  });
  currentSocket.addEventListener("error", () => showToast("Signaling connection error"));
}

function addTile(id, label, stream) {
  let tile = document.querySelector(`[data-participant="${CSS.escape(id)}"]`);
  if (!tile) {
    tile = document.createElement("article");
    tile.className = "participant";
    tile.dataset.participant = id;
    const video = document.createElement("video");
    video.playsInline = true;
    video.autoplay = true;
    video.muted = true;
    const participantLabel = document.createElement("span");
    participantLabel.className = "participant-name";
    tile.append(video, participantLabel);
    participantTiles.append(tile);
  }
  tile.querySelector(".participant-name").textContent = label;
  if (stream) tile.querySelector("video").srcObject = stream;
  return tile;
}

async function startMicrophone() {
  if (!navigator.mediaDevices?.getUserMedia) {
    showToast("Microphone requires a secure connection (HTTPS) and a supported browser");
    return;
  }
  try {
    micStream = await navigator.mediaDevices.getUserMedia({
      audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},
      video:false,
    });
    micStream.getAudioTracks().forEach(track=>track.enabled=true);
    mesh?.addLocalTracks(micStream, "microphone");
    micButton.classList.add("active");
    micButton.setAttribute("aria-label", "Mute microphone");
  } catch (error) {
    showToast(`Microphone unavailable: ${error.message}`);
    micButton.classList.remove("active");
  }
}

async function toggleCamera() {
  if (cameraStream) {
    const track = cameraStream.getVideoTracks()[0];
    if (track) {
      track.enabled = !track.enabled;
      cameraButton.classList.toggle("active", track.enabled);
      cameraButton.setAttribute("aria-label", track.enabled ? "Turn camera off" : "Turn camera on");
      if (track.enabled) {
        addTile(participantId, name, cameraStream);
      } else {
        document.querySelector(`[data-participant="${CSS.escape(participantId)}"]`)?.remove();
      }
    }
    return;
  }
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video:{width:{ideal:640},height:{ideal:360},frameRate:{ideal:15,max:24},facingMode:"user"},
      audio:false,
    });
    mesh?.addLocalTracks(cameraStream, "camera");
    addTile(participantId, name, cameraStream);
    cameraButton.classList.add("active");
    cameraButton.setAttribute("aria-label", "Turn camera off");
  } catch (error) {
    showToast(`Camera unavailable: ${error.message}`);
  }
}

async function handleJoined(data) {
  participantId = data.participant_id;
  isHost = data.host;
  hostId = data.host_id;
  sessionStorage.setItem(`reconnect-${roomId}`, data.reconnect_token);
  hostFileLabel.hidden = !isHost;
  stageStatus.textContent = isHost ? "Choose a movie" : "Waiting for the host";
  stageDetail.textContent = isHost
    ? "Choose a local movie. It stays on this device."
    : "The host's movie appears here when they start playback.";

  mesh?.closeAll();
  mesh = new WebRtcMesh({iceConfig, participantId, send});
  participantNames.clear();
  for (const participant of data.participants) {
    participantNames.set(participant.id, participant.name);
    addTile(participant.id, participant.name);
    if (participant.id !== participantId) mesh.getPeer(participant.id);
  }
  if (micStream) mesh.addLocalTracks(micStream, "microphone");
  if (cameraStream) mesh.addLocalTracks(cameraStream, "camera");
  if (movieStream) mesh.addLocalTracks(movieStream, "movie");
  for (const message of data.chat || []) appendChat(message);
  document.querySelector("#chat-input").disabled = false;
  applyPlayback(data.playback);
  if (!micStream) await startMicrophone();
}

async function handleMessage(payload) {
  switch (payload.type) {
    case "joined":
      await handleJoined(payload);
      break;
    case "participant_joined": {
      const participant = payload.participant;
      participantNames.set(participant.id, participant.name);
      addTile(participant.id, participant.name);
      if (participant.host) {
        hostId = participant.id;
        if (participantId !== hostId) {
          isHost = false;
          hostFileLabel.hidden = true;
        }
      }
      if (participant.id !== participantId) mesh?.getPeer(participant.id);
      showToast(`${participant.name} joined`);
      break;
    }
    case "participant_left":
      document.querySelector(`[data-participant="${CSS.escape(payload.participant_id)}"]`)?.remove();
      mesh?.close(payload.participant_id);
      removeRemoteAudio(payload.participant_id);
      participantNames.delete(payload.participant_id);
      break;
    case "host_disconnected":
      showToast("The host disconnected. The room will resume if they reconnect.");
      break;
    case "chat":
      appendChat(payload.message);
      break;
    case "offer":
    case "answer":
      await mesh?.handleDescription(payload.from, payload.sdp);
      break;
    case "ice":
      await mesh?.handleIce(payload.from, payload.candidate);
      break;
    case "media_role":
      mesh?.setRemoteRole(payload.from, payload.stream_id, payload.role);
      break;
    case "playback":
      applyPlayback(payload);
      break;
    case "kicked":
      manuallyClosed = true;
      showToast("The host removed you from the room");
      socket.close();
      break;
    case "error":
      if (payload.code === "origin_denied") {
        manuallyClosed = true;
        showToast("Connection blocked. Open the room from this app's own domain.");
        socket.close();
        break;
      }
      showToast(payload.message || payload.code);
      if (payload.code === "join_failed") {
        document.querySelector("#chat-input").disabled = true;
      }
      break;
  }
}

function appendChat(message) {
  const item = document.createElement("div");
  item.className = "chat-message";
  const sender = document.createElement("strong");
  sender.textContent = message.name || "Guest";
  const text = document.createElement("p");
  text.textContent = message.text;
  item.append(sender, text);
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
  if (isHost && playback.state === "play") movie.play().catch(error=>showToast(error.message));
  if (isHost && playback.state === "pause") movie.pause();
  if (playback.state === "change" && !isHost) {
    stageStatus.textContent = "The host is preparing a movie";
  }
  document.querySelector("#play-button").textContent = playback.state === "play" ? "Ⅱ" : "▶";
}

async function broadcastMovie(file) {
  if (!isHost) return;
  stageStatus.textContent = "Preparing local playback...";
  try {
    const audioCaptureReady = await movie.prepareAudioCapture();
    const {info, advice} = await movie.load(file);
    const compatibility = document.querySelector("#compatibility");
    compatibility.hidden = false;
    document.querySelector("#compatibility-title").textContent = `${info.name} selected`;
    document.querySelector("#compatibility-detail").textContent = advice;
    setTimeout(()=>compatibility.hidden=true, 9000);
    movieStream = await movie.capture();
    const videoTracks = movieStream.getVideoTracks();
    if (!videoTracks.length) throw new Error("No movie video track could be captured.");
    stageEmpty.hidden = true;
    controls.hidden = false;
    roomVideo.muted = false;
    roomVideo.volume = 1;
    await movie.play();
    mesh?.addLocalTracks(movieStream, "movie");
    send({
      type:"playback",
      state:"change",
      position:0,
      wall_time:Date.now()/1000,
      media_id:crypto.randomUUID(),
    });
    send({type:"playback", state:"play", position:0, wall_time:Date.now()/1000});
    if (!movieStream.getAudioTracks().length) {
      showToast("Movie video is ready, but this browser did not provide a movie audio track");
    } else if (!audioCaptureReady) {
      showToast("Movie audio track is ready. Tap Enable Audio if guests cannot hear it.");
    } else {
      showToast("Movie video and audio are ready to share");
    }
  } catch (error) {
    stageStatus.textContent = "Movie could not be shared";
    showToast(`Could not play this file: ${error.message}`);
  }
}

document.querySelector("#host-file").addEventListener("change", event=>{
  const file = event.target.files?.[0];
  if (file) broadcastMovie(file);
});

document.querySelector("#play-button").addEventListener("click", async ()=>{
  if (!isHost || !movieStream) return;
  try {
    if (roomVideo.paused) {
      await movie.play();
      send({type:"playback", state:"play", position:roomVideo.currentTime, wall_time:Date.now()/1000});
    } else {
      movie.pause();
      send({type:"playback", state:"pause", position:roomVideo.currentTime, wall_time:Date.now()/1000});
    }
  } catch (error) {
    showToast(`Playback failed: ${error.message}`);
  }
});

document.querySelector("#seek-bar").addEventListener("change", event=>{
  if (!isHost || !Number.isFinite(roomVideo.duration)) return;
  const position = roomVideo.duration * (Number(event.target.value)/100);
  movie.seek(position);
  send({type:"playback", state:"seek", position, wall_time:Date.now()/1000});
});

roomVideo.addEventListener("timeupdate", ()=>{
  if (isHost && roomVideo.duration) {
    document.querySelector("#seek-bar").value = String(roomVideo.currentTime/roomVideo.duration*100);
    document.querySelector("#time-label").textContent =
      `${formatTime(roomVideo.currentTime)} / ${formatTime(roomVideo.duration)}`;
  }
});

micButton.addEventListener("click", async ()=>{
  if (!micStream) return startMicrophone();
  const enabled = !micStream.getAudioTracks().every(track=>track.enabled);
  micStream.getAudioTracks().forEach(track=>track.enabled=enabled);
  micButton.classList.toggle("active", enabled);
  micButton.setAttribute("aria-label", enabled ? "Mute microphone" : "Unmute microphone");
});
cameraButton.addEventListener("click", toggleCamera);
document.querySelector("#chat-button").addEventListener("click", ()=>chatPanel.hidden=false);
document.querySelector("#chat-close").addEventListener("click", ()=>chatPanel.hidden=true);
document.querySelector("#chat-form").addEventListener("submit", event=>{
  event.preventDefault();
  const input = document.querySelector("#chat-input");
  const text = input.value.trim();
  if (text) send({type:"chat", text});
  input.value = "";
});
document.querySelector("#audio-button").addEventListener("click", async ()=>{
  try {
    await movie.enableAudio();
    await Promise.all([remoteAudio.play(), remoteMovieAudio.play()]);
    if (!isHost) await roomVideo.play().catch(()=>{});
    showToast("Call and movie audio enabled");
  } catch (error) {
    showToast(`Audio could not be enabled: ${error.message}`);
  }
});
document.querySelector("#invite-button").addEventListener("click", async ()=>{
  try {
    await navigator.clipboard.writeText(location.href);
    showToast("Invitation link copied");
  } catch {
    showToast("Copy this room link: " + location.href);
  }
});

window.addEventListener("remote-track", event=>{
  const {peerId, track, role} = event.detail;
  if (track.kind === "audio") routeRemoteAudio(peerId, track, role);
  if (track.kind !== "video") return;
  const label = participantNames.get(peerId) || `Participant ${peerId.slice(0,5)}`;
  if (peerId === hostId && role === "movie") {
    roomVideo.srcObject = new MediaStream([track]);
    roomVideo.muted = true;
    stageEmpty.hidden = true;
    roomVideo.play().catch(()=>showToast("Tap the audio button to start playback"));
    return;
  }
  if (role === "camera") {
    const tileStream = new MediaStream([track]);
    const tile = addTile(peerId, label, tileStream);
    tile.querySelector("video").muted = true;
    tile.querySelector("video").play().catch(()=>{});
  }
});

window.addEventListener("peer-state", event=>{
  if (event.detail.state === "failed") {
    showToast("Direct connection failed. Check TURN relay settings and try again.");
  }
});
window.addEventListener("webrtc-error", event=>{
  console.error("WebRTC negotiation failed", event.detail.error);
  showToast(`Call connection failed: ${event.detail.error.message}`);
});

document.addEventListener("visibilitychange", ()=>{
  if (!document.hidden) send({type:"heartbeat", timestamp:Date.now()});
});
window.addEventListener("pagehide", ()=>{
  manuallyClosed = true;
  clearInterval(heartbeatTimer);
  mesh?.closeAll();
  micStream?.getTracks().forEach(track=>track.stop());
  cameraStream?.getTracks().forEach(track=>track.stop());
  movie.cleanup();
  socket?.close();
});

connect();
