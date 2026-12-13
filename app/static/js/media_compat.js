const SIGNATURES = [
  {name:"Matroska/WebM", test:b=>b[0]===0x1a&&b[1]===0x45&&b[2]==0xdf&&b[3]==0xa3},
  {name:"AVI", test:b=>String.fromCharCode(...b.slice(0,4))==="RIFF"&&String.fromCharCode(...b.slice(8,12))==="AVI "},
  {name:"MP4/MOV", test:b=>String.fromCharCode(...b.slice(4,8))==="ftyp"},
  {name:"MPEG-TS", test:b=>b[0]===0x47},
  {name:"Flash Video", test:b=>String.fromCharCode(...b.slice(0,3))==="FLV"},
  {name:"Windows WMV/ASF", test:b=>String.fromCharCode(...b.slice(0,4))===String.fromCharCode(0x30,0x26,0xb2,0x75)},
];

export async function inspectFile(file) {
  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const signature = SIGNATURES.find(item=>item.test(bytes));
  const video = document.createElement("video");
  const extension = (file.name.split(".").pop() || "").toLowerCase();
  const candidates = {
    mp4: `video/mp4; codecs="avc1.42E01E, mp4a.40.2"`,
    webm: `video/webm; codecs="vp9, opus"`,
  };
  return {
    name: signature?.name || `${extension.toUpperCase()} file`,
    size: file.size,
    type: file.type,
    extension,
    nativeMp4: video.canPlayType(candidates.mp4) !== "",
    nativeWebm: video.canPlayType(candidates.webm) !== "",
  };
}

export function qualityAdvice(info) {
  if (info.extension === "mkv" || info.extension === "avi" || info.extension === "wmv" || info.extension === "flv") {
    return "Container may need local remuxing. MP4/H.264/AAC usually has the widest mobile support.";
  }
  if (info.extension === "ts" || info.extension === "m2ts") {
    return "Transport streams may need local remuxing. Native MP4 capture is preferred.";
  }
  return "Verify the actual codec and audio track in this browser. The file is not uploaded.";
}
