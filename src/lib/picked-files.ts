// Android hands the page only a short-lived permission to read a picked file (Google Photos, cloud and Files items especially, in
// Chrome and in the app's web view). Reading it a moment later, or after the file field has been cleared, fails with
// NotReadableError. So EVERY file field goes through here: what was picked is copied into memory at once, the field is cleared only
// after that, and everything else (type check, HEIC conversion, preview, upload) works on the copies.

export const UNREADABLE_PHOTO_MESSAGE = "Ye photo phone se read nahi ho payi. Gallery se dobara choose karein.";
export const UNREADABLE_FILE_MESSAGE = "Ye file phone se read nahi ho payi. Dobara choose karein.";

/** Nothing the site accepts is this large: a bigger file is passed on unread, for the screen's own size check to refuse. */
const MAX_COPY_BYTES = 50 * 1024 * 1024;

export type PickedFiles = {
  /** Copies held in memory, safe to use at any later time. */
  files: File[];
  /** How many of the files could not be read from the phone. */
  unreadable: number;
  /** How many were picked (may be more than were wanted). */
  picked: number;
};

async function copyToMemory(file: File): Promise<File> {
  if (file.size > MAX_COPY_BYTES) return file;
  const bytes = await file.arrayBuffer();
  if (bytes.byteLength === 0 && file.size > 0) throw new Error("empty read");
  return new File([bytes], file.name, { type: file.type, lastModified: file.lastModified });
}

/**
 * Takes what was picked in a file field. Call it FIRST in the change handler: all reads start before this function returns its
 * promise. The field is cleared when they are done, so picking the same name again (every camera shot) is noticed.
 */
export async function takePickedFiles(input: HTMLInputElement, limit = Infinity): Promise<PickedFiles> {
  const picked = Array.from(input.files ?? []);
  const reads = picked.slice(0, limit).map(copyToMemory); // no await before this line
  const results = await Promise.allSettled(reads);
  input.value = ""; // only now: clearing the field withdraws the permission to read
  const files = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  return { files, unreadable: results.length - files.length, picked: picked.length };
}
