"use strict";
const NAMES = "Genesis|Exodus|Leviticus|Numbers|Deuteronomy|Joshua|Judges|Ruth|1 Samuel|2 Samuel|1 Kings|2 Kings|1 Chronicles|2 Chronicles|Ezra|Nehemiah|Esther|Job|Psalms|Proverbs|Ecclesiastes|Song of Solomon|Isaiah|Jeremiah|Lamentations|Ezekiel|Daniel|Hosea|Joel|Amos|Obadiah|Jonah|Micah|Nahum|Habakkuk|Zephaniah|Haggai|Zechariah|Malachi|Matthew|Mark|Luke|John|Acts|Romans|1 Corinthians|2 Corinthians|Galatians|Ephesians|Philippians|Colossians|1 Thessalonians|2 Thessalonians|1 Timothy|2 Timothy|Titus|Philemon|Hebrews|James|1 Peter|2 Peter|1 John|2 John|3 John|Jude|Revelation".split("|");
const SIZES = [50,40,27,36,34,24,21,4,31,24,22,25,29,36,10,13,10,42,150,31,12,8,66,52,5,48,12,14,3,9,1,4,7,3,3,3,2,14,4,28,16,24,21,28,16,16,13,6,6,4,4,5,3,6,4,3,1,13,5,5,3,5,1,1,1,22];
let sum = 0;
const BOOKS = NAMES.map((name, i) => ({ i, name, size: SIZES[i], from: (sum += SIZES[i]) - SIZES[i] }));
const ALL = sum;
const STORIES = (/* __STORIES__ */ []).map(([a, z, name], i) => ({ i, name, a, from: a, size: z - a + 1 })); // from src/stories.txt, put in by build.mjs. Stories can share a chapter
const placeOf = i => { const b = BOOKS.findLast(b => b.from <= i); return { b, c: i - b.from + 1 }; };
const refOf = i => { const { b, c } = placeOf(i); return (b.name === "Psalms" ? "Psalm" : b.name) + " " + c; };
const spanOf = s => { const { b, c } = placeOf(s.from); return s.size === 1 ? refOf(s.from) : b.name + " " + c + "\u2013" + (c + s.size - 1); }; // "Genesis 1–3"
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
    else if (k === "c") e.style.setProperty("--c", v);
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
    if (r.status === 401 && me) { me = null; saved.set("me", null); draw(); }
    throw Object.assign(new Error(data.error ?? "Something went wrong. Try again."), { status: r.status });
  }
  return data;
};

