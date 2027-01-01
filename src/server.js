// Read Your Bible: one Cloudflare Worker with one D1 database, bound as DB.
// The tables are made on the first request. The page, its code and its style are put in by build.mjs.
/* __EMBED__ */

const ALL = 1189;
const TEXTS = { // one file a book, each fixed to one commit. Phones keep books for good, so a changed text needs a new name here
  kjv: "https://cdn.jsdelivr.net/gh/aruljohn/Bible-kjv@a9aa4e55afbb3e095f57e4b14cd1f22c5ee8d7c9/", // King James Version
  bsb: "https://cdn.jsdelivr.net/gh/NanaBoison-AI/readyourbible@6df74f00c5342f1542cf171eb5380da15b826d74/bsb/", // Berean Standard Bible, from the folder bsb in this repo
};
const FILES = "Genesis,Exodus,Leviticus,Numbers,Deuteronomy,Joshua,Judges,Ruth,1Samuel,2Samuel,1Kings,2Kings,1Chronicles,2Chronicles,Ezra,Nehemiah,Esther,Job,Psalms,Proverbs,Ecclesiastes,SongofSolomon,Isaiah,Jeremiah,Lamentations,Ezekiel,Daniel,Hosea,Joel,Amos,Obadiah,Jonah,Micah,Nahum,Habakkuk,Zephaniah,Haggai,Zechariah,Malachi,Matthew,Mark,Luke,John,Acts,Romans,1Corinthians,2Corinthians,Galatians,Ephesians,Philippians,Colossians,1Thessalonians,2Thessalonians,1Timothy,2Timothy,Titus,Philemon,Hebrews,James,1Peter,2Peter,1John,2John,3John,Jude,Revelation".split(",");
const SIZES = [50,40,27,36,34,24,21,4,31,24,22,25,29,36,10,13,10,42,150,31,12,8,66,52,5,48,12,14,3,9,1,4,7,3,3,3,2,14,4,28,16,24,21,28,16,16,13,6,6,4,4,5,3,6,4,3,1,13,5,5,3,5,1,1,1,22];
const MAX_PEOPLE = 500, MAX_GROUPS = 20; // people in a group, and groups for a person

class Fail extends Error { constructor(status, message) { super(message); this.status = status; } }

let ready;
const addColumn = (db, sql) => db.prepare("ALTER TABLE " + sql).run().catch(e => { if (!/duplicate column/i.test(String(e))) throw e; });
const setUp = db => (ready ??= (async () => {
  await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT NOT NULL, lname TEXT NOT NULL UNIQUE, code_hash TEXT NOT NULL UNIQUE, widget TEXT NOT NULL UNIQUE, show INTEGER NOT NULL DEFAULT 0, made INTEGER NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS progress (user TEXT NOT NULL, month TEXT NOT NULL, bits TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, books INTEGER NOT NULL DEFAULT 0, log TEXT NOT NULL DEFAULT '{}', reached INTEGER NOT NULL DEFAULT 0, rev INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user, month))"),
    db.prepare("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS reading_groups (id TEXT PRIMARY KEY, name TEXT NOT NULL, owner TEXT NOT NULL, invite TEXT NOT NULL UNIQUE, made INTEGER NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS members (grp TEXT NOT NULL, user TEXT NOT NULL, joined INTEGER NOT NULL, PRIMARY KEY (grp, user))"),
    db.prepare("CREATE INDEX IF NOT EXISTS members_user ON members (user)"),
  ]);
  await addColumn(db, "progress ADD COLUMN last INTEGER NOT NULL DEFAULT -1"); // the chapter marked last, for Up next
  await addColumn(db, "users ADD COLUMN month TEXT NOT NULL DEFAULT ''"); // each person's own plan. '' is someone from when there was one group
  await addColumn(db, "users ADD COLUMN length INTEGER NOT NULL DEFAULT 1");
  await moveIn(db);
})().catch(e => { ready = undefined; throw e; }));

