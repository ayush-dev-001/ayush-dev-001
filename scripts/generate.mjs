#!/usr/bin/env node
// Generates the pixel-room profile SVGs in ./assets from live GitHub data.
// Live mode:   GITHUB_TOKEN=... node scripts/generate.mjs
// Offline:     node scripts/generate.mjs --offline   (uses data/snapshot.json)
// No dependencies. Node 18+.

import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const OUT = path.join(ROOT, "assets");
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "profile.config.json"), "utf8"));
const OFFLINE = process.argv.includes("--offline") || !process.env.GITHUB_TOKEN;

// ---------- palette ----------
const C = {
  card: "#161b26", cardEdge: "#262d3d", text: "#e6edf3", dim: "#8b949e", green: "#3fb950",
  greenText: "#7ee787", wall1: "#222944", wall2: "#262e4d", floor: "#4a3124", floorLine: "#3a261c",
  wood: "#6b4a33", woodDark: "#4f3524", ink: "#10142a", paper: "#f3e7cf",
};
const LANG_COLORS = {
  TypeScript: "#3178c6", JavaScript: "#f1e05a", "Jupyter Notebook": "#da5b0b", "C++": "#f34b7d",
  Python: "#3572a5", Shell: "#89e051", HTML: "#e34c26", CSS: "#663399", Java: "#b07219",
  C: "#555555", Go: "#00add8", Rust: "#dea584", Kotlin: "#a97bff", Dart: "#00b4ab", SCSS: "#c6538c",
};
const langColor = (l, fallback) => (l && LANG_COLORS[l]) || fallback || "#8b949e";
const SANS = "-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif";
const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace";

// ---------- helpers ----------
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const svg = (w, h, body, extra = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges" ${extra}>\n${body}\n</svg>\n`;
const rect = (x, y, w, h, fill, more = "") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${more}/>`;
function hash(str) { let h = 2166136261; for (const ch of str) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16); const ch = (v) => Math.max(0, Math.min(255, Math.round(v)));
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const t = f < 0 ? 0 : 255, p = Math.abs(f);
  return "#" + [r, g, b].map((v) => ch(v + (t - v) * p).toString(16).padStart(2, "0")).join("");
}
function wrap(text, maxChars, maxLines) {
  const words = String(text).split(/\s+/); const lines = []; let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > maxChars) { lines.push(cur.trim()); cur = w; } else cur += " " + w;
  }
  if (cur.trim()) lines.push(cur.trim());
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].replace(/.{0,2}$/, "") + "…"; }
  return lines;
}
function ago(iso, now) {
  const d = Math.floor((now - new Date(iso)) / 86400000);
  if (d <= 0) return "today"; if (d === 1) return "yesterday"; if (d < 30) return `${d}d ago`;
  const m = Math.floor(d / 30); return m < 12 ? `${m}mo ago` : `${Math.floor(m / 12)}y ago`;
}
function zoned(date, tz) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: tz, year: "numeric", month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, weekday: "short",
  }).formatToParts(date).map((p) => [p.type, p.value]));
  return { ...parts, h: +parts.hour % 24, m: +parts.minute, s: +parts.second };
}

// ---------- 5x7 pixel font ----------
const G = {
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"], B: ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
  C: [".###.", "#...#", "#....", "#....", "#....", "#...#", ".###."], D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"], F: ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
  G: [".###.", "#...#", "#....", "#.###", "#...#", "#...#", ".####"], H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  I: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "#####"], J: ["..###", "...#.", "...#.", "...#.", "...#.", "#..#.", ".##.."],
  K: ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"], L: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  M: ["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"], N: ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."], P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  Q: [".###.", "#...#", "#...#", "#...#", "#.#.#", "#..#.", ".##.#"], R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."], T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  U: ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."], V: ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
  W: ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "##.##", "#...#"], X: ["#...#", "#...#", ".#.#.", "..#..", ".#.#.", "#...#", "#...#"],
  Y: ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."], Z: ["#####", "....#", "...#.", "..#..", ".#...", "#....", "#####"],
  0: [".###.", "#...#", "#..##", "#.#.#", "##..#", "#...#", ".###."], 1: ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
  2: [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"], 3: ["####.", "....#", "....#", ".###.", "....#", "....#", "####."],
  4: ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."], 5: ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
  6: [".###.", "#....", "#....", "####.", "#...#", "#...#", ".###."], 7: ["#####", "....#", "...#.", "..#..", ".#...", ".#...", ".#..."],
  8: [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."], 9: [".###.", "#...#", "#...#", ".####", "....#", "....#", ".###."],
  ">": [".#...", "..#..", "...#.", "....#", "...#.", "..#..", ".#..."], "-": [".....", ".....", ".....", "#####", ".....", ".....", "....."],
  ":": [".....", "..#..", ".....", ".....", ".....", "..#..", "....."], ".": [".....", ".....", ".....", ".....", ".....", ".....", "..#.."],
  "/": ["....#", "....#", "...#.", "..#..", ".#...", "#....", "#...."], "#": [".#.#.", ".#.#.", "#####", ".#.#.", "#####", ".#.#.", ".#.#."],
  "+": [".....", "..#..", "..#..", "#####", "..#..", "..#..", "....."], "_": [".....", ".....", ".....", ".....", ".....", ".....", "#####"],
};
const pixelWidth = (s, k) => s.length * 6 * k - k;
function pixelText(str, x, y, k, fill, more = "") {
  let d = ""; let cx = x;
  for (const ch of String(str).toUpperCase()) {
    const g = G[ch];
    if (g) g.forEach((row, ry) => [...row].forEach((c, rx) => { if (c === "#") d += `M${cx + rx * k} ${y + ry * k}h${k}v${k}h-${k}z`; }));
    cx += 6 * k;
  }
  return `<path d="${d}" fill="${fill}" ${more}/>`;
}

// ---------- data ----------
async function gql(query, variables) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${process.env.GITHUB_TOKEN}`, "Content-Type": "application/json", "User-Agent": "profile-gen" },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors) throw new Error(JSON.stringify(json.errors));
  return json.data;
}

