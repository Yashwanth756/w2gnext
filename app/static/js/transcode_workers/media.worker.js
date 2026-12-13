/* Lazy FFmpeg.wasm worker. The movie bytes stay in browser worker memory. */
self.FFMPEG_BASE = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd";

self.onmessage = async (event) => {
  const {id, file, mode} = event.data;
  try {
    importScripts("https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.15/dist/umd/ffmpeg.js");
    const {FFmpeg} = self.FFmpegWASM;
    if (!FFmpeg) throw new Error("FFmpeg WebAssembly failed to initialize");
    const ffmpeg = new FFmpeg();
    ffmpeg.on("progress", ({progress})=>self.postMessage({id,type:"progress",progress}));
    await ffmpeg.load({
      coreURL: `${self.FFMPEG_BASE}/ffmpeg-core.js`,
      wasmURL: `${self.FFMPEG_BASE}/ffmpeg-core.wasm`,
    });
    const inputName = "input." + (file.name.split(".").pop() || "bin");
    await ffmpeg.writeFile(inputName, new Uint8Array(await file.arrayBuffer()));

    let outputName = "output.mp4";
    let args;
    if (mode === "audio-only") {
      args = ["-i", inputName, "-map","0:v:0","-map","0:a:0","-c:v","copy","-c:a","aac","-b:a","192k","-movflags","+faststart",outputName];
    } else if (mode === "remux") {
      args = ["-i", inputName, "-map","0:v:0","-map","0:a:0","-c","copy","-movflags","+faststart",outputName];
    } else {
      args = ["-i", inputName, "-map","0:v:0","-map","0:a:0","-c:v","libx264","-preset","veryfast","-c:a","aac","-b:a","192k","-movflags","+faststart",outputName];
    }
    await ffmpeg.exec(args);
    const data = await ffmpeg.readFile(outputName);
    await ffmpeg.deleteFile(inputName);
    await ffmpeg.deleteFile(outputName);
    const blob = new Blob([data.buffer], {type:"video/mp4"});
    self.postMessage({id,type:"done",blob});
  } catch (error) {
    self.postMessage({id,type:"error",message:error?.message || "Local conversion failed"});
  }
};