// Days
const pad = n => String(n).padStart(2, "0");
const today = () => { const d = new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };
const dayNo = s => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d ?? 1) / 86400000; };
const monthName = (m, year) => new Intl.DateTimeFormat("en", { month: "long", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" }).format(new Date(m + "-01T00:00Z"));
const share = (n, all) => (n <= 0 ? 0 : n >= all ? 100 : Math.min(99, Math.max(1, Math.round(n / all * 100))));
const count = (n, one, many = one + "s") => n + " " + (n === 1 ? one : many);

const isRead = i => me.bits[i] === "1";
const readIn = b => { let n = 0; for (let i = b.from; i < b.from + b.size; i++) if (isRead(i)) n++; return n; };
const LENGTHS = { 1: "1 month", 3: "3 months", 6: "6 months", 12: "1 year" };
const nextOf = (bits, last) => { const on = bits.indexOf("0", Math.max(0, last)); return on < 0 ? bits.indexOf("0") : on; }; // goes on from the last chapter read, then back to what was left out
const addMonths = (m, n) => { const [y, k] = m.split("-").map(Number); return new Date(Date.UTC(y, k - 1 + n, 1)).toISOString().slice(0, 7); };
const planName = (who = me) => { const len = who.length ?? 1, end = addMonths(who.month, len - 1), short = m => monthName(m).slice(0, 3); // "January 2027", "Jan to Mar 2027", "Jul 2027 to Jun 2028"
  return len === 1 ? monthName(who.month, true) : short(who.month) + (who.month.slice(0, 4) === end.slice(0, 4) ? "" : " " + who.month.slice(0, 4)) + " to " + short(end) + " " + end.slice(0, 4); };
const facts = () => {
  const n = [...me.bits].filter(x => x === "1").length, books = BOOKS.filter(b => readIn(b) === b.size).length, next = nextOf(me.bits, me.last ?? -1), t = me.log[today()] ?? 0;
  const len = me.length ?? 1, first = dayNo(me.month), days = dayNo(addMonths(me.month, len)) - first, day = dayNo(today()) - first + 1;
  const goal = Math.ceil((ALL - Math.max(0, n - t)) / (day < 1 ? days : Math.max(1, days - day + 1)));
  const name = monthName(me.month);
  const chip = n >= ALL ? "Finished" : day < 1 ? "Starts " + (day === 0 ? "tomorrow" : "in " + (1 - day) + " days") : day > days ? (len === 1 ? name + " is over" : "Plan is over") : (len === 1 ? name + ", day " : "Day ") + day + " of " + days;
  const pace = day < 1 ? "The plan is " + goal + " chapters a day" : day > days ? count(ALL - n, "chapter") + " left" : t + " of " + goal + " chapters today";
  return { n, books, next, skipped: me.bits.indexOf("0"), t, chip, pace, goal: day < 1 || day > days ? 0 : goal };
};

// Marks go to the phone first and to the server when there is a connection
const applyMark = m => {
  if (!me || m.month !== me.month) return;
  const bits = [...me.bits]; let d = 0;
  for (const i of m.add ?? []) if (bits[i] === "0") { bits[i] = "1"; d++; }
  for (const i of m.remove ?? []) if (bits[i] === "1") { bits[i] = "0"; d--; }
  me.bits = bits.join("");
  if (d > 0) me.last = m.add[m.add.length - 1];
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
      if (r && me && sent.month === me.month) { me.bits = r.bits; me.log = r.log; me.last = r.last; queue.forEach(applyMark); }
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
  const same = fresh.bits === me.bits && fresh.month === me.month && fresh.length === me.length && fresh.last === me.last && fresh.name === me.name && JSON.stringify(fresh.groups) === JSON.stringify(me.groups);
  me = fresh; queue.forEach(applyMark); keep();
  if (!same && !location.hash.startsWith("#/read") && !["INPUT", "SELECT"].includes(document.activeElement?.tagName)) draw(false);
};
const update = data => { me = data; queue.forEach(applyMark); keep(); }; // a new account state from the server, with the unsent marks on top
const enter = data => { session++; me = data; queue = []; keep(); history.replaceState(null, "", saved.get("invite", "") ? "/#/join" : "/#/"); draw(); };
const forget = () => { session++; me = null; queue = []; saved.clear(); history.replaceState(null, "", "/#/"); draw(); };

const TEXTS = { kjv: ["KJV", "King James Version", "/bible/"], bsb: ["BSB", "Berean Standard Bible", "/bible/bsb/"] }; // the same chapters in both, so progress counts for either
const textNow = () => { const v = saved.get("text", "kjv"); return Object.hasOwn(TEXTS, v) ? v : "kjv"; };
const textCache = new Map();
const textOf = async (book, v = textNow()) => {
  const i = TEXTS[v][2] + book;
  if (textCache.has(i)) return textCache.get(i);
  const r = await fetch(i).catch(() => null);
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

// Icons, drawn here so that nothing else has to load
const ICONS = {
  help: "M8.3 9a3.7 3.7 0 1 1 5.6 3.2c-1.3.8-1.9 1.5-1.9 2.8M12 19v.01", shield: "M12 3.5l7 2.5v5.5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6zM9 12l2.2 2.2L15 10",
  book: "M12 6.5C10 5 7 4.5 3.5 4.5v13c3.5 0 6.5 .5 8.5 2 2-1.5 5-2 8.5-2v-13C17 4.5 14 5 12 6.5zM12 6.5v13", rank: "M5 20v-7M12 20V5M19 20v-10", you: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20c1-4 4-5.5 7.5-5.5s6.5 1.5 7.5 5.5",
  copy: "M9 9h10.5v11H9zM15 9V4H4.5v11H9", check: "M5 12.5l4.5 4.5L19 7.5", back: "M15 5l-7 7 7 7", next: "M9 5l7 7-7 7", share: "M12 15V4M8 7.5L12 3.5l4 4M5 12v8h14v-8", save: "M12 4v11M8 11.5l4 4 4-4M5 20h14",
  phone: "M7 3h10v18H7zM11 18h2", group: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 19.5c.8-3.5 3.3-5 6.5-5s5.7 1.5 6.5 5M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.8c2 .7 3.200 2.3 3.600 4.7", edit: "M5 19l1-4L16 5l3 3L9 18z", sun: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.400 1.400M17.3 17.3l1.400 1.400M5.3 18.7l1.400-1.400M17.3 6.7l1.400-1.400", moon: "M19.5 14A8 8 0 0 1 10 4.5a8 8 0 1 0 9.5 9.5z", plus: "M12 5v14M5 12h14", leave: "M14 4H5v16h9M10 12h10M16.500 8l4 4-4 4", plan: "M4 6h16v14H4zM4 10.500h16M8.500 3.500v4M15.500 3.500v4", catch: "M4 6h9M4 12h6M4 18h5M13 16l3 3 5.5-7",
};
const ico = (name, size = 22) => { const NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path"); for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: size, height: size, fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) s.setAttribute(k, v); p.setAttribute("d", ICONS[name]); s.append(p); return s; };
const bar = (part, whole) => h("span", { className: "bar", p: whole ? part / whole : 0 });

// The parts of the Bible, each with its color
const PARTS = [["Law", 0, 5, "#f4ce23"], ["History", 5, 17, "#ffb067"], ["Poetry", 17, 22, "#ffa9d2"], ["Major prophets", 22, 27, "#c9b6ff"], ["Minor prophets", 27, 39, "#a5ddfe"], ["Gospels and Acts", 39, 44, "#8fe6bd"], ["Letters and Revelation", 44, 66, "#ff9f8f"]];
const colorOf = b => PARTS.find(p => b.i < p[2])[3];

const SEEN = "Everyone in the group sees your name and how far you are.";

// Signed out: start reading, with or without an invite
const Join = () => {
  const invite = saved.get("invite", ""), invited = h("section", { className: "hero small-hero", hidden: true }), note = h("p", { className: "soft small", hidden: true, style: "margin:14px 0 0" });
  let good = invite; // an invite that no longer works doesn't stop anyone from reading
  if (invite) api("start?join=" + encodeURIComponent(invite)).then(r => {
    if (r.valid) { invited.replaceChildren(h("p", {}, "You're invited to"), h("strong", {}, r.name), h("p", { style: "margin:0" }, SEEN)); invited.hidden = false; }
    else { good = ""; saved.set("invite", ""); note.textContent = "The invite you opened isn't right, or it has been replaced. You can start reading now, and join the group later with a new link."; note.hidden = false; }
  }).catch(() => {});
  show(
    h("header", { className: "welcome" }, h("span", { className: "logo" }, ico("book", 34)), h("h1", {}, "Read Your Bible"), h("p", { className: "soft" }, "Read here, and every chapter is marked for you. 1,189 chapters, 66 books, in the King James Version or modern English.")),
    invited,
    h("section", { className: "glass" }, form(async f => { const data = await api("join", { name: f.name.value, invite: good, day: today() }); saved.set("invite", ""); enter(data); },
      field("name", "Your name", { maxLength: 24, autocomplete: "nickname", required: true }), note,
      h("button", { className: "main wide", type: "submit", style: "margin-top:16px" }, "Start reading"))),
    h("details", { className: "glass fold" }, h("summary", {}, h("span", {}, "I already have a sign-in code"), ico("next", 20)),
      form(async f => enter(await api("signin", { code: f.code.value })),
        field("code", "Your sign-in code", { autocapitalize: "characters", spellcheck: false, required: true }),
        h("p", { className: "soft small", style: "margin:8px 0 14px" }, "It's at the top of the You page on your other device."),
        h("button", { className: "wide", type: "submit" }, "Sign in"))),
    h("p", { className: "links" }, h("a", { href: "#/how" }, "How to"), h("a", { href: "#/privacy" }, "Privacy policy")));
};

// Signed in, and an invite link was opened: ask first, since joining shows your name to the group
const Invited = async () => {
  const here = location.hash, invite = saved.get("invite", ""), done = to => { saved.set("invite", ""); history.replaceState(null, "", "/" + to); draw(); };
  if (!invite) return done("#/groups");
  show(h("p", { className: "soft" }, "Loading"));
  try {
    const r = await api("start?join=" + encodeURIComponent(invite));
    if (location.hash !== here) return;
    if (r.member && groupsOf().some(g => g.id === r.member)) return done("#/groups/" + r.member);
    if (!r.valid) return show(h("section", { className: "glass" }, h("h1", {}, "This invite doesn't work"), h("p", { className: "soft", style: "margin:10px 0 18px" }, "It isn't right, or it has been replaced. Ask your friend to send it again."), h("button", { className: "main wide", onclick: () => done("#/") }, "Go to my reading")));
    show(h("section", { className: "hero small-hero" }, h("p", {}, "You're invited to"), h("strong", {}, r.name), h("p", {}, count(r.people, "person", "people") + " reading together. " + SEEN + " You keep all your reading."),
      form(async () => { const x = await api("joingroup", { invite }); update(x.me); toast("You joined " + r.name); done("#/groups/" + x.group); }, h("button", { className: "dark wide", type: "submit" }, "Join group"))),
      h("button", { className: "wide", onclick: () => done("#/") }, "Not now"));
  } catch (e) { if (location.hash === here) show(h("section", { className: "glass" }, h("p", {}, e.message), h("button", { onclick: Invited }, "Try again"))); }
};

const Home = () => {
  const f = facts(), here = f.next < 0 ? null : placeOf(f.next).b;
  const sum = (name, n, all, color) => h("div", { className: "glass sum", c: color }, h("h2", {}, name),
    h("p", {}, h("b", {}, n.toLocaleString("en")), h("span", {}, share(n, all) + "% read")), bar(n, all),
    h("p", { className: "left" }, h("b", {}, (all - n).toLocaleString("en")), h("span", {}, 100 - share(n, all) + "% left")));
  const list = h("div"), plan = h("div", { className: "plan" }, Plan(id => { draw(false); $("#" + id)?.focus({ preventScroll: true }); }));
  plan.hidden = !planOpen;
  const byPart = inside => PARTS.map(([name, a, z, color]) => { const books = BOOKS.slice(a, z), size = books.reduce((s, b) => s + b.size, 0), r = books.reduce((s, b) => s + readIn(b), 0);
    return h("details", { className: "glass fold part", c: color, open: openPart ? openPart === name : here && here.i >= a && here.i < z, ontoggle: e => { if (e.target.open) { document.querySelectorAll(".part[open]").forEach(x => { if (x !== e.target) x.open = false; }); } } },
      h("summary", { onclick: e => { openPart = e.currentTarget.parentNode.open ? "" : name; } }, h("span", { className: "grow" }, h("span", { className: "line" }, h("b", {}, name), h("span", { className: "soft num" }, share(r, size) + "%")), bar(r, size)), ico("next", 20)),
      inside(books)); });
  const tiles = books => h("div", { className: "tiles" }, books.map(b => { const k = readIn(b); return h("a", { href: "#/book/" + b.i, className: k === b.size ? "tile full" : "tile" }, h("b", {}, b.name), h("span", { className: "num" }, k === b.size ? "Read" : k + " of " + b.size), bar(k, b.size)); }));
  const tales = books => { const from = books[0].from, last = books.at(-1), to = last.from + last.size;
    return h("div", { className: "books" }, STORIES.filter(s => s.a >= from && s.a < to).map(s => { const k = readIn(s), full = k === s.size;
      return h("a", { href: "#/story/" + s.i, className: full ? "full" : "" }, h("span", { className: "grow" }, h("b", {}, s.name), h("span", { className: "line soft small num" }, h("span", {}, spanOf(s)), h("span", {}, full ? "Read" : k + " of " + s.size)), bar(k, s.size)), ico(full ? "check" : "next", 20)); })); };
  const allBooks = () => h("section", { className: "glass list books" }, BOOKS.map(b => { const k = readIn(b), full = k === b.size;
    return h("a", { href: "#/book/" + b.i, c: colorOf(b), className: full ? "full" : "" }, h("span", { className: "grow" }, h("span", { className: "line" }, h("b", {}, b.name), h("span", { className: "soft num" }, full ? "Read" : k + " of " + b.size)), bar(k, b.size)), ico(full ? "check" : "next", 20)); }));
  const fill = () => { const views = { parts: () => byPart(tiles), all: allBooks, stories: () => byPart(tales) }, on = Object.hasOwn(views, saved.get("books", "parts")) ? saved.get("books", "parts") : "parts";
    list.replaceChildren(...[views[on]()].flat()); view.querySelectorAll(".switch button").forEach(x => x.setAttribute("aria-pressed", x.value === on)); };
  show(
    h("header", { className: "hello home" }, h("h1", {}, "Read Your Bible"), h("a", { className: "round", href: "#/how", "aria-label": "How to use the app" }, ico("help")), h("span", { className: "chip" }, f.chip)),
    h("section", { className: "hero" },
      h("p", {}, f.next < 0 ? "You have read the whole Bible" : "Up next"), h("strong", {}, f.next < 0 ? "Finished" : refOf(f.next)),
      f.next >= 0 && h("a", { className: "button dark wide", href: linkOf(f.next) }, "Read now"),
      f.next >= 0 && h("div", { className: "today" }, h("span", {}, f.pace), f.goal ? bar(Math.min(f.t, f.goal), f.goal) : null),
      h("button", { className: "line wide", "aria-expanded": String(planOpen), onclick: e => { planOpen = !planOpen; e.currentTarget.setAttribute("aria-expanded", planOpen); plan.hidden = !planOpen; } }, "Change reading plan", ico("next", 20)), plan,
      f.skipped < f.next && f.skipped >= 0 && h("a", { className: "skipped", href: linkOf(f.skipped) }, "Go back to " + refOf(f.skipped))),
    h("section", { className: "sums" }, sum("Chapters", f.n, ALL, "#f4ce23"), sum("Books", f.books, 66, "#a5ddfe")),
    h("div", { className: "switch", role: "group", "aria-label": "Show the books" }, [["parts", "By section"], ["all", "All books"], ["stories", "Stories"]].map(([v, name]) => h("button", { value: v, onclick: () => { saved.set("books", v); fill(); } }, name))),
    list);
  fill();
};
let openPart = "", planOpen = false;

const Book = i => {
  const b = BOOKS[i]; if (!b) return go("#/");
  const k = readIn(b), full = k === b.size, all = Array.from({ length: b.size }, (_, k) => b.from + k);
  show(h("div", { className: "top" }, h("a", { className: "round", href: "#/", "aria-label": "All books" }, ico("back"))),
    h("section", { className: "glass", c: colorOf(b) }, h("h1", {}, b.name), h("p", { className: "soft num", style: "margin:6px 0 12px" }, k + " of " + count(b.size, "chapter") + " read"), bar(k, b.size),
      h("div", { className: "chapters" }, all.map((x, k) => h("a", { href: linkOf(x), className: isRead(x) ? "is" : "", "aria-label": "Chapter " + (k + 1) + (isRead(x) ? ", read" : "") }, k + 1))),
      h("button", { className: "wide", onclick: () => { mark(full ? { remove: all } : { add: all.filter(x => !isRead(x)) }); Book(i); } }, full ? "Mark " + b.name + " as not read" : "Mark all of " + b.name + " as read")));
};

const Story = i => {
  const s = STORIES[i]; if (!s) return go("#/");
  const k = readIn(s), full = k === s.size, all = Array.from({ length: s.size }, (_, k) => s.from + k), next = all.find(x => !isRead(x)) ?? s.from, after = STORIES[i + 1];
  show(h("div", { className: "top" }, h("a", { className: "round", href: "#/", "aria-label": "All stories" }, ico("back"))),
    h("section", { className: "glass", c: colorOf(placeOf(s.from).b) }, h("h1", {}, s.name), h("p", { className: "soft num", style: "margin:6px 0 12px" }, spanOf(s) + ". " + k + " of " + count(s.size, "chapter") + " read"), bar(k, s.size),
      h("div", { className: "chapters" }, all.map(x => h("a", { href: linkOf(x), className: isRead(x) ? "is" : "", "aria-label": refOf(x) + (isRead(x) ? ", read" : "") }, placeOf(x).c))),
      h("a", { className: "button main wide", href: linkOf(next) }, (full ? "Read again: " : "Read ") + refOf(next)),
      !full && h("button", { className: "wide", style: "margin-top:10px", onclick: () => { mark({ add: all.filter(x => !isRead(x)) }); Story(i); } }, "Mark this story as read")),
    after && h("a", { className: "glass after", href: "#/story/" + after.i }, h("span", { className: "grow" }, h("span", { className: "soft small" }, "Next story"), h("b", {}, after.name), h("span", { className: "soft small num" }, spanOf(after))), ico("next", 20)));
};

const paper = on => { document.documentElement.classList.toggle("paper", on); };
const Chapter = async (bi, c) => {
  const b = BOOKS[bi]; if (!b || !(c >= 1 && c <= b.size)) return go("#/");
  const i = b.from + c - 1, s = STORIES[inStory], tale = s && i >= s.from && i < s.from + s.size ? s : null, here = location.hash, sizes = [17, 19, 22, 26], body = h("div", { className: "text" }, h("p", { className: "soft" }, "Loading"));
  const setSize = s => document.documentElement.style.setProperty("--size", s + "px");
  setSize(saved.get("size", 19)); paper(saved.get("paper", false));
  const resize = () => { const s = sizes[(sizes.indexOf(saved.get("size", 19)) + 1) % sizes.length]; saved.set("size", s); setSize(s); };
  const light = h("button", { className: "round", onclick: () => { const on = !saved.get("paper", false); saved.set("paper", on); paper(on); lamp(); } });
  const lamp = () => { const on = saved.get("paper", false); light.replaceChildren(ico(on ? "moon" : "sun")); light.setAttribute("aria-label", on ? "Dark page" : "Light page"); };
  lamp();
  const end = h("div", { className: "end" });
  const foot = () => {
    const next = i + 1 < ALL ? i + 1 : null, was = isRead(i);
    end.replaceChildren(...[
      h("button", { className: "main wide", onclick: () => { if (!was) mark({ add: [i] }); if (next === null) go("#/"); else go(linkOf(next)); } }, next === null ? (was ? "Back to all books" : "Finish the Bible") : (was ? "Next: " : "Done, next: ") + refOf(next)),
      h("div", { className: "two" }, i > 0 && h("a", { className: "button", href: linkOf(i - 1) }, "Previous"),
        was ? h("button", { onclick: () => { mark({ remove: [i] }); foot(); } }, "Mark as not read") : h("button", { onclick: () => { mark({ add: [i] }); go("#/"); } }, "Done for now"))].filter(Boolean));
  };
  const load = async () => { // switching the translation changes only the words
    const v = textNow(), stale = () => location.hash !== here || !body.isConnected || v !== textNow();
    texts.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x.value === v));
    try {
      const t = await textOf(bi, v);
      if (stale()) return;
      body.replaceChildren(...t.chapters[c - 1].verses.map(x => h("p", {}, h("sup", {}, x.verse), x.text || h("span", { className: "soft left-out" }, "The " + TEXTS[v][1] + " leaves this verse out."))));
      if (!end.isConnected) { foot(); view.append(end); }
      if (c > b.size - 3 && bi < 65) textOf(bi + 1, v).catch(() => {}); // the next book is ready before it is needed
    } catch (e) {
      if (!stale()) { end.remove(); body.replaceChildren(h("p", {}, e.message), h("button", { onclick: load }, "Try again")); }
    }
  };
  const texts = h("div", { className: "switch texts", role: "group", "aria-label": "Translation" }, Object.entries(TEXTS).map(([v, [short, name]]) => h("button", { value: v, "aria-label": short + ", " + name, onclick: () => { if (v === textNow()) return; saved.set("text", v); toast(name); load(); } }, short)));
  show(h("div", { className: "top stick" }, h("a", { className: "round", href: tale ? "#/story/" + tale.i : "#/book/" + bi, "aria-label": tale ? "Back to " + tale.name : "Chapters of " + b.name }, ico("back")), h("b", {}, refOf(i)), h("button", { className: "round", onclick: resize, "aria-label": "Change text size" }, "Aa"), light),
    h("h1", { className: "ref" }, refOf(i), isRead(i) ? h("span", { className: "chip on" }, "Read") : null), texts, body);
  await load();
};

const groupsOf = () => me?.groups ?? []; // missing in what an older version of the app saved
const copy = async (text, said) => { try { await navigator.clipboard.writeText(text); toast(said); return true; } catch { prompt("Copy this:", text); return false; } };
const invite = async g => {
  const url = location.origin + "/?join=" + g.invite;
  if (navigator.share) { try { await navigator.share({ title: "Read Your Bible", text: "Join " + g.name + " on Read Your Bible. We are reading the whole Bible together.", url }); return; } catch (e) { if (e.name === "AbortError") return; } }
  await copy(url, "Invite link copied");
};

const FACES = ["#a5ddfe", "#ffa9d2", "#8fe6bd", "#ffb067", "#c9b6ff", "#ff9f8f"]; // friends. You are always yellow
const faceOf = p => (p.me ? "#f4ce23" : FACES[[...p.id].reduce((s, c) => s + c.charCodeAt(0), 0) % FACES.length]);
const face = (name, color, cls = "") => h("span", { className: "face " + cls, c: color, "aria-hidden": "true" }, [...name][0].toUpperCase());

const act = (label, run, cls = "") => h("button", { className: cls, onclick: async e => { const b = e.currentTarget; b.disabled = true; try { await run(b); } catch (x) { toast(x.message); } b.disabled = false; } }, label);
const fold = (icon, title, ...kids) => h("details", { className: "fold" }, h("summary", {}, ico(icon), h("span", { className: "grow" }, title), ico("next", 20)), h("div", { className: "in" }, kids));
const tap = (icon, title, more, last, run) => h("button", { className: "tap", onclick: run }, ico(icon), h("span", { className: "grow" }, title, h("small", {}, more)), ico(last, 20));

const row = (icon, title, href) => h("a", { className: "tap", href }, ico(icon), h("span", { className: "grow" }, title), ico("next", 20));

// Putting the app on the phone. Each kind of phone gets its own steps, and a browser that can install it by itself gets a button
let installer = null;
addEventListener("beforeinstallprompt", e => { installer = e; const b = $("#install"); if (b) b.hidden = false; });
addEventListener("appinstalled", () => { installer = null; const b = $("#install"); if (b) b.hidden = true; });
const Install = () => {
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), android = /Android/.test(ua);
  if (navigator.standalone || matchMedia("(display-mode: standalone)").matches || /; wv\)/.test(ua)) return null; // opened from the Home screen, or inside the Android app
  const steps = (...list) => h("ol", {}, list.map(x => h("li", {}, x))), b = x => h("b", {}, x);
  if (ios) return fold("phone", "How to add to Home Screen",
    steps(["Tap the ", b("Share"), " button. In Safari, it may be inside the menu next to the address."], ["Scroll down and tap ", b("Add to Home Screen"), "."], ["If you see ", b("Open as Web App"), ", turn it on."], ["Tap ", b("Add"), "."]),
    h("p", { className: "soft small" }, "Copy your sign-in code first. If the app asks for your name when you open it, tap \"I already have a sign-in code\" and paste it. Then your reading is there too."));
  return fold("phone", "How to install",
    h("button", { id: "install", className: "main wide", hidden: !installer, onclick: async () => { const e = installer; if (!e) return; installer = null; $("#install").hidden = true; await e.prompt(); } }, "Install"), // a browser lets each offer be used once
    android ? steps(["Open your browser's menu. In Chrome, it's the three dots at the top right."], ["Tap ", b("Install and create shortcut"), ". Some browsers say ", b("Install app"), " or ", b("Add to Home screen"), "."], ["Tap ", b("Install"), ", or ", b("Add"), "."])
      : steps(["On your phone, open ", b(location.host), " and sign in with your sign-in code."], ["Go to the You tab and open this again. It shows the steps for your phone."]));
};