async function loadLive(now) {
  const data = await gql(`query($login:String!){ user(login:$login){
    name avatarUrl(size:120) followers{totalCount}
    pinnedItems(first:6, types:REPOSITORY){ nodes{ ... on Repository{ name } } }
    repositories(ownerAffiliations:OWNER, privacy:PUBLIC, first:100, orderBy:{field:PUSHED_AT, direction:DESC}){
      totalCount
      nodes{ name description isFork stargazerCount pushedAt url primaryLanguage{name color}
        languages(first:10, orderBy:{field:SIZE, direction:DESC}){ edges{ size node{ name color } } }
        defaultBranchRef{ target{ ... on Commit{ history(first:6){ nodes{ messageHeadline committedDate author{ user{ login } } } } } } } }
    }
    contributionsCollection{ totalCommitContributions totalPullRequestContributions restrictedContributionsCount
      contributionCalendar{ totalContributions weeks{ contributionDays{ date contributionCount } } } }
  } }`, { login: cfg.login });
  const u = data.user;
  const repos = u.repositories.nodes.filter((r) => !r.isFork);
  for (const r of repos) if (r.primaryLanguage?.color) LANG_COLORS[r.primaryLanguage.name] ??= r.primaryLanguage.color;

  const commits = [];
  for (const r of repos) for (const c of r.defaultBranchRef?.target?.history?.nodes ?? [])
    if (c.author?.user?.login?.toLowerCase() === cfg.login.toLowerCase()) commits.push({ t: c.committedDate, msg: `${r.name}: ${c.messageHeadline}` });
  commits.sort((a, b) => b.t.localeCompare(a.t));

  const langs = {};
  const skip = cfg.excludeLanguagesFrom ?? [];
  for (const r of repos) {
    if (skip.some((p) => r.name.startsWith(p))) continue;
    for (const e of r.languages.edges) { langs[e.node.name] = (langs[e.node.name] ?? 0) + e.size; LANG_COLORS[e.node.name] ??= e.node.color; }
  }
  const cc = u.contributionsCollection;
  const days = cc.contributionCalendar.weeks.flatMap((w) => w.contributionDays).map((d) => ({ date: d.date, count: d.contributionCount }));

  let avatar = null;
  try {
    const img = await fetch(u.avatarUrl);
    avatar = `data:${img.headers.get("content-type") || "image/png"};base64,${Buffer.from(await img.arrayBuffer()).toString("base64")}`;
  } catch {}

  const pinnedNames = u.pinnedItems.nodes.map((n) => n.name);
  return {
    name: u.name || cfg.displayName, followers: u.followers.totalCount, publicRepos: u.repositories.totalCount,
    stars: repos.reduce((s, r) => s + r.stargazerCount, 0),
    commits: cc.totalCommitContributions + (cfg.includePrivateContributions ? cc.restrictedContributionsCount : 0),
    pullRequests: cc.totalPullRequestContributions,
    yearTotal: cc.contributionCalendar.totalContributions + (cfg.includePrivateContributions ? cc.restrictedContributionsCount : 0),
    days, avatar, pinnedNames,
    recentCommits: commits.slice(0, 8).map((c) => c.msg),
    repos: repos.map((r) => ({ name: r.name, description: r.description, language: r.primaryLanguage?.name, stars: r.stargazerCount, pushedAt: r.pushedAt })),
    languages: Object.entries(langs).map(([name, size]) => ({ name, size })).sort((a, b) => b.size - a.size),
  };
}

