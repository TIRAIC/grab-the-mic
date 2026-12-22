const $ = id => document.getElementById(id), sleep = ms => new Promise(r => setTimeout(r, ms));
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const touch = matchMedia("(hover: none) and (pointer: coarse)").matches, android = /Android/i.test(navigator.userAgent);
const PRELOAD = touch ? 3 : 6; // phones struggle with many videos at once
let micDelay = store.get("micDelay", 1); // lag between singing a word and receiving its text; the arrow keys adjust it
let lead = store.get("lead", 0.35); // learned: how long YouTube takes to start after a seek
let songs = [], index = new Map();

/* ---------- songs and lyrics ---------- */
const offsets = store.get("offsets2", {}), durations = { ...STARTER_DURATIONS, ...store.get("durations", {}) };
// Songs whose timing was confirmed, and whether the mic delay was: these hide the timing buttons.
let locked = store.get("locked", {}), micLocked = store.get("micLocked", false);
const saveSongs = () => store.set("songs", songs.map(({ artist, title, yt, pop }) => ({ artist, title, yt, pop })));
let host = store.get("host", false), pack = store.get("pack", "all"), mode = store.get("mode", "classic");
const hipster = () => mode === "hipster", isStarter = s => s.yt in POPULARITY;
const packOf = s => FOLK_ARTISTS.has(s.artist) ? "folk" : BG_ARTISTS.has(s.artist) ? "bg" : ROCK.has(s.artist) ? "rock" : "hits";
const inPack = s => pack === "all" || !isStarter(s) || pack === packOf(s); // songs people add are in every pack
const popOf = s => isStarter(s) ? POPULARITY[s.yt] * 1000 : s.pop;
async function rate(s) { try { const r = await Rarity.find(s.title, s.artist); if (r.length) { s.pop = r[0].rank; saveSongs(); } } catch {} }
async function loadLyrics(s) {
  s.status = "Loading lyrics"; s.words = null;
  try {
    const key = "lyrics3:" + s.yt; let rec = store.get(key);
    if (!rec) {
      const known = (TIMING[s.yt] || [])[0]; let r;
      for (let n = 0; n < 5; n++) { // the free lyrics service limits request rate
        r = await fetch("https://lrclib.net/api/" + (known ? "get/" + known : "search?" + new URLSearchParams({ track_name: s.title, artist_name: s.artist })));
        if (r.status !== 429) break;
        await sleep(1000 * Math.min(30, +r.headers.get("retry-after") || 2 ** (n + 1)));
      }
      if (!r.ok) throw Error("lyrics service returned " + r.status);
      const list = [].concat(await r.json()).filter(x => x.syncedLyrics);
      if (!list.length) throw Error("no synced lyrics found");
rec = known ? { lrc: list[0].syncedLyrics, dur: list[0].duration } : Match.pickRecord(list, durations[s.yt]); if (!rec) throw Error("no usable synced lyrics");
      store.set(key, rec);
    }
    s.lines = Match.parseLrc(rec.lrc); s.lrcDur = rec.dur; s.words = Match.timedWords(s.lines);
    // Some lyrics are for a longer version: ignore lines the video does not have.
    const len = STARTER_DURATIONS[s.yt], [, off = 0, part = [0, 1e9]] = TIMING[s.yt] || [];
    if (len) s.words = s.words.filter(x => { const t = s.lines[x.line].t; return t + off >= 0 && t + off < len - 4 && t >= part[0] && t < part[1]; });
    s.status = "Ready";
  } catch (e) { s.status = "Unavailable: " + e.message; }
}
// Loads the chosen pack: saved lyrics first, then the rest in random order so an early start has a mix.
// With a large library, each visit downloads only some new lyrics; they are saved, so the choice grows every time.
const NEW_LYRICS = 200;
let loading = false;
async function loadAll() {
  if (loading) return; loading = true; const fetched = {};
  for (let n = 1; ; n++) {
    const todo = songs.filter(s => inPack(s) && !s.words && !s.tried); if (!todo.length) break;
    const saved = todo.find(s => localStorage.getItem("lyrics3:" + s.yt)), s = saved || todo[Math.random() * todo.length | 0];
    if (!saved && (fetched[pack] = (fetched[pack] || 0) + 1) > NEW_LYRICS) break; s.tried = true;
    await loadLyrics(s); if (n % 10 === 0) { renderSongs(); reindex(); }
  }
  loading = false; renderSongs(); reindex();
}
const usable = () => songs.filter(s => s.words && !s.blocked && inPack(s));
function reindex() {
  index = Match.wordIndex(usable());
  $("start").disabled = !index.size; $("start").textContent = index.size ? `Start with ${usable().length} songs` : loading ? "Loading lyrics…" : "No songs ready"; $("check").disabled = !index.size;
}
function renderSongs() {
  $("unlock").hidden = !host || (!micLocked && !Object.keys(locked).length);
  $("songs").replaceChildren(...songs.filter(inPack).map(s => {
    const d = document.createElement("div"); d.className = "song";
    const n = document.createElement("span"); n.textContent = `${s.artist}: ${s.title} `;
    const st = document.createElement("small"); st.textContent = s.blocked || (s.words ? (locked[s.yt] ? "Perfect timing" : s.yt in offsets ? "Synced by you" : s.yt in TIMING ? "Timed" : "Press Sync before playing") : s.status || "Waiting"); if (s.blocked || /^Unav/.test(s.status)) st.className = "bad";
    n.append(st); const b = btn("Sync", () => syncSong(s)); b.disabled = !s.words || !!s.blocked;
    if (isStarter(s) && !host) b.hidden = true;
    d.append(n, b, btn("Remove", () => { songs = songs.filter(x => x !== s); saveSongs(); renderSongs(); reindex(); })); return d;
  }));
}
function btn(text, fn, key, cls) { const b = document.createElement("button"); b.type = "button"; b.textContent = text; b.className = cls || ""; if (key) { const k = document.createElement("kbd"); k.textContent = key; b.append(k); } b.onclick = () => { b.blur(); fn(); }; return b; }
const ytId = u => (u.match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([\w-]{11})/) || u.match(/^([\w-]{11})$/) || [])[1];
$("add").onsubmit = async e => {
  e.preventDefault(); const yt = ytId($("fUrl").value.trim());
  if (!yt || songs.some(s => s.yt === yt)) { $("fUrl").setCustomValidity(yt ? "That video is already in the list" : "Paste a YouTube video link"); $("fUrl").reportValidity(); return; }
  const s = { artist: $("fArtist").value.trim(), title: $("fTitle").value.trim(), yt, status: "Checking video", tried: true };
  songs.unshift(s); saveSongs(); renderSongs(); e.target.reset(); rate(s);
  await prepare(s, 0).ready; await loadLyrics(s); renderSongs(); reindex();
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
function stopAll() { for (const e of pool.values()) { e.live = false; e.box.className = ""; try { e.p.pauseVideo(); } catch {} } $("stage").classList.remove("show"); $("slot").hidden = true; }
// The stage never moves in the DOM (that would reload every video); it is laid over #slot instead.
function placeStage() {
  const st = $("stage"), inGame = !$("game").hidden; $("slot").hidden = !inGame; st.style.cssText = "";
  if (!inGame) { const h = $("sync").offsetHeight; Object.assign(st.style, { bottom: h + 14 + "px", width: `min(640px, 90vw, ${Math.max(200, (innerHeight - h - 28) * 16 / 9)}px)` }); }
  if (inGame) { const r = $("slot").getBoundingClientRect(); Object.assign(st.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px" }); }
}
for (const ev of ["resize", "scroll"]) addEventListener(ev, () => $("stage").classList.contains("show") && placeStage());
async function joinAt(s, targetNow) { // targetNow() = video second that matches the singer right now
  let e = pool.get(s.yt); if (e) { pool.delete(s.yt); pool.set(s.yt, e); } else e = prepare(s, targetNow());
  e.live = true; await e.ready;
  if (!e.live || !e.p || s.blocked) return false;
  e.box.className = "active"; $("stage").classList.add("show"); placeStage();
  e.token = {}; follow(e, s, targetNow, e.token); return true;
}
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
    if (took >= 1.5) { if (touch && !quiet && ![1, 3].includes(e.p.getPlayerState())) { quiet = true; say("Tap the video to turn the sound on"); } continue; }
    await sleep(200); if (!on()) return;
    const err = targetNow() - e.p.getCurrentTime(); window.lastJoin = { song: s.title, attempt, took, err };
    if (took < 1.2) { lead = Math.min(1, Math.max(0.05, lead + err * 0.5)); store.set("lead", lead); }
    if (Math.abs(err) < 0.35) return;
  }
}

/* ---------- sync tool ---------- */
async function syncSong(s) {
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
const mic = { want: false, rec: null, lang: "en-US", from: 0, count: 0,
  aborts: 0,
  start(lang = "en-US") { // the browser listens in one language at a time, so a new language needs a restart
    if (!SR || (this.want && lang === this.lang)) return; if (this.want) this.stop(); this.lang = lang; this.want = true; this.aborts = 0; micChannel.postMessage("claim"); this.spawn(); },
  spawn() {
    const r = this.rec = new SR(); r.continuous = r.interimResults = true; r.lang = this.lang; r.maxAlternatives = 3; this.from = this.count = 0;
    r.onresult = e => { if (r !== this.rec) return; this.aborts = 0; this.count = e.results.length; const parts = [...e.results].slice(this.from); if (!parts.length) return;
      const texts = [0, 1, 2].map(i => joinHeard(parts.map(p => (p[i] || p[0]).transcript))); hear([...new Set(texts)]); };
    r.onerror = e => { if (e.error === "not-allowed" || e.error === "service-not-allowed") { this.want = false; this.blocked = true; say("The microphone is blocked. Allow it in the browser, or type the line."); } else if (e.error === "aborted" && r === this.rec) { if (++this.aborts >= 3) say("The microphone keeps being cut off. Close other tabs or apps that are listening."); } else if (e.error === "language-not-supported") { this.want = false; say("This device cannot listen in Bulgarian. Sing it, then tap Correct or Wrong."); } else if (e.error === "network") say("Speech recognition needs an internet connection."); };
    r.onend = () => { if (this.want && r === this.rec) setTimeout(() => this.want && this.spawn(), 150); };
    try { r.start(); } catch {}
  },
  mark() { this.from = this.count; },   // ignore finished phrases from before the grab
  stop() { this.want = false; if (this.rec) { const r = this.rec; this.rec = null; r.abort(); } } };
if (!SR) { $("support").hidden = false; $("support").textContent = "This browser cannot recognise singing. Use Chrome on Android or a computer, or Safari on iPhone. Typing lines still works here."; }
else if (!isSecureContext) { $("support").hidden = false; $("support").textContent = "The microphone only works on a secure (https) address. Typing lines still works here."; }

/* ---------- mic check ---------- */
// Sing one known line: proves the mic, the sound and the timing on this device before a game.
let checking = null;
function endCheck() { if (!checking) return; clearTimeout(checking.hint); checking = null; mic.stop(); stopAll(); $("sync").hidden = true; }
function micCheck(then) {
  endCheck(); stopAll();
  const strong = l => Match.tokens(l.text).filter(w => w.length > 3 && !Match.STOP.has(w));
  const line = s => s.lines.filter((l, i) => s.words.some(x => x.line === i) && l.text.length < 60 && Match.tokens(l.text).length >= 5 && strong(l).length >= 2)
    .sort((a, b) => { const t = Match.tokens(s.title), n = l => t.filter(w => Match.tokens(l.text).includes(w)).length; return n(b) - n(a); })[0];
  const picks = usable().filter(s => s.yt in TIMING && line(s)).sort((a, b) => popOf(b) - popOf(a)).slice(0, 12), s = picks[Math.random() * picks.length | 0];
  const bar = $("sync"), note = document.createElement("p"), head = document.createElement("b"), c = checking = { note }; note.setAttribute("aria-live", "polite");
  const show = (title, text, buttons) => { head.textContent = title; note.textContent = text; const d = document.createElement("div"); d.className = "ctl"; d.append(...buttons); bar.replaceChildren(head, note, d); if ($("stage").classList.contains("show")) placeStage(); };
  const leave = () => { endCheck(); store.set("micChecked", true); then?.(); }, skip = btn(then ? "Skip" : "Close", leave);
  bar.hidden = false;
  if (!s) return show("No song is ready for a mic check yet", "", [skip]);
  const l = line(s), word = strong(l)[0], start = Math.max(0, l.t + offsetOf(s));
  show("Quick mic check", "Turn your volume up. You will sing one line, and the song should join in.", [btn("Start mic check", listen, "", "go"), skip]);
  function listen() {
    mic.stop(); stopAll(); prepare(s, start); mic.start(langFor(l.text));
    show(`Sing: “${l.text}”`, `${s.title}, ${s.artist}`, [skip]);
    c.hear = (texts, typed) => {
      note.textContent = "Heard: " + texts[0].split(" ").slice(-12).join(" "); clearTimeout(c.hint);
      const m = texts.map(t => Match.findMatch([s], t, word)).filter(x => x.ok).sort((a, b) => b.top.score - a.top.score)[0]; if (m) join(m.top, typed ? 0 : micDelay + m.top.lag * 0.35);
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

/* ---------- the game ---------- */
const G = { phase: "idle", score: { A: 0, B: 0 }, word: "", next: "", team: null, tried: [], used: new Set() };
const other = t => t === "A" ? "B" : "A", teamName = t => $("name" + t).value.trim() || "Team " + t;
function pickWord() {
  let all = [...index].filter(([w, l]) => l.length >= 2 && !G.used.has(w));
  if (!all.length) all = [...index].filter(([w]) => !G.used.has(w));
  if (!all.length) { G.used.clear(); all = [...index]; }
  return all[Math.random() * all.length | 0][0];
}
// Songs containing the word, likeliest first: the word in the title, then how often it is sung. Kept for the round.
let candCache = { key: "" };
function candidates(w) {
  const list = usable(), key = w + "|" + list.length; if (candCache.key === key) return candCache.list;
  const t = Match.norm(w), rank = s => (Match.tokens(s.title).some(x => Match.norm(x) === t) ? 1000 : 0) + s.words.filter(x => Match.norm(x.w) === t).length;
  const scored = list.filter(s => Match.hasWord(s, w)).map(s => [rank(s), s]).sort((x, y) => y[0] - x[0]);
  candCache = { key, list: scored.map(x => x[1]) }; return candCache.list;
}
const firstTime = (s, w) => { const x = s.words.find(x => Match.norm(x.w) === Match.norm(w)); return Math.max(0, s.lines[x.line].t + offsetOf(s)); };
const examples = w => [...candidates(w)].sort((a, b) => (popOf(b) || 0) - (popOf(a) || 0)); // best known first
function preload(w) {
  const next = candidates(w).slice(0, PRELOAD), best = examples(w)[0];
  if (best && !next.includes(best)) next[next.length - 1] = best; // ready to play if nobody gets the word
  // Players left over from earlier rounds make YouTube stall, so keep only the ones this word needs.
  for (const id of [...pool.keys()]) if (!next.some(s => s.yt === id)) drop(id);
  return next.map(s => prepare(s, firstTime(s, w)));
}
// Wait for the videos, but let one slow video hold up a round for only a few seconds.
async function enoughReady(list) {
  const t0 = performance.now();
  while (list.some(e => !e.settled)) {
    if (performance.now() - t0 > 4000 && list.filter(e => e.ok).length >= Math.min(touch ? 2 : 3, list.length)) return;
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
  const g = $("game"), p = G.phase, m = p === "playing" && G.won; g.dataset.phase = p === "over" && G.named ? "playing" : p; // the example uses the same layout as a win
  if (G.team) g.dataset.team = G.team; else delete g.dataset.team; delete g.dataset.win;
  $("msg").textContent = msg; $("ctl").replaceChildren(...buttons);
  const sung = (p === "playing" || p === "over") && PHASE_SONG(); $("song").hidden = !sung; if (sung) { const b = document.createElement("b"); b.textContent = sung.title; $("song").replaceChildren(b, sung.artist); }
  $("prize").hidden = !(p === "playing" && hipster() && G.prize); if (!$("prize").hidden) { $("prize").textContent = G.prize.name; $("prize").dataset.points = G.prize.points; }
  $("ask").hidden = p !== "ask";
  $("typed").hidden = p !== "sing" || (touch && SR && isSecureContext && !mic.blocked); // no time to type on a phone unless the mic is out
  $("tune").hidden = !(host && m && !locked[m.song.yt]);
  if (!$("tune").hidden) $("tuneText").textContent = `Not in time? Drag the video to where “${m.song.lines[m.line].text}” starts.`;
  for (const t of ["A", "B"]) { const d = $("t" + t); d.querySelector(".n").textContent = teamName(t); d.querySelector(".score").textContent = G.score[t]; $("zone" + t).firstChild.textContent = teamName(t); }
  fitWord(); if ($("stage").classList.contains("show")) placeStage();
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
  clearInterval(timer); stopAll(); G.phase = "loading"; G.won = G.named = G.prize = null; G.cheered = false; G.team = null; G.tried = []; G.word = G.next || pickWord(); G.next = ""; G.used.add(G.word);
  $("word").textContent = ""; $("heard").textContent = ""; ui("Finding the next word…", []); if (!touch) mic.start(langFor(G.word)); const w = G.word;
  await enoughReady(preload(w)); if (G.word !== w || G.phase !== "loading") return;
  if (!candidates(w).length) return newRound(); // every video for it turned out to be blocked
  G.phase = "ready"; ui(touch ? "Put the phone between you. Hands off!" : "One player from each team. Hands off the mic!", [btn("Show the word", reveal, "Space", "go"), btn("Quit", quit)]);
}
function reveal() { G.phase = "grab"; G.warmed = 0; mic.start(langFor(G.word)); mic.mark(); $("word").textContent = G.word; ui("", [btn("Skip word", newRound, "N")]); }
function grab(t) {
  G.phase = "sing"; G.team = t; G.tried.push(t); mic.mark(); $("heard").textContent = "";
  ui(teamName(t) + ", sing it!", [btn(touch ? "Correct" : "Correct, song not in the list", () => win(null), "P"), btn("Wrong", miss, "X")]);
  clock(Math.max(4, +$("secs").value || 10), miss);
}
function miss() { if (G.phase !== "sing") return; const o = other(G.team); if (!G.tried.includes(o)) return grab(o);
  clearInterval(timer); mic.stop(); G.phase = "over"; G.team = null; overUi("Nobody got it."); playExample(); }
const overUi = t => ui(t, [btn("Next word", newRound, "N", "go")]);
// Nobody got it: play the best-known song with the word, from the line that has it.
async function playExample() {
  const w = G.word, on = () => G.phase === "over" && G.word === w;
  for (const s of examples(w).slice(0, 4)) {
    if (s.blocked) continue; const from = Math.max(0, firstTime(s, w) - 0.5), e = prepare(s, from);
    const ok = await e.ready; if (!on()) return; if (!ok || s.blocked) continue;
    G.named = s; overUi("Nobody got it. You could have sung:"); $("heard").textContent = "";
    const t0 = performance.now(); if (await joinAt(s, () => from + (performance.now() - t0) / 1000) || !on()) return;
    G.named = null; overUi("Nobody got it.");
  }
}
function hear(texts, typed) {
  if (checking) return checking.hear?.(texts, typed);
  if (G.phase !== "sing" && G.phase !== "grab") return; if (!typed) $("heard").textContent = "Heard: " + texts[0].split(" ").slice(-12).join(" ");
  const list = candidates(G.word), all = texts.map(t => Match.findMatch(list, t, G.word));
  const m = all.filter(x => x.ok).sort((a, b) => b.top.score - a.top.score)[0];
  if (!m) warm(all[0].ranked);
  if (m) win(m.top, typed ? 0 : micDelay + m.top.lag * 0.35, typed); else if (typed) $("heard").textContent = "No match. Type a few more words of the line.";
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
  if (!m && hipster()) return askSong();
  const at = performance.now(); clearInterval(timer); mic.stop(); G.phase = "playing"; G.won = m; G.prize = m && hipster() ? Rarity.tier(popOf(m.song), !isStarter(m.song) && Match.isBg(m.song.title + m.song.artist)) : { points: 1 };
  if (G.team) award(G.team); else showWin();
  if (!m) return;
  G.shift = 0; G.typed = typed; G.song = m.song;
  G.base = offsetOf(m.song);
  G.now = () => m.time + G.base + delay + G.shift + (performance.now() - at) / 1000; // where the singer should be
  if (!await joinAt(m.song, () => G.now()) && G.phase === "playing") $("heard").textContent = "The video would not play, but the point counts.";
}
function award(t) { G.team = t; G.score[t] += G.prize.points; showWin(); }
const goal = () => Math.max(1, +$("goal").value || GOALS[mode]);
// Hipster mode, song not in the list: name it and look up how rare it is.
function askSong() {
  clearInterval(timer); mic.stop(); G.phase = "ask"; $("askTitle").value = $("askArtist").value = ""; $("heard").textContent = ""; askChoices("What song was that?", []); $("askTitle").focus();
}
function askChoices(text, buttons) { ui(text, [...buttons, btn("It was wrong", () => { mic.start(langFor(G.word)); G.phase = "sing"; miss(); })]); }
function namedSong(song, prize) { G.phase = "playing"; G.named = song; G.prize = prize; award(G.team); }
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
  const t = G.team, m = G.won, done = t && G.score[t] >= goal(), colors = ["#ffd23f", "#fff5e1", t === "B" ? "#3fc8ff" : "#ff5f3c"];
  const nudges = host && m && !micLocked && !locked[m.song.yt] ? [btn("Song is ahead", () => nudge(-0.25), "←", "nudge"), btn("Song is behind", () => nudge(0.25), "→", "nudge")] : [];
  if (!t) return ui("Who sang it?", [btn(teamName("A"), () => award("A"), "A", "big A"), btn(teamName("B"), () => award("B"), "L", "big B"), ...nudges]);
  ui((done ? `${teamName(t)} win the game!` : hipster() ? `+${G.prize.points} for ${teamName(t)}` : `Point to ${teamName(t)}!`), [done ? btn("Play again", quit, "", "go") : btn("Next word", newRound, "N", "go"), ...nudges]);
  if (done) $("game").dataset.win = t;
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
function quit() { clearInterval(timer); mic.stop(); stopAll(); G.phase = "idle"; G.word = ""; wake?.release?.(); wake = null; $("game").hidden = true; $("setup").hidden = false; renderSongs(); }
const GOALS = { classic: 10, hipster: 300 };
function setup() { // show the chosen mode, pack and host switch
  document.querySelector(`[name=mode][value=${mode}]`).checked = true; document.querySelector(`[name=pack][value=${pack}]`).checked = true; $("host").checked = host;
  $("modeInfo").textContent = hipster() ? "The rarer your song, the more it scores: 10 points for one everyone knows, up to 100 for one nobody has heard of." : "Every correct song is worth 1 point.";
}
for (const r of document.querySelectorAll("[name=mode]")) r.onchange = () => { GOALS[mode] = goal(); mode = r.value; store.set("mode", mode); $("goal").value = GOALS[mode]; setup(); };
for (const r of document.querySelectorAll("[name=pack]")) r.onchange = () => { pack = r.value; store.set("pack", pack); candCache = { key: "" }; loadAll(); renderSongs(); reindex(); };
$("host").onchange = () => { host = $("host").checked; store.set("host", host); renderSongs(); };
$("check").onclick = () => micCheck();
$("start").onclick = () => { if (SR && isSecureContext && !mic.blocked && !micLocked && !store.get("micChecked", false)) micCheck(startGame); else startGame(); };
function startGame() {
  endCheck(); if (hipster()) for (const s of songs) if (!isStarter(s) && !s.pop) rate(s);
  G.score = { A: 0, B: 0 }; $("setup").hidden = true; $("game").hidden = false; scrollTo(0, 0); stayAwake(); for (const id of [...pool.keys()]) drop(id); newRound();
}
$("typed").onsubmit = e => { e.preventDefault(); const v = $("line").value; $("line").value = ""; hear([v], true); };
addEventListener("keydown", e => {
  if ($("game").hidden || e.target.tagName === "INPUT" || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.toLowerCase(), p = G.phase;
  if (p === "playing" && (k === "arrowleft" || k === "arrowright")) { e.preventDefault(); return nudge(k === "arrowleft" ? -0.25 : 0.25); }
  if (k === " " && p === "ready") { e.preventDefault(); reveal(); }
  else if (p === "grab" && (k === "a" || k === "l")) grab(k === "a" ? "A" : "B");
  else if (p === "playing" && !G.team && (k === "a" || k === "l")) award(k === "a" ? "A" : "B");
  else if (p === "sing" && k === "x") miss(); else if (p === "sing" && k === "p") { e.preventDefault(); win(null); }
  else if (k === "n" && (p === "grab" || p === "over" || (p === "playing" && G.team && Math.max(G.score.A, G.score.B) < goal()))) newRound();
});
// Keep the player's own list, but add starter songs that are new since their last visit.
const knownStarters = new Set(store.get("knownStarters", STARTER_SONGS.slice(0, 22).map(s => s.yt)));
songs = store.get("songs", STARTER_SONGS).map(s => ({ ...s }));
for (const s of STARTER_SONGS) if (!knownStarters.has(s.yt) && !songs.some(x => x.yt === s.yt)) songs.push({ ...s });
store.set("knownStarters", STARTER_SONGS.map(s => s.yt)); if (store.get("songs", null)) saveSongs();
$("goal").value = GOALS[mode]; setup(); renderSongs(); loadAll();
