// Runs worker.js in Cloudflare's own local runtime with a real D1, and tries it as 3 people would.
import { Miniflare, Response } from "miniflare";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const mf = new Miniflare({ modules: true, script: readFileSync("worker.js", "utf8"), d1Databases: ["DB"], compatibilityDate: "2026-01-01", outboundService: r => new Response(JSON.stringify({ from: r.url })) });
const O = "https://app.test", day = new Date().toISOString().slice(0, 10);
const call = async (path, { body, who, origin = O } = {}) => {
  const r = await mf.dispatchFetch(O + path, { method: body ? "POST" : "GET", headers: { ...(body ? { "Content-Type": "application/json", Origin: origin } : {}), ...(who ? { Cookie: "reader=" + who } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const t = await r.text(); let d; try { d = JSON.parse(t); } catch { d = t; }
  return { s: r.status, d, code: r.headers.get("set-cookie")?.match(/reader=(\w+)/)?.[1] };
};
const post = (p, body, who, origin) => call("/api/" + p, { body: { day, ...body }, who, origin }), get = (p, who) => call("/api/" + p, { who });
let n = 0; const ok = (name, v) => { assert.ok(v, name); n++; };

ok("page", (await call("/")).s === 200);
const src = f => readFileSync("src/" + f, "utf8"), files = src("server.js").match(/const FILES = "(.*?)"/)[1].split(","), sizes = JSON.parse(src("server.js").match(/const SIZES = (\[.*?\])/)[1]);
ok("both translations load", /Bible-kjv@\w{40}\/1Samuel\.json$/.test((await call("/bible/8")).d.from) && /readyourbible@\w{40}\/bsb\/1Samuel\.json$/.test((await call("/bible/bsb/8")).d.from));
ok("no other books or translations", (await call("/bible/66")).s === 404 && (await call("/bible/bsb/66")).s === 404 && (await call("/bible/niv/0")).s === 404);
ok("the BSB has the same 1,189 chapters", files.every((f, i) => { const { chapters } = JSON.parse(readFileSync("bsb/" + f + ".json", "utf8")); return chapters.length === sizes[i] && chapters.every((c, k) => c.chapter === String(k + 1) && c.verses.length && c.verses.every((v, j) => v.verse === String(j + 1))); }));
const stories = JSON.parse((await call("/app.js")).d.match(/const STORIES = \((\[\[.*?\]\])\)\.map/)[1]), told = new Set(stories.flatMap(([a, z]) => Array.from({ length: z - a + 1 }, (_, k) => a + k)));
ok("every chapter is in a story", told.size === 1189 && stories.every(([a, z, t], i) => a >= 0 && z <= 1188 && t && (!i || a >= stories[i - 1][0])));
ok("signed out", (await get("me")).s === 401);
const a = await post("join", { name: " Ama  B ", day: "2026-12-31" }); ok("anyone signs up with no invite", a.s === 200 && a.d.name === "Ama B" && a.d.groups.length === 0);
ok("after the 20th: next month", a.d.month === "2027-01" && a.d.length === 1);
const b = await post("join", { name: "Kofi" }); ok("so does the next one, in no group", b.s === 200 && b.d.groups.length === 0);
ok("the same name is fine outside a group", (await post("join", { name: "KOFI" })).s === 200);
ok("empty and long names", (await post("join", { name: "  " })).s === 400 && (await post("join", { name: "x".repeat(25) })).s === 400);
ok("a wrong invite says so", (await post("join", { name: "Zed", invite: "NOPE" })).s === 403);
ok("another site can't post", (await post("mark", { month: "2027-01", add: [0] }, a.code, "https://evil.test")).s === 403);

// Groups
const M = { month: "2027-01" }, gen = Array.from({ length: 50 }, (_, i) => i);
await post("plan", { ...M, length: 3 }, a.code); await post("plan", M, b.code);
let r = await post("newgroup", { name: " Family " }, a.code); const fam = r.d.group, famInv = r.d.me.groups[0].invite;
ok("anyone creates a group and runs it", r.d.me.groups[0].name === "Family" && r.d.me.groups[0].owner && r.d.me.groups[0].people === 1);
ok("a group needs a name and an account", (await post("newgroup", { name: " " }, a.code)).s === 400 && (await post("newgroup", { name: "X" })).s === 401);
const c = await post("join", { name: "Esi", invite: "Join me. " + O + "/?join=" + famInv + "." }); ok("new person with an invite: in the group, on its plan", c.s === 200 && c.d.groups[0].id === fam && !c.d.groups[0].owner && c.d.month === "2027-01" && c.d.length === 3);
ok("no two with the same name in a group", (await post("join", { name: "ESI", invite: famInv })).s === 409);
const start = async (q, who) => (await get("start" + q, who)).d;
ok("an invite shows its group", (await start("?join=" + famInv)).name === "Family" && !(await start("?join=NOPE")).valid && !(await start("")).given);
ok("and whether you are in it", !(await start("?join=" + famInv, b.code)).member && (await start("?join=" + famInv, c.code)).member === fam);
await post("mark", { ...M, add: [7] }, b.code);
r = await post("joingroup", { invite: famInv.toLowerCase() }, b.code); ok("existing person joins and keeps reading and plan", r.d.group === fam && r.d.me.groups[0].people === 3 && r.d.me.bits[7] === "1" && r.d.me.length === 1);
ok("joining twice changes nothing", (await post("joingroup", { invite: famInv }, b.code)).d.me.groups.length === 1);
ok("wrong or no invite", (await post("joingroup", { invite: "NOPE" }, b.code)).s === 403 && (await post("joingroup", {}, b.code)).s === 403);
await post("mark", { ...M, remove: [7] }, b.code);
r = await post("newgroup", { name: "Church" }, b.code); const church = r.d.group, churchInv = r.d.me.groups[1].invite; ok("in several groups", r.d.me.groups.map(g => g.name + g.owner).join() === "Familyfalse,Churchtrue");
const e2 = await post("join", { name: "Esi", invite: churchInv }); ok("same name in another group", e2.s === 200);
ok("but not by joining later", (await post("joingroup", { invite: churchInv }, c.code)).s === 409 && (await post("settings", { name: "Esi M" }, c.code)).s === 200 && (await post("joingroup", { invite: churchInv }, c.code)).s === 200);
ok("nor by renaming", (await post("settings", { name: "esi" }, c.code)).s === 409 && (await post("settings", { name: "Esi m" }, c.code)).d.name === "Esi m");

// Reading
r = await post("mark", { ...M, add: gen }, a.code); ok("Genesis", r.d.bits.startsWith("1".repeat(50) + "0") && r.d.log[day] === 50);
r = await post("mark", { ...M, add: gen }, a.code); ok("twice counts once", r.d.log[day] === 50);
r = await post("mark", { ...M, remove: [49], add: [-1, 1189, "x", 2.5] }, a.code); ok("undo, bad numbers", r.d.log[day] === 49);
r = await post("mark", { ...M, add: gen.concat([50, 51]), before: true }, b.code); ok("earlier reading is not today's", !r.d.log[day]);
await Promise.all([60, 61, 62, 63].map(i => post("mark", { ...M, add: [i] }, b.code)));
ok("4 at once all count", [...(await get("me", b.code)).d.bits].filter(x => x === "1").length === 56);
await post("mark", { ...M, add: gen.concat(60, 61, 62, 63, 64, 65, 66) }, c.code);

// Rank boards
const board = async (g, who) => (await get("board?group=" + g, who)), names = async (g, who) => (await board(g, who)).d.people.map(p => p.name).join();
r = (await board(fam, a.code)).d; ok("everyone in the group, in order, with no opting in", r.people.map(p => p.name).join() === "Esi m,Kofi,Ama B" && r.people[1].n === 56 && r.people[1].books === 1 && r.people[2].books === 0 && r.people[2].me && r.people[2].length === 3);
ok("each group has its own", await names(church, b.code) === "Esi m,Kofi,Esi");
ok("only for its members", (await board(church, a.code)).s === 404 && (await board(fam)).s === 401 && (await board("")).s === 401 && (await get("board", a.code)).s === 404);
const w = await call("/w/" + a.d.widget); ok("widget", w.d.chapters === 49 && w.d.next === 49 && !("name" in w.d)); ok("widget link opens nothing else", (await get("me", a.d.widget.slice(0, 20))).s === 401);
const code = (await get("code", a.code)).d.code; ok("sign in elsewhere", (await post("signin", { code: code.toLowerCase() })).d.groups[0].name === "Family" && (await post("signin", { code: "WRONG" })).s === 403);

// Running and leaving a group
ok("only the one who runs it", (await post("group", { group: fam, name: "Mine" }, b.code)).s === 403 && (await post("group", { group: fam, remove: a.d.id }, b.code)).s === 403 && (await post("group", { group: church, name: "Mine" }, a.code)).s === 404);
ok("new name", (await post("group", { group: fam, name: "Our family" }, a.code)).d.groups[0].name === "Our family");
const inv = (await post("group", { group: fam, newInvite: true }, a.code)).d.groups[0].invite; ok("new invite", inv !== famInv && (await post("joingroup", { invite: famInv }, e2.code)).s === 403);
await post("group", { group: fam, remove: c.d.id }, a.code); r = (await get("me", c.code)).d; ok("removed from that group only, with reading kept", r.groups.map(g => g.id).join() === church && r.bits.startsWith("1".repeat(50)) && await names(fam, a.code) === "Kofi,Ama B");
r = await post("leavegroup", { group: fam }, a.code); ok("owner leaves a group: the next takes over, account and reading stay", r.d.groups.length === 0 && r.d.bits.startsWith("1".repeat(49)) && (await get("me", b.code)).d.groups[0].owner);
ok("can't leave or see it again", (await post("leavegroup", { group: fam }, a.code)).s === 404 && (await board(fam, a.code)).s === 404);
await post("leavegroup", { group: fam }, b.code); ok("the last one out ends the group", !(await start("?join=" + inv)).valid && (await get("me", b.code)).d.groups.map(g => g.id).join() === church);
for (let i = 0; i < 20; i++) r = await post("newgroup", { name: "G" + i }, a.code); ok("20 groups at most", r.s === 200 && (await post("newgroup", { name: "X" }, a.code)).s === 403 && (await post("joingroup", { invite: churchInv }, a.code)).s === 403);
await post("leave", {}, a.code); ok("account gone, with the groups nobody else is in", (await get("me", a.code)).s === 401 && !(await start("?join=" + r.d.me.groups[0].invite)).valid && (await call("/w/" + a.d.widget)).s === 404);
await post("leave", {}, e2.code); ok("others stay", await names(church, b.code) === "Esi m,Kofi");

// Each person's plan, and Up next. Kofi has read 0-51 and 60-63
const k = b.code, put = (add, more) => post("mark", { ...M, add, ...more }, k), link = async () => (await call("/w/" + b.d.widget)).d;
ok("change of month starts from 0, and back", (await post("plan", { month: "2027-02" }, k)).d.bits.indexOf("1") < 0 && (await board(church, c.code)).d.people[1].n === 0 && (await post("plan", M, k)).d.bits.startsWith("1"));
ok("nobody else's plan moves", (await get("me", c.code)).d.month === "2027-01" && (await get("me", c.code)).d.length === 3);
r = await put([929]); ok("last chapter read", r.d.last === 929 && (await link()).next === 930);
r = await put(undefined, { remove: [929] }); ok("taken back: that chapter is next", (await link()).next === 929);
await put([1188]); ok("after Revelation: back to what was left out", (await link()).next === 52);
await put([51]); ok("marked already: nothing moves", (await get("me", k)).d.last === 1188);
const before = (await get("me", k)).d.bits; r = await post("plan", { length: 12 }, k); ok("a year, same reading", r.d.length === 12 && r.d.bits === before && r.d.month === "2027-01" && (await link()).length === 12);
ok("no other lengths or months", (await post("plan", { length: 2 }, k)).s === 400 && (await post("plan", { month: "2027-13" }, k)).s === 400);
r = await put(Array.from({ length: 1189 }, (_, i) => i)); ok("whole Bible", !r.d.bits.includes("0") && (await link()).books === 66 && (await link()).next === null);

// A database from before Up next and from when there was one group, upgraded with its people, invite, plan and reading kept
const old = new Miniflare({ modules: true, script: readFileSync("worker.js", "utf8"), d1Databases: ["DB"], compatibilityDate: "2026-01-01" }), od = await old.getD1Database("DB"), code2 = "A".repeat(20);
const hash2 = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code2)))].map(x => x.toString(16).padStart(2, "0")).join("");
await od.exec("CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT NOT NULL, lname TEXT NOT NULL UNIQUE, code_hash TEXT NOT NULL UNIQUE, widget TEXT NOT NULL UNIQUE, show INTEGER NOT NULL DEFAULT 0, made INTEGER NOT NULL)");
await od.exec("CREATE TABLE progress (user TEXT NOT NULL, month TEXT NOT NULL, bits TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, books INTEGER NOT NULL DEFAULT 0, log TEXT NOT NULL DEFAULT '{}', reached INTEGER NOT NULL DEFAULT 0, rev INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user, month))");
await od.exec("CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)");
await od.exec(`INSERT INTO users VALUES ('u1','Nana','nana','${hash2}','${"W".repeat(24)}',1,1)`);
await od.exec(`INSERT INTO progress VALUES ('u1','2027-01','${"111" + "0".repeat(1186)}',3,0,'{"2027-01-01":3}',5,2)`);
await od.exec(`INSERT INTO users VALUES ('u0','Ato','ato','x','${"V".repeat(24)}',0,0)`);
await od.exec("INSERT INTO meta VALUES ('owner','u1'),('invite','ABC'),('month','2027-01'),('length','3')");
const oget = async (p, who = code2) => (await old.dispatchFetch(O + "/" + p, { headers: { Cookie: "reader=" + who } })).json();
const ow = await oget("w/" + "W".repeat(24)); ok("old widget link works first thing", ow.chapters === 3 && ow.month === "2027-01" && ow.length === 3 && ow.next === 3);
const o = await oget("api/me"); ok("old database upgraded", o.bits.startsWith("1110") && o.last === -1 && o.length === 3 && o.month === "2027-01");
ok("the one group is now a group like any other", o.groups.length === 1 && o.groups[0].name === "Nana's group" && o.groups[0].owner && o.groups[0].invite === "ABC" && o.groups[0].people === 2);
ok("with everyone on its rank board", (await oget("api/board?group=" + o.groups[0].id)).people.map(p => p.name + p.n).join() === "Nana3,Ato0");
const om = await (await old.dispatchFetch(O + "/api/mark", { method: "POST", headers: { Cookie: "reader=" + code2, Origin: O, "Content-Type": "application/json" }, body: JSON.stringify({ ...M, day, add: [3] }) })).json(); ok("and goes on", om.last === 3 && om.bits.startsWith("11110"));
// Someone joins through the old version of the Worker while the new one is already running
const code3 = "B".repeat(20), hash3 = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code3)))].map(x => x.toString(16).padStart(2, "0")).join("");
await od.exec(`INSERT INTO users (id, name, lname, code_hash, widget, show, made) VALUES ('u3','Efua','efua','${hash3}','${"U".repeat(24)}',0,9)`);
const o3 = await oget("api/me", code3); ok("taken in too, and nobody else changes", o3.month === "2027-01" && o3.length === 3 && o3.groups[0].people === 3 && !o3.groups[0].owner && (await oget("api/me")).groups[0].owner);
const opost = async (p, body, who) => (await old.dispatchFetch(O + "/api/" + p, { method: "POST", headers: { Cookie: "reader=" + who, Origin: O, "Content-Type": "application/json" }, body: JSON.stringify(body) })).status;
ok("old names still count as taken", await opost("join", { name: "NANA", invite: "abc" }, "") === 409);
await opost("leavegroup", { group: o.groups[0].id }, code3); ok("leaving holds", (await oget("api/me", code3)).groups.length === 0);
await old.dispose();
console.log(n + " checks passed");
await mf.dispose();
