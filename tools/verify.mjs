#!/usr/bin/env node
// tools/verify.mjs - fast headless-Chrome verifier + contact sheet for Clock Studio.
//
//   node tools/verify.mjs                              local ephemeral server, default suite (6 views)
//   node tools/verify.mjs --times 10:15:54,10:15:56     only these timestamps
//   node tools/verify.mjs --live                       verify https://markandey.github.io/clock-studio/
//   node tools/verify.mjs --mobile                     390x844 layout + horizontal overflow check
//   options: --url <u>  --face <id> (default swiss)  --concurrency N (default 6)
//            --out <dir> (default verify-out)  --settle MS (default 350)  --dpr N  --no-sheet
//
// Asserts zero console errors, zero page errors, zero failed/HTTP>=400 requests (and no horizontal
// overflow with --mobile). Writes verify-out/<label>.png + verify-out/sheet.png. Exits 1 on any failure.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const T0 = performance.now();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LIVE_URL = "https://markandey.github.io/clock-studio/";

const argv = process.argv.slice(2);
const opt = { live: false, mobile: false, times: null, url: null, face: "swiss", concurrency: 6,
  out: path.join(ROOT, "verify-out"), settle: 350, dpr: null, sheet: true };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === "--live") opt.live = true;
  else if (a === "--mobile") opt.mobile = true;
  else if (a === "--no-sheet") opt.sheet = false;
  else if (a === "--times") opt.times = argv[++i];
  else if (a.startsWith("--times=")) opt.times = a.slice(8);
  else if (a === "--url") opt.url = argv[++i];
  else if (a === "--face") opt.face = argv[++i];
  else if (a === "--concurrency") opt.concurrency = Math.max(1, +argv[++i] || 6);
  else if (a === "--out") opt.out = path.resolve(argv[++i]);
  else if (a === "--settle") opt.settle = Math.max(0, +argv[++i] || 0);
  else if (a === "--dpr") opt.dpr = +argv[++i];
  else if (a === "--suite") { const s = argv[++i]; if (s !== "default") { console.error("unknown suite: " + s); process.exit(2); } }
  else if (a === "-h" || a === "--help") { console.log(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1, 12).join("\n")); process.exit(0); }
  else { console.error("unknown arg: " + a); process.exit(2); }
}

const DEFAULT_SUITE = [
  ["10:15:56", "drawing"], ["10:10:50", "erasing"], ["06:30:56", "kneeling"],
  ["10:11:18", "sitting"], ["10:30:18", "walking"], ["17:23:20", "yoga"],
];
let shots;
if (opt.times) {
  shots = opt.times.split(",").map((s) => s.trim()).filter(Boolean).map((t) => {
    const known = DEFAULT_SUITE.find((d) => d[0] === t);
    return [t, known ? known[1] : ""];
  });
} else shots = DEFAULT_SUITE;
for (const [t] of shots) {
  if (!/^\d{1,2}:\d{1,2}(:\d{1,2})?$/.test(t)) { console.error("bad time: " + t + " (expected HH:MM:SS)"); process.exit(2); }
}
if (!shots.length) { console.error("no timestamps to capture"); process.exit(2); }

fs.mkdirSync(opt.out, { recursive: true });

// ---- static server (port 0) ----
const MIME = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css", ".webp": "image/webp",
  ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".webmanifest": "application/manifest+json", ".mp4": "video/mp4", ".webm": "video/webm",
  ".woff": "font/woff", ".woff2": "font/woff2", ".ico": "image/x-icon", ".jpg": "image/jpeg", ".glb": "model/gltf-binary" };
let server = null;
let baseUrl = opt.url || (opt.live ? LIVE_URL : null);
if (!baseUrl) {
  server = http.createServer((req, res) => {
    let u = decodeURIComponent((req.url || "/").split("?")[0]);
    if (u.endsWith("/")) u += "index.html";
    const fp = path.normalize(path.join(ROOT, u));
    if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end("not found"); return; }
    const st = fs.statSync(fp);
    const ct = MIME[path.extname(fp)] || "application/octet-stream";
    const range = req.headers.range;
    if (range) {
      const m = /bytes=(\d*)-(\d*)/.exec(range);
      const start = m && m[1] ? parseInt(m[1], 10) : 0;
      const end = m && m[2] ? Math.min(parseInt(m[2], 10), st.size - 1) : st.size - 1;
      res.writeHead(206, {
        "Content-Type": ct,
        "Content-Range": `bytes ${start}-${end}/${st.size}`,
        "Accept-Ranges": "bytes",
        "Content-Length": end - start + 1,
        "Cache-Control": "no-store",
      });
      fs.createReadStream(fp, { start, end }).pipe(res);
    } else {
      res.writeHead(200, { "Content-Type": ct, "Accept-Ranges": "bytes", "Content-Length": st.size, "Cache-Control": "no-store" });
      fs.createReadStream(fp).pipe(res);
    }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  baseUrl = "http://127.0.0.1:" + server.address().port + "/";
}
const mode = opt.url ? "url" : opt.live ? "live" : "local";

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
  headless: "new",
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--hide-scrollbars",
    "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--mute-audio"],
});

