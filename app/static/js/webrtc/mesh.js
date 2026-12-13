export class WebRtcMesh {
  constructor({iceConfig, localStream, participantId, send}) {
    this.iceConfig = iceConfig;
    this.localStream = localStream;
    this.participantId = participantId;
    this.send = send;
    this.peers = new Map();
    this.remoteStreams = new Map();
  }

  getPeer(peerId) {
    if (this.peers.has(peerId)) return this.peers.get(peerId);
    const peer = new RTCPeerConnection(this.iceConfig);
    this.peers.set(peerId, peer);
    const remote = new MediaStream();
    this.remoteStreams.set(peerId, remote);

    peer.onicecandidate = event => {
      if (event.candidate) {
        this.send({type:"ice", to:peerId, candidate:event.candidate});
      }
    };
    peer.ontrack = event => {
      const stream = this.remoteStreams.get(peerId);
      if (!stream.getTracks().some(track=>track.id===event.track.id)) {
        stream.addTrack(event.track);
      }
      const sourceStream = event.streams?.[0] || stream;
      window.dispatchEvent(new CustomEvent("remote-stream", {
        detail:{peerId, stream:sourceStream, track:event.track}
      }));
    };
    peer.onconnectionstatechange = () => {
      window.dispatchEvent(new CustomEvent("peer-state", {detail:{peerId, state:peer.connectionState}}));
    };

    if (this.localStream) {
      this.localStream.getTracks().forEach(track=>peer.addTrack(track, this.localStream));
    }
    peer.onnegotiationneeded = async () => {
      if (peer.signalingState !== "stable") return;
      try {
        const offer = await peer.createOffer();
        await peer.setLocalDescription(offer);
        this.send({type:"offer", to:peerId, sdp:peer.localDescription});
      } catch (error) {
        console.error("Negotiation failed", error);
      }
    };
    return peer;
  }

  async handleOffer(from, sdp) {
    const peer = this.getPeer(from);
    await peer.setRemoteDescription(sdp);
    const answer = await peer.createAnswer();
    await peer.setLocalDescription(answer);
    this.send({type:"answer", to:from, sdp:peer.localDescription});
  }

  async handleAnswer(from, sdp) {
    const peer = this.getPeer(from);
    if (peer.signalingState === "have-local-offer") {
      await peer.setRemoteDescription(sdp);
    }
  }

  async handleIce(from, candidate) {
    const peer = this.getPeer(from);
    if (peer.remoteDescription) {
      await peer.addIceCandidate(candidate);
    } else {
      peer.pendingCandidates ||= [];
      peer.pendingCandidates.push(candidate);
    }
  }

  async addPendingIce(peer) {
    for (const candidate of peer.pendingCandidates || []) {
      await peer.addIceCandidate(candidate);
    }
    peer.pendingCandidates = [];
  }

  addLocalTracks(stream) {
    this.localStream = stream;
    for (const peer of this.peers.values()) {
      const existing = new Set(peer.getSenders().map(sender=>sender.track?.id));
      for (const track of stream.getTracks()) {
        if (!existing.has(track.id)) peer.addTrack(track, stream);
      }
    }
  }

  replaceTrack(oldTrack, newTrack, stream) {
    for (const peer of this.peers.values()) {
      const sender = peer.getSenders().find(item=>item.track?.id===oldTrack?.id);
      if (sender) sender.replaceTrack(newTrack);
      else if (newTrack) peer.addTrack(newTrack, stream);
    }
  }

  close(peerId) {
    const peer = this.peers.get(peerId);
    if (peer) peer.close();
    this.peers.delete(peerId);
    this.remoteStreams.delete(peerId);
  }

  closeAll() {
    for (const peer of this.peers.values()) peer.close();
    this.peers.clear();
  }
}
