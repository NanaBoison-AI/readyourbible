"use strict";
const NAMES = "Genesis|Exodus|Leviticus|Numbers|Deuteronomy|Joshua|Judges|Ruth|1 Samuel|2 Samuel|1 Kings|2 Kings|1 Chronicles|2 Chronicles|Ezra|Nehemiah|Esther|Job|Psalms|Proverbs|Ecclesiastes|Song of Solomon|Isaiah|Jeremiah|Lamentations|Ezekiel|Daniel|Hosea|Joel|Amos|Obadiah|Jonah|Micah|Nahum|Habakkuk|Zephaniah|Haggai|Zechariah|Malachi|Matthew|Mark|Luke|John|Acts|Romans|1 Corinthians|2 Corinthians|Galatians|Ephesians|Philippians|Colossians|1 Thessalonians|2 Thessalonians|1 Timothy|2 Timothy|Titus|Philemon|Hebrews|James|1 Peter|2 Peter|1 John|2 John|3 John|Jude|Revelation".split("|");
const SIZES = [50,40,27,36,34,24,21,4,31,24,22,25,29,36,10,13,10,42,150,31,12,8,66,52,5,48,12,14,3,9,1,4,7,3,3,3,2,14,4,28,16,24,21,28,16,16,13,6,6,4,4,5,3,6,4,3,1,13,5,5,3,5,1,1,1,22];
let sum = 0;
const BOOKS = NAMES.map((name, i) => ({ i, name, size: SIZES[i], from: (sum += SIZES[i]) - SIZES[i] }));
const ALL = sum;
const placeOf = i => { const b = BOOKS.findLast(b => b.from <= i); return { b, c: i - b.from + 1 }; };
const refOf = i => { const { b, c } = placeOf(i); return (b.name === "Psalms" ? "Psalm" : b.name) + " " + c; };
const linkOf = i => { const { b, c } = placeOf(i); return "#/read/" + b.i + "/" + c; };

// Saved on the phone, so that the app opens with no signal
const saved = { get(k, or) { try { return JSON.parse(localStorage.getItem(k)) ?? or; } catch { return or; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }, clear() { try { localStorage.clear(); } catch {} } };
let me = saved.get("me", null), queue = saved.get("queue", []), session = 0;
const keep = () => { saved.set("me", me); saved.set("queue", queue); };

const $ = s => document.querySelector(s), view = $("#view");
const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "p") e.style.setProperty("--p", v);
    else if (k === "top") e.style.top = v;
    else if (k in e && k !== "list") e[k] = v; else e.setAttribute(k, v);
  }
  e.append(...kids.flat(9).filter(x => x !== null && x !== undefined && x !== false));
  return e;
};
const show = (...kids) => view.replaceChildren(...kids.flat(9).filter(Boolean));
let hush;
const toast = t => { $("#toast").textContent = t; $("#toast").classList.add("on"); clearTimeout(hush); hush = setTimeout(() => $("#toast").classList.remove("on"), 3200); };

const NO_SIGNAL = "No connection. Check your internet and try again.";
const api = async (path, body) => {
  let r;
  try { r = await fetch("/api/" + path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}); }
  catch { throw Object.assign(new Error(NO_SIGNAL), { offline: true }); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401) { me = null; saved.set("me", null); draw(); }
    throw Object.assign(new Error(data.error ?? "Something went wrong. Try again."), { status: r.status });
  }
  return data;
};

