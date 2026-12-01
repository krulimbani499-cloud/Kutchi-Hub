// What a person picks -> what is uploaded. Every photo uploader goes through prepareUploadPhoto, so the stored file is always a
// picture every browser can show, named and typed by what its first BYTES say it is, not by what the phone called it.
//
// iPhone: the photo library and the camera normally hand the page a JPEG, but "Choose File" (the Files app) passes the original
// HEIC through, as do computers and some Android phones. HEIC / HEIF is converted to JPEG here, in the browser: by the browser
// itself where it can read HEIC (Safari 17 and newer), else by a library that is downloaded only at that moment.

export const UNSUPPORTED_PHOTO_MESSAGE = "Please upload a JPG, PNG, WebP or iPhone (HEIC) photo.";
export const HEIC_FAILED_MESSAGE = "This iPhone (HEIC) photo could not be converted. Check your connection and try again, or save it as JPG first.";
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
/** Longest side of a converted picture: more than the site ever shows, and within what an iPhone can draw (about 16.7 million pixels). */
export const MAX_CONVERTED_SIDE = 4096;

export type PictureKind = "jpeg" | "png" | "webp" | "avif" | "heic";

const HEIF_BRANDS = ["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs", "mif1", "msf1"];

/** The kind of picture the first bytes of a file show, or null when it is none of these. */
export function pictureKindOf(b: Uint8Array): PictureKind | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return "png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  if (ascii(4, 8) !== "ftyp") return null;
  // An ISO media file: its first box lists the "brands" (main one at byte 8, compatible ones from byte 16).
  const end = Math.min(b.length, ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0);
  const brands = [ascii(8, 12)];
  for (let at = 16; at + 4 <= end; at += 4) brands.push(ascii(at, at + 4));
  // AVIF files list "mif1" too, so they are recognised first.
  if (brands.some((x) => x === "avif" || x === "avis")) return "avif";
  return brands.some((x) => HEIF_BRANDS.includes(x)) ? "heic" : null;
}

/** Draws a decoded picture at most MAX_CONVERTED_SIDE wide / high and encodes it as JPEG. */
async function toJpeg(source: CanvasImageSource, width: number, height: number): Promise<Blob | null> {
  const scale = Math.min(1, MAX_CONVERTED_SIDE / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext("2d");
  if (!context || !canvas.width || !canvas.height) return null;
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
  // Give the pixel memory back at once (a phone converts several photos in a row).
  canvas.width = canvas.height = 0;
  return blob && blob.size > 0 ? blob : null;
}

/** With the browser's own decoder (Safari reads HEIC and applies the photo's rotation); null when it cannot read the file. */
async function convertNatively(file: Blob): Promise<Blob | null> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return await toJpeg(image, image.naturalWidth, image.naturalHeight);
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** With the library, for browsers that cannot read HEIC. Never part of the server build, and downloaded only when needed. */
async function convertWithLibrary(file: Blob): Promise<Blob | null> {
  if (import.meta.env.SSR) return null;
  const { heicTo } = await import("heic-to/csp");
  const bitmap = await heicTo({ blob: file, type: "bitmap" });
  try {
    return await toJpeg(bitmap, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

/**
 * The file to upload for a picked file: JPG, PNG, WebP and AVIF as they are, HEIC / HEIF converted to JPEG, each with the name
 * ending and type that match its bytes. Throws with a message for the person when the file cannot be used.
 */
export async function prepareUploadPhoto(picked: File): Promise<File> {
  const kind = pictureKindOf(new Uint8Array(await picked.slice(0, 64).arrayBuffer()));
  if (!kind) throw new Error(`${picked.name}: ${UNSUPPORTED_PHOTO_MESSAGE}`);
  let content: Blob = picked;
  if (kind === "heic") {
    const converted = (await convertNatively(picked)) ?? (await convertWithLibrary(picked).catch(() => null));
    if (!converted) throw new Error(`${picked.name}: ${HEIC_FAILED_MESSAGE}`);
    content = converted;
  }
  if (content.size > MAX_PHOTO_BYTES) throw new Error(`${picked.name} is larger than 10MB`);
  const extension = kind === "jpeg" || kind === "heic" ? "jpg" : kind;
  const base = picked.name.replace(/\.[^.]*$/, "") || "photo";
  return new File([content], `${base}.${extension}`, { type: kind === "heic" ? "image/jpeg" : `image/${kind}` });
}
