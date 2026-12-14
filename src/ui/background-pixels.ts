// Browser APIs stay in the plugin iframe. The document sandbox only exports a
// thumbnail and receives its RGBA data; no browser globals enter main.js.
export async function decodeBackgroundPixels(bytes: number[]): Promise<number[]> {
  if (!bytes.length || bytes.length > 2 * 1024 * 1024) throw Error("背景缩略图数据无效");
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "image/png" }));
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve(); image.onerror = () => reject(Error("背景缩略图无法读取")); image.src = url;
    });
    if (!image.naturalWidth || !image.naturalHeight) throw Error("背景缩略图为空");
    const scale = Math.min(1, 64 / image.naturalWidth, 160 / image.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw Error("背景取样暂不可用");
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return Array.from(ctx.getImageData(0, 0, canvas.width, canvas.height).data);
  } finally { URL.revokeObjectURL(url); }
}