// There used to be one group, kept in meta, and it held the plan. Its people become members of a normal group with the same invite, and each gets that plan as their own.
// Only touches people whose month is '', so it is safe to run again, and it also takes in anyone who joined through the old version meanwhile.
const moveIn = db => db.batch([
  db.prepare("INSERT OR IGNORE INTO reading_groups (id, name, owner, invite, made) SELECT 'FIRST', name || '''s group', id, COALESCE((SELECT v FROM meta WHERE k = 'invite'), ?), made FROM users WHERE month = '' ORDER BY id = COALESCE((SELECT v FROM meta WHERE k = 'owner'), '') DESC, made LIMIT 1").bind(random(10)),
  db.prepare("INSERT OR IGNORE INTO members (grp, user, joined) SELECT 'FIRST', id, made FROM users WHERE month = ''"),
  db.prepare("UPDATE users SET month = COALESCE((SELECT v FROM meta WHERE k = 'month'), ?), length = COALESCE((SELECT CAST(v AS INTEGER) FROM meta WHERE k = 'length'), 1) WHERE month = ''").bind(new Date().toISOString().slice(0, 7)),
]);

const LETTERS = "ABCDEFGHJKMNPQRSTVWXYZ0123456789"; // 32, with no I, L, O, U
const random = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => LETTERS[b & 31]).join("");
const hash = async s => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, "0")).join("");

const inviteFrom = v => { const s = String(v ?? "").toUpperCase(); return (s.match(/JOIN=([A-Z0-9]+)/)?.[1] ?? s).replace(/[^A-Z0-9]/g, ""); }; // a code, or a whole link with one in it

const isMonth = m => typeof m === "string" && /^20\d\d-(0[1-9]|1[0-2])$/.test(m);
const isDay = d => typeof d === "string" && /^20\d\d-\d\d-\d\d$/.test(d) && Math.abs(Date.parse(d) - Date.now()) < 40 * 86400000; // late marks from a phone that was offline
const tidy = (v, max, empty) => {
  const name = String(v ?? "").normalize("NFC").replace(/[\p{Cc}\p{Cf}]/gu, "").replace(/\s+/g, " ").trim();
  if (!name) throw new Fail(400, empty);
  if ([...name].length > max) throw new Fail(400, "Use a name of " + max + " characters or fewer.");
  return name;
};
const cleanName = v => tidy(v, 24, "Enter the name your friends know you by."), groupName = v => tidy(v, 32, "Give the group a name.");
const booksIn = bits => { let at = 0, n = 0; for (const size of SIZES) { if (!bits.slice(at, at + size).includes("0")) n++; at += size; } return n; };

