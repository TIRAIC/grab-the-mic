// Hipster mode: how rare a song is, from Deezer's popularity number (0 to 1,000,000). The browser part is only in jsonp().
(function (root) {
  const TIERS = [ // popularity below this, points, name
    [500000, 100, "Never heard of it"], [680000, 85, "Deep cut"], [780000, 60, "Rare find"],
    [850000, 30, "Fan favourite"], [900000, 15, "Radio hit"], [Infinity, 10, "Everyone knows it"]];
  // Bulgarian songs are far less played worldwide, so songs looked up in a Bulgarian round have their own limits.
  const BG_LIMITS = [30000, 60000, 100000, 150000, 200000, Infinity];
  const UNKNOWN = { points: 30, name: "Rarity unknown", known: false };
  const tier = (rank, bg) => { if (!(rank > 0)) return UNKNOWN; const [, points, name] = TIERS.find((t, i) => rank < (bg ? BG_LIMITS[i] : t[0])); return { points, name, known: true }; };
  const plain = s => s.replace(/\s*[\[(][^\])]*[\])]\s*/g, " ").trim() || s;
  const norm = s => plain(s).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/ - .*$/, "").replace(/&/g, "and").replace(/[^\p{L}\p{N}]/gu, "");
  const near = (a, b) => !!a && !!b && (a.includes(b) || b.includes(a));
  // The search sometimes finds nothing for one word order, so ask in several.
  const queries = (title, artist) => { const t = plain(title).replace(/[.!?,"]/g, " ").replace(/\s+/g, " ").trim(); return [...new Set(artist ? [t + " " + artist, artist + " " + t, t] : [t])]; };
  // One entry per song, with its most popular version.
  function group(tracks, title, artist) {
    const T = norm(title), A = norm(artist || ""), seen = new Map();
    for (const x of tracks) {
      const t = norm(x.title), a = norm(x.artist.name); if (!near(t, T) || (A && !near(a, A)) || !(x.rank > 0)) continue;
      const k = t + "|" + a, old = seen.get(k); if (!old || x.rank > old.rank) seen.set(k, { title: plain(x.title), artist: x.artist.name, rank: x.rank, exact: t === T });
    }
    return [...seen.values()].sort((x, y) => y.exact - x.exact || y.rank - x.rank);
  }
  async function find(title, artist, get = jsonp) {
    let all = [], answered = false;
    for (const q of queries(title, artist)) {
      try { const d = await get(q); answered = true; all = all.concat(d.data || []); } catch { continue; }
      const r = group(all, title, artist); if (r.length) return r;
    }
    if (!answered) throw Error("offline"); return [];
  }
  let n = 0;
  function jsonp(q) { // Deezer does not allow fetch() from other sites, only this
    return new Promise((ok, no) => {
      const cb = "deezer" + ++n, s = document.createElement("script"), end = f => x => { clearTimeout(t); root[cb] = () => {}; s.remove(); f(x); }, t = setTimeout(end(no), 6000);
      root[cb] = end(ok); s.onerror = end(no); s.src = "https://api.deezer.com/search?limit=25&output=jsonp&callback=" + cb + "&q=" + encodeURIComponent(q); document.head.append(s);
    });
  }
  const api = { TIERS, UNKNOWN, tier, find, norm }; if (typeof module !== "undefined") module.exports = api; else root.Rarity = api;
})(this);
