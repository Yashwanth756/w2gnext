import { inspectFile, qualityAdvice } from "../media_compat.js";

export class MovieManager {
  constructor(video) {
    this.video = video;
    this.objectUrl = null;
    this.stream = null;
    this.nativeStream = null;
    this.audioContext = null;
    this.audioSource = null;
    this.audioDestination = null;
  }

  async unlockAudioCapture() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return false;
    try {
      this.audioContext ||= new AudioContextClass();
      this.video.muted = false;
      await this.audioContext.resume();
      return this.audioContext.state === "running";
    } catch (error) {
      console.error("Movie audio could not be unlocked", error);
      return false;
    }
  }

  async prepareAudioCapture() {
    if (!await this.unlockAudioCapture()) return false;
    try {
      if (!this.audioSource) {
        this.audioSource = this.audioContext.createMediaElementSource(this.video);
        this.audioDestination = this.audioContext.createMediaStreamDestination();
        this.audioSource.connect(this.audioContext.destination);
        this.audioSource.connect(this.audioDestination);
      }
      return true;
    } catch (error) {
      console.error("Movie audio capture could not be enabled", error);
      return false;
    }
  }

  async load(file) {
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.nativeStream?.getTracks().forEach(track=>track.stop());
    this.stream?.getVideoTracks().forEach(track=>track.stop());
    this.nativeStream = null;
    this.stream = null;
    this.objectUrl = URL.createObjectURL(file);
    this.video.src = this.objectUrl;
    this.video.muted = false;
    this.video.playsInline = true;
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(()=>reject(new Error("Timed out while opening this movie")), 30000);
      const cleanup = () => {
        clearTimeout(timeout);
        this.video.removeEventListener("loadeddata", onLoaded);
        this.video.removeEventListener("error", onError);
      };
      const onLoaded = () => {
        cleanup();
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new Error("This browser cannot decode this file. Try MP4 with H.264/AAC."));
      };
      this.video.addEventListener("loadeddata", onLoaded, {once:true});
      this.video.addEventListener("error", onError, {once:true});
      this.video.load();
    });
    await this.video.play();
    const info = await inspectFile(file);
    return {info, advice: qualityAdvice(info)};
  }

  async capture() {
    let nativeStream = null;
    if (typeof this.video.captureStream === "function") {
      nativeStream = this.video.captureStream();
    } else if (typeof this.video.mozCaptureStream === "function") {
      nativeStream = this.video.mozCaptureStream();
    }
    if (!nativeStream) {
      if (navigator.mediaDevices?.getDisplayMedia) {
        throw new Error("captureStream is unavailable. Use desktop tab sharing with 'Share tab audio'.");
      }
      throw new Error("This browser cannot capture local playback for WebRTC.");
    }
    const videoTracks = nativeStream.getVideoTracks();
    if (!videoTracks.length) {
      nativeStream.getTracks().forEach(track=>track.stop());
      throw new Error("The browser did not provide a movie video track.");
    }

    const webAudioTracks = this.audioDestination?.stream.getAudioTracks() || [];
    const nativeAudioTracks = nativeStream.getAudioTracks();
    const audioTracks = webAudioTracks.length ? webAudioTracks : nativeAudioTracks;
    if (webAudioTracks.length) {
      nativeAudioTracks.forEach(track=>track.stop());
    }
    this.nativeStream = nativeStream;
    this.stream = new MediaStream([...videoTracks, ...audioTracks]);
    return this.stream;
  }

  async enableAudio() {
    this.video.muted = false;
    if (this.audioContext?.state !== "running") {
      await this.audioContext?.resume();
    }
  }

  async play() {
    await this.video.play();
  }

  pause() {
    this.video.pause();
  }

  seek(position) {
    if (Number.isFinite(this.video.duration)) {
      this.video.currentTime = Math.min(position, this.video.duration);
    }
  }

  cleanup() {
    this.pause();
    this.video.removeAttribute("src");
    this.video.load();
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = null;
    this.nativeStream?.getTracks().forEach(track=>track.stop());
    this.stream?.getTracks().forEach(track=>track.stop());
    this.audioDestination?.stream.getTracks().forEach(track=>track.stop());
    this.audioContext?.close();
    this.audioContext = null;
    this.audioSource = null;
    this.audioDestination = null;
    this.nativeStream = null;
    this.stream = null;
  }
}
