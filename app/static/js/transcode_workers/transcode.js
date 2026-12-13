export class LocalTranscoder {
  constructor() {
    this.worker = new Worker("/static/js/transcode_workers/media.worker.js");
    this.pending = new Map();
    this.worker.onmessage = event => {
      const {id,type,blob,message,progress} = event.data;
      if (type === "progress") {
        this.pending.get(id)?.onProgress?.(progress);
        return;
      }
      const pending = this.pending.get(id);
      if (!pending) return;
      this.pending.delete(id);
      if (type === "done") pending.resolve(blob);
      else pending.reject(new Error(message));
    };
  }

  convert(file, mode="transcode", onProgress) {
    const id = crypto.randomUUID();
    return new Promise((resolve,reject)=>{
      this.pending.set(id,{resolve,reject,onProgress});
      this.worker.postMessage({id,file,mode});
    });
  }

  terminate() {
    this.worker.terminate();
  }
}
