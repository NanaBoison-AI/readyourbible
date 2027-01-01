// Read Your Bible: one Cloudflare Worker with one D1 database, bound as DB.
// The tables are made on the first request. The page, its code and its style are put in by build.mjs.
/* __EMBED__ */

const ALL = 1189;
const TEXT = "https://cdn.jsdelivr.net/gh/aruljohn/Bible-kjv@a9aa4e55afbb3e095f57e4b14cd1f22c5ee8d7c9/"; // King James Version, one file a book
const FILES = "Genesis,Exodus,Leviticus,Numbers,Deuteronomy,Joshua,Judges,Ruth,1Samuel,2Samuel,1Kings,2Kings,1Chronicles,2Chronicles,Ezra,Nehemiah,Esther,Job,Psalms,Proverbs,Ecclesiastes,SongofSolomon,Isaiah,Jeremiah,Lamentations,Ezekiel,Daniel,Hosea,Joel,Amos,Obadiah,Jonah,Micah,Nahum,Habakkuk,Zephaniah,Haggai,Zechariah,Malachi,Matthew,Mark,Luke,John,Acts,Romans,1Corinthians,2Corinthians,Galatians,Ephesians,Philippians,Colossians,1Thessalonians,2Thessalonians,1Timothy,2Timothy,Titus,Philemon,Hebrews,James,1Peter,2Peter,1John,2John,3John,Jude,Revelation".split(",");
const SIZES = [50,40,27,36,34,24,21,4,31,24,22,25,29,36,10,13,10,42,150,31,12,8,66,52,5,48,12,14,3,9,1,4,7,3,3,3,2,14,4,28,16,24,21,28,16,16,13,6,6,4,4,5,3,6,4,3,1,13,5,5,3,5,1,1,1,22];
const MAX_PEOPLE = 500;

class Fail extends Error { constructor(status, message) { super(message); this.status = status; } }

let ready;
const setUp = db => (ready ??= db.batch([
  db.prepare("CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT NOT NULL, lname TEXT NOT NULL UNIQUE, code_hash TEXT NOT NULL UNIQUE, widget TEXT NOT NULL UNIQUE, show INTEGER NOT NULL DEFAULT 0, made INTEGER NOT NULL)"),
  db.prepare("CREATE TABLE IF NOT EXISTS progress (user TEXT NOT NULL, month TEXT NOT NULL, bits TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, books INTEGER NOT NULL DEFAULT 0, log TEXT NOT NULL DEFAULT '{}', reached INTEGER NOT NULL DEFAULT 0, rev INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user, month))"),
  db.prepare("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)"),
]).then(() => db.prepare("ALTER TABLE progress ADD COLUMN last INTEGER NOT NULL DEFAULT -1").run() // came later: the chapter marked last, for Up next
  .catch(e => { if (!/duplicate column/i.test(String(e))) throw e; })).catch(e => { ready = undefined; throw e; }));

const LETTERS = "ABCDEFGHJKMNPQRSTVWXYZ0123456789"; // 32, with no I, L, O, U
const random = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => LETTERS[b & 31]).join("");
const hash = async s => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, "0")).join("");
const metaOf = async db => Object.fromEntries((await db.prepare("SELECT k, v FROM meta").all()).results.map(r => [r.k, r.v]));
const setMeta = (db, k, v) => db.prepare("INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v").bind(k, v);

const inviteFrom = v => { const s = String(v ?? "").toUpperCase(); return (s.match(/JOIN=([A-Z0-9]+)/)?.[1] ?? s).replace(/[^A-Z0-9]/g, ""); }; // a code, or a whole link with one in it

const isMonth = m => typeof m === "string" && /^20\d\d-(0[1-9]|1[0-2])$/.test(m);
const isDay = d => typeof d === "string" && /^20\d\d-\d\d-\d\d$/.test(d) && Math.abs(Date.parse(d) - Date.now()) < 40 * 86400000; // late marks from a phone that was offline
const cleanName = v => {
  const name = String(v ?? "").normalize("NFC").replace(/[\p{Cc}\p{Cf}]/gu, "").replace(/\s+/g, " ").trim();
  if (!name) throw new Fail(400, "Enter the name your friends know you by.");
  if ([...name].length > 24) throw new Fail(400, "Use a name of 24 characters or fewer.");
  return name;
};
const booksIn = bits => { let at = 0, n = 0; for (const size of SIZES) { if (!bits.slice(at, at + size).includes("0")) n++; at += size; } return n; };