function loadOffline(now) {
  const s = JSON.parse(fs.readFileSync(path.join(ROOT, "data/snapshot.json"), "utf8"));
  // turn the 7 x N level grid into dated days ending in the current week
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const weekStart = new Date(today); weekStart.setUTCDate(today.getUTCDate() - today.getUTCDay());
  const days = [];
  for (let c = 0; c < s.gridWeeks; c++) for (let r = 0; r < 7; r++) {
    const d = new Date(weekStart); d.setUTCDate(weekStart.getUTCDate() - (s.gridWeeks - 1 - c) * 7 + r);
    if (d > today) continue;
    const ch = s.grid[r][c]; const lvl = ch === "." ? 0 : +ch;
    days.push({ date: d.toISOString().slice(0, 10), count: [0, 1, 3, 6, 10][lvl] });
  }
  return { ...s, days, avatar: null, pinnedNames: [] };
}

function streaks(days, todayIso) {
  let best = 0, run = 0;
  for (const d of days) { run = d.count > 0 ? run + 1 : 0; best = Math.max(best, run); }
  let cur = 0; let i = days.length - 1;
  if (i >= 0 && days[i].date === todayIso && days[i].count === 0) i--;
  for (; i >= 0 && days[i].count > 0; i--) cur++;
  return { best, cur };
}

