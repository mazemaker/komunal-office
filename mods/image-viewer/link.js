// Cmd-click (Ctrl-click) on an image's path in a terminal shows it in Herdr, in a window beside the work.
// Anything that can't be shown is passed on, so it opens in the system's app as before.

import { appHome, exec, hc, home, openOverlay, window } from "herdr";

const CACHE = "data/image-viewer";   // image() only shows files in the app's folder
const LINES = 200, MOST = 20;        // lines above the screen looked through for more images; images in one window
const PATHS = /[^\s"'`()<>[\]{}|│┃]+\.(?:png|jpe?g|gif|webp|bmp|tiff?|ico|svg|heic|heif|avif)(?![\w/])/gi;

export async function handleLink({ link, source }) {
  if (link.kind !== "file" || !link.path) return "pass";   // no path: on another machine, or gone
  const paths = around(await printed(source), link.path);
  const shown = await prepare(paths);
  const images = paths.map((path, i) => ({ path, ...shown[i] })).filter((x) => x.file);
  const at = images.findIndex((x) => x.path === link.path);
  if (at < 0) return "pass";
  openOverlay({ mod: "image-viewer", kind: "window", key: "image-viewer", width: 0.6, height: 0.8, props: { images, at } });
  return "handled";
}

// The image paths a terminal printed, in order: ← and → go through them.
async function printed({ terminal, cwd }) {
  let text = "";
  try { text = (await hc(["read", terminal, "--lines", String(LINES)])).stdout; } catch { /* only the clicked one */ }
  return (text.match(PATHS) ?? []).map((p) => {
    p = p.replace(/^file:\/\//, "");
    if (/^(?:\/|[A-Za-z]:[\\/])/.test(p)) return p;
    return p.startsWith("~/") ? home() + p.slice(1) : cwd ? `${cwd}/${p.replace(/^\.\//, "")}` : null;
  }).filter(Boolean);
}

// Each path once, where it was printed last; at most MOST of them, with the clicked one among them.
export function around(paths, clicked) {
  const all = paths.filter((p, i) => paths.lastIndexOf(p) === i);
  if (!all.includes(clicked)) return [clicked];
  const from = Math.max(0, Math.min(all.indexOf(clicked) - MOST / 2, all.length - MOST));
  return all.slice(from, from + MOST);
}

// image.pl puts them where image() can read them: { file, w, h } each, or null.
async function prepare(paths) {
  const windows = window()?.platform === "windows";
  const args = [`${appHome()}/mods/image-viewer/image.pl`, `${appHome()}/${CACHE}`, ...paths]
    .map((a) => (windows ? a.replace(/\\/g, "/") : a));
  try {
    let perl = "perl";
    if (windows) {
      // Not on the PATH there, but Git for Windows brings one: <Git>/usr/bin beside <Git>/mingw64/libexec/git-core.
      const git = (await exec("git", ["--exec-path"])).stdout.trim().replace(/\\/g, "/");
      perl = `${git.replace(/(?:\/(?:mingw32|mingw64|clangarm64))?\/libexec\/git-core$/, "")}/usr/bin/perl.exe`;
    }
    const r = await exec(perl, args);
    return r.code === 0 ? JSON.parse(r.stdout).map((x) => x && { ...x, file: `${CACHE}/${x.file}` }) : [];
  } catch { return []; }   // no perl
}