const cookie = (code, age) => `reader=${code}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
const codeFrom = req => (req.headers.get("Cookie") ?? "").match(/(?:^|;\s*)reader=([A-Z0-9]{20})(?:;|$)/)?.[1];
const userOf = async (req, db) => { const code = codeFrom(req); return code ? db.prepare("SELECT * FROM users WHERE code_hash = ?").bind(await hash(code)).first() : null; };

const LENGTHS = [1, 3, 6, 12]; // months in a plan. "month" is the one that it starts in, and progress is kept by that
const lengthOf = meta => (LENGTHS.includes(+meta.length) ? +meta.length : 1);
const nextOf = (bits, last) => { const on = bits.indexOf("0", Math.max(0, last)); return on < 0 ? bits.indexOf("0") : on; }; // goes on from the last chapter read, then back to what was left out

const json = (data, headers = {}, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers } });

const EMPTY = "0".repeat(ALL);
const progressOf = async (db, user, month) => (await db.prepare("SELECT * FROM progress WHERE user = ? AND month = ?").bind(user, month).first()) ?? { bits: EMPTY, n: 0, books: 0, log: "{}", rev: 0, last: -1 };

const meFor = async (db, u, meta) => {
  const p = await progressOf(db, u.id, meta.month);
  return { id: u.id, name: u.name, show: !!u.show, owner: meta.owner === u.id, month: meta.month, length: lengthOf(meta), invite: meta.invite, widget: u.widget, bits: p.bits, last: p.last, log: JSON.parse(p.log) };
};

const POSTS = {
  async join({ db, body, today }) {
    const name = cleanName(body.name), meta = await metaOf(db);
    const { total } = await db.prepare("SELECT COUNT(*) AS total FROM users").first();
    if (total > 0) {
      const invite = inviteFrom(body.invite);
      if (!invite) throw new Fail(403, "You need an invite to join. Ask your friend for their invite link or code.");
      if (invite !== meta.invite) throw new Fail(403, "That invite isn't right, or it has been replaced. Ask your friend to send it again.");
    }
    if (total >= MAX_PEOPLE) throw new Fail(403, "This group is full.");
    const id = random(12), code = random(20), work = [
      db.prepare("INSERT INTO users (id, name, lname, code_hash, widget, show, made) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(id, name, name.toLowerCase(), await hash(code), random(24), body.show === true ? 1 : 0, Date.now())];
    if (total === 0) { // the first person looks after the group. After the 20th the plan is the next month
      const [y, m, d] = today.split("-").map(Number), at = new Date(Date.UTC(y, m - 1 + (d > 20 ? 1 : 0), 1));
      work.push(setMeta(db, "owner", id), setMeta(db, "invite", random(10)), setMeta(db, "month", at.toISOString().slice(0, 7)));
    }
    try { await db.batch(work); } catch (e) { if (/UNIQUE/i.test(String(e))) throw new Fail(409, "Someone in the group already uses that name. Try another."); throw e; }
    const u = await db.prepare("SELECT * FROM users WHERE id = ?").bind(id).first();
    return json(await meFor(db, u, await metaOf(db)), { "Set-Cookie": cookie(code, 34560000) });
  },
  async signin({ db, body }) {
    const code = String(body.code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const u = code.length === 20 ? await db.prepare("SELECT * FROM users WHERE code_hash = ?").bind(await hash(code)).first() : null;
    if (!u) throw new Fail(403, "That code doesn't match anyone here. Check it and try again.");
    return json(await meFor(db, u, await metaOf(db)), { "Set-Cookie": cookie(code, 34560000) });
  },
  async mark({ db, body, need }) {
    const u = await need(), list = v => (Array.isArray(v) ? v : []).filter(i => Number.isInteger(i) && i >= 0 && i < ALL).slice(0, ALL);
    if (!isMonth(body.month) || !isDay(body.day)) throw new Fail(400, "Check the date on your phone, then try again.");
    const add = list(body.add), remove = list(body.remove);
    await db.prepare("INSERT OR IGNORE INTO progress (user, month, bits) VALUES (?, ?, ?)").bind(u.id, body.month, EMPTY).run();
    for (let tries = 0; tries < 6; tries++) { // 2 phones can write at the same time: rev tells
      const p = await progressOf(db, u.id, body.month), bits = [...p.bits], log = JSON.parse(p.log);
      let up = 0, down = 0;
      for (const i of add) if (bits[i] === "0") { bits[i] = "1"; up++; }
      for (const i of remove) if (bits[i] === "1") { bits[i] = "0"; down++; }
      if (!up && !down) return json({ bits: p.bits, log, last: p.last });
      if (!body.before) log[body.day] = Math.max(0, (log[body.day] ?? 0) + up - down); // "before": read earlier, no part of today's count
      const s = bits.join(""), last = up ? add[add.length - 1] : p.last, done = await db.prepare("UPDATE progress SET bits = ?, n = ?, books = ?, log = ?, reached = CASE WHEN ? THEN ? ELSE reached END, last = ?, rev = rev + 1 WHERE user = ? AND month = ? AND rev = ?")
        .bind(s, p.n + up - down, booksIn(s), JSON.stringify(log), up ? 1 : 0, Date.now(), last, u.id, body.month, p.rev).run();
      if (done.meta.changes) return json({ bits: s, log, last });
    }
    throw new Fail(503, "Busy. Trying again shortly.");
  },
  async settings({ db, body, need }) {
    const u = await need(), name = body.name === undefined ? u.name : cleanName(body.name), show = body.show === undefined ? u.show : body.show === true ? 1 : 0;
    try { await db.prepare("UPDATE users SET name = ?, lname = ?, show = ? WHERE id = ?").bind(name, name.toLowerCase(), show, u.id).run(); }
    catch (e) { if (/UNIQUE/i.test(String(e))) throw new Fail(409, "Someone in the group already uses that name. Try another."); throw e; }
    return json({ name, show: !!show });
  },
  async group({ db, body, need }) { // only for the person who looks after the group
    const u = await need(), meta = await metaOf(db);
    if (meta.owner !== u.id) throw new Fail(403, "Only the person who started the group can change this.");
    if (body.month !== undefined) { if (!isMonth(body.month)) throw new Fail(400, "Pick a month."); await setMeta(db, "month", body.month).run(); }
    if (body.length !== undefined) { if (!LENGTHS.includes(body.length)) throw new Fail(400, "Pick a plan length."); await setMeta(db, "length", String(body.length)).run(); }
    if (body.newInvite === true) await setMeta(db, "invite", random(10)).run();
    if (typeof body.remove === "string" && body.remove !== u.id) await db.batch([db.prepare("DELETE FROM progress WHERE user = ?").bind(body.remove), db.prepare("DELETE FROM users WHERE id = ?").bind(body.remove)]);
    return json(await meFor(db, u, await metaOf(db)));
  },
  async signout() { return json({}, { "Set-Cookie": cookie("", 0) }); },
  async leave({ db, need }) { // erases the person and all their progress
    const u = await need(), meta = await metaOf(db), work = [db.prepare("DELETE FROM progress WHERE user = ?").bind(u.id), db.prepare("DELETE FROM users WHERE id = ?").bind(u.id)];
    if (meta.owner === u.id) { const next = await db.prepare("SELECT id FROM users WHERE id != ? ORDER BY made LIMIT 1").bind(u.id).first(); if (next) work.push(setMeta(db, "owner", next.id)); }
    await db.batch(work);
    return json({}, { "Set-Cookie": cookie("", 0) });
  },
};

const GETS = {
  async start({ req, db }) { // what someone who is not signed in needs to know: is there a group yet, and does this invite open it
    const meta = await metaOf(db), invite = inviteFrom(new URL(req.url).searchParams.get("join"));
    return json({ group: !!meta.owner && !!(await db.prepare("SELECT 1 AS x FROM users LIMIT 1").first()), given: !!invite, valid: !!invite && invite === meta.invite });
  },
  async me({ db, need }) { return json(await meFor(db, await need(), await metaOf(db))); },
  async code({ req, need }) { await need(); return json({ code: codeFrom(req).match(/.{5}/g).join("-") }); },
  async board({ db, need }) {
    const u = await need(), meta = await metaOf(db), { month } = meta;
    const { results } = await db.prepare("SELECT u.id, u.name, COALESCE(p.n, 0) AS n, COALESCE(p.books, 0) AS books FROM users u LEFT JOIN progress p ON p.user = u.id AND p.month = ? WHERE u.show = 1 ORDER BY n DESC, COALESCE(p.reached, 0), u.made").bind(month).all();
    return json({ month, length: lengthOf(meta), people: results.map(r => ({ id: r.id, name: r.name, n: r.n, books: r.books, me: r.id === u.id })) });
  },
  async people({ db, need }) {
    const u = await need(), { owner } = await metaOf(db);
    if (owner !== u.id) throw new Fail(403, "Only the person who started the group can see this.");
    return json({ people: (await db.prepare("SELECT id, name FROM users WHERE id != ? ORDER BY lname").bind(u.id).all()).results });
  },
};

const SAFE = {
  "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY",
  "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
};
const file = (body, type, cache = "no-cache") => new Response(body, { headers: { "Content-Type": type, "Cache-Control": cache, ...SAFE } });
const png = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));

const route = async (req, env) => {
  const url = new URL(req.url), path = url.pathname;
  if (req.method === "GET") {
    if (path === "/") return file(PAGE, "text/html; charset=utf-8");
    if (path === "/app.js") return file(APP, "text/javascript; charset=utf-8");
    if (path === "/style.css") return file(STYLE, "text/css; charset=utf-8");
    if (path === "/sw.js") return file(WORKER, "text/javascript; charset=utf-8");
    if (path === "/manifest.webmanifest") return file(MANIFEST, "application/manifest+json");
    if (path === "/icon-192.png" || path === "/icon-512.png") return file(png(path.includes("192") ? ICON192 : ICON512), "image/png", "public, max-age=604800");
    const book = path.match(/^\/bible\/(\d{1,2})$/);
    if (book && FILES[+book[1]]) {
      const r = await fetch(TEXT + FILES[+book[1]] + ".json", { cf: { cacheEverything: true, cacheTtl: 2592000 } });
      if (!r.ok) throw new Fail(502, "The Bible text didn't load. Try again.");
      return new Response(r.body, { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=2592000", ...SAFE } });
    }
  }
  const widget = path.match(/^\/w\/([A-Z0-9]{24})$/), api = path.match(/^\/api\/([a-z]+)$/);
  if (!widget && !api) return new Response("Not found", { status: 404 });
  if (!env.DB) throw new Fail(500, "The database isn't connected yet. In Cloudflare, add a D1 database binding named DB to this Worker.");
  const db = env.DB;
  await setUp(db);
  if (widget && req.method === "GET") { // counts only, for the Home screen widget. It can change nothing
    const u = await db.prepare("SELECT id FROM users WHERE widget = ?").bind(widget[1]).first();
    if (!u) throw new Fail(404, "Not found");
    const meta = await metaOf(db), { month } = meta, p = await progressOf(db, u.id, month), next = nextOf(p.bits, p.last);
    return json({ month, length: lengthOf(meta), chapters: p.n, books: p.books, next: next < 0 ? null : next, log: Object.fromEntries(Object.entries(JSON.parse(p.log)).sort().slice(-7)) });
  }
  const need = async () => { const u = await userOf(req, db); if (!u) throw new Fail(401, "Sign in again to go on."); return u; };
  if (req.method === "GET" && Object.hasOwn(GETS, api?.[1])) return GETS[api[1]]({ req, db, need });
  if (req.method === "POST" && Object.hasOwn(POSTS, api?.[1])) {
    if (req.headers.get("Origin") !== url.origin || !(req.headers.get("Content-Type") ?? "").startsWith("application/json")) throw new Fail(403, "Open the app itself to do this.");
    const text = await req.text();
    if (text.length > 20000) throw new Fail(413, "Too much at once.");
    let body; try { body = JSON.parse(text); } catch { throw new Fail(400, "That didn't come through. Try again."); }
    if (!body || typeof body !== "object") throw new Fail(400, "That didn't come through. Try again.");
    return POSTS[api[1]]({ req, db, body, need, today: isDay(body.day) ? body.day : new Date().toISOString().slice(0, 10) });
  }
  throw new Fail(404, "Not found");
};

export default {
  async fetch(req, env) {
    try { return await route(req, env); }
    catch (e) {
      if (!(e instanceof Fail)) console.error(e);
      return json({ error: e instanceof Fail ? e.message : "Something went wrong on the server. Try again." }, {}, e.status ?? 500);
    }
  },
};