// The groups you are in, one at a time. Each has its own rank board
const switcher = on => groupsOf().length > 0 && h("nav", { className: "switcher", "aria-label": "Your groups" },
  groupsOf().map(g => h("a", { href: "#/groups/" + g.id, "aria-current": g.id === on ? "page" : null }, h("span", {}, g.name))), h("a", { href: "#/groups/new", "aria-label": groupsOf().length > 1 ? "Add group" : null, "aria-current": on === "new" ? "page" : null }, ico("plus", 20), groupsOf().length === 1 ? "Add group" : null));

const NewGroup = () => show(
  h("header", { className: "hello" }, h("h1", {}, "Groups")), switcher("new"),
  !groupsOf().length && h("p", { className: "soft", style: "margin:0 2px 18px" }, "Read with friends, family or your church. Each group has its own rank board, and your reading counts in all of them."),
  h("section", { className: "glass" }, form(async f => { const r = await api("newgroup", { name: f.name.value }); update(r.me); toast("Group created. Now invite your friends"); go("#/groups/" + r.group); },
    h("h2", {}, "Create a group"), field("name", "Group name", { maxLength: 32, required: true }), h("button", { className: "main wide", type: "submit", style: "margin-top:14px" }, "Create group"))),
  h("section", { className: "glass" }, form(async f => { const r = await api("joingroup", { invite: f.invite.value }); update(r.me); go("#/groups/" + r.group); },
    h("h2", {}, "Join a group"), field("invite", "Invite link or code", { autocapitalize: "none", spellcheck: false, required: true }), h("p", { className: "soft small", style: "margin:8px 0 14px" }, "Ask a friend in the group for it. " + SEEN), h("button", { className: "wide", type: "submit" }, "Join group"))));

