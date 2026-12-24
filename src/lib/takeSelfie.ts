// Turns a photo from the phone's camera into a small square selfie.
// Runs in the browser, so the full-size photo never leaves the phone. Drawing
// it again also drops hidden details that cameras add, like the location.
import { cropSquare, isSelfieData, SELFIE_SIZE, type Crop } from "./selfie";

/** The working copy is at most this big, so dragging stays smooth on older phones. */
const WORKING_SIZE = 1600;

/** Opens a camera photo (or an earlier selfie) so it can be moved and zoomed. */
export async function openPhoto(photo: File | string): Promise<HTMLCanvasElement> {
  const url = typeof photo === "string" ? photo : URL.createObjectURL(photo);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const shrink = Math.min(1, WORKING_SIZE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.naturalWidth * shrink);
    canvas.height = Math.round(image.naturalHeight * shrink);
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    if (typeof photo !== "string") URL.revokeObjectURL(url);
  }
}

/** Draws the chosen square of the photo onto `canvas`, exactly as it will look on the TV. */
export function drawSelfie(canvas: HTMLCanvasElement, photo: HTMLCanvasElement, crop: Crop): void {
  canvas.width = canvas.height = SELFIE_SIZE;
  const { x, y, side } = cropSquare(photo.width, photo.height, crop);
  canvas.getContext("2d")!.drawImage(photo, x, y, side, side, 0, 0, SELFIE_SIZE, SELFIE_SIZE);
}

/** The finished selfie, small enough to send. */
export function saveSelfie(photo: HTMLCanvasElement, crop: Crop): string {
  const canvas = document.createElement("canvas");
  drawSelfie(canvas, photo, crop);
  // Very detailed photos can come out too big: squeeze harder until it fits.
  for (const quality of [0.82, 0.65, 0.45, 0.25]) {
    const data = canvas.toDataURL("image/jpeg", quality);
    if (isSelfieData(data)) return data;
  }
  throw new Error("The photo is too big");
}
