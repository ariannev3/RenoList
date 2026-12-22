// Pure helpers without any UI: comparing and merging boards, laying out the
// floor plan, and turning the address (#/room/…) into a page and back.

/* ------------------------- compare and merge ------------------------ */
// Deep equality that ignores key order. The database stores the board as jsonb,
// which hands keys back in its own order, so comparing JSON text is not enough.
export function eq(a, b) {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => k in b && eq(a[k], b[k]));
}

const isList = (v) => Array.isArray(v) && v.every((x) => x && typeof x === "object" && x.id);

// Three-way merge: `base` is the last version both sides knew, `mine` has our
// unsaved changes and `theirs` is what the server holds now. Changes to
// different things are both kept; if both changed the same field, ours wins.
export function merge3(base, mine, theirs) {
  if (eq(mine, base) || eq(mine, theirs)) return theirs;
  if (eq(theirs, base)) return mine;
  if (isList(mine) && isList(theirs)) {
    const byId = (list) => new Map((isList(base) || list !== base ? list || [] : []).map((x) => [x.id, x]));
    const b = byId(base), t = byId(theirs), m = byId(mine);
    const out = [];
    mine.forEach((x) => {
      if (t.has(x.id)) out.push(merge3(b.get(x.id), x, t.get(x.id)));
      else if (!b.has(x.id) || !eq(b.get(x.id), x)) out.push(x); // new, or changed by us after they deleted it
    });
    theirs.forEach((x) => {
      if (m.has(x.id)) return;
      if (!b.has(x.id) || !eq(b.get(x.id), x)) out.push(x);      // new, or changed by them after we deleted it
    });
    return out;
  }
  const plain = (v) => v && typeof v === "object" && !Array.isArray(v);
  if (plain(mine) && plain(theirs)) {
    const out = {};
    new Set([...Object.keys(theirs), ...Object.keys(mine)]).forEach((k) => {
      const v = merge3(base ? base[k] : undefined, mine[k], theirs[k]);
      if (v !== undefined) out[k] = v;
    });
    return out;
  }
  return mine;
}

/* ---------------------------- floor plan ---------------------------- */
const MIN_W = 136, MIN_H = 124; // smallest room that still fits its name and figures

// How tall the plan must be for the smallest room to stay readable.
export function planHeight(weights, width) {
  if (!weights.length || !width) return 380;
  const total = weights.reduce((a, b) => a + b, 0);
  const needed = (MIN_W * MIN_H * 1.45 * total) / (Math.min(...weights) * width);
  return Math.round(Math.min(Math.max(needed, 380), 900));
}

// Divides a rectangle into one block per weight, in order. A block's AREA is
// exactly its share of the total, whatever the screen size. Tries a few cuts
// near the middle, both ways, and keeps the one with the best-shaped blocks.
export function planLayout(weights, x, y, w, h) {
  const place = (from, to, x, y, w, h) => {
    if (to - from === 1) {
      const cramped = Math.max(0, MIN_W - w) / MIN_W + Math.max(0, MIN_H - h) / MIN_H;
      return { cost: Math.max(w / h, h / w) + cramped * 40, blocks: [{ x, y, w, h }] };
    }
    const sum = weights.slice(from, to).reduce((a, b) => a + b, 0);
    let run = 0, mid = from + 1, bestGap = Infinity;
    for (let i = from + 1; i < to; i++) {
      run += weights[i - 1];
      const gap = Math.abs(run - sum / 2);
      if (gap < bestGap) { bestGap = gap; mid = i; }
    }
    let best = null;
    for (let cut = Math.max(from + 1, mid - 1); cut <= Math.min(to - 1, mid + 1); cut++) {
      const share = weights.slice(from, cut).reduce((a, b) => a + b, 0) / sum;
      [
        () => [place(from, cut, x, y, w * share, h), place(cut, to, x + w * share, y, w * (1 - share), h)],
        () => [place(from, cut, x, y, w, h * share), place(cut, to, x, y + h * share, w, h * (1 - share))],
      ].forEach((split) => {
        const [a, b] = split();
        const cost = a.cost + b.cost;
        if (!best || cost < best.cost) best = { cost, blocks: [...a.blocks, ...b.blocks] };
      });
    }
    return best;
  };
  return weights.length ? place(0, weights.length, x, y, w, h).blocks : [];
}

/* ----------------------------- addresses ---------------------------- */
const VIEWS = ["home", "calendar", "shopping", "settings", "room"];

// "#/room/abc?task=abc::xyz" -> { view: "room", roomId: "abc", detail: {…} }
export function parseRoute(hash) {
  const [path, query = ""] = (hash || "").replace(/^#\/?/, "").split("?");
  const [view, id] = path.split("/");
  const [taskRoom, taskId] = (new URLSearchParams(query).get("task") || "").split("::");
  const known = VIEWS.includes(view) && (view !== "room" || id);
  return {
    view: known ? view : "home",
    roomId: known && view === "room" ? id : null,
    detail: taskId ? { roomId: taskRoom, taskId } : null,
  };
}
export function routeHash({ view, roomId, detail }) {
  const path = view === "home" ? "" : view === "room" ? `room/${roomId}` : view;
  return `#/${path}${detail ? `?task=${detail.roomId}::${detail.taskId}` : ""}`;
}
