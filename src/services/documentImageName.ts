/** Marks a photo in the app's own folder. Only the name is saved, because the folder's path can change. */
export const SAVED_PREFIX = "documents/";

export function isSavedName(saved: string): boolean {
  return saved.startsWith(SAVED_PREFIX);
}

export function fileNameOf(uri: string): string {
  return uri.split(/[?#]/)[0]!.split("/").pop() ?? "";
}

/** A new name for every photo, so a replaced one is never shown from the image cache. */
export function newImageName(documentId: string, uri: string, now = Date.now()): string {
  const extension = /\.([a-z0-9]{2,5})$/i.exec(fileNameOf(uri))?.[1]?.toLowerCase() ?? "jpg";
  return `${documentId.replace(/[^\w-]/g, "")}_${now}.${extension}`;
}
