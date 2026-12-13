export class WebRtcMesh {
  constructor({iceConfig, participantId, send}) {
    this.iceConfig = iceConfig;
    this.participantId = participantId;
    this.send = send;
    this.peers = new Map();
    this.localTracks = new Map();
    this.remoteRoles = new Map();
    this.remoteTracks = new Map();
  }

  getPeer(peerId) {
    if (this.peers.has(peerId)) return this.peers.get(peerId);

    const peer = new RTCPeerConnection(this.iceConfig);
    peer.polite = this.participantId.localeCompare(peerId) > 0;
    peer.makingOffer = false;
    peer.ignoreOffer = false;
    peer.isSettingRemoteAnswerPending = false;
    peer.iceRestarted = false;
    peer.pendingCandidates = [];
    this.peers.set(peerId, peer);

    peer.onicecandidate = event => {
      if (event.candidate) {
        this.send({
          type: "ice",
          to: peerId,
          candidate: event.candidate.toJSON?.() || event.candidate,
        });
      }
    };
    peer.ontrack = event => {
      const stream = event.streams[0] || new MediaStream([event.track]);
      const streamId = stream.id;
      const tracks = this.remoteTracks.get(peerId) || new Map();
      tracks.set(event.track.id, {track: event.track, stream});
      this.remoteTracks.set(peerId, tracks);
      this.dispatchTrack(peerId, event.track, stream, this.remoteRoles.get(peerId)?.get(streamId));
    };
    peer.onnegotiationneeded = async () => {
      try {
        peer.makingOffer = true;
        if (peer.signalingState !== "stable") return;
        await peer.setLocalDescription();
        this.send({type: peer.localDescription.type, to: peerId, sdp: peer.localDescription});
      } catch (error) {
        window.dispatchEvent(new CustomEvent("webrtc-error", {detail:{peerId, error}}));
      } finally {
        peer.makingOffer = false;
      }
    };
    peer.onconnectionstatechange = () => {
      window.dispatchEvent(new CustomEvent("peer-state", {
        detail:{peerId, state:peer.connectionState},
      }));
      if (peer.connectionState === "failed" && !peer.polite &&
          !peer.iceRestarted && peer.signalingState === "stable") {
        peer.iceRestarted = true;
        peer.restartIce();
      }
    };

    for (const {track, stream, role} of this.localTracks.values()) {
      this.announceRole(peerId, stream, role);
      peer.addTrack(track, stream);
    }
    return peer;
  }

  announceRole(peerId, stream, role) {
    this.send({type:"media_role", to:peerId, stream_id:stream.id, role});
  }

  dispatchTrack(peerId, track, stream, role) {
    window.dispatchEvent(new CustomEvent("remote-track", {
      detail:{peerId, track, stream, role:role || "unknown"},
    }));
  }

  setRemoteRole(peerId, streamId, role) {
    const roles = this.remoteRoles.get(peerId) || new Map();
    roles.set(streamId, role);
    this.remoteRoles.set(peerId, roles);
    for (const {track, stream} of this.remoteTracks.get(peerId)?.values() || []) {
      if (stream.id === streamId) this.dispatchTrack(peerId, track, stream, role);
    }
  }

  async addPendingIce(peer) {
    const candidates = peer.pendingCandidates.splice(0);
    for (const candidate of candidates) {
      await peer.addIceCandidate(candidate);
    }
  }

  async handleDescription(from, description) {
    const peer = this.getPeer(from);
    const readyForOffer = !peer.makingOffer &&
      (peer.signalingState === "stable" || peer.isSettingRemoteAnswerPending);
    const collision = description.type === "offer" && !readyForOffer;
    peer.ignoreOffer = !peer.polite && collision;
    if (peer.ignoreOffer) return;

    if (collision && peer.polite) {
      await peer.setLocalDescription({type:"rollback"});
    }
    peer.isSettingRemoteAnswerPending = description.type === "answer";
    try {
      await peer.setRemoteDescription(description);
    } finally {
      peer.isSettingRemoteAnswerPending = false;
    }
    await this.addPendingIce(peer);

    if (description.type === "offer") {
      await peer.setLocalDescription();
      this.send({type:"answer", to:from, sdp:peer.localDescription});
    }
  }

  async handleIce(from, candidate) {
    const peer = this.getPeer(from);
    if (!candidate) return;
    if (peer.remoteDescription) {
      try {
        await peer.addIceCandidate(candidate);
      } catch (error) {
        if (!peer.ignoreOffer) throw error;
      }
    } else {
      peer.pendingCandidates.push(candidate);
    }
  }

  addLocalTracks(stream, role) {
    for (const track of stream.getTracks()) {
      this.localTracks.set(track.id, {track, stream, role});
    }
    for (const [peerId, peer] of this.peers) {
      const existing = new Set(peer.getSenders().map(sender=>sender.track?.id));
      for (const track of stream.getTracks()) {
        if (!existing.has(track.id)) {
          this.announceRole(peerId, stream, role);
          peer.addTrack(track, stream);
        }
      }
    }
  }

  setTrackEnabled(role, enabled) {
    for (const {track, role:trackRole} of this.localTracks.values()) {
      if (trackRole === role) {
        track.enabled = enabled;
      }
    }
  }

  close(peerId) {
    this.peers.get(peerId)?.close();
    this.peers.delete(peerId);
    this.remoteRoles.delete(peerId);
    this.remoteTracks.delete(peerId);
  }

  closeAll() {
    for (const peer of this.peers.values()) peer.close();
    this.peers.clear();
    this.remoteRoles.clear();
    this.remoteTracks.clear();
  }
}
