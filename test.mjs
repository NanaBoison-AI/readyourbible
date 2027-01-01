// Runs worker.js in Cloudflare's own local runtime with a real D1, and tries it as 3 people would.
import { Miniflare } from "miniflare";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const mf = new Miniflare({ modules: true, script: readFileSync("worker.js", "utf8"), d1Databases: ["DB"], compatibilityDate: "2026-01-01" });
const O = "https://app.test", day = new Date().toISOString().slice(0, 10);
const call = async (path, { body, who, origin = O } = {}) => {
  const r = await mf.dispatchFetch(O + path, { method: body ? "POST" : "GET", headers: { ...(body ? { "Content-Type": "application/json", Origin: origin } : {}), ...(who ? { Cookie: "reader=" + who } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const t = await r.text(); let d; try { d = JSON.parse(t); } catch { d = t; }
  return { s: r.status, d, code: r.headers.get("set-cookie")?.match(/reader=(\w+)/)?.[1] };
};
const post = (p, body, who, origin) => call("/api/" + p, { body: { day, ...body }, who, origin }), get = (p, who) => call("/api/" + p, { who });
let n = 0; const ok = (name, v) => { assert.ok(v, name); n++; };

ok("page", (await call("/")).s === 200);
ok("signed out", (await get("me")).s === 401);
const a = await post("join", { name: " Ama  B ", show: true, day: "2026-12-31" }); ok("first joins with no invite", a.s === 200 && a.d.owner && a.d.name === "Ama B");
ok("after the 20th: next month", a.d.month === "2027-01");
ok("no invite, no entry", (await post("join", { name: "X" })).s === 403);
const b = await post("join", { name: "Kofi", invite: a.d.invite, show: true }), c = await post("join", { name: "Esi", invite: a.d.invite }); ok("invite as a whole link, or with a full stop", (await post("join", { name: "Abena", invite: "Join me. " + O + "/?join=" + a.d.invite + "." })).s === 200);
const no = await post("join", { name: "Zed" }), bad = await post("join", { name: "Zed", invite: "NOPE" }); ok("no invite and a wrong one say different things", no.s === 403 && bad.s === 403 && /need an invite/.test(no.d.error) && /replaced/.test(bad.d.error));
const st = async q => (await call("/api/start" + q)).d; ok("start page knows", (await st("")).group && !(await st("")).given && (await st("?join=" + a.d.invite)).valid && !(await st("?join=NOPE")).valid);
ok("friends join", b.s === 200 && c.s === 200 && !b.d.owner);
ok("same name", (await post("join", { name: "KOFI", invite: a.d.invite })).s === 409);
ok("empty and long names", (await post("join", { name: "  ", invite: a.d.invite })).s === 400 && (await post("join", { name: "x".repeat(25), invite: a.d.invite })).s === 400);
ok("another site can't post", (await post("mark", { month: "2027-01", add: [0] }, a.code, "https://evil.test")).s === 403);
const M = { month: "2027-01" }, gen = Array.from({ length: 50 }, (_, i) => i);
let r = await post("mark", { ...M, add: gen }, a.code); ok("Genesis", r.d.bits.startsWith("1".repeat(50) + "0") && r.d.log[day] === 50);
r = await post("mark", { ...M, add: gen }, a.code); ok("twice counts once", r.d.log[day] === 50);
r = await post("mark", { ...M, remove: [49], add: [-1, 1189, "x", 2.5] }, a.code); ok("undo, bad numbers", r.d.log[day] === 49);
r = await post("mark", { ...M, add: gen.concat([50, 51]), before: true }, b.code); ok("earlier reading is not today's", !r.d.log[day]);
await Promise.all([60, 61, 62, 63].map(i => post("mark", { ...M, add: [i] }, b.code)));
ok("4 at once all count", [...(await get("me", b.code)).d.bits].filter(x => x === "1").length === 56);
await post("mark", { ...M, add: gen.concat(60, 61, 62, 63, 64, 65, 66) }, c.code);
let board = (await get("board", c.code)).d.people; ok("only those who opted in, in order", board.map(p => p.name).join() === "Kofi,Ama B" && board[0].n === 56 && board[0].books === 1 && board[1].books === 0);
ok("board needs sign-in", (await get("board")).s === 401);
await post("settings", { show: true }, c.code); ok("opt in", (await get("board", a.code)).d.people[0].name === "Esi");
await post("settings", { show: false }, c.code); ok("opt out", (await get("board", a.code)).d.people.length === 2);
const w = await call("/w/" + a.d.widget); ok("widget", w.d.chapters === 49 && w.d.next === 49 && !("name" in w.d)); ok("widget link opens nothing else", (await get("me", a.d.widget.slice(0, 20))).s === 401);
const code = (await get("code", a.code)).d.code; ok("sign in elsewhere", (await post("signin", { code: code.toLowerCase() })).d.name === "Ama B" && (await post("signin", { code: "WRONG" })).s === 403);
ok("friends can't run the group", (await post("group", { month: "2027-02" }, b.code)).s === 403 && (await get("people", b.code)).s === 403);
ok("change of month", (await post("group", { month: "2027-02" }, a.code)).d.bits.indexOf("1") < 0 && (await post("group", { month: "2027-01" }, a.code)).d.bits.startsWith("1"));
r = await post("mark", { ...M, add: Array.from({ length: 1189 }, (_, i) => i) }, a.code); ok("whole Bible", !r.d.bits.includes("0") && (await call("/w/" + a.d.widget)).d.books === 66 && (await call("/w/" + a.d.widget)).d.next === null);
const inv = (await post("group", { newInvite: true }, a.code)).d.invite; ok("new invite", inv !== a.d.invite && (await post("join", { name: "Yaw", invite: a.d.invite })).s === 403);
await post("group", { remove: c.d.id }, a.code); ok("removed", (await get("me", c.code)).s === 401);
await post("leave", {}, a.code); ok("owner leaves, next one takes over", (await get("me", a.code)).s === 401 && (await get("me", b.code)).d.owner);
const k = b.code, put = (add, more) => post("mark", { ...M, add, ...more }, k), link = async () => (await call("/w/" + b.d.widget)).d; // Up next and the plan length. Kofi has read 0-51 and 60-63
r = await put([929]); ok("last chapter read", r.d.last === 929 && (await link()).next === 930);
r = await put(undefined, { remove: [929] }); ok("taken back: that chapter is next", (await link()).next === 929);
await put([1188]); ok("after Revelation: back to what was left out", (await link()).next === 52);
await put([51]); ok("marked already: nothing moves", (await get("me", k)).d.last === 1188);
ok("plan of 1 month at first", (await get("me", k)).d.length === 1 && (await link()).length === 1);
const before = (await get("me", k)).d.bits; r = await post("group", { length: 12 }, k); ok("a year, same reading", r.d.length === 12 && r.d.bits === before && r.d.month === "2027-01" && (await link()).length === 12 && (await get("board", k)).d.length === 12);
ok("no other lengths", (await post("group", { length: 2 }, k)).s === 400);
// A database from before Up next existed is upgraded with its reading kept
const old = new Miniflare({ modules: true, script: readFileSync("worker.js", "utf8"), d1Databases: ["DB"], compatibilityDate: "2026-01-01" }), od = await old.getD1Database("DB"), code2 = "A".repeat(20);
const hash2 = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code2)))].map(x => x.toString(16).padStart(2, "0")).join("");
await od.exec("CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT NOT NULL, lname TEXT NOT NULL UNIQUE, code_hash TEXT NOT NULL UNIQUE, widget TEXT NOT NULL UNIQUE, show INTEGER NOT NULL DEFAULT 0, made INTEGER NOT NULL)");
await od.exec("CREATE TABLE progress (user TEXT NOT NULL, month TEXT NOT NULL, bits TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, books INTEGER NOT NULL DEFAULT 0, log TEXT NOT NULL DEFAULT '{}', reached INTEGER NOT NULL DEFAULT 0, rev INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user, month))");
await od.exec("CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)");
await od.exec(`INSERT INTO users VALUES ('u1','Nana','nana','${hash2}','${"W".repeat(24)}',1,1)`);
await od.exec(`INSERT INTO progress VALUES ('u1','2027-01','${"111" + "0".repeat(1186)}',3,0,'{"2027-01-01":3}',5,2)`);
await od.exec("INSERT INTO meta VALUES ('owner','u1'),('invite','ABC'),('month','2027-01')");
const o = await (await old.dispatchFetch(O + "/api/me", { headers: { Cookie: "reader=" + code2 } })).json(); ok("old database upgraded", o.bits.startsWith("1110") && o.last === -1 && o.length === 1 && o.owner);
const om = await (await old.dispatchFetch(O + "/api/mark", { method: "POST", headers: { Cookie: "reader=" + code2, Origin: O, "Content-Type": "application/json" }, body: JSON.stringify({ ...M, day, add: [3] }) })).json(); ok("and goes on", om.last === 3 && om.bits.startsWith("11110"));
await old.dispose();
console.log(n + " checks passed");
await mf.dispose();
