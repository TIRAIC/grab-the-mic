const $ = id => document.getElementById(id), sleep = ms => new Promise(r => setTimeout(r, ms));
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const touch = matchMedia("(hover: none) and (pointer: coarse)").matches, android = /Android/i.test(navigator.userAgent);
const PRELOAD = touch ? 3 : 6; // phones struggle with many videos at once
let micDelay = store.get("micDelay", 1); // lag between singing a word and receiving its text; the arrow keys adjust it
let lead = store.get("lead", 0.35); // learned: how long YouTube takes to start after a seek
let songs = [];

/* ---------- songs and lyrics ---------- */
const offsets = store.get("offsets2", {}), durations = { ...STARTER_DURATIONS, ...store.get("durations", {}) };
// Songs whose timing was confirmed, and whether the mic delay was: these hide the timing buttons.
let locked = store.get("locked", {}), micLocked = store.get("micLocked", false);
// Only the player's own changes are saved; the starter songs come from songs.js.
const removed = new Set(store.get("removed", []));
const saveSongs = () => { store.set("added", songs.filter(s => !STARTER_IDS.has(s.yt)).map(({ artist, title, yt, pop }) => ({ artist, title, yt, pop }))); store.set("removed", [...removed]); };
const STARTER_IDS = new Set(STARTER_SONGS.map(s => s.yt));
// A song keeps its lyrics as plain text. Lines and words are worked out when a round needs them and dropped afterwards, so thousands of songs fit in memory.
const unpacked = new Set();
class Song {
  constructor({ artist, title, yt, pop }) { Object.assign(this, { artist, title, yt, pop }); this.fame = popOf(this) || 5e5; this.order = this.fame * (0.8 + Math.random() * 0.2); this.lrc = null; }
  get ready() { return this.lrc !== null; }
  unpack() { if (!this.parts && this.ready) { this.parts = readLyrics(this); unpacked.add(this); } return this.parts || {}; }
  get lines() { return this.unpack().lines; }
  get words() { return this.unpack().words; }
}
function release() { for (const s of unpacked) { s.parts = s.win = null; } unpacked.clear(); }
// Lyrics are kept in the browser's database: the small store used before (localStorage) was full after about 2400 songs.
const lyrics = {
  db: new Promise(done => { setTimeout(done, 4000, null); try { const r = indexedDB.open("grab-the-mic", 1); r.onupgradeneeded = () => r.result.createObjectStore("lyrics"); r.onsuccess = () => done(r.result); r.onerror = () => done(null); } catch { done(null); } }),
  async run(kind, work) { // never throws: without a database the lyrics are simply downloaded again next time
    const db = await this.db; if (!db) return null;
    return new Promise(done => { try { const tx = db.transaction("lyrics", kind), out = work(tx.objectStore("lyrics")); tx.oncomplete = () => done([].concat(out).map(r => r.result)); tx.onerror = tx.onabort = () => done(null); } catch { done(null); } });
  },
  async ids() { const r = await this.run("readonly", o => o.getAllKeys()); return new Set(r ? r[0] : []); },
  many(ids) { return this.run("readonly", o => ids.map(id => o.get(id))); },
  put(list) { return this.run("readwrite", o => list.map(([id, rec]) => o.put(rec, id))); },
  async moveOld() { // lyrics saved by earlier versions
    const keys = Object.keys(localStorage).filter(k => k.startsWith("lyrics3:")); if (!keys.length) return;
    const list = keys.map(k => [k.slice(8), store.get(k)]).filter(x => x[1]?.lrc); if (await this.put(list)) for (const k of keys) localStorage.removeItem(k);
  }
};
let host = store.get("host", false), mode = store.get("mode", "classic");
let kind = "party"; // or "solo" or "friend", see alone.js
const hipster = () => mode === "hipster" && kind !== "friend", isStarter = s => s.yt in POPULARITY;
// Genres and their kinds can each be switched off. What is off is saved, so genres added later start switched on.
const KINDS = GENRES.flatMap(([, , kinds]) => Object.keys(kinds)), kindsBy = new Map();
for (const [k, list] of Object.entries(ARTIST_KINDS)) for (const a of list.split("|")) if (a) kindsBy.set(a, [...(kindsBy.get(a) || []), k]);
const kindsOf = s => s.kinds ||= kindsBy.get(s.artist) || [FOLK_ARTISTS.has(s.artist) ? "folk" : BG_ARTISTS.has(s.artist) ? "bgpop" : ROCK.has(s.artist) ? "alt" : "pop"];
let off = new Set(store.get("off", null) || (p => { // until now one pack was chosen; metal was part of rock
  const keep = { hits: ["hits"], rock: ["rock", "metal"], bg: ["bg"], folk: ["folk"] }[p]; return keep ? GENRES.filter(g => !keep.includes(g[0])).flatMap(g => Object.keys(g[2])) : []; })(store.get("pack", "all"))), pack = "";
