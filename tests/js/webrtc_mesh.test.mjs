import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const source = await readFile(new URL("../../app/static/js/webrtc/mesh.js", import.meta.url), "utf8");
const {WebRtcMesh} = await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);

class EventTargetMock {
  listeners = new Map();
  addEventListener(type, callback) {
    const listeners = this.listeners.get(type) || [];
    listeners.push(callback);
    this.listeners.set(type, listeners);
  }
  dispatchEvent(event) {
    for (const listener of this.listeners.get(event.type) || []) listener(event);
    return true;
  }
}

class MediaStreamMock {
  constructor(tracks=[]) {
    this.id = `stream-${Math.random()}`;
    this.tracks = [...tracks];
  }
  getTracks() { return this.tracks; }
  getAudioTracks() { return this.tracks.filter(track=>track.kind==="audio"); }
  getVideoTracks() { return this.tracks.filter(track=>track.kind==="video"); }
  addTrack(track) { this.tracks.push(track); }
}

class PeerConnectionMock {
  constructor() {
    this.signalingState = "stable";
    this.connectionState = "new";
    this.senders = [];
    this.remoteTracks = new Set();
    this.remoteCandidates = [];
    this.pendingCandidates = [];
  }
  addTrack(track, stream) {
    this.senders.push({track, stream});
    queueMicrotask(()=>this.onnegotiationneeded?.());
    return this.senders.at(-1);
  }
  getSenders() { return this.senders; }
  async setLocalDescription(description) {
    if (description?.type === "rollback") {
      this.localDescription = null;
      this.signalingState = "stable";
      return;
    }
    const type = description?.type ||
      (this.signalingState === "have-remote-offer" ? "answer" : "offer");
    this.localDescription = description || {
      type,
      sdp:`mock-${type}`,
      tracks:this.senders.map(({track,stream})=>({track,stream})),
    };
    this.signalingState = type === "offer" ? "have-local-offer" : "stable";
  }
  async setRemoteDescription(description) {
    this.remoteDescription = description;
    this.signalingState = description.type === "offer" ? "have-remote-offer" : "stable";
    for (const {track,stream} of description.tracks || []) {
      if (this.remoteTracks.has(track.id)) continue;
      this.remoteTracks.add(track.id);
      this.ontrack?.({track, streams:[stream]});
    }
  }
  async addIceCandidate(candidate) { this.remoteCandidates.push(candidate); }
  restartIce() {}
  close() { this.signalingState = "closed"; }
}

function track(id, kind, label) {
  return {id, kind, label, enabled:true};
}

test("mesh negotiates bidirectional media, buffers ICE, and routes track roles", async () => {
  globalThis.MediaStream = MediaStreamMock;
  globalThis.RTCPeerConnection = PeerConnectionMock;
  globalThis.window = new EventTargetMock();

  const errors = [];
  const received = [];
  window.addEventListener("webrtc-error", event=>errors.push(event.detail.error));
  window.addEventListener("remote-track", event=>received.push(event.detail));

  let host;
  let guest;
  const route = (receiver, from, message) => {
    queueMicrotask(async () => {
      try {
        if (message.type === "media_role") receiver.setRemoteRole(from, message.stream_id, message.role);
        else if (message.type === "ice") await receiver.handleIce(from, message.candidate);
        else if (message.type === "offer" || message.type === "answer") {
          await receiver.handleDescription(from, message.sdp);
        }
      } catch (error) {
        errors.push(error);
      }
    });
  };
  host = new WebRtcMesh({
    iceConfig:{iceServers:[]},
    participantId:"A-host",
    send:message=>route(guest, "A-host", message),
  });
  guest = new WebRtcMesh({
    iceConfig:{iceServers:[]},
    participantId:"B-guest",
    send:message=>route(host, "B-guest", message),
  });

  const hostPeer = host.getPeer("B-guest");
  const guestPeer = guest.getPeer("A-host");
  await guest.handleIce("A-host", {candidate:"early-candidate"});

  const movie = new MediaStreamMock([
    track("movie-video", "video", "movie"),
    track("movie-audio", "audio", "movie"),
  ]);
  const mic = new MediaStreamMock([track("host-mic", "audio", "microphone")]);
  const camera = new MediaStreamMock([track("host-camera", "video", "camera")]);
  const guestMic = new MediaStreamMock([track("guest-mic", "audio", "microphone")]);
  host.addLocalTracks(movie, "movie");
  host.addLocalTracks(mic, "microphone");
  host.addLocalTracks(camera, "camera");
  guest.addLocalTracks(guestMic, "microphone");

  const deadline = Date.now() + 1500;
  while (Date.now() < deadline &&
      (hostPeer.signalingState !== "stable" ||
       guestPeer.signalingState !== "stable" ||
       received.length < 5)) {
    await new Promise(resolve=>setTimeout(resolve, 10));
  }

  assert.deepEqual(errors, []);
  assert.equal(hostPeer.senders.length, 4);
  assert.equal(guestPeer.senders.length, 1);
  assert.ok(guestPeer.remoteCandidates.some(item=>item.candidate==="early-candidate"));
  assert.ok(received.some(item=>item.peerId==="A-host" && item.role==="movie" && item.track.kind==="video"));
  assert.ok(received.some(item=>item.peerId==="A-host" && item.role==="microphone" && item.track.kind==="audio"));
  assert.ok(received.some(item=>item.peerId==="A-host" && item.role==="camera" && item.track.kind==="video"));
  assert.ok(received.some(item=>item.peerId==="B-guest" && item.role==="microphone" && item.track.kind==="audio"));
});
