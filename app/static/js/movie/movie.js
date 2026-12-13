import { inspectFile, qualityAdvice } from "../media_compat.js";

export class MovieManager {
  constructor(video) {
    this.video = video;
    this.objectUrl = null;
    this.stream = null;
  }

  async load(file) {
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = URL.createObjectURL(file);
    this.video.src = this.objectUrl;
    this.video.muted = true;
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
    let stream = null;
    if (typeof this.video.captureStream === "function") {
      stream = this.video.captureStream();
    } else if (typeof this.video.mozCaptureStream === "function") {
      stream = this.video.mozCaptureStream();
    }
    if (!stream) {
      if (navigator.mediaDevices?.getDisplayMedia) {
        throw new Error("captureStream is unavailable. Use desktop tab sharing with 'Share tab audio'.");
      }
      if (!stream.getVideoTracks().length) {
        throw new Error("The browser did not provide a movie video track.");
      }
      throw new Error("This browser cannot capture local playback for WebRTC.");
    }
    this.stream = stream;
    return stream;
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
    this.stream?.getTracks().forEach(track=>track.stop());
    this.stream = null;
  }
}
