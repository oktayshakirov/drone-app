/**
 * Photos of documents. The camera and the gallery hand over a file in the temporary folder, which the
 * phone may empty at any time, so a saved photo is copied into the app's own folder.
 */
import { Directory, File, Paths } from "expo-file-system";
import { fileNameOf, isSavedName, newImageName, SAVED_PREFIX } from "./documentImageName";

function folder(): Directory {
  return new Directory(Paths.document, "documents");
}

/** True when the photo is in the app's own folder already. */
export function isKept(uri: string): boolean {
  return uri.startsWith(folder().uri);
}

/** Makes sure the photo is in the app's own folder and returns the short name to save. */
export function keepImage(documentId: string, uri: string): string {
  if (isKept(uri)) return SAVED_PREFIX + fileNameOf(uri);
  const target = folder();
  target.create({ intermediates: true, idempotent: true });
  const name = newImageName(documentId, uri);
  new File(uri).copy(new File(target, name));
  return SAVED_PREFIX + name;
}

/** Where a saved photo is right now, or undefined when its file is gone. */
export function imageLocation(saved: string): string | undefined {
  // Up to 1.7.0 the full path into the temporary folder was saved. On iPhone that path changes with
  // every app update, so the photo is looked up by its name in today's folder.
  const places = isSavedName(saved)
    ? [() => new File(folder(), fileNameOf(saved))]
    : [
        () => new File(saved),
        () => new File(Paths.cache, "ImagePicker", fileNameOf(saved)),
      ];
  for (const place of places) {
    try {
      const file = place();
      if (file.exists) return file.uri;
    } catch {
      // Not a path this phone can open.
    }
  }
  return undefined;
}

export function removeImage(uri: string | undefined): void {
  if (!uri || !isKept(uri)) return;
  try {
    new File(uri).delete();
  } catch {
    // A leftover file does no harm.
  }
}