// ---------- ROOM ----------
function room(d, t) {
  const W = 840, H = 440, FLOOR = 372;
  const night = t.h >= 19 || t.h < 6;
  const out = [];
  out.push(`<defs><clipPath id="r"><rect width="${W}" height="${H}" rx="16"/></clipPath>
<clipPath id="scr"><rect x="372" y="160" width="196" height="104"/></clipPath>
<linearGradient id="cone" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe9a8" stop-opacity=".28"/><stop offset="1" stop-color="#ffe9a8" stop-opacity="0"/></linearGradient>
<style>
.scroll{animation:scroll ${Math.max(10, d.recentCommits.length * 2.4)}s linear infinite}
@keyframes scroll{from{transform:translateY(0)}to{transform:translateY(-${d.recentCommits.length * 15}px)}}
.steam{animation:steam 3s ease-in-out infinite}.steam.b{animation-delay:1.5s}
@keyframes steam{0%{opacity:0;transform:translateY(6px)}40%{opacity:.8}100%{opacity:0;transform:translateY(-14px)}}
.z{animation:z 4s ease-in-out infinite}.z.b{animation-delay:1.3s}.z.c{animation-delay:2.6s}
@keyframes z{0%{opacity:0;transform:translate(0,6px)}30%{opacity:1}100%{opacity:0;transform:translate(10px,-22px)}}
.tail{transform-origin:742px 360px;animation:tail 2.4s ease-in-out infinite}
@keyframes tail{0%,100%{transform:rotate(0)}50%{transform:rotate(-14deg)}}
.cloud{animation:drift 40s linear infinite}.cloud.b{animation-duration:55s;animation-delay:-20s}
@keyframes drift{from{transform:translateX(-90px)}to{transform:translateX(250px)}}
.tw{animation:tw 2.6s ease-in-out infinite}.tw.b{animation-delay:.9s}.tw.c{animation-delay:1.7s}
@keyframes tw{0%,100%{opacity:1}50%{opacity:.2}}
.led{animation:led 1.2s steps(1) infinite}@keyframes led{50%{fill:#1a3d22}}
.glow{animation:glow 5s ease-in-out infinite}@keyframes glow{0%,100%{opacity:1}50%{opacity:.75}}
.cursor{animation:led 1s steps(1) infinite}
</style></defs><g clip-path="url(#r)">`);

  // wall stripes
  out.push(rect(0, 0, W, H, C.wall1));
  for (let x = 0; x < W; x += 28) out.push(rect(x, 0, 14, FLOOR, C.wall2));
  // floor
  out.push(rect(0, FLOOR, W, H - FLOOR, C.floor), rect(0, FLOOR, W, 6, C.woodDark));
  for (let y = FLOOR + 22, row = 0; y < H; y += 22, row++) {
    out.push(rect(0, y, W, 3, C.floorLine));
    for (let x = (row % 2) * 70; x < W; x += 140) out.push(rect(x, y - 19, 3, 19, C.floorLine));
  }

  // window
  const sky = night ? "#1c2457" : "#79c3ff";
  out.push(rect(36, 56, 238, 196, C.ink));
  out.push(`<svg x="46" y="66" width="218" height="176" viewBox="0 0 218 176">`);
  out.push(rect(0, 0, 218, 176, sky));
  if (night) {
    out.push(rect(150, 22, 30, 30, "#f4ecd0"), rect(164, 18, 22, 26, sky));
    [[20, 20, "a"], [60, 50, "b"], [110, 14, "c"], [30, 120, "b"], [90, 100, "a"], [190, 120, "c"], [140, 140, "a"], [70, 150, "c"]]
      .forEach(([x, y, k]) => out.push(rect(x, y, 4, 4, "#fff", `class="tw ${k}"`)));
  } else {
    out.push(rect(150, 30, 34, 26, "#ffd84d"), rect(154, 26, 26, 34, "#ffd84d"));
    out.push(`<g class="cloud">${rect(10, 110, 50, 12, "#fff")}${rect(20, 100, 26, 12, "#fff")}</g>`);
    out.push(`<g class="cloud b">${rect(0, 40, 40, 10, "#eef6ff")}${rect(10, 32, 20, 10, "#eef6ff")}</g>`);
  }
  out.push(`</svg>`);
  out.push(rect(151, 66, 8, 176, C.ink), rect(46, 150, 218, 8, C.ink));
  out.push(rect(28, 252, 254, 12, C.wood), rect(28, 262, 254, 4, C.woodDark));

  // name plate
  const k = 4, tw = pixelWidth(cfg.plateText, k), px = 300, pw = tw + 40;
  out.push(rect(px - 4, 52, pw + 8, 60, C.ink), rect(px, 56, pw, 52, C.paper), pixelText(cfg.plateText, px + 20, 68, k, "#1b1b2a"));

  // wall calendar (today's date)
  out.push(rect(694, 130, 58, 64, C.ink), rect(698, 134, 50, 56, "#f7f2e6"), rect(698, 134, 50, 16, "#d9534f"));
  out.push(pixelText(t.month.slice(0, 3), 723 - pixelWidth("XXX", 2) / 2, 138, 2, "#fff"));
  out.push(pixelText(t.day, 723 - pixelWidth(t.day, 3) / 2, 158, 3, "#1b1b2a"));

  // clock: hands start at generation time and keep ticking in real time
  const cx = 772, cy = 90;
  const hourDeg = ((t.h % 12) + t.m / 60) * 30, minDeg = (t.m + t.s / 60) * 6;
  out.push(`<circle cx="${cx}" cy="${cy}" r="38" fill="${C.ink}"/><circle cx="${cx}" cy="${cy}" r="31" fill="${C.paper}"/>`);
  for (let i = 0; i < 12; i++) { const a = (i * 30 * Math.PI) / 180; out.push(rect(Math.round(cx + Math.sin(a) * 25) - 1, Math.round(cy - Math.cos(a) * 25) - 1, 3, 3, "#1b1b2a")); }
  out.push(`<g transform="rotate(${hourDeg} ${cx} ${cy})"><rect x="${cx - 2}" y="${cy - 15}" width="4" height="17" fill="#1b1b2a"><animateTransform attributeName="transform" type="rotate" from="0 ${cx} ${cy}" to="360 ${cx} ${cy}" dur="43200s" repeatCount="indefinite"/></rect></g>`);
  out.push(`<g transform="rotate(${minDeg} ${cx} ${cy})"><rect x="${cx - 1.5}" y="${cy - 23}" width="3" height="25" fill="#1b1b2a"><animateTransform attributeName="transform" type="rotate" from="0 ${cx} ${cy}" to="360 ${cx} ${cy}" dur="3600s" repeatCount="indefinite"/></rect></g>`);
  out.push(rect(cx - 3, cy - 3, 6, 6, "#d9534f"));

  // shelf with one book per language
  out.push(rect(652, 254, 176, 10, C.wood), rect(652, 262, 176, 4, C.woodDark));
  let bx = 664;
  d.languages.slice(0, 7).forEach((l, i) => {
    const h = 32 + ((hash(l.name) % 4) * 5), w = 18 + (i % 2) * 4, col = langColor(l.name);
    out.push(rect(bx, 254 - h, w, h, col), rect(bx, 254 - h + 6, w, 3, shade(col, -0.35)), rect(bx, 254 - 10, w, 3, shade(col, -0.35)));
    bx += w + 3;
  });
  // trophy on the windowsill + star plaque under it
  out.push(rect(222, 226, 24, 16, "#f2c14e"), rect(216, 228, 6, 9, "#f2c14e"), rect(246, 228, 6, 9, "#f2c14e"), rect(230, 242, 8, 4, "#d9a531"), rect(224, 246, 20, 6, "#8a6a2a"));
  const plate = `${d.stars} STARS`, plW = pixelWidth(plate, 2) + 16;
  out.push(rect(268 - plW, 278, plW, 24, C.ink), rect(270 - plW, 280, plW - 4, 20, "#c9a44a"), pixelText(plate, 276 - plW, 283, 2, "#3a2a10"));
  // small cactus on the sill
  out.push(rect(52, 238, 16, 14, "#a0522d"), rect(57, 218, 6, 20, "#3fb950"), rect(51, 224, 6, 4, "#3fb950"), rect(51, 220, 3, 6, "#3fb950"));

  // lamp + light cone
  out.push(`<polygon class="glow" points="320,214 368,214 410,${FLOOR - 70} 270,${FLOOR - 70}" fill="url(#cone)"/>`);
  out.push(rect(320, 188, 48, 26, "#f2c14e"), rect(320, 210, 48, 4, "#d9a531"), rect(340, 214, 8, 82, "#4b5263"), rect(328, 292, 32, 8, "#4b5263"));

  // desk
  out.push(rect(290, 300, 344, 16, C.wood), rect(290, 314, 344, 4, C.woodDark));
  out.push(rect(304, 318, 12, FLOOR - 318, C.woodDark), rect(608, 318, 12, FLOOR - 318, C.woodDark));

  // monitor + scrolling commits
  out.push(rect(360, 148, 220, 128, "#2d3446"), rect(366, 154, 208, 116, "#0d1117"));
  out.push(rect(458, 276, 24, 16, "#2d3446"), rect(436, 290, 68, 10, "#2d3446"));
  const lines = d.recentCommits.length ? d.recentCommits : ["no public commits yet"];
  const all = [...lines, "$ git log --oneline", ...lines, "$ git log --oneline"];
  out.push(`<g clip-path="url(#scr)"><g class="scroll">`);
  all.forEach((l, i) => out.push(`<text x="376" y="${174 + i * 15}" font-family="${MONO}" font-size="10" fill="${l.startsWith("$") ? "#c9d1d9" : C.greenText}">${esc(l.length > 34 ? l.slice(0, 33) + "…" : l)}</text>`));
  out.push(`</g></g>`);
  out.push(rect(366, 154, 208, 4, "#ffffff10"));

  // mug + steam
  out.push(rect(592, 278, 22, 22, "#e8e2d4"), rect(614, 284, 6, 10, "#e8e2d4"), rect(596, 282, 14, 3, "#6f4e37"));
  out.push(`<g class="steam">${rect(598, 262, 3, 10, "#c9d1d9")}</g><g class="steam b">${rect(605, 258, 3, 12, "#c9d1d9")}</g>`);

  // PC tower with blinking LED
  out.push(rect(560, 324, 44, FLOOR - 324, "#2d3446"), rect(566, 330, 32, 3, "#3d4558"), rect(566, 337, 32, 3, "#3d4558"), rect(590, 354, 5, 5, "#3fb950", `class="led"`));

  // chair
  out.push(rect(460, 262, 10, 70, "#2a2f3d"), rect(420, 326, 90, 12, "#2a2f3d"), rect(460, 338, 10, 24, "#2a2f3d"), rect(432, 360, 66, 6, "#2a2f3d"));

  // plant
  out.push(rect(96, 318, 56, 12, "#8b4a2f"), rect(100, 330, 48, FLOOR - 330 + 4, "#a0522d"));
  out.push(rect(120, 238, 8, 80, "#2f9e44"), rect(92, 262, 30, 10, "#37b24d"), rect(128, 246, 34, 10, "#37b24d"), rect(98, 290, 24, 9, "#2f9e44"), rect(128, 276, 28, 9, "#2f9e44"), rect(112, 228, 22, 10, "#37b24d"));

  // sleeping cat
  out.push(`<g class="tail">${rect(700, 356, 44, 7, "#e0a24f")}</g>`);
  out.push(rect(736, 344, 70, 28, "#f0b462"), rect(750, 350, 40, 4, "#d48a3a"), rect(790, 332, 30, 26, "#f0b462"), rect(790, 324, 7, 9, "#f0b462"), rect(812, 324, 7, 9, "#f0b462"), rect(798, 342, 6, 2, "#5a3b1e"), rect(810, 342, 6, 2, "#5a3b1e"));
  out.push(`<g class="z">${pixelText("Z", 778, 306, 2, "#9aa4bf")}</g><g class="z b">${pixelText("Z", 792, 294, 2, "#9aa4bf")}</g><g class="z c">${pixelText("Z", 806, 284, 2, "#9aa4bf")}</g>`);

  // update stamp
  out.push(`<text x="${W - 14}" y="${H - 10}" text-anchor="end" font-family="${MONO}" font-size="10" fill="#c9b8a6" opacity=".7">updated ${t.day} ${t.month} ${String(t.h).padStart(2, "0")}:${String(t.m).padStart(2, "0")} ${cfg.tzLabel}</text>`);
  out.push(`</g>`);
  return svg(W, H, out.join("\n"));
}

