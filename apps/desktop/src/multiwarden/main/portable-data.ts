import * as fs from "fs";
import * as path from "path";

const FOLDER = "multiwarden-appdata";
const UPSTREAM_FOLDER = "bitwarden-appdata";

/** What Electron rebuilds by itself, or what belongs to a running app. */
const NOT_COPIED = new Set([
  "Cache",
  "Code Cache",
  "GPUCache",
  "DawnCache",
  "DawnGraphiteCache",
  "DawnWebGPUCache",
  "logs",
  "lockfile",
]);

/**
 * Multiwarden: where the portable Windows app keeps its data, next to the program. It used to be
 * the folder that Bitwarden's portable app uses as well, so the two overwrote each other's data
 * when kept in one place. The first start copies that folder, so that nobody has to sign in again,
 * and leaves the original for Bitwarden.
 *
 * If copying fails, the old folder stays in use and the next start tries again.
 */
export function portableDataPath(programFolder: string): string {
  const own = path.join(programFolder, FOLDER);
  const upstream = path.join(programFolder, UPSTREAM_FOLDER);
  if (fs.existsSync(own) || !fs.existsSync(upstream)) {
    return own;
  }

  const unfinished = `${own}.copying`;
  try {
    fs.rmSync(unfinished, { recursive: true, force: true });
    fs.cpSync(upstream, unfinished, {
      recursive: true,
      filter: (source) => !NOT_COPIED.has(path.relative(upstream, source)),
    });
    fs.renameSync(unfinished, own);
    return own;
  } catch {
    return upstream;
  }
}
