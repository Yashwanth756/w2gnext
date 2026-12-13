import { inspectFile, qualityAdvice } from "../media_compat.js";
import { LocalTranscoder } from "../transcode_workers/transcode.js";

export class MovieManager {
  constructor(video) {
    this.video = video;
    this.objectUrl = null;
    this.stream = null;
  }

  async load(file) {
    const videoProbe = document.createElement("video");
    const unusualContainer = ["mkv","avi","wmv","flv","ts","m2ts"].includes(
      (file.name.split(".").pop() || "").toLowerCase()
    );
    if (unusualContainer && typeof Worker === "function") {
      const canPlay = videoProbe.canPlayType(file.type || "video/mp4");
      if (!canPlay) {
        const transcoder = new LocalTranscoder();
        const blob = await transcoder.convert(file, "transcode", progress=>{
          window.dispatchEvent(new CustomEvent("conversion-progress", {detail:{progress}}));
        });
        transcoder.terminate();
        file = new File([blob], "converted.mp4", {type:"video/mp4"});
      }
    }
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = URL.createObjectURL(file);
    this.video.src = this.objectUrl;
    this.video.muted = true;
    this.video.playsInline = true;
    await this.video.play().catch(() => {});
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
