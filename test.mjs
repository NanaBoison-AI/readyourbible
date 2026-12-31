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
const b = await post("join", { name: "Kofi", invite: a.d.invite, show: true }), c = await post("join", { name: "Esi", invite: a.d.invite }); ok("friends join", b.s === 200 && c.s === 200 && !b.d.owner);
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
console.log(n + " checks passed");
await mf.dispose();