// ---------- shared card frame ----------
const frame = (w, h, inner, extraDefs = "") =>
  svg(w, h, `<defs>${extraDefs}</defs>${rect(0.5, 0.5, w - 1, h - 1, C.card, `rx="14" stroke="${C.cardEdge}"`)}\n${inner}`);
const heading = (label, x, y) => `${pixelText(">", x, y, 2, C.green)}${pixelText(label, x + 22, y, 3, C.green)}`;

function about(d) {
  const W = 840, H = 210; const o = [];
  o.push(heading("ABOUT", 36, 34));
  o.push(`<text x="36" y="104" font-family="${SANS}" font-size="32" font-weight="800" fill="${C.text}">${esc(d.name)}</text>`);
  o.push(`<text x="36" y="136" font-family="${SANS}" font-size="17" fill="#c9d1d9">${esc(cfg.tagline)}</text>`);
  o.push(`<text x="36" y="160" font-family="${SANS}" font-size="14" fill="${C.dim}">${esc(cfg.subline)}</text>`);
  o.push(`<text x="36" y="188" font-family="${MONO}" font-size="12" fill="${C.dim}">${d.followers} followers · ${d.publicRepos} repositories · ★ ${d.stars} stars</text>`);
  // avatar
  o.push(rect(668, 26, 148, 158, "#fff"), rect(674, 32, 136, 146, C.card), rect(678, 36, 128, 138, "#f0f0f0"));
  if (d.avatar) o.push(`<image href="${d.avatar}" x="678" y="40" width="128" height="128" style="image-rendering:pixelated"/>`);
  else {
    const pat = ["01010", "11111", "01110", "01010", "01110"];
    pat.forEach((r, y) => [...r].forEach((c, x) => { if (c === "1") o.push(rect(690 + x * 21, 48 + y * 21, 21, 21, "#c4d98f")); }));
  }
  return frame(W, H, o.join("\n"));
}

