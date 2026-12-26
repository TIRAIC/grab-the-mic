// Playing alone (Solo) or in turns with a friend by link, and what the player has earned: points, stats, badges, genres for battles.
// Everything here stays in this browser. A battle travels inside its link, after the #, which browsers do not send to any server.
const genreOf = s => GENRES.filter(([, , k]) => kindsOf(s).some(x => x in k)).map(g => g[0]), genreName = id => id === "all" ? "All songs" : GENRES.find(g => g[0] === id)[1];
const el = (tag, cls, ...inside) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...inside); return e; };
const isRight = r => r >= 0, rights = list => list.filter(isRight).length;

/* ---------- the player ---------- */
const UNLOCK = 500, NEW_ME = () => ({ earned: 0, spent: 0, unlocked: [], words: 0, right: 0, streak: 0, best: 0, fast: null, songs: [], genres: {}, rare: 0, solo: { games: 0, wins: 0, best: {} }, perfect: 0, noHints: 0, battle: { rounds: 0, won: 0, matches: 0 }, party: 0, day: "", days: 0, bestDays: 0, badges: [] });
let me = { ...NEW_ME(), ...store.get("me", {}) }, fresh = []; // badges earned since the last result screen
const saveMe = () => store.set("me", me), points = () => me.earned - me.spent;
// icon, name, what to do, target, how far the player is
const BADGES = [
  ["🎤", "First song", "Get one word right", 1, () => me.right],
  ["🎶", "Regular", "Get 50 words right", 50, () => me.right],
  ["🌟", "Headliner", "Get 500 words right", 500, () => me.right],
  ["📻", "Jukebox", "Sing 100 different songs", 100, () => me.songs.length],
  ["📚", "Living library", "Sing 500 different songs", 500, () => me.songs.length],
  ["🔥", "On a roll", "5 right in a row", 5, () => me.best],
  ["🚀", "Unstoppable", "15 right in a row", 15, () => me.best],
  ["⚡", "Quick draw", "Right in under 5 seconds", 1, () => me.fast && me.fast.t < 5 ? 1 : 0],
  ["💯", "Full house", "Every word right in a Solo game", 1, () => me.perfect],
  ["🧠", "No help needed", "Win a Solo game without hints", 1, () => me.noHints],
  ["🥉", "Soloist", "Win 5 Solo games", 5, () => me.solo.wins],
  ["🥇", "Solo star", "Win 25 Solo games", 25, () => me.solo.wins],
  ["💎", "Crate digger", "Sing a 100-point song in Hipster mode", 1, () => me.rare],
  ["🌍", "All-rounder", "Sing a song from every genre", GENRES.length, () => Object.keys(me.genres).length],
  ["💿", "Hitmaker", "Sing 50 hits", 50, () => me.genres.hits || 0],
  ["🎸", "Rock star", "Sing 25 rock songs", 25, () => me.genres.rock || 0],
  ["🤘", "Metalhead", "Sing 25 metal songs", 25, () => me.genres.metal || 0],
  ["🌹", "Homegrown", "Sing 25 Bulgarian songs", 25, () => me.genres.bg || 0],
  ["💃", "Folk star", "Sing 25 pop-folk songs", 25, () => me.genres.folk || 0],
  ["📅", "Three-day tune", "Play 3 days in a row", 3, () => me.bestDays],
  ["🗓️", "Whole week", "Play 7 days in a row", 7, () => me.bestDays],
  ["⚔️", "Challenger", "Finish a battle round with a friend", 1, () => me.battle.rounds],
  ["🏆", "Champion", "Win a whole battle", 1, () => me.battle.matches],
  ["🔑", "Master key", "Unlock every genre for battles", GENRES.length, () => me.unlocked.length],
  ["🎉", "Party host", "Finish 5 games in the same room", 5, () => me.party]
];
function earn() { for (const b of BADGES) if (!me.badges.includes(b[1]) && b[4]() >= b[3]) { me.badges.push(b[1]); fresh.push(b); } saveMe(); drawMeButton(); }
function drawMeButton() { $("meOpen").textContent = `${points()} points · ${me.badges.length} of ${BADGES.length} badges`; }
function playedToday() {
  const day = d => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`, now = new Date(), today = day(now); if (me.day === today) return;
  me.days = me.day === day(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)) ? me.days + 1 : 1; me.day = today; me.bestDays = Math.max(me.bestDays, me.days);
}
function badgeCard([icon, name, how, target, have]) {
  const got = me.badges.includes(name), i = el("span", "icon", icon); i.setAttribute("aria-hidden", "true");
  const c = el("li", got ? "badge got" : "badge", i, el("b", "", name), el("small", "", how));
  if (got) c.append(el("em", "", "Earned")); else if (target > 1) { const p = el("progress"); p.max = target; p.value = have(); p.setAttribute("aria-label", name); c.append(p, el("em", "", `${Math.min(target, have())} of ${target}`)); }
  return c;
}
function drawMe() {
  const tile = (n, text) => el("div", "tile", el("b", "", n), el("small", "", text)), top = Math.max(1, ...Object.values(me.genres));
  const bars = GENRES.map(([id, name]) => { const n = me.genres[id] || 0, bar = el("i"); bar.style.width = 100 * n / top + "%"; return el("div", "bar", el("span", "", name), el("div", "track", bar), el("b", "", n)); });
  $("meBody").replaceChildren(
    el("div", "tiles", tile(points(), "points to spend"), tile(`${me.solo.wins} of ${me.solo.games}`, "Solo games won"), tile(me.words ? Math.round(100 * me.right / me.words) + "%" : "–", `of ${me.words} words right`),
      tile(me.best, "best streak"), tile(me.fast ? me.fast.t.toFixed(1) + " s" : "–", me.fast?.song ? `fastest: ${me.fast.song}` : "fastest answer"), tile(me.songs.length, "different songs sung"), tile(`${me.battle.won} of ${me.battle.rounds}`, "battle rounds won"), tile(me.bestDays, "most days in a row")),
    el("h3", "", "Songs you sang by genre"), el("div", "bars", ...bars),
    el("h3", "", `Badges: ${me.badges.length} of ${BADGES.length}`), el("ul", "badges", ...[...BADGES].sort((a, b) => me.badges.includes(b[1]) - me.badges.includes(a[1])).map(badgeCard)),
    el("p", "", "Counted in Solo games and battles. Kept only in this browser."),
    btn("Erase my stats", () => { if (!confirm("Erase your points, stats, badges and unlocked genres? This cannot be undone.")) return; me = NEW_ME(); saveMe(); drawMe(); drawMeButton(); drawFriend(); }));
}
$("meOpen").onclick = () => { drawMe(); $("me").showModal(); $("me").scrollTop = 0; };
$("meClose").onclick = () => $("me").close();

/* ---------- a game alone ---------- */
const WORDS = 5, BATTLE_SECS = 30, TO_WIN = 3; // of a battle round, for each word, and rounds to win a battle
let match = null, soloWords = store.get("soloWords", 10); // the battle being played
const alone = {
  word: n => G.plan?.[n - 1],
  begin() {
    G.results = []; G.helped = 0; G.gained = 0; G.plan = G.theirs = null; G.total = soloWords; fresh = [];
    if (kind !== "friend") return;
    const p = match.progress; G.total = WORDS; G.next = ""; G.theirs = match.state === "play" ? match.turn.r : null;
    G.plan = match.state === "play" ? match.turn.w : p?.w || []; G.results = [...(p?.r || [])]; G.gained = p?.gain || 0; G.round = G.results.length; // a word that was already shown does not come again
    G.score = { A: rights(G.results), B: rights((G.theirs || []).slice(0, G.round)) };
  },
  secs: () => kind === "friend" ? BATTLE_SECS : Math.min(60, Math.max(10, +$("soloSecs").value || 30)),
  reveal() {
    G.phase = "sing"; G.team = "A"; G.tried = ["A"]; G.last = G.likely = null; G.warmed = 0; G.shown = performance.now(); G.took = null; clearTimeout(G.settle);
    mic.start(langFor(G.word)); mic.mark(); $("word").textContent = G.word; $("heard").textContent = ""; this.mark(); this.turnUi(); clock(this.secs(), () => timeUp("A"));
  },
  turnUi() { ui("Sing a line with it!", [...(G.hints < 2 ? [btn("Hint", hint, "H")] : []), ...(kind === "solo" ? [btn("Correct, song not in the list", () => win(null), "P")] : []), btn("Give up", miss, "X")]); },
  // What this word is worth so far: tenths of a second for a right one, -1 for a wrong one, -2 if no video would play. In a battle it is saved at once, so closing the page is no second try. While the players say which other song it was, it counts as wrong.
  mark() {
    const right = G.phase === "playing" && G.team && G.took !== null && !(G.rated && G.heardWin && !G.won); G.results[G.round - 1] = right ? Math.min(999, Math.round(G.took / 100) + G.hints * 100) : -1; // a hint costs 10 seconds
    if (G.theirs) G.score.B = rights(G.theirs.slice(0, G.phase === "sing" ? G.round - 1 : G.round));
    if (kind === "friend") this.save();
  },
  save() { const w = match.progress?.w || []; w[G.round - 1] = G.word; match.progress = { w, r: [...G.results], gain: G.gained }; if (!match.n && !match.genre) match.genre = "all"; keep(match); },
  close() {
    this.mark(); const right = isRight(G.results[G.round - 1]), s = right && G.won?.song, gain = right ? (G.hints ? 5 : 10) : 0; playedToday();
    me.words++; me.earned += gain; G.gained += gain; G.helped += G.hints; me.streak = right ? me.streak + 1 : 0; me.best = Math.max(me.best, me.streak); if (right) me.right++;
    if (right && hipster() && G.prize?.points >= 100) me.rare++;
    if (s) {
      if (!me.songs.includes(s.yt)) me.songs.push(s.yt); if (isStarter(s)) for (const g of genreOf(s)) me.genres[g] = (me.genres[g] || 0) + 1;
      const t = Math.round(G.took / 100) / 10; if (!me.fast || t < me.fast.t) me.fast = { t, song: s.title };
    }
    earn(); if (kind === "friend") this.save(); G.phase = "loading";
  },
  next() { this.close(); G.round >= G.total ? this.finish() : newRound(); },
  unplayable() { // every video for the word is blocked here
    if (!this.word(G.round)) { G.round--; return newRound(); }
    G.results[G.round - 1] = -2; this.save(); G.round >= G.total ? this.finish() : newRound();
  },
  leave() { if (G.phase === "over" || (G.phase === "playing" && G.team)) this.close(); if (kind === "friend") drawFriend(); },
  finish() {
    logGame(true); G.phase = "idle"; quit(); $("setup").hidden = true; $("result").hidden = false; scrollTo(0, 0);
    kind === "friend" ? (G.theirs ? answered() : sent()) : soloDone(); $("resHead").focus();
  }
};
function showResult(head, lines, list, buttons) {
  $("resHead").textContent = head; $("resText").replaceChildren(...lines.map(t => el("p", "", t))); $("resWords").replaceChildren(...list); $("resWords").hidden = !list.length;
  $("resBadges").replaceChildren(...fresh.map(badgeCard)); $("resNew").hidden = !fresh.length; $("resNew").textContent = fresh.length === 1 ? "New badge" : "New badges"; fresh = [];
  $("resMore").replaceChildren(); $("resCtl").replaceChildren(...buttons); $("resNote").textContent = "";
}
const verdict = r => r === -2 ? "no video" : isRight(r) ? `✓ ${(r / 10).toFixed(1)} s` : "✗";
function soloDone() {
  const n = rights(G.results), won = n > G.total / 2, all = n === G.total; me.solo.games++; me.solo.best[G.total] = Math.max(me.solo.best[G.total] || 0, n);
  const bonus = won ? G.total * 5 : 0; if (won) { me.solo.wins++; if (!G.helped) me.noHints++; } if (all) me.perfect++; me.earned += bonus; G.gained += bonus; earn();
  const lock = GENRES.length > me.unlocked.length && points() >= UNLOCK;
  showResult(all ? "Every single one!" : won ? "You win!" : "Not this time",
    [`${n} of ${G.total} words right${hipster() ? `, ${G.score.A} Hipster points` : ""}.`, won ? `+${G.gained} points, ${bonus} of them for the win.` : `+${G.gained} points. Get more than half right to win.`, ...(lock ? ["You have enough points to unlock a genre for battles with friends."] : [])],
    [], [btn("Play again", () => { home(); begin(); }, "", "go"), btn(lock ? "Unlock a genre" : "Battle a friend", () => { home(); setKind("friend"); }), btn("Menu", home)]);
  if (won) confetti(["#ffd23f", "#fff5e1", "#ff5f3c"], all ? 220 : 120);
}
function home() { $("result").hidden = true; $("setup").hidden = false; setup(); drawFriend(); reindex(); scrollTo(0, 0); }

/* ---------- battles by link ---------- */
// match: id, n (turns sent so far), who (0 started it), names, wins, last round, turn (words waiting for an answer),
// state: "play" a friend's words wait, "pick" this player sets words, "sent" waiting for the friend, "done"
let matches = store.get("matches", []), friendGenre = "all", homeOff = null;
const friendName = m => m.names[1 - m.who] || "Your friend";
function keep(m) { m.at = Date.now(); matches = [m, ...matches.filter(x => x.id !== m.id)].slice(0, 20); store.set("matches", matches); }
const packLink = m => {
  const last = m.last ? [m.last.g, m.last.w, m.last.r] : 0, turn = m.turn ? [m.turn.g, m.turn.w, m.turn.r] : 0;
  const bytes = new TextEncoder().encode(JSON.stringify([1, m.id, m.n, m.names, m.wins, last, turn]));
  return location.origin + location.pathname + "#b=" + btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
// Links come from other people, so everything in one is checked before it is used.
function readLink(hash) {
  const code = (hash.match(/^#b=([\w-]{20,3000})$/) || [])[1]; if (!code) return null;
  try {
    const [v, id, n, names, wins, last, turn] = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(atob(code.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0))));
    const int = (x, a, b) => Number.isInteger(x) && x >= a && x <= b, list = (x, ok, len = WORDS) => Array.isArray(x) && x.length === len && x.every(ok);
    const res = x => list(x, r => int(r, -2, 999)), words = x => list(x, w => typeof w === "string" && /^[\p{Script=Latin}\p{Script=Cyrillic}]{3,24}$/u.test(w)), genre = g => g === "all" || GENRES.some(x => x[0] === g);
    if (v !== 1 || typeof id !== "string" || !/^[\w-]{8,16}$/.test(id) || !int(n, 1, 200) || !list(names, x => typeof x === "string" && x.length <= 14, 2) || !list(wins, x => int(x, 0, TO_WIN), 2)) return null;
    if (last && !(genre(last[0]) && words(last[1]) && list(last[2], res, 2))) return null;
    if (turn ? !(genre(turn[0]) && words(turn[1]) && res(turn[2])) : !last) return null;
    return { id, n, names, wins, last: last ? { g: last[0], w: last[1], r: last[2] } : null, turn: turn ? { g: turn[0], w: turn[1], r: turn[2] } : null };
  } catch { return null; }
}
function openLink() {
  if (!location.hash.startsWith("#b=")) return; const x = readLink(location.hash), note = t => { setKind("friend"); $("friendNote").textContent = t; };
  if (!x) return note("This battle link is damaged. Ask your friend to send it again.");
  const old = matches.find(m => m.id === x.id), who = x.n % 2; // turns 1, 3, 5 come from the player who started
  if (old && (old.n >= x.n || old.who !== who)) { // seen before, or the player's own link
    if (old.n === x.n && old.state === "sent") note("This is your own link. Send it to your friend."); else if (old.state === "play" || old.state === "pick") note(""); return;
  }
  const over = !x.turn; keep({ ...x, who, state: over ? "done" : "play", progress: null });
  if (over && x.wins[who] === TO_WIN) { me.battle.matches++; me.earned += 100; earn(); }
  if (x.last && x.n > 1) { me.battle.rounds++; if (outcome(x.last.r) === who) { me.battle.won++; me.earned += 50; } earn(); } // the friend answered the words set here
  if ($("game").hidden && $("result").hidden) { note(""); scrollTo(0, 0); }
}
// Who won a round: more right words, then less time. A word whose video would not play for one of them does not count. -1 is a draw.
function outcome([a, b]) {
  const sum = (mine, other) => { let n = 0, t = 0; mine.forEach((r, i) => { if (isRight(r) && other[i] !== -2) { n++; t += r; } }); return [n, t]; }, [an, at] = sum(a, b), [bn, bt] = sum(b, a);
  return an !== bn ? (an > bn ? 0 : 1) : at !== bt ? (at < bt ? 0 : 1) : -1;
}
function compareRows(round, who, names) {
  return [el("tr", "", el("th", "", "Word"), el("th", "", "You"), el("th", "", names[1 - who] || "Friend")), ...round.w.map((w, i) => el("tr", "", el("td", "", w), el("td", isRight(round.r[who][i]) ? "yes" : "", verdict(round.r[who][i])), el("td", isRight(round.r[1 - who][i]) ? "yes" : "", verdict(round.r[1 - who][i]))))];
}
const scoreLine = m => `${m.wins[m.who]}–${m.wins[1 - m.who]}`;
function answered() { // both have played these words now
  const m = match, r = []; r[m.who] = [...G.results]; r[1 - m.who] = m.turn.r; const won = outcome(r); if (won >= 0) m.wins[won]++;
  m.last = { g: m.turn.g, w: m.turn.w, r }; m.turn = null; m.progress = null; me.battle.rounds++; if (won === m.who) { me.battle.won++; me.earned += 50; G.gained += 50; }
  const over = m.wins.includes(TO_WIN), champ = over && m.wins[m.who] === TO_WIN; if (champ) { me.battle.matches++; me.earned += 100; G.gained += 100; }
  m.names[m.who] = myName(); m.state = over ? "done" : "pick"; if (over) m.n++; keep(m); earn();
  const him = friendName(m), head = champ ? "You win the battle!" : over ? `${him} wins the battle` : won === m.who ? "You win the round!" : won < 0 ? "A draw!" : `${him} wins the round`;
  showResult(head, [`Battle score: ${scoreLine(m)}. ${over ? "" : `First to ${TO_WIN} wins.`}`, `+${G.gained} points.`], compareRows(m.last, m.who, m.names),
    over ? [...shareButtons(m), btn("Menu", home)] : [btn(`Set 5 words for ${him}`, () => go(m), "", "go"), btn("Later", home)]);
  if (!over) $("resMore").replaceChildren(el("p", "", `Your turn. Pick the songs, sing 5 new words, then send them to ${him}.`), genrePicker());
  if (won === m.who) confetti(["#ffd23f", "#fff5e1", "#ff5f3c"], champ ? 220 : 120);
}
function sent() { // this player's words are ready to go
  const m = match; m.turn = { g: m.genre, w: [...m.progress.w], r: [...G.results] }; m.progress = null; m.n++; m.names[m.who] = myName(); m.state = "sent"; keep(m);
  const n = rights(G.results), him = friendName(m);
  showResult(`You got ${n} of ${WORDS}`, [`+${G.gained} points. Now send ${him === "Your friend" ? "your friend" : him} the link. They sing the same 5 words and try to beat you.`],
    [el("tr", "", el("th", "", "Word"), el("th", "", "You")), ...m.turn.w.map((w, i) => el("tr", "", el("td", "", w), el("td", isRight(G.results[i]) ? "yes" : "", verdict(G.results[i]))))], [...shareButtons(m), btn("Menu", home)]);
}
function shareButtons(m, small) {
  const url = packLink(m), note = t => { ($("result").hidden ? $("friendNote") : $("resNote")).replaceChildren(t); };
  const text = m.state === "done" ? `Our Grab the Mic battle is over: ${m.wins[0]}–${m.wins[1]} (${m.names.map(n => n || "Friend").join(" – ")}).` : `I got ${rights(m.turn.r)} of ${WORDS} in Grab the Mic (${genreName(m.turn.g)}). Sing the same words and beat me!`;
  const copy = async () => { try { await navigator.clipboard.writeText(text + " " + url); note("Copied. Paste it in a chat with your friend."); } catch { const i = el("input"); i.readOnly = true; i.value = url; i.setAttribute("aria-label", "Battle link"); note(i); i.focus(); i.select(); } };
  const share = async () => { try { await navigator.share({ title: "Grab the Mic", text, url }); note("Your friend's answer comes back as a link too."); } catch (e) { if (e.name !== "AbortError") copy(); } };
  return [...(navigator.share ? [btn(m.state === "done" ? "Send the result" : "Send to a friend", share, "", small ? "" : "go")] : []), btn("Copy link", copy, "", small || navigator.share ? "" : "go")];
}
const myName = () => $("myName").value.trim() || "Player";
function useGenre(g) { off = new Set(g === "all" ? [] : KINDS.filter(k => !(k in GENRES.find(x => x[0] === g)[2]))); nameChoice(); reindex(); G.next = ""; loadAll(); }
function genrePicker() {
  const box = el("div", "picker"); box.setAttribute("role", "group"); box.setAttribute("aria-label", "Songs for your words");
  const draw = () => box.replaceChildren(...["all", ...GENRES.map(g => g[0])].map(g => {
    const open = g === "all" || me.unlocked.includes(g), b = el("button", "tog", genreName(g), el("small", "", open ? (g === "all" ? "always open" : "unlocked") : `🔒 ${UNLOCK} points`)); b.type = "button"; if (/[а-я]/i.test(genreName(g))) b.lang = "bg";
    b.setAttribute("aria-pressed", open && friendGenre === g); b.disabled = !open && points() < UNLOCK;
    b.onclick = () => { if (!open) { if (!confirm(`Unlock ${genreName(g)} for ${UNLOCK} points? You have ${points()}.`)) return; me.spent += UNLOCK; me.unlocked.push(g); earn(); } friendGenre = g; draw(); }; return b;
  })); draw(); return box;
}
function drawFriend() {
  $("friendGenres").replaceChildren(genrePicker()); $("pointsInfo").textContent = `You have ${points()} points. ${UNLOCK} points unlock a genre of your choice: win Solo games to earn them.`;
  const wait = { play: m => `Your turn: ${m.names[1 - m.who] || "a friend"} got ${rights(m.turn.r)} of ${WORDS}, ${genreName(m.turn.g)}`, pick: () => "Your turn to set 5 words", sent: () => "Waiting for their answer", done: m => m.wins[m.who] === TO_WIN ? "You won" : "They won" };
  $("battles").replaceChildren(...matches.map(m => el("div", "battle", el("div", "", el("b", "", `${friendName(m)} ${scoreLine(m)}`), el("small", "", wait[m.state](m))),
    el("div", "ctl", ...(m.state === "play" || m.state === "pick" ? [btn(m.progress ? "Carry on" : m.state === "play" ? "Play" : "Set words", () => go(m), "", "do")] : shareButtons(m, true)), btn("Remove", () => { if (!confirm(`Remove the battle with ${friendName(m)}?`)) return; matches = matches.filter(x => x !== m); store.set("matches", matches); drawFriend(); reindex(); })))));
  $("battlesHead").hidden = !matches.length;
}
const waiting = () => matches.find(m => m.state === "play"); // a friend's words come before a new battle
const startText = () => waiting() ? (waiting().progress ? "Carry on with the battle" : `Play ${waiting().names[1 - waiting().who] || "your friend"}'s 5 words`) : "Start a new battle";
function go(m) {
  $("result").hidden = true; $("setup").hidden = false; store.set("myName", $("myName").value.trim());
  match = m || waiting() || { id: Array.from(crypto.getRandomValues(new Uint8Array(12)), x => "abcdefghijkmnpqrstuvwxyz23456789"[x % 32]).join(""), n: 0, who: 0, names: ["", ""], wins: [0, 0], last: null, turn: null, state: "pick", progress: null };
  if (match.state === "pick" && !match.progress) match.genre = friendGenre;
  useGenre(match.state === "play" ? match.turn.g : match.genre); begin();
}

/* ---------- choosing how to play ---------- */
function setKind(k) {
  if (kind === "friend" && k !== "friend" && homeOff) { off = homeOff; homeOff = null; }
  if (kind !== "friend" && k === "friend") homeOff = off;
  kind = k; store.set("kind", k); if (k === "friend") off = new Set(); document.querySelector(`[name=kind][value=${k}]`).checked = true;
  $("setup").dataset.kind = k; $("friendNote").textContent = ""; nameChoice(); setup(); drawFriend(); reindex(); G.next = ""; planNext(); loadAll();
}
for (const r of document.querySelectorAll("[name=kind]")) r.onchange = () => setKind(r.value);
for (const r of document.querySelectorAll("[name=soloWords]")) { r.checked = +r.value === soloWords; r.onchange = () => { soloWords = +r.value; store.set("soloWords", soloWords); }; }
$("soloSecs").value = store.get("soloSecs", 30); $("soloSecs").onchange = () => { $("soloSecs").value = Math.min(60, Math.max(10, +$("soloSecs").value || 30)); store.set("soloSecs", +$("soloSecs").value); };
$("myName").value = store.get("myName", ""); $("myName").onchange = () => store.set("myName", $("myName").value.trim());
if (![10, 20].includes(soloWords)) soloWords = 10;
drawMeButton(); setKind(["solo", "friend"].includes(store.get("kind", "")) ? store.get("kind") : "party"); openLink(); addEventListener("hashchange", openLink);