const Groups = async id => {
  const g = groupsOf().find(g => g.id === id) ?? (id ? null : groupsOf().find(g => g.id === saved.get("group", ""))) ?? groupsOf()[0];
  if (!g || id === "new") return NewGroup();
  saved.set("group", g.id);
  const here = location.hash, people = h("div", {}, h("p", { className: "soft" }, "Loading")), manage = g.owner ? Manage(g) : null, title = h("h1", {}, g.name), size = h("span", { className: "chip" }, count(g.people, "person", "people"));
  const again = () => { if (location.hash === here) Groups(id); };
  show(h("header", { className: "hello" }, title, size), switcher(g.id), people,
    h("button", { className: "main wide", style: "margin:16px 0 12px", onclick: () => invite(g) }, ico("share", 20), "Invite friends"),
    h("p", { className: "soft small", style: "text-align:center" }, "Or give them the code ", h("b", { className: "num" }, g.invite)),
    h("section", { className: "glass list" }, manage?.box,
      tap("leave", "Leave group", "You keep your account and all your reading", "next", async e => { const b = e.currentTarget;
        if (!confirm(g.people === 1 ? "Leave " + g.name + "? You're the only one in it, so the group will be deleted." : "Leave " + g.name + "? You need an invite to come back.")) return;
        b.disabled = true; try { update(await api("leavegroup", { group: g.id })); toast("You left " + g.name); go("#/groups"); } catch (x) { toast(x.message); b.disabled = false; } })));
  $(".switcher [aria-current]")?.scrollIntoView({ inline: "center", block: "nearest" });
  try {
    await send();
    const r = await api("board?group=" + g.id);
    if (location.hash !== here) return;
    g.name = title.textContent = r.name; g.people = r.people.length; size.textContent = count(g.people, "person", "people"); keep(); // fresher than what the phone had
    manage?.fill(r.people, again);
    const mine = r.people.findIndex(p => p.me), hang = r.people.slice(0, 8);
    if (mine >= 8) hang[7] = r.people[mine];
    people.replaceChildren(
      h("section", { className: "glass race", "aria-hidden": "true" }, [["Genesis", 0], ["Job", 436], ["Isaiah", 679], ["Matthew", 929], ["Revelation", ALL]].map(([name, at]) => h("div", { className: "at", p: at / ALL }, name)), h("div", { className: "hang" }, hang.map(p => h("div", { className: "ribbon", p: p.n / ALL, c: faceOf(p) }, h("span", {}, [...p.name][0].toUpperCase()))))),
      h("ol", { className: "rank" }, r.people.map((p, k) => h("li", { className: p.me ? "glass me" : "glass", c: faceOf(p) }, h("span", { className: "place" }, k + 1), face(p.name, faceOf(p)),
        h("span", { className: "grow" }, h("span", { className: "line" }, h("span", { className: "who" }, p.name, p.me ? h("span", { className: "soft" }, " (you)") : null), h("b", { className: "num" }, share(p.n, ALL) + "%")), bar(p.n, ALL), h("span", { className: "soft small num" }, count(p.n, "chapter") + ", " + count(p.books, "book")),
          planName(p) !== planName() && h("span", { className: "soft small" }, "Plan: " + planName(p)))))),
      h("p", { className: "soft small" }, "Most chapters read comes first. On a tie, whoever got there first leads."));
  } catch (e) {
    if (location.hash !== here) return;
    if (e.status === 404) { me.groups = me.groups.filter(x => x.id !== g.id); keep(); toast(e.message); return go("#/groups"); } // removed from it meanwhile
    people.replaceChildren(h("section", { className: "glass" }, h("p", {}, e.message), h("button", { onclick: again }, "Try again")));
  }
};