function stats(d, st) {
  const W = 840, H = 110; const o = [];
  const items = [[d.commits, "COMMITS"], [d.pullRequests, "PULL REQS"], [d.stars, "STARS"], [`${st.best}D`, "BEST STREAK"]];
  o.push(`<style>.pop{opacity:0;animation:pop .6s ease-out forwards}@keyframes pop{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}</style>`);
  items.forEach(([v, l], i) => {
    const x = [36, 222, 430, 596][i];
    o.push(`<g class="pop" style="animation-delay:${i * 0.15}s">${pixelText(String(v), x, 24, 5, C.text)}${pixelText(l, x, 70, 3, C.dim)}</g>`);
  });
  return frame(W, H, o.join("\n"));
}

function identicon(name, color, x, y, cell) {
  const h = hash(name); let o = "";
  for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) {
    const on = (h >> (r * 3 + c)) & 1; if (!on) continue;
    const col = ((h >> (15 + r)) & 1) ? color : shade(color, -0.25);
    o += rect(x + c * cell, y + r * cell, cell, cell, col);
    if (c < 2) o += rect(x + (4 - c) * cell, y + r * cell, cell, cell, col);
  }
  return o;
}

function projectCard(r, now) {
  const W = 412, H = 176; const col = langColor(r.language, "#8b949e"); const o = [];
  o.push(rect(20, 22, 104, 104, shade(col, -0.62), `rx="10"`));
  o.push(identicon(r.name, col, 32, 34, 16));
  o.push(`<text x="142" y="42" font-family="${MONO}" font-size="15" font-weight="700" fill="${C.text}">${esc(r.name)}</text>`);
  const desc = cfg.descriptions?.[r.name] || r.description || "A project in progress.";
  wrap(desc, 34, 3).forEach((l, i) => o.push(`<text x="142" y="${70 + i * 20}" font-family="${SANS}" font-size="13.5" fill="${C.dim}">${esc(l)}</text>`));
  o.push(`<text x="160" y="157" font-family="${MONO}" font-size="14" fill="${C.green}">★ ${r.stars}</text>`);
  o.push(`<text x="196" y="157" font-family="${MONO}" font-size="11" fill="#6e7681">${r.pushedAt ? ago(r.pushedAt, now) : ""}</text>`);
  o.push(rect(W - 22 - Math.ceil(7.3 * (r.language || "").length) - 20, 146, 14, 14, col, `rx="3"`));
  o.push(`<text x="${W - 22}" y="158" text-anchor="end" font-family="${MONO}" font-size="12" fill="${C.dim}">${esc(r.language || "")}</text>`);
  return frame(W, H, o.join("\n"));
}