// Days
const pad = n => String(n).padStart(2, "0");
const today = () => { const d = new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };
const dayNo = s => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d ?? 1) / 86400000; };
const daysIn = m => { const [y, n] = m.split("-").map(Number); return new Date(Date.UTC(y, n, 0)).getUTCDate(); };
const monthName = (m, year) => new Intl.DateTimeFormat("en", { month: "long", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" }).format(new Date(m + "-01T00:00Z"));
const share = (n, all) => (n <= 0 ? 0 : n >= all ? 100 : Math.min(99, Math.max(1, Math.round(n / all * 100))));
const count = (n, one) => n + " " + one + (n === 1 ? "" : "s");

const isRead = i => me.bits[i] === "1";
const readIn = b => { let n = 0; for (let i = b.from; i < b.from + b.size; i++) if (isRead(i)) n++; return n; };
const facts = () => {
  const n = [...me.bits].filter(x => x === "1").length, books = BOOKS.filter(b => readIn(b) === b.size).length, next = me.bits.indexOf("0"), t = me.log[today()] ?? 0;
  const day = dayNo(today()) - dayNo(me.month) + 1, days = daysIn(me.month);
  const goal = Math.ceil((ALL - Math.max(0, n - t)) / (day < 1 ? days : Math.max(1, days - day + 1)));
  const name = monthName(me.month);
  const when = n >= ALL ? "You have read the whole Bible." : day < 1 ? name + " starts " + (day === 0 ? "tomorrow" : "in " + (1 - day) + " days") + ". The plan is " + goal + " chapters a day."
    : day > days ? name + " is over. Keep going, " + count(ALL - n, "chapter") + " left." : name + ", day " + day + " of " + days + ". " + t + " of " + goal + " chapters read today.";
  return { n, books, next, when };
};

// Marks go to the phone first and to the server when there is a connection
const applyMark = m => {
  if (!me || m.month !== me.month) return;
  const bits = [...me.bits]; let d = 0;
  for (const i of m.add ?? []) if (bits[i] === "0") { bits[i] = "1"; d++; }
  for (const i of m.remove ?? []) if (bits[i] === "1") { bits[i] = "0"; d--; }
  me.bits = bits.join("");
  if (!m.before && d) me.log[m.day] = Math.max(0, (me.log[m.day] ?? 0) + d);
};
const mark = m => { m = { month: me.month, day: today(), ...m }; applyMark(m); queue.push(m); keep(); send(); };
let sending = false;
const send = async () => {
  if (sending || !me || !queue.length) return;
  sending = true;
  const mine = session;
  try {
    while (queue.length && mine === session) {
      let r = null;
      try { r = await api("mark", queue[0]); }
      catch (e) { if (e.status === 400 || e.status === 413) toast(e.message); else throw e; } // a mark that the server will never take does not block the rest
      if (mine !== session) break;
      const sent = queue.shift();
      if (r && me && sent.month === me.month) { me.bits = r.bits; me.log = r.log; queue.forEach(applyMark); }
      keep();
    }
  } catch { /* goes out with the next try */ } finally { sending = false; }
};
const refresh = async () => {
  if (!me) return;
  await send();
  const mine = session;
  const fresh = await api("me").catch(() => null);
  if (!fresh || mine !== session) return;
  const same = fresh.bits === me.bits && fresh.month === me.month && fresh.show === me.show && fresh.name === me.name;
  me = fresh; queue.forEach(applyMark); keep();
  if (!same && !location.hash.startsWith("#/read") && !["INPUT", "SELECT"].includes(document.activeElement?.tagName)) draw(false);
};
const enter = data => { session++; me = data; queue = []; keep(); history.replaceState(null, "", "/#/"); draw(); };
const forget = () => { session++; me = null; queue = []; saved.clear(); history.replaceState(null, "", "/#/"); draw(); };

const textCache = new Map();
const textOf = async i => {
  if (textCache.has(i)) return textCache.get(i);
  const r = await fetch("/bible/" + i).catch(() => null);
  if (!r?.ok) throw new Error(r ? "This chapter didn't load. Try again." : "No connection, and this book isn't saved on your phone yet.");
  const t = await r.json(); textCache.set(i, t); return t;
};

// A form: runs, holds its button meanwhile, and says what went wrong under it
const form = (run, ...kids) => {
  const error = h("p", { className: "error", role: "alert" });
  const f = h("form", { onsubmit: async e => { e.preventDefault(); const b = f.querySelector("[type=submit]"); b.disabled = true; error.textContent = ""; try { await run(f); } catch (x) { error.textContent = x.message; } b.disabled = false; } }, kids, error);
  return f;
};
const field = (name, label, props) => [h("label", { htmlFor: name }, label), h("input", { type: "text", id: name, name, autocomplete: "off", ...props })];
const checkbox = (props, title, more) => h("label", { className: "check" }, h("input", { type: "checkbox", ...props }), h("span", {}, h("b", {}, title), h("span", { className: "soft" }, more)));

const SHOW = ["Show me on the rank board", "Everyone in the group sees your name and how far you are. You can turn this off at any time."];

const Join = () => {
  const invite = new URLSearchParams(location.search).get("join") ?? "";
  show(
    h("h1", {}, "Genesis to Revelation in one month"),
    h("p", { className: "soft", style: "margin-top:14px" }, "Read here, and every chapter is marked for you. 1,189 chapters, 66 books, King James Version."),
    form(async f => enter(await api("join", { name: f.name.value, show: f.show.checked, invite, day: today() })),
      field("name", "Your name", { maxLength: 24, autocomplete: "nickname", required: true }),
      checkbox({ name: "show" }, ...SHOW),
      h("button", { className: "main wide", type: "submit" }, "Start reading")),
    h("h2", {}, "Already reading on another device?"),
    form(async f => enter(await api("signin", { code: f.code.value })),
      field("code", "Your sign-in code", { autocapitalize: "characters", spellcheck: false, required: true }),
      h("p", { className: "soft small", style: "margin-top:8px" }, "On the other device, open You, then Show my sign-in code."),
      h("button", { className: "wide", type: "submit" }, "Sign in")));
};

const Home = () => {
  const f = facts(), part = (n, all) => [h("b", {}, n.toLocaleString("en")), h("span", { className: "num" }, share(n, all) + "%")];
  const left = (n, all) => [h("b", {}, (all - n).toLocaleString("en")), h("span", { className: "num" }, 100 - share(n, all) + "%")];
  const list = (title, books) => [h("h2", {}, title), h("ul", { className: "books" }, books.map(b => { const r = readIn(b); return h("li", {}, h("a", { href: "#/book/" + b.i, className: r === b.size ? "full" : "" }, h("span", { className: "title", p: r / b.size }, b.name), h("span", { className: "soft num" }, r + " of " + b.size))); }))];
  show(
    h("p", { className: "when" }, f.when),
    h("section", { className: "next" }, f.next < 0 ? h("h1", {}, "Finished") : [h("h1", {}, refOf(f.next)), h("a", { className: "button main wide", href: linkOf(f.next) }, "Read " + refOf(f.next))]),
    h("table", { className: "sums" },
      h("thead", {}, h("tr", {}, h("th", {}), h("th", { scope: "col" }, "Read"), h("th", { scope: "col" }, "Left"))),
      h("tbody", {}, [["Chapters", f.n, ALL], ["Books", f.books, 66]].map(([name, n, all]) => h("tr", {}, h("th", { scope: "row" }, name), h("td", {}, h("span", { className: n ? "done" : "" }, part(n, all))), h("td", {}, left(n, all)))))),
    list("Old Testament", BOOKS.slice(0, 39)), list("New Testament", BOOKS.slice(39)));
};

const Book = i => {
  const b = BOOKS[i]; if (!b) return go("#/");
  const full = readIn(b) === b.size, all = Array.from({ length: b.size }, (_, k) => b.from + k);
  show(h("div", { className: "top" }, h("a", { href: "#/" }, "All books")),
    h("h1", {}, b.name), h("p", { className: "soft num", style: "margin-top:8px" }, readIn(b) + " of " + count(b.size, "chapter") + " read"),
    h("div", { className: "chapters" }, all.map((x, k) => h("a", { href: linkOf(x), className: isRead(x) ? "is" : "", "aria-label": "Chapter " + (k + 1) + (isRead(x) ? ", read" : "") }, k + 1))),
    h("button", { onclick: () => { mark(full ? { remove: all } : { add: all.filter(x => !isRead(x)) }); Book(i); } }, full ? "Mark " + b.name + " as not read" : "Mark all of " + b.name + " as read"));
};

const Chapter = async (bi, c) => {
  const b = BOOKS[bi]; if (!b || !(c >= 1 && c <= b.size)) return go("#/");
  const i = b.from + c - 1, here = location.hash, sizes = [17, 19, 22, 26], body = h("div", { className: "text" }, h("p", { className: "soft" }, "Loading"));
  const setSize = s => document.documentElement.style.setProperty("--size", s + "px");
  setSize(saved.get("size", 19));
  const resize = () => { const s = sizes[(sizes.indexOf(saved.get("size", 19)) + 1) % sizes.length]; saved.set("size", s); setSize(s); };
  const end = h("div", { className: "end" });
  const foot = () => {
    const next = i + 1 < ALL ? i + 1 : null, was = isRead(i);
    end.replaceChildren(...[
      h("button", { className: "main wide", onclick: () => { if (!was) mark({ add: [i] }); if (next === null) go("#/"); else go(linkOf(next)); } }, next === null ? (was ? "Back to all books" : "Finish the Bible") : (was ? "Next: " : "Done, next: ") + refOf(next)),
      was ? h("button", { onclick: () => { mark({ remove: [i] }); foot(); } }, "Mark as not read") : h("button", { onclick: () => { mark({ add: [i] }); go("#/"); } }, "Done for now"),
      i > 0 && h("a", { className: "button", href: linkOf(i - 1) }, "Back to " + refOf(i - 1))].filter(Boolean));
  };
  show(h("div", { className: "top" }, h("a", { href: "#/book/" + bi }, "Chapters"), h("button", { onclick: resize, "aria-label": "Change text size" }, "Text size")), h("h1", {}, h("span", { className: isRead(i) ? "done" : "" }, refOf(i))), body);
  try {
    const t = await textOf(bi);
    if (location.hash !== here) return;
    body.replaceChildren(...t.chapters[c - 1].verses.map(v => h("p", {}, h("sup", {}, v.verse), v.text)));
    foot(); view.append(end);
    if (c > b.size - 3 && bi < 65) textOf(bi + 1).catch(() => {}); // the next book is ready before it is needed
  } catch (e) {
    if (location.hash === here) body.replaceChildren(h("p", {}, e.message), h("button", { onclick: () => Chapter(bi, c) }, "Try again"));
  }
};

const inviteLink = () => location.origin + "/?join=" + me.invite;
const copy = async (text, said) => { try { await navigator.clipboard.writeText(text); toast(said); } catch { prompt("Copy this:", text); } };
const invite = async () => {
  const data = { title: "Bible in a Month", text: "Read the Bible with me, Genesis to Revelation in " + monthName(me.month) + ".", url: inviteLink() };
  if (navigator.share) { try { await navigator.share(data); return; } catch (e) { if (e.name === "AbortError") return; } }
  copy(inviteLink(), "Invite link copied");
};
const setShow = async on => { const r = await api("settings", { show: on }); me.show = r.show; keep(); toast(on ? "You're on the rank board" : "You're off the rank board"); };

const Board = async () => {
  const here = location.hash, people = h("div", {}, h("p", { className: "soft" }, "Loading"));
  const offer = me.show ? null : h("section", { className: "offer" }, h("p", {}, h("b", {}, "You're not on the board.")), h("p", {}, "Join, and everyone in the group sees your name and how far you are."),
    h("button", { className: "main", onclick: async e => { e.target.disabled = true; try { await setShow(true); if (location.hash === here) Board(); } catch (x) { toast(x.message); e.target.disabled = false; } } }, "Show me on the board"));
  show(h("h1", {}, "Rank board"), h("p", { className: "soft", style: "margin-top:8px" }, "Most chapters read in " + monthName(me.month, true) + ". On a tie, whoever got there first leads." + (me.show ? " Your ribbon is red." : "")), offer, people,
    h("div", { style: "margin-top:28px" }, h("button", { className: "wide", onclick: invite }, "Invite friends")));
  try {
    await send();
    const r = await api("board");
    if (location.hash !== here) return;
    if (!r.people.length) return people.replaceChildren(h("p", {}, "Nobody is on the board yet. Be the first."));
    const mine = r.people.findIndex(p => p.me), hang = r.people.slice(0, 10);
    if (mine >= 10) hang[9] = r.people[mine];
    people.replaceChildren(
      h("div", { className: "ribbons", "aria-hidden": "true" }, [["Genesis", 0], ["Job", 436], ["Isaiah", 679], ["Matthew", 929], ["Revelation", ALL]].map(([name, at]) => h("div", { className: "at", top: at / ALL * 100 + "%" }, name)), h("div", { className: "hang" }, hang.map(p => h("div", { className: "ribbon" + (p.me ? " me" : ""), p: p.n / ALL })))),
      h("ol", { className: "rank", style: "margin-top:44px" }, r.people.map((p, k) => h("li", { className: p.me ? "me" : "" }, h("span", { className: "place" }, k + 1), h("span", { className: "who" }, p.name), h("span", { className: "far" }, h("b", {}, share(p.n, ALL) + "%"), h("span", {}, count(p.n, "chapter") + ", " + count(p.books, "book")))))));
  } catch (e) { if (location.hash === here) people.replaceChildren(h("p", {}, e.message), h("button", { onclick: Board }, "Try again")); }
};

const Me = () => {
  const act = (label, run, cls = "") => h("button", { className: cls, onclick: async e => { const b = e.currentTarget; b.disabled = true; try { await run(b); } catch (x) { toast(x.message); } b.disabled = false; } }, label);
  const pick = h("select", { id: "book" }, BOOKS.map(b => h("option", { value: b.i }, b.name))), chap = h("select", { id: "chapter" });
  const fill = () => chap.replaceChildren(...Array.from({ length: BOOKS[pick.value].size }, (_, k) => h("option", { value: k + 1 }, k + 1)));
  pick.addEventListener("change", fill); fill();
  const codeBox = h("div"), linkBox = h("div"), offline = h("span", {}, "Save the whole Bible for offline reading");
  show(
    h("h1", {}, "You"),
    form(async f => { const r = await api("settings", { name: f.name.value }); me.name = r.name; keep(); toast("Name saved"); },
      field("name", "Your name", { maxLength: 24, value: me.name, required: true }), h("div", { style: "margin-top:10px" }, h("button", { type: "submit" }, "Save name"))),
    checkbox({ checked: me.show, onchange: async e => { const on = e.target.checked; try { await setShow(on); } catch (x) { e.target.checked = !on; toast(x.message); } } }, ...SHOW),

    h("h2", {}, "Read some already?"),
    h("p", { className: "soft" }, "Mark everything from Genesis 1 up to and including this chapter."),
    h("div", { className: "row", style: "flex-wrap:nowrap" }, h("div", { style: "flex:2" }, h("label", { htmlFor: "book" }, "Book"), pick), h("div", { style: "flex:1" }, h("label", { htmlFor: "chapter" }, "Chapter"), chap)),
    h("div", { style: "margin-top:12px" }, h("button", { onclick: () => {
      const last = BOOKS[pick.value].from + +chap.value - 1, add = Array.from({ length: last + 1 }, (_, i) => i).filter(i => !isRead(i));
      if (add.length) mark({ add, before: true }); toast("Marked up to " + refOf(last)); } }, "Mark as read")),

    h("h2", {}, "Reading with friends"),
    h("p", { className: "soft" }, "Anyone with the invite link can join your group."),
    h("button", { onclick: invite }, "Invite friends"),

    h("h2", {}, "Another device"),
    h("p", { className: "soft" }, "Your sign-in code opens your reading on another phone or computer. Keep it somewhere safe. Without it, clearing this browser loses your place."),
    codeBox, act("Show my sign-in code", async b => { const { code } = await api("code"); codeBox.replaceChildren(h("span", { className: "code" }, code)); b.hidden = true; }),

    h("h2", {}, "On your phone"),
    h("p", { className: "soft" }, "Add the app to your Home screen from your browser's menu. Chapters you open are kept for reading offline."),
    act(offline, async () => { for (let i = 0; i < 66; i++) { offline.textContent = "Saving " + (i + 1) + " of 66"; await textOf(i).catch(e => { offline.textContent = "Save the whole Bible for offline reading"; throw e; }); } offline.textContent = "Saved for offline reading"; }),
    h("p", { className: "soft", style: "margin-top:20px" }, "The widget link lets a Home screen widget show your counts. Whoever has it can see them, but can't change them."),
    linkBox, act("Copy widget link", () => copy(location.origin + "/w/" + me.widget, "Widget link copied")),

    me.owner && Group(act),

    h("h2", {}, "Leave"),
    h("p", { className: "soft" }, "Sign out only if you have your sign-in code. Deleting removes your name and all your progress for good."),
    h("div", { className: "row" }, act("Sign out", async () => { if (queue.length) await send(); if (queue.length) throw new Error("Some chapters aren't saved online yet. Connect, then sign out."); if (confirm("Do you have your sign-in code? You need it to come back.")) { await api("signout", {}); forget(); } }),
      act("Delete my account", async () => { if (confirm("Delete your name and all your progress? This can't be undone.")) { await api("leave", {}); forget(); } }, "danger")));
};

const Group = act => {
  const people = h("ul", { className: "people" }), now = today().slice(0, 7), list = new Set([me.month]);
  for (let k = 0; k < 13; k++) { const [y, m] = now.split("-").map(Number); list.add(new Date(Date.UTC(y, m - 1 + k, 1)).toISOString().slice(0, 7)); }
  const months = h("select", { id: "month", onchange: async e => { const v = e.target.value; try {
    if (!confirm("Move everyone to " + monthName(v, true) + "? Each month has its own count. This month's reading is kept, and comes back if you switch back.")) { e.target.value = me.month; return; }
    await send(); me = await api("group", { month: v }); queue.forEach(applyMark); keep(); toast("The group now reads in " + monthName(v)); } catch (x) { e.target.value = me.month; toast(x.message); } } },
    [...list].sort().map(m => h("option", { value: m, selected: m === me.month }, monthName(m, true))));
  const load = async () => { try { const r = await api("people"); people.replaceChildren(...(r.people.length ? r.people.map(p => h("li", {}, h("span", {}, p.name), act("Remove", async () => { if (confirm("Remove " + p.name + " and their progress? This can't be undone.")) { await api("group", { remove: p.id }); load(); } }, "danger"))) : [h("li", { className: "soft" }, "No friends have joined yet.")])); } catch { people.replaceChildren(h("li", { className: "soft" }, "Connect to see who has joined.")); } };
  load();
  return [h("h2", {}, "Your group"), h("p", { className: "soft" }, "You started this group, so only you see this part."),
    h("label", { htmlFor: "month" }, "Month"), months, h("label", {}, "Friends"), people,
    h("div", { style: "margin-top:16px" }, act("Make a new invite link", async () => { if (confirm("The old invite link will stop working. Friends who have joined stay.")) { me = await api("group", { newInvite: true }); queue.forEach(applyMark); keep(); toast("New invite link ready"); } }))];
};

const go = hash => { if (location.hash === hash) draw(); else location.hash = hash; };
const draw = (top = true) => {
  const [, page, a, c] = location.hash.split("/");
  $("#tabs").hidden = !me || page === "read";
  const tab = page === "board" || page === "me" ? "#/" + page : "#/";
  document.querySelectorAll("#tabs a").forEach(x => (x.getAttribute("href") === tab ? x.setAttribute("aria-current", "page") : x.removeAttribute("aria-current")));
  if (!me) Join(); else if (page === "read") Chapter(+a, +c); else if (page === "book") Book(+a); else if (page === "board") Board(); else if (page === "me") Me(); else Home();
  if (top) { scrollTo(0, 0); view.focus({ preventScroll: true }); }
};
addEventListener("hashchange", () => draw());
addEventListener("online", refresh);
document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
draw(); refresh();
if (!me) api("me").then(enter).catch(() => {}); // the cookie can outlive what the browser saved
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