// For the person who runs the group
const Manage = g => {
  const list = h("ul", { className: "people" }, h("li", { className: "soft" }, "Connect to see who has joined."));
  const fill = (people, again) => { const others = people.filter(p => !p.me); list.replaceChildren(...(others.length ? others.map(p => h("li", {}, face(p.name, faceOf(p)), h("span", { className: "grow" }, p.name),
    act("Remove", async () => { if (confirm("Remove " + p.name + " from " + g.name + "? They keep their account and reading. To keep them from coming back, make a new invite link too.")) { update(await api("group", { group: g.id, remove: p.id })); toast(p.name + " was removed"); again(); } }, "danger"))) : [h("li", { className: "soft" }, "No friends have joined yet.")])); };
  const box = fold("group", "Manage group", h("p", { className: "soft" }, "You run this group, so only you see this."),
    form(async f => { update(await api("group", { group: g.id, name: f.name.value })); toast("Group name saved"); draw(false); }, field("name", "Group name", { maxLength: 32, value: g.name, required: true }), h("button", { type: "submit", style: "margin-top:10px" }, "Save name")),
    h("h3", {}, "Members"), list,
    act("Make a new invite link", async () => { if (confirm("The old invite link will stop working. Friends who have joined stay.")) { update(await api("group", { group: g.id, newInvite: true })); toast("New invite link ready"); draw(false); } }, "wide"));
  return { box, fill };
};