function languages(d) {
  const W = 840, H = 150; const o = [];
  const top = d.languages.slice(0, 6); const total = top.reduce((s, l) => s + l.size, 0) || 1;
  o.push(heading("LANGUAGES", 36, 30));
  o.push(`<clipPath id="bar"><rect x="36" y="66" width="768" height="16" rx="8"/></clipPath><g clip-path="url(#bar)">`);
  let x = 36;
  top.forEach((l, i) => {
    const w = i === top.length - 1 ? 804 - x : Math.round((l.size / total) * 768);
    o.push(`<rect x="${x}" y="66" width="${w}" height="16" fill="${langColor(l.name)}"><animate attributeName="width" from="0" to="${w}" dur=".8s" begin="${i * 0.12}s" fill="freeze"/></rect>`);
    x += w;
  });
  o.push(`</g>`);
  top.forEach((l, i) => {
    const lx = 36 + (i % 3) * 260, ly = 108 + Math.floor(i / 3) * 24;
    o.push(rect(lx, ly - 10, 12, 12, langColor(l.name), `rx="3"`));
    o.push(`<text x="${lx + 20}" y="${ly}" font-family="${MONO}" font-size="12.5" fill="#c9d1d9">${esc(l.name)} <tspan fill="${C.dim}">${((l.size / total) * 100).toFixed(1)}%</tspan></text>`);
  });
  return frame(W, H, o.join("\n"));
}

function activity(d, st) {
  const W = 840, H = 250; const o = []; const weeks = 26, cell = 17, gap = 4;
  o.push(heading("ACTIVITY", 36, 30));
  const days = d.days.slice(-(weeks * 7 + 7));
  const lastDate = new Date(days[days.length - 1].date + "T00:00:00Z");
  const start = new Date(lastDate); start.setUTCDate(lastDate.getUTCDate() - lastDate.getUTCDay() - (weeks - 1) * 7);
  const byDate = Object.fromEntries(days.map((x) => [x.date, x.count]));
  const max = Math.max(1, ...days.map((x) => x.count));
  const lvl = (n) => (n === 0 ? 0 : n <= max * 0.25 ? 1 : n <= max * 0.5 ? 2 : n <= max * 0.75 ? 3 : 4);
  const colors = ["#1e2430", "#0e4429", "#006d32", "#26a641", "#39d353"];
  const gx = 36, gy = 84;
  o.push(`<style>.c{opacity:0;animation:fadein .3s ease-out forwards}@keyframes fadein{to{opacity:1}}</style>`);
  let lastMonth = "";
  for (let w = 0; w < weeks; w++) for (let dw = 0; dw < 7; dw++) {
    const dt = new Date(start); dt.setUTCDate(start.getUTCDate() + w * 7 + dw);
    if (dt > lastDate) continue;
    const iso = dt.toISOString().slice(0, 10);
    if (dw === 0) {
      const mon = dt.toLocaleString("en", { month: "short", timeZone: "UTC" });
      if (mon !== lastMonth && dt.getUTCDate() <= 7) { o.push(`<text x="${gx + w * (cell + gap)}" y="${gy - 10}" font-family="${MONO}" font-size="10" fill="${C.dim}">${mon}</text>`); lastMonth = mon; }
    }
    o.push(rect(gx + w * (cell + gap), gy + dw * (cell + gap), cell, cell, colors[lvl(byDate[iso] ?? 0)], `rx="3" class="c" style="animation-delay:${(w * 0.04).toFixed(2)}s"`));
  }
  const sx = 620;
  [["CURRENT STREAK", `${st.cur} day${st.cur === 1 ? "" : "s"}`], ["BEST STREAK", `${st.best} days`], ["PAST YEAR", `${d.yearTotal}`]].forEach(([l, v], i) => {
    o.push(`<text x="${sx}" y="${92 + i * 52}" font-family="${MONO}" font-size="11" letter-spacing="1" fill="${C.dim}">${l}</text>`);
    o.push(`<text x="${sx}" y="${118 + i * 52}" font-family="${SANS}" font-size="24" font-weight="800" fill="${C.text}">${v}</text>`);
  });
  return frame(W, H, o.join("\n"));
}

