// Makes app/src/test/facts.json by running the real src/app.js on made-up readers. Run it after changing facts(), nextOf() or the plan there: node android/facts.mjs
import { readFileSync, writeFileSync } from "node:fs";
const src = readFileSync(new URL("../src/app.js", import.meta.url), "utf8"), until = src.indexOf("// Marks go to the phone first");
const facts = new Function("me", "day", `const document = { querySelector: () => null }, localStorage = { getItem: () => null };
  ${src.slice(0, until).replace('"use strict";', "").replace("let me =", "let old =").replace(/const today = .*/, "const today = () => day;")}
  const f = facts(); return { n: f.n, books: f.books, next: f.next, goal: f.goal, pace: f.pace, chip: f.chip, ref: f.next < 0 ? "" : refOf(f.next), link: f.next < 0 ? "" : linkOf(f.next) };`);
let seed = 7; const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n, out = [];
for (const [month, length] of [["2027-01", 1], ["2027-02", 1], ["2027-11", 3], ["2027-01", 12], ["2028-02", 6]]) for (let i = 0; i < 16; i++) {
  const [y, m] = month.split("-").map(Number), day = new Date(Date.UTC(y, m - 1, rnd(length * 30 + 6) - 1)).toISOString().slice(0, 10), upto = rnd(1190), rate = 1 + rnd(5);
  const bits = Array.from({ length: 1189 }, (_, k) => (k < upto && (i % 2 || rnd(rate + 1)) ? "1" : "0")).join("");
  const me = { month, length, bits, last: i % 3 ? rnd(1189) : -1, log: { [day]: Math.min(rnd(60), [...bits].filter(x => x === "1").length) } };
  out.push({ day, me, ...facts(me, day) });
}
writeFileSync(new URL("app/src/test/facts.json", import.meta.url), JSON.stringify(out));
console.log(out.length + " cases");