const problems = [];
const results = [];

async function newTrackedPage(viewport, tag) {
  const page = await browser.newPage();
  await page.setViewport(viewport);
  // Bypass the service worker so we always verify the files actually served right now.
  await page.setBypassServiceWorker(true);
  await page.setCacheEnabled(false);
  page.on("console", (m) => { if (m.type() === "error") problems.push(tag + " console: " + m.text()); });
  page.on("pageerror", (e) => problems.push(tag + " pageerror: " + e.message));
  page.on("response", (r) => { if (r.status() >= 400) problems.push(tag + " http " + r.status() + " " + r.url()); });
  page.on("requestfailed", (r) => {
    const why = (r.failure() && r.failure().errorText) || "";
    if (why !== "net::ERR_ABORTED") problems.push(tag + " requestfailed " + r.url() + " " + why);
  });
  return page;
}

async function prepareFace(page) {
  await page.goto(baseUrl, { waitUntil: "load", timeout: 45000 });
  await page.waitForFunction(() => window.ClockStudio && window.ClockStudio.FACES, { timeout: 15000 });
  const idx = await page.evaluate((id) => window.ClockStudio.FACES.findIndex((f) => f.id === id), opt.face);
  if (idx < 0) throw new Error("face not found: " + opt.face);
  await page.evaluate((idx) => { window.ClockStudio.showFace(idx); }, idx);
  await page.evaluate(async () => {
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    await Promise.all([...document.images].map((im) => im.decode().catch(() => {})));
    if (window.__studio3dReady) await window.__studio3dReady;
  });
  return idx;
}