const cookie = (code, age) => `reader=${code}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
const codeFrom = req => (req.headers.get("Cookie") ?? "").match(/(?:^|;\s*)reader=([A-Z0-9]{20})(?:;|$)/)?.[1];
const userOf = async (req, db) => {
  const code = codeFrom(req); if (!code) return null;
  const find = async () => db.prepare("SELECT * FROM users WHERE code_hash = ?").bind(await hash(code)).first(), u = await find();
  if (u && !u.month) { await moveIn(db); return find(); } // joined through the old version while this one was starting
  return u;
};

const LENGTHS = [1, 3, 6, 12]; // months in a plan. "month" is the one that it starts in, and progress is kept by that
const lengthOf = u => (LENGTHS.includes(u.length) ? u.length : 1);
const nextOf = (bits, last) => { const on = bits.indexOf("0", Math.max(0, last)); return on < 0 ? bits.indexOf("0") : on; }; // goes on from the last chapter read, then back to what was left out

const json = (data, headers = {}, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers } });

const EMPTY = "0".repeat(ALL);
const progressOf = async (db, user, month) => (await db.prepare("SELECT * FROM progress WHERE user = ? AND month = ?").bind(user, month).first()) ?? { bits: EMPTY, n: 0, books: 0, log: "{}", rev: 0, last: -1 };

const groupsOf = async (db, user) => (await db.prepare("SELECT g.id, g.name, g.invite, g.owner = ?1 AS owner, (SELECT COUNT(*) FROM members WHERE grp = g.id) AS people FROM members m JOIN reading_groups g ON g.id = m.grp WHERE m.user = ?1 ORDER BY m.joined, m.rowid").bind(user).all()).results.map(g => ({ ...g, owner: !!g.owner }));
const meFor = async (db, id) => {
  const u = await db.prepare("SELECT * FROM users WHERE id = ?").bind(id).first(), p = await progressOf(db, id, u.month);
  return { id, name: u.name, month: u.month, length: lengthOf(u), widget: u.widget, groups: await groupsOf(db, id), bits: p.bits, last: p.last, log: JSON.parse(p.log) };
};

// Two people in a group never have the same name. Across groups they can, so lname ends in the id, except for people from when there was one group
const SAME = "(u.lname = ?1 OR u.lname = ?1 || char(10) || u.id)", lnameOf = (name, id) => name.toLowerCase() + "\n" + id;
const groupBy = async (db, invite) => {
  const g = invite && await db.prepare("SELECT g.*, (SELECT COUNT(*) FROM members WHERE grp = g.id) AS people FROM reading_groups g WHERE invite = ?").bind(invite).first();
  if (!g) throw new Fail(403, invite ? "That invite isn't right, or it has been replaced. Ask your friend to send it again." : "Paste the invite link or code from your friend.");
  return g;
};
const canJoin = async (db, g, name) => {
  if (g.people >= MAX_PEOPLE) throw new Fail(403, "This group is full.");
  return !(await db.prepare("SELECT 1 AS x FROM members m JOIN users u ON u.id = m.user WHERE m.grp = ?2 AND " + SAME).bind(name.toLowerCase(), g.id).first());
};
const addMember = (db, g, user) => db.prepare("INSERT OR IGNORE INTO members (grp, user, joined) SELECT id, ?, ? FROM reading_groups WHERE id = ?").bind(user, Date.now(), g.id);
const roomForOne = async (db, user) => { if ((await db.prepare("SELECT COUNT(*) AS n FROM members WHERE user = ?").bind(user).first()).n >= MAX_GROUPS) throw new Fail(403, "You can be in " + MAX_GROUPS + " groups at most. Leave one first."); };
// Takes someone out of a group, or out of all. The longest-standing member takes over from an owner, and a group with nobody left goes
const takeOut = (db, user, grp) => [
  grp ? db.prepare("DELETE FROM members WHERE user = ? AND grp = ?").bind(user, grp) : db.prepare("DELETE FROM members WHERE user = ?").bind(user),
  db.prepare("UPDATE reading_groups SET owner = (SELECT user FROM members WHERE grp = reading_groups.id ORDER BY joined, rowid LIMIT 1) WHERE owner = ?1 AND NOT EXISTS (SELECT 1 FROM members WHERE grp = reading_groups.id AND user = ?1) AND EXISTS (SELECT 1 FROM members WHERE grp = reading_groups.id)").bind(user),
  db.prepare("DELETE FROM reading_groups WHERE owner = ? AND NOT EXISTS (SELECT 1 FROM members WHERE grp = reading_groups.id)").bind(user),
];
const memberOf = async (db, user, grp) => {
  const g = await db.prepare("SELECT g.* FROM reading_groups g JOIN members m ON m.grp = g.id WHERE g.id = ? AND m.user = ?").bind(String(grp ?? ""), user).first();
  if (!g) throw new Fail(404, "You're not in this group.");
  return g;
};

const POSTS = {
  async join({ db, body, today }) { // a new account. An invite is optional, and puts them in that group
    const name = cleanName(body.name), invite = inviteFrom(body.invite), g = invite ? await groupBy(db, invite) : null;
    if (g && !(await canJoin(db, g, name))) throw new Fail(409, "Someone in the group already uses that name. Try another.");
    const [y, m, d] = today.split("-").map(Number); // after the 20th the plan is the next month. With an invite, it is the plan of whoever runs the group
    const plan = (g && await db.prepare("SELECT month, length FROM users WHERE id = ? AND month != ''").bind(g.owner).first()) ?? { month: new Date(Date.UTC(y, m - 1 + (d > 20 ? 1 : 0), 1)).toISOString().slice(0, 7), length: 1 };
    const id = random(12), code = random(20);
    await db.batch([
      db.prepare("INSERT INTO users (id, name, lname, code_hash, widget, show, made, month, length) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)").bind(id, name, lnameOf(name, id), await hash(code), random(24), Date.now(), plan.month, lengthOf(plan)),
      ...(g ? [addMember(db, g, id)] : [])]);
    return json(await meFor(db, id), { "Set-Cookie": cookie(code, 34560000) });
  },
  async signin({ db, body }) {
    const code = String(body.code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const u = code.length === 20 ? await db.prepare("SELECT id, month FROM users WHERE code_hash = ?").bind(await hash(code)).first() : null;
    if (!u) throw new Fail(403, "That code doesn't match anyone here. Check it and try again.");
    if (!u.month) await moveIn(db);
    return json(await meFor(db, u.id), { "Set-Cookie": cookie(code, 34560000) });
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
    const u = await need(), name = cleanName(body.name);
    if (await db.prepare("SELECT 1 AS x FROM members mine JOIN members m ON m.grp = mine.grp JOIN users u ON u.id = m.user WHERE mine.user = ?2 AND u.id != ?2 AND " + SAME).bind(name.toLowerCase(), u.id).first()) throw new Fail(409, "Someone in one of your groups already uses that name. Try another.");
    await db.prepare("UPDATE users SET name = ?, lname = ? WHERE id = ?").bind(name, lnameOf(name, u.id), u.id).run();
    return json({ name });
  },
  async plan({ db, body, need }) { // each person's own
    const u = await need(), { month = u.month, length = lengthOf(u) } = body;
    if (!isMonth(month)) throw new Fail(400, "Pick a month.");
    if (!LENGTHS.includes(length)) throw new Fail(400, "Pick a plan length.");
    await db.prepare("UPDATE users SET month = ?, length = ? WHERE id = ?").bind(month, length, u.id).run();
    return json(await meFor(db, u.id));
  },
  async newgroup({ db, body, need }) {
    const u = await need(), name = groupName(body.name), id = random(12);
    await roomForOne(db, u.id);
    await db.batch([
      db.prepare("INSERT INTO reading_groups (id, name, owner, invite, made) VALUES (?, ?, ?, ?, ?)").bind(id, name, u.id, random(10), Date.now()),
      addMember(db, { id }, u.id)]);
    return json({ group: id, me: await meFor(db, u.id) });
  },
  async joingroup({ db, body, need }) { // someone who has an account already
    const u = await need(), g = await groupBy(db, inviteFrom(body.invite));
    if (!(await db.prepare("SELECT 1 AS x FROM members WHERE grp = ? AND user = ?").bind(g.id, u.id).first())) {
      await roomForOne(db, u.id);
      if (!(await canJoin(db, g, u.name))) throw new Fail(409, "Someone in that group is called " + u.name + " too. Change your name under You, then join.");
      await addMember(db, g, u.id).run();
    }
    return json({ group: g.id, me: await meFor(db, u.id) });
  },
  async leavegroup({ db, body, need }) { // the account and the reading stay
    const u = await need(), g = await memberOf(db, u.id, body.group);
    await db.batch(takeOut(db, u.id, g.id));
    return json(await meFor(db, u.id));
  },
  async group({ db, body, need }) { // only for the person who runs the group
    const u = await need(), g = await memberOf(db, u.id, body.group);
    if (g.owner !== u.id) throw new Fail(403, "Only the person who runs the group can change this.");
    if (body.name !== undefined) await db.prepare("UPDATE reading_groups SET name = ? WHERE id = ?").bind(groupName(body.name), g.id).run();
    if (body.newInvite === true) await db.prepare("UPDATE reading_groups SET invite = ? WHERE id = ?").bind(random(10), g.id).run();
    if (typeof body.remove === "string" && body.remove !== u.id) await db.prepare("DELETE FROM members WHERE grp = ? AND user = ?").bind(g.id, body.remove).run(); // out of this group only
    return json(await meFor(db, u.id));
  },
  async signout() { return json({}, { "Set-Cookie": cookie("", 0) }); },
  async leave({ db, need }) { // erases the person and all their progress
    const u = await need();
    await db.batch([...takeOut(db, u.id), db.prepare("DELETE FROM progress WHERE user = ?").bind(u.id), db.prepare("DELETE FROM users WHERE id = ?").bind(u.id)]);
    return json({}, { "Set-Cookie": cookie("", 0) });
  },
};

const GETS = {
  async start({ req, db, url }) { // what an invite opens, before joining
    const invite = inviteFrom(url.searchParams.get("join")), g = invite ? await groupBy(db, invite).catch(e => { if (e instanceof Fail) return null; throw e; }) : null, u = g && await userOf(req, db);
    return json({ given: !!invite, valid: !!g, ...(g && { name: g.name, people: g.people }), ...(u && await db.prepare("SELECT grp AS member FROM members WHERE grp = ? AND user = ?").bind(g.id, u.id).first()) });
  },
  async me({ db, need }) { return json(await meFor(db, (await need()).id)); },
  async code({ req, need }) { await need(); return json({ code: codeFrom(req).match(/.{5}/g).join("-") }); },
  async board({ db, need, url }) { // everyone in one group, each by their own plan. Only for its members
    const u = await need(), g = await memberOf(db, u.id, url.searchParams.get("group"));
    const { results } = await db.prepare("SELECT u.id, u.name, u.month, u.length, COALESCE(p.n, 0) AS n, COALESCE(p.books, 0) AS books FROM members m JOIN users u ON u.id = m.user LEFT JOIN progress p ON p.user = u.id AND p.month = u.month WHERE m.grp = ? ORDER BY n DESC, COALESCE(p.reached, 0), m.joined, m.rowid").bind(g.id).all();
    return json({ name: g.name, people: results.map(r => ({ ...r, length: lengthOf(r), me: r.id === u.id })) });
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
    const book = path.match(/^\/bible\/(?:(bsb)\/)?(\d{1,2})$/); // with no name it is the King James Version
    if (book && FILES[+book[2]]) {
      const r = await fetch(TEXTS[book[1] ?? "kjv"] + FILES[+book[2]] + ".json", { cf: { cacheEverything: true, cacheTtl: 2592000 } });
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
    const u = await db.prepare("SELECT * FROM users WHERE widget = ?").bind(widget[1]).first();
    if (!u) throw new Fail(404, "Not found");
    if (!u.month) { await moveIn(db); Object.assign(u, await db.prepare("SELECT month, length FROM users WHERE id = ?").bind(u.id).first()); }
    const { month } = u, p = await progressOf(db, u.id, month), next = nextOf(p.bits, p.last);
    return json({ month, length: lengthOf(u), chapters: p.n, books: p.books, next: next < 0 ? null : next, log: Object.fromEntries(Object.entries(JSON.parse(p.log)).sort().slice(-7)) });
  }
  const need = async () => { const u = await userOf(req, db); if (!u) throw new Fail(401, "Sign in again to go on."); return u; };
  if (req.method === "GET" && Object.hasOwn(GETS, api?.[1])) return GETS[api[1]]({ req, db, need, url });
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