const Me = () => {
  const f = facts();

  // Who you are
  const nameForm = form(async x => { const r = await api("settings", { name: x.name.value }); me.name = r.name; keep(); toast("Name saved"); Me(); },
    field("name", "Your name", { maxLength: 24, value: me.name, required: true }), h("button", { type: "submit", style: "margin-top:10px" }, "Save name"));
  nameForm.hidden = true;
  const head = h("section", { className: "profile" }, face(me.name, "#f4ce23", "big"), h("div", { className: "grow" }, h("h1", {}, me.name), h("p", { className: "soft num" }, count(f.n, "chapter") + ", " + count(f.books, "book") + " read")),
    h("button", { className: "round", "aria-label": "Change your name", onclick: () => { nameForm.hidden = !nameForm.hidden; if (!nameForm.hidden) nameForm.querySelector("input").focus(); } }, ico("edit")));

  // The sign-in code, in plain sight, with its copy button
  const text = h("span", { className: "code" }, "Loading"), copyCode = h("button", { className: "copy", disabled: true, "aria-label": "Copy sign-in code" }, ico("copy", 24), h("span", {}, "Copy"));
  const loadCode = () => api("code").then(({ code }) => {
    text.textContent = code; copyCode.disabled = false;
    copyCode.onclick = async () => { if (await copy(code, "Sign-in code copied")) { copyCode.replaceChildren(ico("check", 24), h("span", {}, "Copied")); setTimeout(() => copyCode.replaceChildren(ico("copy", 24), h("span", {}, "Copy")), 2000); } };
  }).catch(e => { text.textContent = e.offline ? "Connect to see your code" : "Couldn't load your code"; });
  loadCode();
  const codeCard = h("section", { className: "hero key" }, h("h2", {}, "Your sign-in code"), h("div", { className: "keyrow" }, text, copyCode),
    h("p", {}, "Save this somewhere safe. It opens your reading on any device, and a lost code can't be recovered. Don't share it."));

  const pick = h("select", { id: "book" }, BOOKS.map(b => h("option", { value: b.i }, b.name))), chap = h("select", { id: "chapter" });
  const fill = () => chap.replaceChildren(...Array.from({ length: BOOKS[pick.value].size }, (_, k) => h("option", { value: k + 1 }, k + 1)));
  pick.addEventListener("change", fill); fill();

  const offText = h("small", {}, "Read with no connection"), offline = tap("save", "Save the whole Bible (" + TEXTS[textNow()][0] + ")", "", "next", async () => {
    offline.disabled = true; const v = textNow();
    try { for (let i = 0; i < 66; i++) { offText.textContent = "Saving " + (i + 1) + " of 66"; await textOf(i, v); } offText.textContent = "Saved on this phone"; } catch (e) { offText.textContent = "Read with no connection"; toast(e.message); }
    offline.disabled = false; });
  offline.querySelector("small").replaceWith(offText);

  show(head, nameForm, codeCard,
    h("h2", { className: "label" }, "Reading"),
    h("section", { className: "glass list" },
      fold("plan", "Your plan: " + planName(), Plan((id, e) => { e.closest("details").querySelector("summary .grow").textContent = "Your plan: " + planName(); })),
      fold("catch", "Read some already?", h("p", { className: "soft" }, "Mark everything from Genesis 1 up to and including this chapter."),
        h("div", { className: "two" }, h("div", { style: "flex:2" }, h("label", { htmlFor: "book" }, "Book"), pick), h("div", { style: "flex:1" }, h("label", { htmlFor: "chapter" }, "Chapter"), chap)),
        h("button", { className: "main wide", style: "margin-top:14px", onclick: () => {
          const last = BOOKS[pick.value].from + +chap.value - 1, add = Array.from({ length: last + 1 }, (_, i) => i).filter(i => !isRead(i));
          if (add.length) mark({ add, before: true }); toast("Marked up to " + refOf(last)); } }, "Mark as read")),
      offline, Install()),
    h("h2", { className: "label" }, "Account"),
    h("section", { className: "glass list" }, row("help", "How to", "#/how"), row("shield", "Privacy policy", "#/privacy")),
    h("section", { className: "glass" }, h("p", { className: "soft" }, "Copy your sign-in code before you sign out. Deleting removes you from your groups, and your name and progress for good."),
      h("div", { className: "two" }, act("Sign out", async () => { if (queue.length) await send(); if (queue.length) throw new Error("Some chapters aren't saved online yet. Connect, then sign out."); if (confirm("Do you have your sign-in code? You need it to come back.")) { await api("signout", {}); forget(); } }),
        act("Delete account", async () => { if (confirm("Delete your name and all your progress? This can't be undone.")) { await api("leave", {}); forget(); } }, "danger"))));
};