// For statistics and as a key for what was worked out for this choice: "all", one whole genre, or a mix.
function nameChoice() {
  const on = GENRES.filter(([, , k]) => Object.keys(k).some(x => !off.has(x)));
  pack = !off.size ? "all" : on.length === 1 && Object.keys(on[0][2]).every(x => !off.has(x)) ? on[0][0] : "mix"; choice = [...off].sort().join() + (kind === "friend" ? "|friend" : "");
}
let choice = ""; nameChoice();
const inPack = s => kind === "friend" && !isStarter(s) ? false : !off.size || !isStarter(s) || kindsOf(s).some(k => !off.has(k)); // songs people add always play
const popOf = s => isStarter(s) ? POPULARITY[s.yt] * 1000 : s.pop;
async function rate(s) { try { const r = await Rarity.find(s.title, s.artist); if (r.length) { s.pop = r[0].rank; saveSongs(); } } catch {} }
function readLyrics(s) {
  const lines = Match.parseLrc(s.lrc); let words = Match.timedWords(lines);
  // Some lyrics are for a longer version: ignore lines the video does not have.
  const len = STARTER_DURATIONS[s.yt], [, off = 0, part = [0, 1e9]] = TIMING[s.yt] || [];
  if (len) words = words.filter(x => { const t = lines[x.line].t; return t + off >= 0 && t + off < len - 4 && t >= part[0] && t < part[1]; });
  return { lines, words };
}
// Every word of the library: its songs, how memorable it is in each, and the form it is usually sung in.
// words.js lists them for all songs of the game, so every song can be a word's answer and be recognised before its lyrics are here.
const vocab = new Map(); let version = 0;
function readWordList() {
  if (typeof WORD_LIST === "undefined") return; // without the list, songs join one by one as their lyrics arrive
  const byId = new Map(songs.map(s => [s.yt, s])), at = WORD_SONGS.match(/.{11}/g).map(id => byId.get(id)), weight = [0.1, 1, 2.5];
  for (const s of at) if (s) s.known = true;
  for (const x of WORD_LIST.split("|")) {
    const gap = x.indexOf(" "), [k, form = k] = x.slice(0, gap).split("="), e = { songs: [], weights: [], form }; let i = -1, n = 0, unit = 1;
    for (let j = gap + 1; j < x.length; j++) {
      const c = x.charCodeAt(j), d = (c === 126 ? 92 : c) - 35; n += (d % 44) * unit; if (d >= 44) { unit *= 44; continue; }
      i += Math.floor(n / 3) + 1; if (at[i]) { e.songs.push(at[i]); e.weights.push(weight[n % 3]); } n = 0; unit = 1;
    }
    if (e.songs.length) vocab.set(k, e);
  }
}
function useLyrics(s, rec) {
  s.lrc = rec.lrc; s.status = "Ready"; if (s.known) return;
  const { lines, words } = readLyrics(s);
  for (const [k, { weight, forms }] of Match.memorable(lines, words, s.title)) {
    let e = vocab.get(k); if (!e) vocab.set(k, e = { songs: [], weights: [], forms: new Map() });
    e.songs.push(s); e.weights.push(weight); if (e.forms) for (const [f, n] of forms) e.forms.set(f, (e.forms.get(f) || 0) + n);
  }
  version++; alike.clear();
}
// The free lyrics service allows ten requests at once and then one a second. Loading ahead leaves most of the ten for songs someone is singing.
const service = { left: 10, at: 0 };
function allowance() { const now = performance.now(); service.left = Math.min(10, service.left + (now - service.at) / 1050); service.at = now; return service.left; }
async function myTurn(s) {
  for (;;) {
    if (allowance() >= (s.urgent ? 1 : 8)) { service.left--; return; } await sleep(s.urgent ? 60 : 250);
  }
}
async function loadLyrics(s) {
  s.status = "Loading lyrics";
  try {
    const known = (TIMING[s.yt] || [])[0]; let r;
    for (let n = 0; n < 5; n++) {
      await myTurn(s);
      r = await fetch("https://lrclib.net/api/" + (known ? "get/" + known : "search?" + new URLSearchParams({ track_name: s.title, artist_name: s.artist })), { signal: AbortSignal.timeout?.(8000) });
      if (r.status !== 429) break; allowance(); service.left = 0;
      await sleep(1000 * Math.min(30, +r.headers.get("retry-after") || 2 ** n));
    }
    if (r.status === 404) s.noLyrics = true; if (!r.ok) throw Error("lyrics service returned " + r.status);
    const list = [].concat(await r.json()).filter(x => x.syncedLyrics);
    if (!list.length) { s.noLyrics = true; throw Error("no synced lyrics found"); }
    const rec = known ? { lrc: list[0].syncedLyrics, dur: list[0].duration } : Match.pickRecord(list, durations[s.yt]); if (!rec) throw Error("no usable synced lyrics");
    if (!s.gone) useLyrics(s, rec); await lyrics.put([[s.yt, rec]]);
  } catch (e) { s.status = "Unavailable: " + e.message; if (s.noLyrics) version++; }
}
const savedLyrics = lyrics.moveOld().then(() => lyrics.ids()); // the ids of songs saved here that were not read yet
// Gets one song's lyrics, saved or new. Urgent ones go first: a round waits for them.
function ensure(s, urgent) {
  if (s.ready) return Promise.resolve(); if (urgent) s.urgent = true;
  return s.fetching ||= (async () => {
    if ((await savedLyrics).delete(s.yt)) { const rec = (await lyrics.many([s.yt]))?.[0]; if (rec?.lrc) try { return useLyrics(s, rec); } catch { s.lrc = null; } }
    await loadLyrics(s);
  })().finally(() => { s.fetching = null; });
}
// Loads the chosen pack in the background: saved lyrics first, then the songs for the coming word, then the best-known ones.
const AHEAD = touch ? 500 : Infinity; let loading = false, soon = [], ahead = 0; // a phone fetches fewer in advance; a round gets what it needs anyway
async function loadAll() {
  if (loading) return; loading = true; const have = await savedLyrics;
  for (let n = 1; ; n++) {
    const todo = songs.filter(s => inPack(s) && !s.ready && !s.tried && !s.fetching); if (!todo.length) break;
    const saved = todo.filter(s => have.has(s.yt)).slice(0, 100);
    if (saved.length) { // a hundred at a time, with a pause so the page stays responsive
      for (const s of saved) have.delete(s.yt); const recs = await lyrics.many(saved.map(s => s.yt)) || [];
      saved.forEach((s, i) => { if (recs[i]?.lrc && !s.gone && !s.ready) { s.tried = true; try { useLyrics(s, recs[i]); } catch { s.lrc = null; s.status = "Unavailable: damaged lyrics"; } } });
      if (n % 5 === 1) reindex(); await sleep(0); continue;
    }
    if (todo.some(s => s.known)) {
      if (navigator.connection?.saveData || ahead++ >= AHEAD) break; // the player asked their phone to save data: only fetch what a round needs
      while (document.hidden || G.phase === "sing" || G.phase === "grab") await sleep(500); // never while someone sings
    }
    const open = todo.filter(s => !s.ready && inPack(s)); if (!open.length) continue; // the pack was changed meanwhile
    const s = soon.find(s => open.includes(s)) || open.reduce((x, y) => !y.known > !x.known || (!y.known === !x.known && y.order > x.order) ? y : x); s.tried = true;
    await ensure(s); if (n % 10 === 0 || !s.known) { renderSongs(); reindex(); }
  }
  loading = false; renderSongs(); reindex();
}
const canPlay = s => (s.ready || (s.known && !s.noLyrics)) && !s.blocked && !s.gone && inPack(s), usable = () => songs.filter(canPlay);
function reindex() {
  const n = usable().length; version++;
  $("start").disabled = $("check").disabled = !n; $("start").textContent = n && kind === "friend" ? startText() : n ? `Start with ${n} song${n === 1 ? "" : "s"}` : KINDS.every(k => off.has(k)) ? "Choose a genre" : loading ? "Loading lyrics…" : "No songs ready";
}
const SHOWN = 60; // a page with thousands of rows would freeze a phone
function renderSongs() {
  $("unlock").hidden = !host || (!micLocked && !Object.keys(locked).length); if (!$("songs").closest("details").open) return;
  const q = $("find").value.trim().toLowerCase(), all = songs.filter(s => inPack(s) && (!q || (s.artist + " " + s.title).toLowerCase().includes(q)));
  $("found").textContent = all.length > SHOWN ? `Showing ${SHOWN} of ${all.length}. Search to find the others.` : all.length ? "" : "No song matches.";
  $("songs").replaceChildren(...all.slice(0, SHOWN).map(s => {
    const d = document.createElement("div"); d.className = "song";
    const n = document.createElement("span"); n.textContent = `${s.artist}: ${s.title} `;
    const st = document.createElement("small"); st.textContent = s.blocked || (s.ready || canPlay(s) ? (locked[s.yt] ? "Perfect timing" : s.yt in offsets ? "Synced by you" : s.yt in TIMING ? "Timed" : "Press Sync before playing") : s.status || "Waiting"); if (s.blocked || /^Unav/.test(s.status)) st.className = "bad";
    n.append(st); const b = btn("Sync", () => syncSong(s)); b.disabled = !canPlay(s);
    if (isStarter(s) && !host) b.hidden = true;
    d.append(n, b, btn("Remove", () => { s.gone = true; if (STARTER_IDS.has(s.yt)) removed.add(s.yt); songs = songs.filter(x => x !== s); saveSongs(); renderSongs(); reindex(); })); return d;
  }));
}
$("find").oninput = renderSongs; $("songs").closest("details").ontoggle = renderSongs;
function btn(text, fn, key, cls) { const b = document.createElement("button"); b.type = "button"; b.textContent = text; b.className = cls || ""; if (key) { const k = document.createElement("kbd"); k.textContent = key; b.append(k); } b.onclick = () => { b.blur(); fn(); }; return b; }
const ytId = u => (u.match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([\w-]{11})/) || u.match(/^([\w-]{11})$/) || [])[1];
$("add").onsubmit = async e => {
  e.preventDefault(); const yt = ytId($("fUrl").value.trim());
  if (!yt || songs.some(s => s.yt === yt)) { $("fUrl").setCustomValidity(yt ? "That video is already in the list" : "Paste a YouTube video link"); $("fUrl").reportValidity(); return; }
  const s = Object.assign(new Song({ artist: $("fArtist").value.trim(), title: $("fTitle").value.trim(), yt }), { status: "Checking video", tried: true });
  removed.delete(yt); songs.unshift(s); saveSongs(); renderSongs(); e.target.reset(); rate(s);
  await prepare(s, 0).ready; s.urgent = true; await loadLyrics(s); renderSongs(); reindex();
};
$("fUrl").oninput = () => $("fUrl").setCustomValidity("");

