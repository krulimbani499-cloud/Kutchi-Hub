// Compresses a picked photo in the browser BEFORE it is uploaded: WebP, longest side at most 1600 px (the Travel Desk pictures are
// shown on a phone-sized page, so the original 4000 px / 8 MB photo is never needed). Goes through prepareUploadPhoto first, so an
// iPhone HEIC photo is converted and the file type is checked by its bytes, exactly like every other uploader of the site.
import { prepareUploadPhoto } from "./photo-upload";
import { MAX_PACKAGE_IMAGE_SIDE } from "./travel-packages";

export const TRAVEL_IMAGE_QUALITY = 0.82;

/** The size a picture is drawn at: the same shape, longest side at most `max`, never enlarged. */
export function fitWithin(width: number, height: number, max: number = MAX_PACKAGE_IMAGE_SIDE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export type CompressedImage = { blob: Blob; extension: "webp" | "jpg"; width: number; height: number };

/** The picture ready to upload. Throws with a message for the person when the file cannot be used. */
export async function compressTravelImage(picked: File): Promise<CompressedImage> {
  const file = await prepareUploadPhoto(picked); // type check + HEIC -> JPEG
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => {
      throw new Error(`${picked.name}: yeh photo khul nahi payi. Doosri photo try karo.`);
    });
    const { width, height } = fitWithin(image.naturalWidth, image.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Photo process nahi ho payi.");
    context.drawImage(image, 0, 0, width, height);
    let blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", TRAVEL_IMAGE_QUALITY));
    let extension: "webp" | "jpg" = "webp";
    // A browser that cannot write WebP hands back a PNG: use JPEG instead.
    if (!blob || blob.type !== "image/webp") {
      blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
      extension = "jpg";
    }
    canvas.width = canvas.height = 0;
    if (!blob || blob.size === 0) throw new Error("Photo process nahi ho payi.");
    return { blob, extension, width, height };
  } finally {
    URL.revokeObjectURL(url);
  }
}