// Each person's own plan. It counts the same in every group. It can be changed on Home and on the You page, and done() shows the change there
const Plan = done => {
  const now = today().slice(0, 7), list = new Set([me.month]);
  for (let k = 0; k < 13; k++) list.add(addMonths(now, k));
  const change = async (e, body, was, said) => {
    try { await send(); update(await api("plan", body)); say(); toast(said); if (e.target.isConnected) done(e.target.id, e.target); } catch (x) { e.target.value = was; toast(x.message); } };
  const months = h("select", { id: "month", onchange: e => { const v = e.target.value;
    if (!confirm("Start in " + monthName(v, true) + "? You start again from 0 there, in your groups too. Your reading so far is kept, and comes back if you switch back.")) { e.target.value = me.month; return; }
    change(e, { month: v }, me.month, "Your plan now starts in " + monthName(v)); } }, [...list].sort().map(m => h("option", { value: m, selected: m === me.month }, monthName(m, true))));
  const pace = h("p", { className: "soft small", style: "margin-top:8px" }), say = () => { const f = facts(); pace.textContent = f.goal ? "You have " + count(ALL - f.n, "chapter") + " left, about " + f.goal + " a day." : f.pace + "."; };
  const lengths = h("select", { id: "length", onchange: e => change(e, { length: +e.target.value }, me.length ?? 1, "Your plan is now " + LENGTHS[e.target.value]) },
    Object.entries(LENGTHS).map(([v, name]) => h("option", { value: v, selected: +v === (me.length ?? 1) }, name)));
  say();
  return [h("label", { htmlFor: "length", style: "margin-top:0" }, "Plan length"), lengths, pace, h("label", { htmlFor: "month" }, "Starts in"), months];
};

// Two pages that anyone can open, signed in or not
const backTo = () => h("div", { className: "top" }, h("a", { className: "round", href: homeOf === "me" ? "#/me" : "#/", "aria-label": "Back" }, ico("back")));
const How = () => show(backTo(), h("h1", {}, "How to"),
  h("ol", { className: "steps" }, [
    ["Read", "Tap Read now. At the end of the chapter, tap Done. It is marked as read, and your progress is saved."],
    ["Choose your plan", "On the Read tab, tap Change reading plan. Pick how long you want to take and when to start. The app works out how many chapters to read each day."],
    ["Mark what you have read already", "On the You tab, tap Read some already? and pick the last chapter you read."],
    ["Read with friends", "On the Groups tab, create a group and tap Invite friends. The rank board shows how far everyone is."],
    ["Save your sign-in code", "Copy it from the You tab and keep it somewhere safe. You need it to sign in on another phone. A lost code can't be recovered."],
  ].map(([title, text]) => h("li", { className: "glass" }, h("div", {}, h("h2", {}, title), h("p", { className: "soft" }, text))))),
  !me && h("a", { className: "button main wide", href: "#/" }, "Get started"));