/* ---------- YouTube players ---------- */
const apiReady = new Promise(r => { window.onYouTubeIframeAPIReady = r; });
document.head.append(Object.assign(document.createElement("script"), { src: "https://www.youtube.com/iframe_api" }));
const pool = new Map(); // video id -> { p, box, ready, state }
function drop(id) { const e = pool.get(id); if (e) { pool.delete(id); try { e.p && e.p.destroy(); } catch {} e.box.remove(); } }
// Start the video muted, let it buffer at `at`, then pause there.
function prepare(s, at) {
  let e = pool.get(s.yt);
  if (e) { pool.delete(s.yt); pool.set(s.yt, e); if (e.ok && !e.live) { e.p.pauseVideo(); e.p.seekTo(at, true); } return e; }
  const box = document.createElement("div"), inner = document.createElement("div"); box.append(inner); $("stage").append(box);
  e = { box, live: false, ok: false }; pool.set(s.yt, e);
  e.ready = new Promise(done => {
    const finish = ok => { e.ok = ok; e.settled = true; done(ok); }; setTimeout(() => finish(e.ok), 12000);
    // YouTube sometimes leaves a player sitting unstarted: ask again until it plays.
    const kick = setInterval(() => {
      if (e.settled || pool.get(s.yt) !== e) return clearInterval(kick);
      try { if (![1, 3].includes(e.p.getPlayerState())) { if (!e.live) e.p.mute(); e.p.playVideo(); } } catch {}
    }, 1500);
    apiReady.then(() => {
      if (pool.get(s.yt) !== e) return done(false);
      e.p = new YT.Player(inner, { videoId: s.yt, width: "100%", height: "100%", playerVars: { start: Math.floor(at), playsinline: 1, rel: 0, origin: location.origin },
      events: {
        onReady: () => { e.p.mute(); e.p.playVideo(); },
        onError: x => { s.blocked = "Video cannot be embedded (error " + x.data + ")"; renderSongs(); reindex(); finish(false); },
        onStateChange: x => {
          if (x.data !== YT.PlayerState.PLAYING) return;
          durations[s.yt] = e.p.getDuration(); store.set("durations", durations);
          if (!e.ok && e.live) finish(true); // needed right away: joinAt takes over
          else if (!e.ok) { e.ok = true; e.p.pauseVideo(); e.p.seekTo(at, true); sleep(250).then(() => finish(true)); }
        } } });
    });
  });
  while (pool.size > PRELOAD + 3) { const old = [...pool].find(([, x]) => !x.live && x !== e); if (!old) break; drop(old[0]); }
  return e;
}
// Offset between lyric time and video time, set with the Sync button.
const offsetOf = s => offsets[s.yt] ?? (TIMING[s.yt] || [0, 0])[1];
function stopAll() { dropTap(); for (const e of pool.values()) { e.live = false; e.box.className = ""; try { e.p.pauseVideo(); } catch {} } $("stage").classList.remove("show"); $("slot").hidden = true; }
// The stage never moves in the DOM (that would reload every video); it is laid over #slot instead.
function placeStage() {
  const st = $("stage"), inGame = !$("game").hidden; $("slot").hidden = !inGame; st.style.cssText = "";
  if (!inGame) { const h = $("sync").offsetHeight; Object.assign(st.style, { bottom: h + 14 + "px", width: `min(640px, 90vw, ${Math.max(200, (innerHeight - h - 28) * 16 / 9)}px)` }); }
  if (inGame) { const r = $("slot").getBoundingClientRect(); Object.assign(st.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px" }); }
}
for (const ev of ["resize", "scroll"]) addEventListener(ev, () => $("stage").classList.contains("show") && placeStage());
async function joinAt(s, targetNow) { // targetNow() = video second that matches the singer right now
  let e = pool.get(s.yt); if (e) { pool.delete(s.yt); pool.set(s.yt, e); } else e = prepare(s, targetNow());
  e.live = true; const show = () => { e.box.className = "active"; $("stage").classList.add("show"); placeStage(); };
  if (touch && !e.settled) { // some phones do not start a video by themselves: show it with a button instead of waiting in the dark
    await Promise.race([e.ready, sleep(3500)]); if (!e.live) return false; if (!e.settled && !s.blocked) { show(); askTap(e, s, targetNow); }
  }
  await e.ready; if (!e.live || !e.p || s.blocked) { if (G.tap?.of === e) dropTap(); return false; }
  if (touch) await mic.closed; if (!e.live) return false; // while Android still listens, it pauses a video that starts
  show(); e.token = {}; follow(e, s, targetNow, e.token); return true;
}
// A tap may always start sound, so this button is the way out when the phone refuses to do it alone.
function askTap(e, s, targetNow) {
  if ($("game").hidden) return say("Tap the video to turn the sound on"); if (G.tap?.of === e) return; dropTap();
  const b = btn("▶ Play the song", () => { dropTap(); try { e.p.unMute(); e.p.setVolume(100); e.p.seekTo(Math.max(0, targetNow() + lead), true); e.p.playVideo(); } catch {} if (e.settled && e.live) { e.token = {}; follow(e, s, targetNow, e.token); } }, "", "go tap");
  b.of = e; G.tap = b; $("ctl").prepend(b);
}
function dropTap() { G.tap?.remove(); G.tap = null; }
// Jump to the singer's place, then check the song really plays there; retry if it is stuck or off.
async function follow(e, s, targetNow, token) {
  const on = () => e.live && e.token === token; let quiet = false;
  for (let attempt = 1; attempt <= 6 && on(); attempt++) {
    const sent = performance.now(), to = Math.max(0, targetNow() + lead);
    e.p.seekTo(to, true); if (quiet) e.p.mute(); else { e.p.unMute(); e.p.setVolume(100); } e.p.playVideo();
    let took = 0; // wait until it is playing and moving from the new position
    while (on() && (took = (performance.now() - sent) / 1000) < 1.5) {
      await sleep(60); const t = e.p.getCurrentTime();
      if (e.p.getPlayerState() === 1 && t > to + 0.05 && t < to + 3) break;
    }
    if (!on()) return;
    // iPhones may refuse sound that did not start with a tap: keep the song in time without sound and ask for one.
    if (took >= 1.5) { if (touch && !quiet && attempt > 1 && ![1, 3].includes(e.p.getPlayerState())) { quiet = true; askTap(e, s, targetNow); } continue; }
    await sleep(200); if (!on()) return;
    const err = targetNow() - e.p.getCurrentTime(); window.lastJoin = { song: s.title, attempt, took, err };
    if (took < 1.2) { lead = Math.min(1, Math.max(0.05, lead + err * 0.5)); store.set("lead", lead); }
    if (Math.abs(err) < 0.35) break;
  }
  // Another app or the microphone may pause the song just after it began: start it again, and if that fails too, ask for a tap.
  for (let i = 0, again = 0; touch && i < 16 && on(); i++) {
    await sleep(500); if (!on() || [0, 1, 3].includes(e.p.getPlayerState())) continue;
    if (++again > 2) return askTap(e, s, targetNow); e.p.seekTo(Math.max(0, targetNow() + lead), true); e.p.playVideo(); await sleep(700);
  }
}

/* ---------- sync tool ---------- */
async function syncSong(s) {
  await ensure(s, true); if (!s.ready) return renderSongs();
  endCheck(); stopAll(); const line = (s.lines.find(l => Match.tokens(l.text).filter(w => w.length > 2 && !Match.STOP.has(w)).length > 1) || s.lines.find(l => l.text)), bar = $("sync"); bar.hidden = false; bar.textContent = "Loading video…";
  const from = Math.max(0, line.t + (s.yt in TIMING ? TIMING[s.yt][1] : 0) - 6), t0 = performance.now(), close = () => { stopAll(); bar.hidden = true; };
  const ok = await joinAt(s, () => from + (performance.now() - t0) / 1000);
  if (!ok) { bar.replaceChildren("This video would not play. ", btn("Close", close)); return; }
  bar.replaceChildren(`Tap the moment you hear: “${line.text}” `, btn("Now", () => { offsets[s.yt] = pool.get(s.yt).p.getCurrentTime() - 0.15 - line.t; delete locked[s.yt]; store.set("locked", locked); store.set("offsets2", offsets); close(); renderSongs(); }), " ", btn("Cancel", close));
}

/* ---------- microphone ---------- */
const say = t => { (checking ? checking.note : $("heard")).textContent = t; };
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
// Chrome lets only one tab listen at a time, so the newest game tab claims the mic from the others.
const micChannel = window.BroadcastChannel ? new BroadcastChannel("grab-the-mic") : { postMessage() {} };
micChannel.onmessage = () => { if (mic.want) { mic.stop(); say("Another game tab took the microphone. Close one of them."); } };
// Android repeats the whole phrase in every result instead of adding to it, so keep only the newest version.
function joinHeard(list) {
  if (!android) return list.join(" ");
  let out = ""; for (const x of list) { const t = x.trim(), a = out.toLowerCase(), b = t.toLowerCase(); if (b.startsWith(a)) out = t; else if (!a.endsWith(b)) out += " " + t; } return out;
}
const LANG_BG = "bg-BG", langFor = text => Match.isBg(text || "") ? LANG_BG : "en-US";
const mic = { want: false, rec: null, lang: "en-US", results: [], from: 0, cut: 0, past: "", now: "",
  aborts: 0,
  start(lang = "en-US") { // the browser listens in one language at a time, so a new language needs a restart
    if (!SR || (this.want && lang === this.lang)) return; if (this.want) this.stop(); this.lang = lang; this.want = true; this.aborts = 0; this.past = this.now = ""; micChannel.postMessage("claim"); this.spawn(); },
  spawn() {
    const r = this.rec = new SR(); r.continuous = r.interimResults = true; r.lang = this.lang; r.maxAlternatives = 3; this.results = []; this.from = this.cut = 0;
    r.onresult = e => { if (r !== this.rec) return; this.aborts = 0; this.results = [...e.results];
      const texts = [0, 1, 2].map(i => this.words(i).slice(this.cut).join(" ")).filter(Boolean); if (!texts.length) return;
      this.now = texts[0]; hear([...new Set(texts)].map(t => (this.past + " " + t).trim())); };
    r.onerror = e => { if (e.error === "not-allowed" || e.error === "service-not-allowed") { this.want = false; this.blocked = true; say("The microphone is blocked. Allow it in the browser, or type the line."); } else if (e.error === "aborted" && r === this.rec) { if (++this.aborts >= 3) say("The microphone keeps being cut off. Close other tabs or apps that are listening."); } else if (e.error === "language-not-supported") { this.want = false; say("This device cannot listen in Bulgarian. Sing it, then tap Correct or Wrong."); } else if (e.error === "network") say("Speech recognition needs an internet connection."); };
    r.onend = () => { if (r === this.rec) { this.past = (this.past + " " + this.now).trim().split(" ").slice(-24).join(" "); this.now = ""; } // the browser may stop in the middle of a line, so keep its first half
      if (this.want && r === this.rec) setTimeout(() => this.want && this.spawn(), 150); };
    try { r.start(); } catch {}
  },
  words(i = 0) { return joinHeard(this.results.slice(this.from).map(p => (p[i] || p[0]).transcript)).split(/\s+/).filter(Boolean); },
  // Ignore what was said before the grab. A phrase that is still going on is kept, less the words it already had: people talk right up to the first sung word.
  mark() { const open = this.results.findIndex(p => !p.isFinal); this.from = android ? 0 : open < 0 ? this.results.length : open; this.cut = this.words().length; this.past = this.now = ""; },
  stop() { this.want = false; if (this.rec) { const r = this.rec; this.rec = null; this.closed = Promise.race([new Promise(done => r.addEventListener("end", done)), sleep(900)]); r.abort(); } } };
if (!SR) { $("support").hidden = false; $("support").textContent = "This browser cannot recognise singing. Use Chrome on Android or a computer, or Safari on iPhone. Typing lines still works here."; }
else if (!isSecureContext) { $("support").hidden = false; $("support").textContent = "The microphone only works on a secure (https) address. Typing lines still works here."; }

/* ---------- mic check ---------- */
// Sing one known line: proves the mic, the sound and the timing on this device before a game.
let checking = null;
function endCheck() { if (!checking) return; clearTimeout(checking.hint); checking = null; mic.stop(); stopAll(); $("sync").hidden = true; }
function micCheck(then, again) {
  endCheck(); stopAll();
  const strong = l => Match.tokens(l.text).filter(w => w.length > 3 && !Match.STOP.has(w));
  const line = s => s.lines.filter((l, i) => s.words.some(x => x.line === i) && l.text.length < 60 && Match.tokens(l.text).length >= 5 && strong(l).length >= 2)
    .sort((a, b) => { const t = Match.tokens(s.title), n = l => t.filter(w => Match.tokens(l.text).includes(w)).length; return n(b) - n(a); })[0];
  const picks = []; for (const s of usable().filter(s => s.ready && s.yt in TIMING).sort((a, b) => popOf(b) - popOf(a)).slice(0, 60)) if (picks.length < 12 && line(s)) picks.push(s);
  const s = picks[Math.random() * picks.length | 0];
  const bar = $("sync"), note = document.createElement("p"), head = document.createElement("b"), c = checking = { note }; note.setAttribute("aria-live", "polite");
  const show = (title, text, buttons) => { head.textContent = title; note.textContent = text; const d = document.createElement("div"); d.className = "ctl"; d.append(...buttons); bar.replaceChildren(head, note, d); if ($("stage").classList.contains("show")) placeStage(); };
  const leave = () => { endCheck(); store.set("micChecked", true); then?.(); }, skip = btn(then ? "Skip" : "Close", leave);
  bar.hidden = false;
  if (!s && !again) { // a first visit: get a few songs for it
    show("Getting a song ready…", "", [skip]); const some = usable().filter(s => s.yt in TIMING).sort((a, b) => popOf(b) - popOf(a)).slice(0, 40).sort(() => Math.random() - 0.5).slice(0, 4);
    Promise.all(some.map(s => ensure(s, true))).then(() => { if (checking === c) micCheck(then, true); }); return;
  }
  if (!s) return show("No song is ready for a mic check yet", "", [skip]);
  const l = line(s), word = strong(l)[0], start = Math.max(0, l.t + offsetOf(s));
  show("Quick mic check", "Turn your volume up. You will sing one line, and the song should join in.", [btn("Start mic check", listen, "", "go"), skip]);
  function listen() {
    mic.stop(); stopAll(); prepare(s, start); mic.start(langFor(l.text));
    show(`Sing: “${l.text}”`, `${s.title}, ${s.artist}`, [skip]);
    c.hear = (texts, typed) => {
      note.textContent = "Heard: " + texts[0].split(" ").slice(-12).join(" "); clearTimeout(c.hint);
      const m = texts.map(t => Match.findMatch([s], t, word, true)).filter(x => x.ok).sort((a, b) => b.top.score - a.top.score)[0]; if (m) join(m.top, typed ? 0 : micDelay + m.top.lag * 0.35);
    };
    c.hint = setTimeout(() => { if (checking === c && c.hear && !mic.blocked) note.textContent = "Nothing heard yet. Allow the microphone if the browser asks, and sing close to it."; }, 9000);
  }
  async function join(m, delay) {
    c.hear = null; mic.stop(); const at = performance.now(); let shift = 0;
    const now = () => m.time + offsetOf(s) + delay + shift + (performance.now() - at) / 1000;
    const move = d => { const e = pool.get(s.yt); if (!e || !e.live) return; shift += d; micDelay = Math.min(4, Math.max(0, micDelay + d)); store.set("micDelay", micDelay); note.textContent = `Moved ${d > 0 ? "later" : "earlier"}. Keep going until it fits.`; e.token = {}; follow(e, s, now, e.token); };
    show("The mic works!", "Is the song in time with you?", [btn("Yes, all good", leave, "", "go"), btn("Song is ahead", () => move(-0.25)), btn("Song is behind", () => move(0.25)), btn("No sound", () => { try { const e = pool.get(s.yt); e.p.unMute(); e.p.setVolume(100); e.p.playVideo(); } catch {} note.textContent = "Turn the volume up, switch off silent mode, or tap the video."; }), btn("Try again", listen)]);
    if (!await joinAt(s, now) && checking === c) note.textContent = "The mic works, but this video would not play. Try again or carry on.";
  }
}

/* ---------- anonymous statistics ---------- */
// Which words and songs people know. Never sent: voices, team names, songs people add, or anything that identifies a player.
// What was heard is only sent if the player allows it, see shareHeard.
const STATS_URL = location.hostname === "localhost" ? "http://localhost:8787/add" : "https://grab-the-mic-stats.grab-the-mic-stats.workers.dev/add"; // empty = statistics are off
let stats = store.get("stats", !(navigator.globalPrivacyControl || navigator.doNotTrack === "1"));
function send(data) {
  if (!STATS_URL || !stats) return;
  try { fetch(STATS_URL, { method: "POST", mode: "no-cors", credentials: "omit", keepalive: true, body: JSON.stringify({ ...data, pack, mode: hipster() ? "hipster" : "classic", phone: touch }) }).catch(() => {}); } catch {}
}
// Off until the player allows it: what was heard in a round where no song was recognised, to find the songs that are missing,
// and what was heard next to the line it turned out to be, to learn which mistakes the browser makes.
let shareHeard = store.get("shareWords", false); // a new name when it began to cover the second part, so that everyone is asked again
const lettersOnly = t => (t.toLowerCase().match(/[\p{L}']+/gu) || []).slice(-24).join(" ").slice(-200); // so no numbers
function sendPair(m, text) {
  if (!shareHeard || !stats || !STATS_URL || !isStarter(m.song)) return; // songs people added stay private
  const heard = Match.tokens(text).slice(-24), from = heard.length - m.lag - m.heardSpan; // the matched part, a few words before it, and what follows
  const t = lettersOnly(heard.slice(Math.max(0, from - 4)).join(" "));
  if (t.split(" ").length >= 3) send({ type: "pair", word: G.word, song: m.song.yt, first: m.firstLine, last: m.song.words[m.end].line, text: t });
}
function sendHeard(result) {
  if (!shareHeard || !stats || !STATS_URL) return;
  for (const t of new Set(Object.values(G.said))) {
    const text = lettersOnly(t);
    if (text.split(" ").length >= 3) send({ type: "heard", word: G.word, result, text });
  }
}
function logRound(result, song) { // once per round; words that only occur in songs people added stay private
  if (G.logged || !G.shown) return; G.logged = true; G.played++; if (result === "missed" || result === "other") sendHeard(result);
  if (!vocab.get(Match.norm(G.word))?.songs.some(isStarter)) return;
  send({ type: "round", word: G.word, result, secs: Math.min(3600, Math.round((performance.now() - G.shown) / 100) / 10), hints: G.hints, song: song && isStarter(song) ? song.yt : null, n: G.round });
}
function logGame(finished) { if (G.played) send({ type: "game", rounds: G.played, finished }); G.played = 0; }
addEventListener("pagehide", () => logGame(false));

/* ---------- the game ---------- */
const G = { phase: "idle", round: 0, played: 0, said: {}, shown: 0, logged: false, hints: 0, hinted: null, score: { A: 0, B: 0 }, word: "", next: "", team: null, tried: [], used: new Set() };
const other = t => t === "A" ? "B" : "A", teamName = t => $("name" + t).value.trim() || "Team " + t;
// Words people can place quickly: in the title or chorus of many well-known songs. Best first, for the songs in play.
const fame = s => ((popOf(s) || 5e5) / 1e6) ** 2;
let easy = { key: "" };
function easyWords() {
  const key = version + "|" + choice; if (easy.key === key) return easy.list; const list = [];
  for (const e of vocab.values()) {
    let score = 0, n = 0; e.songs.forEach((s, i) => { if (canPlay(s)) { const w = e.weights[i]; score += fame(s) * w; if (w >= 1) n++; } });
    if (!score) continue; const w = e.form || [...e.forms].reduce((x, y) => y[1] > x[1] ? y : x)[0];
    if (Match.playable(w)) list.push({ w, n, score: n >= 3 ? score : n === 2 ? score / 3 : score / 20 }); // one song to find is a hard round
  }
  const shared = list.filter(x => x.n > 1); // with few songs chosen, words of a single song come up only when there is little else
  easy = { key, list: (shared.length >= 25 ? shared : list).sort((x, y) => y.score - x.score).map(x => x.w) }; return easy.list;
}
// A game starts with the easiest words and slowly opens up. Words from the last games wait their turn.
const TIERS = [[6, 50], [14, 110], [Infinity, 220]];
let recent = store.get("recent", []);
function pickWord() {
  const list = easyWords(), size = TIERS.find(t => G.round <= t[0])[1];
  const take = n => list.slice(0, n).filter(w => !G.used.has(w)), fresh = take(size).filter(w => !recent.includes(w));
  let all = fresh.length ? fresh : take(size * 2); if (!all.length) all = take(Infinity);
  if (!all.length) { G.used.clear(); all = list; }
  const w = all[Math.random() * all.length | 0]; recent = [...recent.filter(x => x !== w), w].slice(-30); store.set("recent", recent); return w;
}
// Songs with the word, likeliest first: famous ones that have it in the title or chorus. Kept for the round.
const MAX_CANDIDATES = touch ? 300 : 500; // comparing singing with thousands of songs at once would be too slow on a phone
let candCache = { key: "" };
function candidates(w) {
  const key = w + "|" + version + "|" + choice; if (candCache.key === key) return candCache.list; const e = vocab.get(Match.norm(w)), scored = [];
  e?.songs.forEach((s, i) => { if (canPlay(s)) scored.push([fame(s) * e.weights[i], s]); });
  candCache = { key, all: new Set(scored.map(x => x[1])), list: scored.sort((x, y) => y[0] - x[0]).slice(0, MAX_CANDIDATES).map(x => x[1]) }; return candCache.list;
}
// Which songs with the round's word share the most, and the rarest, words with what was heard? Only from the word list, so it works before their lyrics are here.
const alike = new Map(); // heard word -> the closest words of the library
function wordsLike(h) {
  let r = alike.get(h); if (r) return r; const e = vocab.get(h); if (alike.size > 500) alike.clear();
  if (e) r = [[e, 1]]; else { r = []; for (const [k, x] of vocab) { const n = Match.near(h, k); if (n) r.push([x, n]); } r = r.sort((x, y) => y[1] - x[1]).slice(0, 3); }
  alike.set(h, r); return r;
}
function shortlist(texts, word) {
  candidates(word); const among = candCache.all, best = new Map();
  for (const t of texts) {
    const got = new Map(), heard = new Map(Match.tokens(t).slice(-24).map(w => [Match.norm(w), w]));
    for (const [h, w] of heard) {
      const strong = w.length > 2 && !Match.STOP.has(w) ? 1 : 0, mine = new Map();
      for (const [e, n] of wordsLike(h)) { const v = n * Math.log(1 + songs.length / e.songs.length); for (const s of e.songs) if (among.has(s) && !(mine.get(s) >= v)) mine.set(s, v); }
      for (const [s, v] of mine) { const g = got.get(s) || { s, score: 0, strong: 0 }; g.score += v; g.strong += strong; got.set(s, g); }
    }
    const said = [...Match.tokens(t).slice(-24).map(Match.norm)], w0 = Match.norm(word); // a sung title and fame count here too, or the right song may never be fetched
    for (const [s, g] of got) { g.score += 2 * s.fame / 1e6; if (heard.has((s.titleWords ||= Match.tokens(s.title).map(Match.norm))[0])) { const n = Match.titleSung(s, said, w0); if (n) { g.score += 4 * n; g.strong = Math.max(2, g.strong); } } }
    for (const [s, g] of got) if (!(best.get(s)?.score >= g.score)) best.set(s, g);
  }
  return best;
}
// Choose the next word early, so its songs can load while the current one plays.
function planNext() { if (kind !== "party" && G.round && G.round >= G.total) return; if (!G.next) G.next = (kind !== "party" && alone.word(G.round + 1)) || pickWord(); if (!G.next) return; soon = candidates(G.next).slice(0, 40); for (const s of soon.slice(0, PRELOAD)) ensure(s, true); }
const bestTime = (s, w) => Math.max(0, s.lines[Match.bestLine(s, w)].t + offsetOf(s));
function preload(w) {
  const next = candidates(w).filter(s => s.ready).slice(0, PRELOAD);
  // Players left over from earlier rounds make YouTube stall, so keep only the ones this word needs.
  for (const id of [...pool.keys()]) if (!next.some(s => s.yt === id)) drop(id);
  return next.map(s => prepare(s, bestTime(s, w)));
}
// Wait for the videos, but let one slow video hold up a round for only a few seconds.
async function enoughReady(list) {
  const t0 = performance.now();
  while (list.some(e => !e.settled)) {
    if (performance.now() - t0 > 4000 && (touch || list.filter(e => e.ok).length >= Math.min(3, list.length))) return; // a phone that refuses to start videos by itself would wait for nothing
    await sleep(80);
  }
}
let timer = 0;
function clock(sec, done) { clearInterval(timer); const end = performance.now() + sec * 1000; timer = setInterval(() => { const left = end - performance.now(); $("game").style.setProperty("--left", Math.max(0, left / sec / 1000)); $("count").textContent = Math.max(0, Math.ceil(left / 1000)); if (left <= 0) { clearInterval(timer); done(); } }, 50); }
// Make the word as large as its space allows.
function fitWord() {
  const p = G.phase, box = $("word").parentElement.clientWidth, tall = innerHeight > innerWidth;
  const max = p === "playing" || (p === "over" && G.named) ? 44 : p === "sing" ? 64 : p === "grab" ? (tall ? innerHeight * 0.13 : innerHeight * 0.34) : 72;
  for (const el of [$("word"), $("word2")]) { el.textContent = $("word").textContent; el.style.fontSize = "100px"; const w = el.offsetWidth; el.style.fontSize = Math.max(20, Math.min(max, 100 * box / w * 0.97)) + "px"; }
}
function ui(msg, buttons) {
  const g = $("game"), p = G.phase, m = p === "playing" && G.won; $("tB").hidden = kind === "solo" || (kind === "friend" && !G.theirs); g.dataset.phase = p === "over" && G.named ? "playing" : p; // the example uses the same layout as a win
  if (G.team) g.dataset.team = G.team; else delete g.dataset.team; delete g.dataset.win;
  $("msg").textContent = msg; $("ctl").replaceChildren(...(G.tap && (p === "playing" || p === "over") ? [G.tap] : []), ...buttons);
  const sung = (p === "playing" || p === "over") && PHASE_SONG(); $("song").hidden = !sung; if (sung) { const b = document.createElement("b"); b.textContent = sung.title; $("song").replaceChildren(b, sung.artist); }
  $("prize").hidden = !(p === "playing" && hipster() && G.prize); if (!$("prize").hidden) { $("prize").textContent = G.prize.name; $("prize").dataset.points = G.prize.points; }
  $("ask").hidden = p !== "ask";
  $("typed").hidden = p !== "sing" || (touch && kind === "party" && SR && isSecureContext && !mic.blocked); // no time to type on a phone unless the mic is out
  $("tune").hidden = !(host && m && !locked[m.song.yt]);
  if (!$("tune").hidden) $("tuneText").textContent = `Not in time? Drag the video to where “${m.song.lines[m.line].text}” starts.`;
  for (const t of ["A", "B"]) { const d = $("t" + t); d.querySelector(".n").textContent = kind === "party" ? teamName(t) : t === "A" ? `Word ${G.round} of ${G.total}` : kind === "friend" ? friendName(match) : ""; d.querySelector(".score").textContent = G.score[t]; $("zone" + t).firstChild.textContent = teamName(t); }
  showRate(); showHint(); fitWord(); if ($("stage").classList.contains("show")) placeStage();
}
const PHASE_SONG = () => G.won ? G.won.song : G.named;
addEventListener("resize", () => { if (!$("game").hidden) fitWord(); });
document.fonts?.ready.then(() => { if (!$("game").hidden) fitWord(); });
document.fonts?.addEventListener?.("loadingdone", () => { if (!$("game").hidden) fitWord(); }); // the Cyrillic font arrives with the first Bulgarian word
for (const t of ["A", "B"]) $("zone" + t).onclick = () => { $("zone" + t).blur(); if (G.phase === "grab") { navigator.vibrate?.(60); grab(t); } };
function confetti(colors, n) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const c = $("confetti"), x = c.getContext("2d"), W = c.width = innerWidth, H = c.height = innerHeight; c.hidden = false;
  const bits = Array.from({ length: n }, () => ({ x: Math.random() < 0.5 ? 0 : W, y: H * 0.75, vy: -H * (0.6 + Math.random() * 0.9), s: 7 + Math.random() * 9, r: Math.random() * 6, c: colors[Math.random() * colors.length | 0] }));
  for (const b of bits) b.vx = (b.x ? -1 : 1) * W * (0.1 + Math.random() * 0.75);
  const run = confetti.run = {}; let last = performance.now(), end = last + 2600;
  (function step(now) {
    if (confetti.run !== run) return; const d = Math.min(0.05, Math.max(0, now - last) / 1000); last = now; x.clearRect(0, 0, W, H);
    if (now > end) { c.hidden = true; return; }
    for (const b of bits) { b.vy += H * 1.5 * d; b.vx *= 1 - d; b.x += b.vx * d; b.y += b.vy * d; b.r += d * 7; x.save(); x.translate(b.x, b.y); x.rotate(b.r); x.fillStyle = b.c; x.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2); x.restore(); }
    requestAnimationFrame(step);
  })(last);
}
// Keep the phone's screen on during a game.
let wake = null;
async function stayAwake() { try { wake = await navigator.wakeLock?.request("screen"); } catch {} }
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && !$("game").hidden) stayAwake(); });
async function newRound() {
  if (G.phase === "grab") logRound("skipped"); flushPair(); G.heardWin = null; G.rated = false; G.shown = 0; G.logged = false; G.said = {};
  clearInterval(timer); stopAll(); G.phase = "loading"; G.won = G.named = G.prize = null; G.cheered = false; G.team = null; G.tried = []; G.song = null; G.hints = 0; G.hinted = null; G.last = null; G.looked = new Set(); G.want = []; G.extra = 0; G.paused = null; release(); G.round++; G.word = (kind !== "party" && alone.word(G.round)) || G.next || pickWord(); G.next = ""; G.used.add(G.word);
  $("word").textContent = ""; $("heard").textContent = ""; ui("Finding the next word…", []); if (!touch) mic.start(langFor(G.word)); const w = G.word;
  await Promise.race([Promise.all(candidates(w).slice(0, PRELOAD).map(s => ensure(s, true))), sleep(8000)]); if (G.word !== w || G.phase !== "loading") return;
  if (candidates(w).length && !candidates(w).some(s => s.ready)) { G.phase = "over"; mic.stop(); return ui("The lyrics did not arrive. Check your internet connection.", [btn("Try again", () => { if (kind !== "party") G.round--; newRound(); }, "", "go"), btn("Quit", quit)]); }
  await enoughReady(preload(w)); if (G.word !== w || G.phase !== "loading") return;
  if (!candidates(w).length) return kind === "party" ? newRound() : alone.unplayable(); // every video for it turned out to be blocked
  G.phase = "ready"; ui(kind !== "party" ? `You get ${alone.secs()} seconds to sing a line with the word.${kind === "friend" && pack !== "all" ? ` Only ${genreName(pack)} songs count.` : ""}` : touch ? "Put the phone between you. Hands off!" : "One player from each team. Hands off the mic!", [btn("Show the word", reveal, "Space", "go"), btn("Quit", quit)]);
}
function reveal() { if (kind !== "party") return alone.reveal(); G.phase = "grab"; G.shown = performance.now(); G.warmed = 0; mic.start(langFor(G.word)); mic.mark(); $("word").textContent = G.word; grabUi(); hintTimer(); }
const grabUi = () => ui("", [...(G.hints < 2 ? [btn("Hint", hint, "H")] : []), btn("Skip word", newRound, "N")]);
// Stuck? First the artist of the best-known song with the word, then its title. They also come by themselves.
const HINT_AFTER = 60; let hintClock = 0;
function hintTimer() { clearTimeout(hintClock); if (G.phase === "grab" && G.hints < 2) hintClock = setTimeout(() => { if (G.phase === "grab") hint(); }, HINT_AFTER * 1000); }
function addHint() { G.hinted = G.hinted && !G.hinted.blocked ? G.hinted : candidates(G.word)[0] || null; if (G.hinted && G.hints < 2) G.hints++; }
function hint() { if (kind !== "party" && G.phase === "sing" && G.hints < 2) { addHint(); return alone.turnUi(); } if (G.phase !== "grab") return; addHint(); grabUi(); hintTimer(); }
function showHint() {
  const s = G.hinted, on = s && G.hints && (G.phase === "grab" || G.phase === "sing"); $("game").classList.toggle("hinted", !!on);
  for (const el of [$("hint"), $("hint2")]) { el.hidden = !on; if (on) { const b = document.createElement("b"); b.textContent = G.hints > 1 ? s.title : s.artist; el.replaceChildren(G.hints > 1 ? s.artist : "There is one by", b); } }
}
function grab(t) {
  G.phase = "sing"; G.team = t; G.tried.push(t); G.last = G.likely = null; clearTimeout(G.settle); mic.mark(); $("heard").textContent = "";
  ui(teamName(t) + ", sing it!", [btn(touch ? "Correct" : "Correct, song not in the list", () => win(null), "P"), btn("Wrong", miss, "X")]);
  clock(Math.max(4, +$("secs").value || 10), () => timeUp(t));
}
function timeUp(t) { // a song that was just heard, or its last words, may still be on their way
  if (G.likely?.()) return; const { round } = G; if (G.looking || (G.last && performance.now() - G.last.at < 1500)) setTimeout(() => { if (G.phase === "sing" && G.round === round && G.team === t && !G.likely?.()) miss(); }, 1200); else miss();
}
function miss() { if (G.phase !== "sing") return; const o = other(G.team); if (kind === "party" && !G.tried.includes(o)) { addHint(); return grab(o); } // the second team gets a hint
  clearInterval(timer); mic.stop(); logRound("missed"); G.phase = "over"; G.team = null; if (kind !== "party") alone.mark(); overUi(nobody()); playExample().then(planNext); }
