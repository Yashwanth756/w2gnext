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
    this.listeners = new Map();
  }
  addEventListener(type, callback) {
    const listeners = this.listeners.get(type) || [];
    listeners.push(callback);
    this.listeners.set(type, listeners);
  }
  removeEventListener(type, callback) {
    this.listeners.set(type, (this.listeners.get(type) || []).filter(item=>item!==callback));
  }
  dispatchStateChange() {
    for (const listener of this.listeners.get("signalingstatechange") || []) {
      listener({type:"signalingstatechange"});
    }
  }
  addTrack(track, stream) {
    const sender = {
      track,
      stream,
      parameters:{encodings:[{}],degradationPreference:"maintain-framerate"},
      getParameters() { return structuredClone(this.parameters); },
      async setParameters(parameters) { this.parameters = parameters; },
      async replaceTrack(nextTrack) { this.track = nextTrack; },
    };
    this.senders.push(sender);
    queueMicrotask(()=>this.onnegotiationneeded?.());
    return this.senders.at(-1);
  }
  getSenders() { return this.senders; }
  getTransceivers() {
    return this.senders.map(sender=>({sender, currentDirection:"sendrecv"}));
  }
  async setLocalDescription(description) {
    if (description?.type === "rollback") {
      this.localDescription = null;
      this.signalingState = "stable";
      this.dispatchStateChange();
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
    this.dispatchStateChange();
  }
  async setRemoteDescription(description) {
    this.remoteDescription = description;
    this.signalingState = description.type === "offer" ? "have-remote-offer" : "stable";
    this.dispatchStateChange();
    for (const {track,stream} of description.tracks || []) {
      if (this.remoteTracks.has(track.id)) continue;
      this.remoteTracks.add(track.id);
      this.ontrack?.({track, streams:[stream]});
    }
  }
  async addIceCandidate(candidate) { this.remoteCandidates.push(candidate); }
  restartIce() {}
  close() {
    this.signalingState = "closed";
    this.dispatchStateChange();
  }
}

function track(id, kind, label) {
  return {id, kind, label, enabled:true, getSettings:()=>({height:1440})};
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
  const screen = new MediaStreamMock([
    track("screen-video", "video", "screen"),
    track("screen-audio", "audio", "screen"),
  ]);
  const guestMic = new MediaStreamMock([track("guest-mic", "audio", "microphone")]);
  host.addLocalTracks(movie, "movie");
  host.addLocalTracks(mic, "microphone");
  host.addLocalTracks(camera, "camera");
  host.addLocalTracks(screen, "screen");
  guest.addLocalTracks(guestMic, "microphone");
  await host.setMovieQuality("720p");

  const deadline = Date.now() + 1500;
  while (Date.now() < deadline &&
      (hostPeer.signalingState !== "stable" ||
       guestPeer.signalingState !== "stable" ||
       received.length < 7)) {
    await new Promise(resolve=>setTimeout(resolve, 10));
  }

  assert.deepEqual(errors, []);
  assert.equal(hostPeer.senders.length, 6);
  assert.equal(guestPeer.senders.length, 1);
  const movieVideoSender = hostPeer.senders.find(sender=>sender.track.id==="movie-video");
  const movieAudioSender = hostPeer.senders.find(sender=>sender.track.id==="movie-audio");
  assert.equal(movieVideoSender.parameters.encodings[0].scaleResolutionDownBy, 2);
  assert.equal(movieVideoSender.parameters.encodings[0].maxBitrate, 6_000_000);
  assert.equal(movieAudioSender.parameters.encodings[0].maxBitrate, 256_000);
  const screenVideoSender = hostPeer.senders.find(sender=>sender.track.id==="screen-video");
  assert.equal(screenVideoSender.parameters.encodings[0].maxBitrate, 20_000_000);
  assert.equal(screenVideoSender.parameters.encodings[0].scaleResolutionDownBy, 1);
  assert.equal(screenVideoSender.parameters.degradationPreference, "maintain-resolution");
  assert.ok(guestPeer.remoteCandidates.some(item=>item.candidate==="early-candidate"));
  assert.ok(received.some(item=>item.peerId==="A-host" && item.role==="movie" && item.track.kind==="video"));
  assert.ok(received.some(item=>item.peerId==="A-host" && item.role==="microphone" && item.track.kind==="audio"));
  assert.ok(received.some(item=>item.peerId==="A-host" && item.role==="camera" && item.track.kind==="video"));
  assert.ok(received.some(item=>item.peerId==="A-host" && item.role==="screen" && item.track.kind==="video"));
  assert.ok(received.some(item=>item.peerId==="A-host" && item.role==="screen" && item.track.kind==="audio"));
  assert.ok(received.some(item=>item.peerId==="B-guest" && item.role==="microphone" && item.track.kind==="audio"));
});