// What the app really does with data. Change it, and its date, together with the code: a new field, host, cookie or anything that others can see
const Privacy = () => { const ul = (...items) => h("ul", {}, items.map(x => h("li", {}, x))), b = x => h("b", {}, x), out = (href, text) => h("a", { href, target: "_blank", rel: "noopener" }, text), sec = (title, ...kids) => [h("h2", {}, title), kids];
  show(backTo(), h("h1", {}, "Privacy policy"), h("p", { className: "soft", style: "margin:6px 0 18px" }, "Last updated 2 January 2027"),
    h("article", { className: "glass policy" },
      h("p", {}, "This policy explains what Read Your Bible saves about you, why, who can see it, and how to delete it."),
      sec("In short", ul("You only give a name. It doesn't have to be your real one.", "We don't ask for your email address, phone number, password, age or location.", "There are no ads, and we don't use analytics or tracking tools.", "We don't sell your information.", "You can delete your account and your reading at any time, in the app.")),
      sec("What we save",
        h("p", {}, "When you use the app, we save this in our database:"),
        ul([b("Your name"), ", as you typed it."],
          [b("Your reading"), ": which chapters are marked as read, the chapter you marked last, how many chapters you marked on each day, and when your progress last went up."],
          [b("Your plan"), ": the month it starts in and its length. If you start again in another month, we keep the reading from the earlier one, so that you can switch back."],
          [b("Your groups"), ": the groups you are in, when you joined, and the name and invite code of each group."],
          [b("Your account"), ": when it was made, a random account number, a widget key, and a scrambled form (a hash) of your sign-in code. We don't save the code itself in the database."]),
        h("p", {}, "What you read can say something about your beliefs. If you would rather not link it to your real name, use another name.")),
      sec("How we use it", h("p", {}, "We use it to sign you in, save your progress, work out your daily goal, show what's up next, and run groups and their rank boards. We don't use it for advertising.")),
      sec("What others can see",
        ul([b("People in your groups"), " see your name, how many chapters and books you have read, your place on the rank board, and your plan if it differs from theirs. They don't see which chapters you have read or your daily counts."],
          [b("Anyone with a group's invite"), " can see the group's name and how many people are in it. Anyone in the group can share the invite. If they join, they see its rank board."],
          [b("Anyone with your widget link"), ", if you copied one when the app offered it, can see your plan, your chapter and book counts, your next chapter, and your chapters a day for the last 7 days on which you marked any. It doesn't show your name and can't change anything. Links copied earlier still work and can't be replaced at the moment, so only share yours with people you trust."],
          [b("The people who run the app"), " can reach the database, to keep the app working and fix problems."]),
        h("p", {}, "If you aren't in a group, no other reader can see your name or progress in the app.")),
      sec("What stays on your device",
        ul([b("One cookie"), " keeps you signed in. It holds your sign-in code, and lasts up to 400 days or until you sign out. We don't use any other cookies."],
          [b("Browser storage"), " holds a copy of your account details and reading, any chapters still waiting to be sent, an invite you have opened, and your choices, such as the translation and text size. This is how the app works with no connection. It's cleared when you sign out or delete your account."],
          [b("Saved files"), ", such as the app itself, fonts and the Bible books you have opened, load faster and work offline. They hold nothing about you, and stay after you sign out. You can remove them in your browser's settings."])),
      sec("The Android app",
        h("p", {}, "The Android app shows this same website, so everything in this policy applies there too. These things are different:"),
        ul(["For its Home screen widget, the app keeps your widget key and your counts on your phone. It doesn't copy your sign-in code for this."],
          ["If you add the widget, the app asks our server for your latest counts about every 30 minutes, using your widget key."],
          ["It doesn't ask for access to your contacts, location, camera, photos or files."],
          ["What it saves isn't included in your phone's backups. It's removed when you uninstall the app or clear its data in your phone's settings. Your account stays until you delete it."])),
      sec("Other companies involved",
        ul([b("Cloudflare"), " runs the app and its database. Like any web host, it handles technical details of each visit, such as your IP address and browser type. We don't save your IP address in our database. Cloudflare also asks some browsers to tell it when a connection to the app fails. See ", out("https://www.cloudflare.com/privacypolicy/", "Cloudflare's privacy policy"), "."],
          [b("Google Fonts"), " supplies the lettering. Your device loads it from Google, so Google receives your IP address and browser type. We don't send Google your name or your reading. See ", out("https://policies.google.com/privacy", "Google's privacy policy"), "."],
          [b("jsDelivr"), " supplies the Bible text. Our server fetches it for you, so we don't send jsDelivr anything about you."]),
        h("p", {}, "These companies work in several countries, so your information may be handled outside your own."),
        h("p", {}, "If something goes wrong on our server, a technical error message may be recorded there to help us fix it.")),
      sec("How long we keep it",
        h("p", {}, "We keep your account and reading until you delete them. We don't delete accounts that are no longer used."),
        h("p", {}, "When you delete your account, your name, reading, plan and group memberships are removed from our database right away. Cloudflare keeps a recovery history of the database, so a copy can remain there for up to 30 days."),
        h("p", {}, "If you created a group and others are still in it, the group stays, with its name, and the member who joined first takes over. A group with nobody left in it is deleted.")),
      sec("Your choices",
        ul([b("Change your name"), " with the pencil on the You tab."], [b("Unmark a chapter"), " on its page."], [b("Leave a group"), " at the bottom of its page. Its members can then no longer see you there."], [b("Sign out"), " on the You tab. Your account stays."], [b("Delete your account"), " with Delete account on the You tab. This can't be undone."]),
        h("p", {}, "If you lose your sign-in code and are signed out everywhere, we can't get you back in. We have no email address or phone number to check that an account is yours.")),
      sec("Keeping it safe", h("p", {}, "The app uses an encrypted connection, and Cloudflare encrypts the database. Your sign-in code works like a password: anyone who has it can open your account, and it can't be changed at the moment. Keep it private. No online service can promise perfect security.")),
      sec("Children", h("p", {}, "The app isn't aimed at children in particular, and we don't ask for anyone's age. A parent or guardian can delete a child's account on the You tab, on the device where the child is signed in.")),
      sec("Changes to this policy", h("p", {}, "If the way we handle your information changes, we'll update this page and the date at the top.")),
      sec("Questions", h("p", {}, "Read Your Bible is run by NanaBoison-AI. For any question about your privacy, write to ", h("a", { href: "mailto:nanaboison.ai@gmail.com" }, "nanaboison.ai@gmail.com"), ". If you do, we receive your email address and what you write. Never send us your sign-in code."))));
};

const go = hash => { if (location.hash === hash) draw(); else location.hash = hash; };
let inStory = -1; // the story that the reader came from, so that a chapter leads back to it
let was = "", homeAt = 0, homeOf = ""; // the page before, and how far down Home or You was, so that the way back from a book or a guide leads to the same place
const draw = (top = true) => {
  const [, page = "", a, c] = location.hash.split("/"), inner = p => ["book", "story", "how", "privacy"].includes(p), back = inner(was) && page === homeOf;
  if (page !== "read") inStory = page === "story" ? +a : -1;
  if (top) { if ((!was || was === "me") && inner(page)) { homeAt = scrollY; homeOf = was; } was = page; planOpen = false; }
  $("#tabs").hidden = !me || page === "read";
  if (page !== "read") paper(false);
  const tab = ["groups", "board", "join"].includes(page) ? "#/groups" : page === "me" || ["how", "privacy"].includes(page) && homeOf === "me" ? "#/me" : "#/";
  document.querySelectorAll("#tabs a").forEach(x => (x.getAttribute("href") === tab ? x.setAttribute("aria-current", "page") : x.removeAttribute("aria-current")));
  if (page === "how") How(); else if (page === "privacy") Privacy(); else if (!me) Join(); else if (page === "read") Chapter(+a, +c); else if (page === "book") Book(+a); else if (page === "story") Story(+a); else if (page === "join") Invited(); else if (page === "groups" || page === "board") Groups(a); else if (page === "me") Me(); else Home();
  if (top) { scrollTo(0, back ? homeAt : 0); view.focus({ preventScroll: true }); }
};
addEventListener("hashchange", () => draw());
addEventListener("online", refresh);
document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
document.querySelectorAll("#tabs a").forEach((a, i) => a.prepend(ico(["book", "rank", "you"][i])));
const opened = new URLSearchParams(location.search).get("join"); // an invite link. Kept, so that it is still there when they come back later or after signing in
if (opened) { saved.set("invite", opened); history.replaceState(null, "", me ? "/#/join" : "/"); }
draw(); refresh();
if (!me) api("me").then(enter).catch(() => {}); // the cookie can outlive what the browser saved
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
