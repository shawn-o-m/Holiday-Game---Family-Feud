// Turns a photo from the phone's camera into a small square selfie.
// Runs in the browser, so the full-size photo never leaves the phone. Drawing
// it again also drops hidden details that cameras add, like the location.
import { centerSquare, isSelfieData, SELFIE_SIZE } from "./selfie";

export async function makeSelfie(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = SELFIE_SIZE;
    const { x, y, side } = centerSquare(image.naturalWidth, image.naturalHeight);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser can't resize photos");
    context.drawImage(image, x, y, side, side, 0, 0, SELFIE_SIZE, SELFIE_SIZE);
    // Very detailed photos can come out too big: squeeze harder until it fits.
    for (const quality of [0.82, 0.65, 0.45, 0.25]) {
      const data = canvas.toDataURL("image/jpeg", quality);
      if (isSelfieData(data)) return data;
    }
    throw new Error("The photo is too big");
  } finally {
    URL.revokeObjectURL(url);
  }
}