async function setTime(page, idx, t) {
  const [h, m, s] = t.split(":").map(Number);
  await page.evaluate((idx, h, m, s) => {
    const cs = window.ClockStudio;
    if (cs.state.face !== idx) cs.showFace(idx);
    cs.setTestHMS(h, m, s || 0);
    cs.state.playing = false;
  }, idx, h, m, s);
  await new Promise((r) => setTimeout(r, opt.settle));
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

const safe = (t) => t.replace(/:/g, "");

async function captureDesktop(page, idx, [t, name]) {
  await setTime(page, idx, t);
  const file = path.join(opt.out, (mode === "live" ? "live-" : "") + safe(t) + ".png");
  await page.screenshot({ path: file });
  results.push({ file, label: t + (name ? "  " + name : "") + (mode === "live" ? "  [live]" : ""), order: results.length });
}

async function checkMobile(times) {
  const page = await newTrackedPage({ width: 390, height: 844, deviceScaleFactor: opt.dpr || 2, isMobile: true, hasTouch: true }, "[mobile]");
  try {
    const idx = await prepareFace(page);
    for (const [t, name] of times) {
      await setTime(page, idx, t);
      const ov = await page.evaluate(() => {
        const de = document.documentElement, b = document.body;
        return { sw: Math.max(de.scrollWidth, b.scrollWidth), iw: window.innerWidth };
      });
      if (ov.sw > ov.iw + 1) problems.push("[mobile] horizontal overflow at " + t + ": scrollWidth " + ov.sw + " > innerWidth " + ov.iw);
      const file = path.join(opt.out, (mode === "live" ? "live-" : "") + "mobile-" + safe(t) + ".png");
      await page.screenshot({ path: file });
      results.push({ file, label: t + (name ? "  " + name : "") + "  [mobile 390x844]", order: results.length, mobile: true });
      mobileChecks.push(t + ": " + ov.sw + "/" + ov.iw);
    }
  } finally { await page.close().catch(() => {}); }
}
const mobileChecks = [];

// Jobs: desktop captures distributed round-robin over N pages (+1 mobile page in parallel).
const nPages = Math.min(opt.concurrency, shots.length);
const buckets = Array.from({ length: nPages }, () => []);
shots.forEach((s, i) => buckets[i % nPages].push(s));

async function desktopWorker(bucket, k) {
  const page = await newTrackedPage({ width: 1440, height: 900, deviceScaleFactor: opt.dpr || 1 }, "[p" + k + "]");
  try {
    const idx = await prepareFace(page);
    for (const s of bucket) await captureDesktop(page, idx, s);
  } finally { await page.close().catch(() => {}); }
}

let swVersion = "";
try {
  const jobs = buckets.map((b, k) => desktopWorker(b, k));
  if (opt.mobile) jobs.push(checkMobile(shots));
  jobs.push((async () => {
    try {
      const r = await fetch(new URL("sw.js", baseUrl), { cache: "no-store" });
      const txt = await r.text();
      const mm = txt.match(/VERSION\s*=\s*["']([^"']+)/);
      swVersion = r.status + " " + (mm ? mm[1] : "?");
    } catch (e) { swVersion = "err " + e.message; }
  })());
  const settled = await Promise.allSettled(jobs);
  for (const s of settled) if (s.status === "rejected") problems.push("capture failed: " + (s.reason && s.reason.message || s.reason));
} finally {
  await browser.close().catch(() => {});
  if (server) server.close();
}

// Order results: desktop in requested order, then mobile.
const key = (r) => { const m = path.basename(r.file).match(/(\d{6})\.png$/); return m ? m[1] : ""; };
const want = shots.map(([t]) => safe(t.padStart(8, "0")));
results.sort((a, b) => (a.mobile ? 1 : 0) - (b.mobile ? 1 : 0) || want.indexOf(key(a)) - want.indexOf(key(b)));

let sheetPath = "";
if (opt.sheet && results.length) {
  sheetPath = path.join(opt.out, "sheet.png");
  const py = `
import sys, json
from PIL import Image, ImageDraw, ImageFont
items = json.load(sys.stdin)
out = sys.argv[1]
H = 450
tiles = []
for it in items:
    im = Image.open(it["file"]).convert("RGB")
    w = max(1, round(im.width * H / im.height))
    tiles.append((im.resize((w, H), Image.LANCZOS), it["label"]))
n = len(tiles)
cols = n if n <= 3 else (3 if n <= 6 else 4)
rows = (n + cols - 1) // cols
LBL, PAD = 34, 10
colw = [max(t[0].width for t in tiles[c::cols]) for c in range(cols)]
W = sum(colw) + PAD * (cols + 1)
sheet = Image.new("RGB", (W, rows * (H + LBL + PAD) + PAD), (24, 24, 28))
d = ImageDraw.Draw(sheet)
try:
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 20)
except Exception:
    font = ImageFont.load_default()
for i, (im, label) in enumerate(tiles):
    r, c = divmod(i, cols)
    x = PAD + sum(colw[:c]) + PAD * c + (colw[c] - im.width) // 2
    y = PAD + r * (H + LBL + PAD)
    sheet.paste(im, (x, y))
    d.text((PAD + sum(colw[:c]) + PAD * c + 4, y + H + 6), label, fill=(240, 240, 240), font=font)
sheet.save(out, optimize=False)
`;
  const p = spawnSync("python3", ["-c", py, sheetPath], { input: JSON.stringify(results), encoding: "utf8" });
  if (p.status !== 0) { problems.push("contact sheet failed: " + (p.stderr || "").trim()); sheetPath = ""; }
}

const elapsed = ((performance.now() - T0) / 1000).toFixed(2);
console.log("verify [" + mode + "] " + baseUrl + "  face=" + opt.face + "  pages=" + nPages + (opt.mobile ? "+mobile" : ""));
for (const r of results) console.log("  shot " + r.label.padEnd(34) + " -> " + path.relative(ROOT, r.file));
if (opt.mobile) console.log("  mobile overflow (scrollWidth/innerWidth): " + mobileChecks.join(", "));
console.log("  sw.js: " + swVersion);
console.log("  errors: " + problems.length + (problems.length ? "\n    " + problems.join("\n    ") : ""));
if (sheetPath) console.log("  contact sheet: " + sheetPath);
console.log("VERIFY " + (problems.length ? "FAIL" : "OK") + " in " + elapsed + "s");
process.exit(problems.length ? 1 : 0);