function now(t) {
  const W = 840, lines = cfg.now; const H = 74 + lines.length * 44; const o = [];
  o.push(rect(0.5, 0.5, W - 1, 34, "#1f2533", `rx="14"`), rect(0.5, 20, W - 1, 15, "#1f2533"));
  ["#ff5f57", "#febc2e", "#28c840"].forEach((c, i) => o.push(`<circle cx="${24 + i * 20}" cy="17" r="6" fill="${c}"/>`));
  o.push(`<text x="${W / 2}" y="22" text-anchor="middle" font-family="${MONO}" font-size="12" fill="${C.dim}">ayush@dev: ~</text>`);
  let delay = 0.3;
  lines.forEach(([cmd, outp], i) => {
    const y = 66 + i * 44, cw = 7.8;
    const cmdW = Math.ceil(cmd.length * cw) + 4, dur = cmd.length * 0.05;
    o.push(`<clipPath id="k${i}"><rect x="28" y="${y - 14}" height="20" width="0"><animate attributeName="width" from="0" to="${cmdW}" begin="${delay.toFixed(2)}s" dur="${dur.toFixed(2)}s" fill="freeze" calcMode="discrete" values="${Array.from({ length: cmd.length + 1 }, (_, j) => Math.ceil(j * cw)).join(";")}"/></rect></clipPath>`);
    o.push(`<text x="28" y="${y}" clip-path="url(#k${i})" font-family="${MONO}" font-size="13" fill="${C.greenText}">${esc(cmd)}</text>`);
    delay += dur + 0.2;
    o.push(`<text x="28" y="${y + 20}" opacity="0" font-family="${MONO}" font-size="13" fill="#c9d1d9">${esc(outp)}<animate attributeName="opacity" from="0" to="1" begin="${delay.toFixed(2)}s" dur=".01s" fill="freeze"/></text>`);
    delay += 0.5;
  });
  const cy = 66 + lines.length * 44;
  o.push(`<text x="28" y="${cy}" opacity="0" font-family="${MONO}" font-size="13" fill="${C.greenText}">$ <animate attributeName="opacity" from="0" to="1" begin="${delay.toFixed(2)}s" dur=".01s" fill="freeze"/></text>`);
  o.push(`<rect x="46" y="${cy - 11}" width="8" height="14" fill="${C.greenText}" opacity="0"><animate attributeName="opacity" values="1;0;1" dur="1s" begin="${delay.toFixed(2)}s" repeatCount="indefinite"/></rect>`);
  return frame(W, H, o.join("\n"));
}

// ---------- main ----------
const nowDate = new Date();
const t = zoned(nowDate, cfg.timezone);
const d = OFFLINE ? loadOffline(nowDate) : await loadLive(nowDate);
const todayIso = new Intl.DateTimeFormat("en-CA", { timeZone: cfg.timezone }).format(nowDate);
const st = d.streakBest != null ? { cur: d.streakCurrent, best: d.streakBest } : streaks(d.days, todayIso);

const pinned = (d.pinnedNames.length ? d.pinnedNames : cfg.pinned) ?? [];
let projects = pinned.map((n) => d.repos.find((r) => r.name === n)).filter(Boolean);
if (projects.length < 4) projects = [...projects, ...d.repos.filter((r) => !projects.includes(r) && !r.name.startsWith("skills-"))
  .sort((a, b) => b.stars - a.stars || b.pushedAt.localeCompare(a.pushedAt))].slice(0, 6);
projects = projects.slice(0, 6);

fs.mkdirSync(path.join(OUT, "projects"), { recursive: true });
for (const f of fs.readdirSync(path.join(OUT, "projects"))) fs.unlinkSync(path.join(OUT, "projects", f));
const write = (f, s) => fs.writeFileSync(path.join(OUT, f), s);
write("room.svg", room(d, t));
write("about.svg", about(d));
write("stats.svg", stats(d, st));
write("languages.svg", languages(d));
write("activity.svg", activity(d, st));
write("now.svg", now(t));
projects.forEach((r) => write(`projects/${r.name}.svg`, projectCard(r, nowDate)));

// rewrite the projects block in README so cards always match pinned repos
const readmePath = path.join(ROOT, "README.md");
if (fs.existsSync(readmePath)) {
  const rows = [];
  for (let i = 0; i < projects.length; i += 2)
    rows.push(projects.slice(i, i + 2).map((r) => `<a href="https://github.com/${cfg.login}/${r.name}"><img src="./assets/projects/${r.name}.svg" width="49%" alt="${r.name}"/></a>`).join("\n"));
  const block = `<!-- PROJECTS:START -->\n<p align="center">\n${rows.join("\n<br/>\n")}\n</p>\n<!-- PROJECTS:END -->`;
  const md = fs.readFileSync(readmePath, "utf8").replace(/<!-- PROJECTS:START -->[\s\S]*<!-- PROJECTS:END -->/, block);
  fs.writeFileSync(readmePath, md);
}
console.log(`generated (${OFFLINE ? "offline snapshot" : "live"}) · ${projects.length} projects · streak ${st.cur}/${st.best} · ${t.hour}:${t.minute} ${cfg.tzLabel}`);