const nobody = () => kind === "party" ? "Nobody got it." : "Not this one.";
const nextBtn = () => btn(kind !== "party" && G.round >= G.total ? "See the result" : "Next word", goOn, "N", "go"), overUi = t => ui(t, [nextBtn()]);
function goOn() { if (kind === "party") newRound(); else alone.next(); }
// Nobody got it: play the best-known song with the word, from the line that has it.
async function playExample() {
  const w = G.word, on = () => G.phase === "over" && G.word === w;
  for (const s of new Set([G.hinted, ...candidates(w).slice(0, 4)])) {
    if (!s || s.blocked) continue; await ensure(s, true); if (!on()) return; if (!s.ready) continue; const from = Math.max(0, bestTime(s, w) - 0.5), e = prepare(s, from);
    const ok = await e.ready; if (!on()) return; if (!ok || s.blocked) continue;
    G.named = s; overUi(nobody() + " You could have sung:"); $("heard").textContent = "";
    const t0 = performance.now(); if (await joinAt(s, () => from + (performance.now() - t0) / 1000) || !on()) return;
    G.named = null; overUi(nobody());
  }
}
function hear(texts, typed, at = performance.now()) {
  if (checking) return checking.hear?.(texts, typed);
  if (G.phase !== "sing" && G.phase !== "grab") return; if (!typed) $("heard").textContent = "Heard: " + texts[0].split(" ").slice(-12).join(" ");
  if (G.phase === "sing") G.said[G.team] = texts[0]; // each result holds everything heard since the grab
  G.last = { texts, typed, at }; const age = performance.now() - at, known = candidates(G.word), rank = known.length < candCache.all.size || known.some(s => !s.ready) ? shortlist(texts, G.word) : null;
  const top = rank ? [...rank.values()].filter(x => x.strong > (G.paused === texts[0] ? 0 : 1)).sort((x, y) => y.score - x.score).slice(0, 10) : [];
  const list = [...new Set([...known, ...top.map(x => x.s)])].filter(s => s.ready), all = texts.map(t => ({ ...Match.findMatch(list, t, G.word), text: t }));
  const m = all.filter(x => x.ok).sort((a, b) => b.top.score - a.top.score)[0];
  // Songs that fit the words but whose lyrics are not here yet: fetch them, then look again.
  // The guess gets better with every word, so only the best few of this moment are asked for, and the first words may not use up the allowance.
  G.want = top.slice(0, G.paused === texts[0] ? 10 : 6).map(x => x.s).filter(s => !s.ready); G.most = G.phase === "grab" ? 4 : ([0, 0, 2, 5, 9][top[0]?.strong] ?? 14) + G.extra; lookNext();
  clearTimeout(G.pause); // the singer stopped for a moment: ask for a few more
  if (!m && rank && G.phase === "sing" && G.paused !== texts[0] && G.extra < 15) G.pause = setTimeout(() => { if (G.phase !== "sing" || G.last?.texts !== texts) return; G.paused = texts[0]; G.extra += 5; hear(texts, typed, at); }, 350);
  // A short phrase that fits one song best counts once the singer stops for a moment or the time is up.
  clearTimeout(G.settle); const short = !m && G.phase === "sing" && all.filter(x => x.likely).sort((a, b) => b.top.total - a.top.total)[0]; G.likely = null;
  if (short) {
    const { round, team } = G, take = () => { if (G.phase !== "sing" || G.round !== round || G.team !== team || G.likely !== take) return false; G.heardWin = { ...short, typed }; win(short.top, (typed ? 0 : micDelay + short.top.lag * 0.35) + (performance.now() - at) / 1000, typed); return true; };
    G.likely = take; G.settle = setTimeout(function wait() { if (G.looking && performance.now() - at < 2500) G.settle = setTimeout(wait, 150); else take(); }, typed ? 0 : Math.max(150, 900 - age));
  }
  if (m && age < 1500 && top.some(x => x.s.fetching && x.score >= (rank.get(m.top.song)?.score || 0))) return; // one of them fits at least as well: wait for it
  if (!m) warm(all[0].ranked);
  if (m) G.heardWin = { ...m, typed };
  if (m) win(m.top, (typed ? 0 : micDelay + m.top.lag * 0.35) + age / 1000, typed); else if (typed && !short) $("heard").textContent = G.looking ? "Looking for it…" : "No match. Type a few more words of the line.";
}
G.looking = 0; G.looked = new Set(); G.want = []; G.extra = 0;
function lookNext() {
  clearTimeout(lookNext.timer); const busy = () => G.phase === "sing" || G.phase === "grab"; if (!busy()) return;
  const s = G.want.find(s => !s.ready && !G.looked.has(s)); if (!s || G.looked.size >= G.most) return;
  if (allowance() < 1) { lookNext.timer = setTimeout(lookNext, 100); return; } // by then there may be a better guess
  G.looked.add(s); G.looking++; const { round, team } = G, again = () => { const l = G.last; if (l && G.round === round && G.team === team && busy()) hear(l.texts, l.typed, l.at); };
  const late = setTimeout(again, 1550); ensure(s, true).finally(() => { clearTimeout(late); G.looking--; again(); });
  lookNext.timer = setTimeout(lookNext, 0);
}
// After a word or two, start loading the songs it sounds like, before the match is certain.
function warm(ranked) {
  for (const r of ranked.slice(0, 2)) {
    if (r.strong < 1 || r.score < 1 || pool.has(r.song.yt) || G.warmed >= 4) continue;
    G.warmed++; prepare(r.song, Math.max(0, r.time + offsetOf(r.song) + micDelay + 1));
  }
}
// The song starts as soon as a line is recognised, even if nobody pressed A or L; then we ask who sang.
async function win(m, delay, typed) {
  G.took = performance.now() - G.shown; if (!m && hipster()) return askSong(); logRound(m ? "song" : "other", m?.song);
  const at = performance.now(); clearInterval(timer); mic.stop(); G.phase = "playing"; G.won = m; G.prize = m && hipster() ? Rarity.tier(popOf(m.song), !isStarter(m.song) && Match.isBg(m.song.title + m.song.artist)) : { points: 1 };
  if (G.team) award(G.team); else showWin();
  planNext(); if (m) await playFrom(m, delay, typed, at);
}
async function playFrom(m, delay, typed, at = performance.now()) {
  G.shift = 0; G.typed = typed; G.song = m.song;
  G.base = offsetOf(m.song);
  G.now = () => m.time + G.base + delay + G.shift + (performance.now() - at) / 1000; // where the singer should be
  if (!await joinAt(m.song, () => G.now()) && G.phase === "playing" && G.won === m) $("heard").textContent = "The video would not play, but the point counts.";
}
function award(t) { G.team = t; G.score[t] += G.prize.points; showWin(); }
// Under the song: was it the right one? If not, the players pick theirs from the runners-up or say that it was another.
function showRate() {
  const on = G.phase === "playing" && G.team && G.won && G.heardWin; $("rate").hidden = !on; if (!on) return;
  if (G.rated) return $("rate").replaceChildren("Thanks!");
  $("rate").replaceChildren("Right song?", btn("👍 Yes", () => { G.rated = true; sendRate(true); flushPair(); showRate(); }), btn("👎 No, another", otherSong));
}
function flushPair() { const h = G.heardWin; if (h && !h.typed && !h.sent) { h.sent = true; sendPair(h.top, h.text); } } // not sent when the players said it was the wrong song
function sendRate(right, song) {
  const h = G.heardWin; if (!h || !isStarter(h.top.song)) return; const text = shareHeard && !h.typed ? lettersOnly(h.text) : "";
  send({ type: "rate", word: G.word, song: h.top.song.yt, right, instead: song && isStarter(song) ? song.yt : null, text: text.split(" ").length >= 3 ? text : null });
}
function otherSong() {
  const h = G.heardWin, team = G.team; if (G.phase !== "playing" || !G.won || !h) return;
  G.rated = true; G.score[team] -= G.prize.points; stopAll(); G.won = G.named = null; $("heard").textContent = ""; h.sent = true;
  const seen = new Set([h.top.song.title.toLowerCase()]), close = h.ranked.filter(r => r.song !== h.top.song && r.hits >= 2 && r.score >= h.top.score - 2 && !r.song.blocked && !seen.has(r.song.title.toLowerCase()) && seen.add(r.song.title.toLowerCase())).slice(0, 3);
  const leave = (song, next) => () => { if (G.won || G.team !== team) return; sendRate(false, song); G.heardWin = null; next(); };
  ui("Which song was it?", [
    ...close.map(r => btn(`${r.song.title}, ${r.song.artist}`, leave(r.song, () => { if (!h.typed) sendPair(r, h.text); G.won = r; G.prize = hipster() ? Rarity.tier(popOf(r.song), !isStarter(r.song) && Match.isBg(r.song.title + r.song.artist)) : { points: 1 }; award(team); playFrom(r, 0, true); }), "", "pick")),
    ...(kind === "friend" ? [] : [btn("Another song", leave(null, () => { if (hipster()) return askSong(); G.prize = { points: 1 }; award(team); }), "", "pick")]),
    btn("No song, take the point back", leave(null, () => { mic.start(langFor(G.word)); G.phase = "sing"; miss(); }))]);
}
const goal = () => kind !== "party" ? Infinity : Math.max(1, +$("goal").value || GOALS[mode]);
// Hipster mode, song not in the list: name it and look up how rare it is.
function askSong() {
  clearInterval(timer); mic.stop(); G.phase = "ask"; $("askTitle").value = $("askArtist").value = ""; $("heard").textContent = ""; askChoices("What song was that?", []); $("askTitle").focus();
}
function askChoices(text, buttons) { ui(text, [...buttons, btn("It was wrong", () => { mic.start(langFor(G.word)); G.phase = "sing"; miss(); })]); }
function namedSong(song, prize) { logRound("other"); G.phase = "playing"; G.named = song; G.prize = prize; award(G.team); planNext(); }
$("ask").onsubmit = async e => {
  e.preventDefault(); const title = $("askTitle").value.trim(), artist = $("askArtist").value.trim(), w = G.word, id = G.asked = {}; if (!title) return;
  document.activeElement?.blur(); askChoices("Looking it up…", []); let list = [], failed = false;
  try { list = await Rarity.find(title, artist); } catch { failed = true; }
  if (G.phase !== "ask" || G.word !== w || G.asked !== id) return;
  const typed = { title, artist };
  if (list.length) return askChoices("Which one was it?", list.slice(0, 3).map(x => btn(`${x.title}, ${x.artist}`, () => namedSong(x, Rarity.tier(x.rank, Match.isBg(G.word))), "", "pick")));
  askChoices(failed ? "The lookup did not answer. You decide:" : "Not found. Check the spelling, or you decide:", [btn("Nobody else knows it: 100", () => namedSong(typed, Rarity.tier(1)), "", "pick"), btn("Others know it too: 30", () => namedSong(typed, Rarity.UNKNOWN), "", "pick")]);
};
function showWin() {
  if (kind !== "party") alone.mark();
  const t = G.team, m = G.won, done = t && G.score[t] >= goal(), colors = ["#ffd23f", "#fff5e1", t === "B" ? "#3fc8ff" : "#ff5f3c"];
  const nudges = host && m && !micLocked && !locked[m.song.yt] ? [btn("Song is ahead", () => nudge(-0.25), "←", "nudge"), btn("Song is behind", () => nudge(0.25), "→", "nudge")] : [];
  if (!t) return ui("Who sang it?", [btn(teamName("A"), () => award("A"), "A", "big A"), btn(teamName("B"), () => award("B"), "L", "big B"), ...nudges]);
  ui((done ? `${teamName(t)} win the game!` : hipster() ? `+${G.prize.points}${kind === "party" ? ` for ${teamName(t)}` : ""}` : kind === "party" ? `Point to ${teamName(t)}!` : `Right, in ${(G.took / 1000).toFixed(1)} s!`), [done ? btn("Play again", quit, "", "go") : nextBtn(), ...nudges]);
  if (done) { $("game").dataset.win = t; if (G.played) { me.party++; earn(); } logGame(true); }
  if (!G.cheered) { G.cheered = true; confetti(colors, done ? 220 : 90); }
}
// Move the playing song; for sung lines, also remember it as this setup's mic delay.
function nudge(sec) {
  const e = G.song && pool.get(G.song.yt); if (G.phase !== "playing" || !e || !e.live || !host || micLocked || locked[G.song.yt]) return;
  G.shift += sec; moved(e);
  if (!G.typed) { micDelay = Math.min(4, Math.max(0, micDelay + sec)); store.set("micDelay", micDelay); }
}
function moved(e) {
  e.token = {}; follow(e, G.song, G.now, e.token);
  $("heard").textContent = Math.abs(G.shift) < 0.05 ? "Back where it started" : `${Math.abs(G.shift).toFixed(1)} s ${G.shift > 0 ? "later" : "earlier"} in the song`;
}
// The host drags the video to where the sung line starts; that point minus the line's lyric time is the song's offset.
$("save").onclick = () => {
  const m = G.won, s = m && m.song, e = s && pool.get(s.yt); $("save").blur(); if (G.phase !== "playing" || !e || !e.p) return;
  e.token = {}; // stop any automatic correction from moving the video
  const spot = e.p.getCurrentTime(), key = l => Match.tokens(l.text).join(" "), base = offsetOf(s);
  // A chorus repeats, so use whichever repeat of the line is nearest to the chosen spot.
  const line = s.lines.filter(l => key(l) === key(s.lines[m.line])).sort((x, y) => Math.abs(spot - x.t - base) - Math.abs(spot - y.t - base))[0];
  offsets[s.yt] = spot - line.t; store.set("offsets2", offsets);
  $("heard").textContent = `Saved for ${s.title}: this line starts at ${Math.floor(spot / 60)}:${(spot % 60).toFixed(1).padStart(4, "0")}`;
};
// Confirms the timing: this song never asks again, and a sung line also confirms the mic delay, so the arrows go away.
$("perfect").onclick = () => {
  const s = G.won && G.won.song; $("perfect").blur(); if (G.phase !== "playing" || !s) return;
  if (G.typed && G.shift) { offsets[s.yt] = G.base + G.shift; store.set("offsets2", offsets); }
  locked[s.yt] = true; store.set("locked", locked);
  if (!G.typed) { micLocked = true; store.set("micLocked", true); }
  showWin(); $("heard").textContent = `Timing locked for ${s.title}.`;
};
$("unlock").onclick = () => { locked = {}; micLocked = false; store.set("locked", locked); store.set("micLocked", false); renderSongs(); };
function quit() { if (kind !== "party") alone.leave(); flushPair(); G.heardWin = null; logGame(false); clearInterval(timer); mic.stop(); stopAll(); G.phase = "idle"; G.word = ""; wake?.release?.(); wake = null; $("game").hidden = true; $("setup").hidden = false; renderSongs(); reindex(); }
const GOALS = { classic: 10, hipster: 300 };
function setup() { // show the chosen mode, pack and host switch
  document.querySelector(`[name=mode][value=${mode}]`).checked = true; $("host").checked = host;
  $("modeInfo").textContent = hipster() ? "The rarer your song, the more it scores: 10 points for one everyone knows, up to 100 for one nobody has heard of." : "Every correct song is worth 1 point.";
  if (kind === "solo") $("modeInfo").textContent = "Get more than half the words right to win. " + (hipster() ? "Rarer songs score more." : "Points you earn unlock genres for battles with friends.");
}
for (const r of document.querySelectorAll("[name=mode]")) r.onchange = () => { if (kind === "party") GOALS[mode] = goal(); mode = r.value; store.set("mode", mode); $("goal").value = GOALS[mode]; setup(); };
// One button per genre, and under it its kinds. A genre's button switches all its kinds.
const kindSongs = k => songs.filter(s => isStarter(s) && kindsOf(s).includes(k)).length, openGenres = new Set();
function chooseKinds(change) { change(); store.set("off", [...off]); nameChoice(); drawGenres(); renderSongs(); reindex(); G.next = ""; planNext(); loadAll(); }
function drawGenres() {
  const toggle = (text, state, n, fn) => { const b = document.createElement("button"), c = document.createElement("small"); b.type = "button"; b.className = "tog"; b.setAttribute("aria-pressed", state); b.textContent = text; c.textContent = n; b.append(c); if (/[а-я]/i.test(text)) b.lang = "bg"; b.onclick = fn; return b; };
  const had = document.activeElement?.closest?.("#genres") && [...$("genres").querySelectorAll("button")].indexOf(document.activeElement);
  $("genres").replaceChildren(...GENRES.map(([id, name, kinds]) => {
    const ks = Object.keys(kinds).filter(kindSongs), on = ks.filter(k => !off.has(k)), row = document.createElement("div"); row.className = "genre"; if (!ks.length) { row.hidden = true; return row; }
    const total = songs.filter(s => isStarter(s) && kindsOf(s).some(k => k in kinds)).length;
    row.append(toggle(name, !on.length ? "false" : on.length === ks.length ? "true" : "mixed", on.length && on.length < ks.length ? `${on.length} of ${ks.length} kinds` : `${total} songs`, () => chooseKinds(() => { for (const k in kinds) on.length === ks.length ? off.add(k) : off.delete(k); })));
    if (ks.length > 1) {
      const more = document.createElement("button"), box = document.createElement("div"), show = openGenres.has(id); more.type = "button"; more.className = "more"; more.textContent = show ? "Hide" : "Choose"; more.setAttribute("aria-expanded", show); more.setAttribute("aria-label", `${show ? "Hide" : "Choose"} kinds of ${name}`);
      more.onclick = () => { show ? openGenres.delete(id) : openGenres.add(id); drawGenres(); };
      box.className = "kinds"; box.hidden = !show; box.append(...ks.map(k => toggle(kinds[k], String(!off.has(k)), kindSongs(k), () => chooseKinds(() => { off.has(k) ? off.delete(k) : off.add(k); })))); row.append(more, box);
    }
    return row;
  }));
  if (had >= 0 && had !== false && had !== undefined) $("genres").querySelectorAll("button")[had]?.focus({ preventScroll: true });
  const n = usable().length; $("fewSongs").textContent = !n ? "Switch on at least one genre." : n < 40 ? `Only ${n} song${n === 1 ? "" : "s"}: good for fans, but words may be hard.` : "";
}
$("allGenres").onclick = () => chooseKinds(() => off.clear());
$("noGenres").onclick = () => chooseKinds(() => { for (const k of KINDS) off.add(k); for (const g of GENRES) if (g[0] !== "folk") openGenres.add(g[0]); });
$("host").onchange = () => { host = $("host").checked; store.set("host", host); renderSongs(); };
$("stats").checked = stats; $("stats").onchange = () => { stats = $("stats").checked; store.set("stats", stats); $("shareHeard").disabled = !stats; };
$("shareHeard").checked = shareHeard; $("shareHeard").disabled = !stats; $("shareHeard").onchange = () => { shareHeard = $("shareHeard").checked; store.set("shareWords", shareHeard); }; $("statsInfo").hidden = !STATS_URL;
// Install button: Chrome and Edge offer it themselves; iPhones only through the Share menu. Hidden where neither works or when already installed.
const iphone = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
let installer = null; const installed = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
$("install").textContent = touch ? "Add to home screen" : "Add to desktop"; $("install").hidden = !iphone || installed();
addEventListener("beforeinstallprompt", e => { e.preventDefault(); installer = e; $("install").hidden = false; });
addEventListener("appinstalled", () => { installer = null; $("install").hidden = true; $("installInfo").hidden = false; $("installInfo").textContent = "Added. Open Grab the Mic from its icon."; });
$("install").onclick = async () => {
  if (!installer) { $("installInfo").hidden = false; $("installInfo").textContent = "Tap the Share button in Safari, then “Add to Home Screen”."; return; }
  const p = installer; installer = null; $("install").hidden = true; p.prompt(); // the browser allows one question per page visit
  if ((await p.userChoice).outcome !== "accepted") { $("installInfo").hidden = false; $("installInfo").textContent = "Not added. You can still do it from the browser's menu."; }
};
$("check").onclick = () => micCheck();
$("start").onclick = () => kind === "friend" ? go() : begin();
function begin() { if (SR && isSecureContext && !mic.blocked && !micLocked && !store.get("micChecked", false)) micCheck(startGame); else startGame(); }
function startGame() {
  endCheck(); if (hipster()) for (const s of songs) if (!isStarter(s) && !s.pop) rate(s);
  G.round = G.played = 0; G.score = { A: 0, B: 0 }; if (kind !== "party") alone.begin(); $("setup").hidden = true; $("game").hidden = false; scrollTo(0, 0); stayAwake(); for (const id of [...pool.keys()]) drop(id); if (kind !== "party" && G.round >= G.total) alone.finish(); else newRound();
}
$("typed").onsubmit = e => { e.preventDefault(); const v = $("line").value; $("line").value = ""; hear([v], true); };
addEventListener("keydown", e => {
  if ($("game").hidden || e.target.tagName === "INPUT" || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.toLowerCase(), p = G.phase;
  if (p === "playing" && G.team && !G.won && G.rated && !G.named && G.heardWin) return; // choosing which song it was
  if (p === "playing" && (k === "arrowleft" || k === "arrowright")) { e.preventDefault(); return nudge(k === "arrowleft" ? -0.25 : 0.25); }
  if (k === " " && p === "ready") { e.preventDefault(); reveal(); }
  else if ((p === "grab" || (p === "sing" && kind !== "party")) && k === "h") hint();
  else if (p === "grab" && (k === "a" || k === "l")) grab(k === "a" ? "A" : "B");
  else if (p === "playing" && !G.team && (k === "a" || k === "l")) award(k === "a" ? "A" : "B");
  else if (p === "sing" && k === "x") miss(); else if (p === "sing" && k === "p" && kind !== "friend") { e.preventDefault(); win(null); }
  else if (k === "n" && (p === "grab" || p === "over" || (p === "playing" && G.team && Math.max(G.score.A, G.score.B) < goal()))) goOn();
});
// The starter songs minus the ones this player removed, plus their own.
{
  const old = store.get("songs", null); // earlier versions saved the whole list
  if (old) { const kept = new Set(old.map(s => s.yt)); for (const id of store.get("knownStarters", [])) if (!kept.has(id)) removed.add(id); store.set("added", old.filter(s => !STARTER_IDS.has(s.yt))); store.set("removed", [...removed]); }
  if (!old || store.get("removed", null)) { localStorage.removeItem("songs"); localStorage.removeItem("knownStarters"); }
  songs = [...store.get("added", []).filter(s => !STARTER_IDS.has(s.yt)), ...STARTER_SONGS.filter(s => !removed.has(s.yt))].map(s => new Song(s));
}
$("goal").value = GOALS[mode]; setup(); readWordList(); drawGenres(); renderSongs(); reindex(); planNext(); loadAll();
