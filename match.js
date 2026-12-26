// Lyric parsing, word index and fuzzy matching. No browser APIs, so Node can test it.
(function (root) {
  const STOP = new Set(("the and you your that this with for but not are was were its it's i'm im i'll ill i've ive don't dont can't cant " +
    "won't wont what when where who why how all just got get gonna wanna gotta yeah ooh oooh ohh whoa woah hey nah mmm uh huh ain't aint " +
    "they them then than there their she her him his our out off into onto from have has had been being will would could should did does " +
    "didn't doesn't isn't wasn't you're youre you've you'll we're we've we'll they're he's she's that's there's what's let's cause 'cause " +
    "about some any too very now here more much one two like know make made say said see come came going goes went way down over " +
    "let take took tell told give want need because every even ever never only own same such till until upon while also must " +
    "well still back keep again always through before after around another these those which").split(" "));
  for (const w of ("без беше бил била било били бих ви вас ваш все всеки всичко всички всяка във вече ги го да дали де до докато дори един една едно едни ето за защо защото " +
    "зад заради из или им има имам имаш имат има искам искаш иска как какво какъв каква като кога когато което които кой който коя която към ли ме между мен мене ми мога може можеш " +
    "мой моя моят мое мои моята моето моите му на над нали нас наш не него нея ней неин неговата нещо ни ние нито никой никога нищо нима но няма нямам нямаш някой някога някъде " +
    "обаче около от отново ох ах ех ей хей под после пред през при просто само сам сама са се сега си сме сте съм със след така такъв такава там те теб тебе тези ти то това този тази той " +
    "тогава толкова точно тук тя тях твой твоя твоят твое твои твоята твоето твоите ще щеше щом що аз ама ако ала бе бъде бъда бъдеш вие в с к о у и а я е по пак още " +
    "много малко къде накъде откъде оттук нека недей оу йе йеа ооо ааа ла на-на свой своя свои себе щях").split(" ")) STOP.add(w);
  // Fine for matching, but dull as a round word.
  const DULL = new Set(("both since each other next without nothin nothing nobody something somewhere everything everybody til kinda really sure okay alright yes hoo " +
    "jay lot ends comes stops gave knew put used having livin playin feelin sex under thing things once become found finally done mine enough " +
    "better foreign stares cards south north peter guess asking turned holding turning coming killing trying dead hear find six two people " +
    "can feel look looking looked think thinking right long little hard leave turn live lose show first stand run real pay control start seems maybe reason chance " +
    "last end new times top low place feels care says stay please count sign along may many mean known try anything between above knows goin gon anybody anyone " +
    "woo clear key sound string met heavy piece share workin wants stack mend talk calling takes saw standing help kind twice hit tried begin anymore matter movin " +
    "" + // Bulgarian
    "друг друга друго други дума знам знаеш знае зная кажи каза казва казваш казах трябва стига идва идвам идваш дойде дойди ела хайде виж вижда виждам виждаш видях гледам гледаш гледа гледай " +
    "остана останах остави оставаш остане остава правя правиш прави направи давай дай дам даде взе взех вземи вземе става стана стане станал мисля мислиш мисли търся търсиш търси чувам чуваш чуй чуе " +
    "чака чакам чакаш чакай тръгна тръгвам отиде отивам върви върна върни бях бяхме бяха всъщност почти нещата няколко първи първа първо пъти път нов нова ново стар голям голяма край двама двете две три " +
    "сякаш може-би всичките цял цяла цяло цели целия добре лошо лесно трудно бързо даже дето нищото някак никак никой никого всекиго кого чие нито отдавна винаги навсякъде горе долу вътре навън " +
    "най колко както моля повече другите другата каквото вместо където неща мойта преди десет тука тия пет пък кат колкото значи щото чак дано също въпреки следващ тая тоя такива твойта съвсем два две сто хиляди " +
    "кара караш дава носи прилича случи взимам взимат ставам направя правим пази мина минах говори говорят съня също накрая бъди бъдем бъда пише кажеш кажа каже струва случайно излизам намирам обещавам яко гадно " +
    "гъз гъза трева майната дрогиран мръсна мръсница ебе еба секс кур путка путката путки лайно курвенца лайненца хуйчо fuck bitch shit " +
    "искаме искал искала имаше имал имала нямаше мога могат можем мойто твойто този онзи онази онова тъй тъкмо затова понякога веднъж пусни хвана хвани държа държи пада падна " +
    "felt three makes sometimes soon lead fall easy use understand today side good late watch forget scene years rise breakin loves myself someone").split(" "));
  const tokens = s => (s.toLowerCase().normalize("NFKD").replace(/([a-z])[\u0300-\u036f]+/g, "$1").normalize("NFC").replace(/[\u2018\u2019`]/g, "'")
    .replace(/\([^)]*\)/g, " ").match(/[a-z0-9а-яѝ']+/g) || []).map(w => w.replace(/^'+|'+$/g, "")).filter(Boolean);

  const isBg = w => /[а-я]/i.test(w);

  function parseLrc(lrc) {
    const lines = [];
    for (const row of lrc.split("\n")) {
      const stamps = [...row.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
      const text = row.replace(/\[[^\]]*\]/g, "").trim();
      for (const m of stamps) lines.push({ t: +m[1] * 60 + +m[2], text });
    }
    return lines.sort((a, b) => a.t - b.t);
  }
  // Community lyric files vary in quality. Drop ones that run past the end of the song, stay close
  // to the video length, then take the file whose line times agree best with the others.
  function pickRecord(list, want) {
    const med = a => a.sort((x, y) => x - y)[a.length >> 1];
    let c = list.map(r => ({ dur: r.duration, lrc: r.syncedLyrics, lines: parseLrc(r.syncedLyrics).filter(l => tokens(l.text).length) }))
      .filter(r => r.lines.length > 8 && r.lines[r.lines.length - 1].t <= r.dur + 2);
    if (!c.length) return null;
    want = want || med(c.map(r => r.dur));
    const near = Math.min(...c.map(r => Math.abs(r.dur - want)));
    c = c.filter(r => Math.abs(r.dur - want) <= near + 2);
    const maps = c.map(r => { const o = new Map(); for (const l of r.lines) { const k = tokens(l.text).join(" "); if (!o.has(k)) o.set(k, l.t); } return o; });
    c.forEach((r, i) => {
      const d = []; for (const [k, t] of maps[i]) { const ts = maps.filter(x => x.has(k)).map(x => x.get(k)); if (ts.length > 2) d.push(Math.abs(t - med(ts))); }
      r.err = d.length ? med(d) : 5;
    });
    c.sort((x, y) => x.err - y.err || y.lines.length - x.lines.length);
    return { lrc: c[0].lrc, dur: c[0].dur, err: c[0].err, votes: c.length };
  }
  // Flat list of words, each with an estimated time inside its line.
  function timedWords(lines) {
    const out = [];
    lines.forEach((l, li) => {
      const ws = tokens(l.text);
      const gap = li + 1 < lines.length ? lines[li + 1].t - l.t : 4;
      const span = Math.min(gap, ws.length * 0.55 + 0.6);
      ws.forEach((w, i) => out.push({ w, line: li, t: l.t + span * i / ws.length, end: l.t + span * (i + 1) / ws.length }));
    });
    return out;
  }
  function editDistance(a, b) {
    let p = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const c = [i];
      for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      p = c;
    }
    return p[b.length];
  }
  // Counts as the same word: dancin/dancing, star/stars, and in Bulgarian with or without the article (сърце/сърцето).
  const norm = w => isBg(w) ? w.replace(/^(.{4,})(та|то|те|ът|ят)$/, "$1") : w.replace(/'/g, "").replace(/in$/, "ing").replace(/^(.{3,})s$/, "$1");
  function similar(a, b) {
    return near(norm(a), norm(b));
  }
  function near(a, b) { // both already in their norm() form
    if (a === b) return 1;
    const n = Math.max(a.length, b.length);
    if (n < 4 || Math.abs(a.length - b.length) > 0.3 * n + 1e-9) return 0; // too different in length to pass below
    const s = 1 - editDistance(a, b) / n;
    return s >= 0.7 ? s : 0;
  }
  const hasWord = (song, word) => { const t = norm(word); return song.words.some(x => norm(x.w) === t); };

  // Which words a song has and how well people remember them there: 2.5 in the title, 1 in a line that repeats (the chorus), else 0.1.
  const lineKey = l => tokens(l.text).map(norm).join(" ");
  function repeated(lines) { const n = new Map(); for (const l of lines) { const k = lineKey(l); if (k.includes(" ")) n.set(k, (n.get(k) || 0) + 1); } return n; }
  function memorable(lines, words, title) {
    const n = repeated(lines), hook = new Set(), inTitle = new Set(tokens(title).map(norm)), out = new Map();
    for (const [k, x] of n) if (x > 1) for (const w of k.split(" ")) hook.add(w);
    for (const { w } of words) { const k = norm(w); let e = out.get(k); if (!e) out.set(k, e = { weight: inTitle.has(k) ? 2.5 : hook.has(k) ? 1 : 0.1, forms: new Map() }); e.forms.set(w, (e.forms.get(w) || 0) + 1); }
    return out;
  }
  // Can this word be a round? Judged by its usual form, so "gets" is out because "get" is, but "love" stays although "loves" is dull.
  const playable = w => w.length >= 3 && !w.includes("'") && !/\d/.test(w) && !STOP.has(w) && !DULL.has(w);
  // The line to play for a word: one from the chorus if it has it, else the first.
  function bestLine(song, word) {
    const t = norm(word), n = repeated(song.lines), ls = [...new Set(song.words.filter(x => norm(x.w) === t).map(x => x.line))];
    return ls.find(l => n.get(lineKey(song.lines[l])) > 1) ?? ls[0];
  }

  // Every lyric word gets a number, so each heard word is compared with each distinct lyric word only once.
  const vocab = new Map(), vocabNorm = [], weights = [], simRows = new Map();
  function wordId(w) {
    let id = vocab.get(w);
    if (id === undefined) { id = vocabNorm.length; vocab.set(w, id); vocabNorm.push(norm(w)); weights.push(STOP.has(w) || w.length < 3 ? 0.6 : 1); }
    return id;
  }
  function simRow(h) { // similarity of one heard word to every lyric word, filled in as needed (-1 = not computed yet)
    let row = simRows.get(h);
    if (!row || row.length < vocabNorm.length) {
      const grown = new Float32Array(vocabNorm.length + 500).fill(-1); if (row) grown.set(row);
      if (simRows.size > 200) simRows.clear(); // keeps memory small with a large library
      simRows.set(h, row = grown);
    }
    return row;
  }
  // The part of a song close enough to the round's word to count: two lines either side. Kept per song.
  function windowOf(song, word) {
    const c = song.win; if (c && c.word === word && c.words === song.words) return c;
    const W = song.words, target = norm(word), keep = new Set();
    for (const x of W) if (norm(x.w) === target) for (let l = x.line - 2; l <= x.line + 2; l++) keep.add(l);
    const at = []; W.forEach((x, k) => { if (keep.has(x.line)) at.push(k); });
    return song.win = { word, words: W, at, ids: at.map(k => wordId(W[k].w)), joined: at.map((k, n) => n > 0 && at[n - 1] === k - 1) };
  }
  // Local alignment of what was heard against that part of the lyrics.
  function matchSong(song, heard, word) {
    const W = song.words, { at, ids, joined } = windowOf(song, word), n = at.length, rows = heard.map(simRow), said = heard.map(norm);
    let ps = new Float64Array(n), ph = new Uint8Array(n), pt = new Uint8Array(n), cs = new Float64Array(n), ch = new Uint8Array(n), ct = new Uint8Array(n);
    let pf = new Int32Array(n), cf = new Int32Array(n), pw = new Int32Array(n), cw = new Int32Array(n); // where each alignment began: heard word, lyric word
    let score = 0, hits = 0, strong = 0, end = -1, heardEnd = 0, from = 0, first = 0, last = 0; // a cell score of 0 means "nothing aligned here"
    for (let i = 0; i < heard.length; i++) {
      const row = rows[i];
      for (let j = 0; j < n; j++) {
        const id = ids[j]; let s = row[id]; if (s < 0) s = row[id] = near(said[i], vocabNorm[id]);
        const d = joined[j] ? ps[j - 1] : 0; let v = 0, h = 0, t = 0, hit = false, f = i, w = j;
        if (s) { v = d + s * weights[id]; h = (d ? ph[j - 1] : 0) + 1; t = (d ? pt[j - 1] : 0) + (weights[id] === 1 ? 1 : 0); hit = true; if (d) { f = pf[j - 1]; w = pw[j - 1]; } }
        else if (d > 0.5) { v = d - 0.5; h = ph[j - 1]; t = pt[j - 1]; f = pf[j - 1]; w = pw[j - 1]; }
        if (ps[j] - 0.4 > v) { v = ps[j] - 0.4; h = ph[j]; t = pt[j]; hit = false; f = pf[j]; w = pw[j]; }
        if (joined[j] && cs[j - 1] - 0.4 > v) { v = cs[j - 1] - 0.4; h = ch[j - 1]; t = ct[j - 1]; hit = false; f = cf[j - 1]; w = cw[j - 1]; }
        cs[j] = v; ch[j] = h; ct[j] = t; cf[j] = f; cw[j] = w;
        // On a tie: the earliest place in the song.
        if (hit && v > score + 1e-9) { score = v; hits = h; strong = t; end = at[j]; heardEnd = i; from = f; first = w; last = j; }
      }
      [ps, cs] = [cs, ps]; [ph, ch] = [ch, ph]; [pt, ct] = [ct, pt]; [pf, cf] = [cf, pf]; [pw, cw] = [cw, pw];
    }
    return end < 0 ? null : { song, score, hits, strong, time: W[end].end, line: W[end].line, lag: heard.length - 1 - heardEnd, heardSpan: heardEnd - from + 1, lyricSpan: last - first + 1, end, firstLine: W[at[first]].line };
  }
  // "I'm a bad guy" is sung once, near the end; "I'm the bad guy" is the part people mean. So when lines differ only
  // in small words, use the first place in the song, as for lines that are exactly the same.
  function usualPlace(m) {
    const { song, firstLine, line } = m, W = song.words, last = norm(W[m.end].w), by = new Map(), key = new Map();
    for (const x of W) { if (!by.has(x.line)) by.set(x.line, []); by.get(x.line).push(x); }
    for (const [l, ws] of by) key.set(l, ws.map(x => norm(x.w)).filter(w => w.length > 2 && !STOP.has(w)).join(" "));
    const want = []; for (let l = firstLine; l <= line; l++) want.push(key.get(l)); // the lines that were sung
    if (want.filter(Boolean).join(" ").split(" ").length < 2) return m; // too little to compare
    for (let l = Math.min(...by.keys()); l < firstLine; l++) {
      if (!want.every((k, i) => key.get(l + i) === k)) continue;
      const x = by.get(l + want.length - 1)?.findLast(x => norm(x.w) === last); if (x) return { ...m, time: x.end, line: x.line };
    }
    return m;
  }
  // Is this really the song, or only a few words in common? The singer may well be singing a song that is not in the list.
  // Tested by singing lines of songs taken out of the list: a wrong song was accepted 13% of the time with the looser rule used before, 0.4% with this one.
  function convincing(top, margin, heardWords) {
    if (top.strong < 2 || margin < 1) return false;
    const most = top.hits >= 0.6 * heardWords && top.score >= 3.6; // the line explains most of what was heard
    const long = top.hits >= 5 && top.score >= 4 && top.hits >= 0.7 * Math.max(top.heardSpan, top.lyricSpan); // or a long piece fits, after some talking
    return most || long;
  }
  // Was the title sung? People mostly sing the line with the title. Titles of a single common word prove nothing.
  function titleSung(song, heard, word) { // heard and word in their norm() form
    const t = song.titleWords ||= tokens(song.title || "").map(norm); if (!t.length || (t.length < 3 && t.some(w => w.length < 3 || STOP.has(w))) || t.length < 2) return 0;
    for (let i = 0; i + t.length <= heard.length; i++) if (t.every((w, k) => near(w, heard[i + k]))) return t.includes(word) ? 1.5 : 1;
    return 0;
  }
  const FAME = 1.2; // between songs that fit equally well, the better known one is the likelier: up to this much
  // known: the singer was told which line to sing (mic check), so less proof is enough.
  // ok: certain enough to start the song at once. likely: good enough once the singer stops, for a phrase of four or five words.
  function findMatch(songs, text, word, known) {
    const heard = tokens(text).slice(-24), said = heard.map(norm);
    const ranked = songs.map(s => matchSong(s, heard, word)).filter(Boolean).sort((a, b) => b.score - a.score);
    for (const r of ranked) { r.title = r.score > ranked[0].score - 2.5 ? titleSung(r.song, said, norm(word)) : 0; r.total = r.score + r.title + FAME * ((r.song.fame || 5e5) / 1e6) ** 2; }
    if (!known) ranked.sort((a, b) => b.total - a.total);
    const top = ranked[0], name = top && lineKey({ text: top.song.title || "" });
    // Another version of the same song is no rival.
    const rival = top && ranked.find(r => r !== top && !(lineKey({ text: r.song.title || "" }) === name && Math.abs(r.score - top.score) < 0.5));
    const margin = !top ? 0 : rival ? Math.min(top.total - rival.total, top.score + top.title - rival.score - rival.title) : top.score, lead = !top ? 0 : rival ? top.total - rival.total : top.score;
    const ok = !!top && (known ? top.hits >= 3 && top.strong >= 1 && top.score >= 2.1 : convincing(top, margin, heard.length));
    const likely = !!top && !known && (ok || probable(top, lead, heard.length));
    return { ok, likely, top: likely ? usualPlace(top) : top, margin, lead, ranked };
  }
  // A short phrase, four or five words: fewer words than convincing() wants, but this song fits clearly best. Measured with 5 words of well-known songs:
  // the right song came up 67% of the time without this and about 86% with it; a wrong one about 1%, or 9% when the song sung is not in the list at all.
  const LEAD = 0.6;
  function probable(top, lead, heardWords) {
    if (lead < LEAD) return false; const most = top.hits >= 0.6 * heardWords || top.hits >= 5;
    if (top.title > 1) return most || (top.song.fame || 0) >= 7e5; // the round's word is in the title that was sung
    return top.hits >= 4 && most && top.score >= 2.6;
  }
  const api = { STOP, isBg, tokens, parseLrc, pickRecord, timedWords, similar, hasWord, memorable, playable, bestLine, findMatch, titleSung, norm, near };
  if (typeof module !== "undefined") module.exports = api; else root.Match = api;
})(this);
