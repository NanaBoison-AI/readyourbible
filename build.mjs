// Puts the page, its code, its style and the icons into one file: worker.js
import { readFileSync, writeFileSync } from "node:fs";
const read = f => readFileSync(new URL("src/" + f, import.meta.url), "utf8"), icon = n => readFileSync(new URL(`src/icon-${n}.png`, import.meta.url)).toString("base64");
const manifest = { name: "Read Your Bible", short_name: "Read Your Bible", start_url: "/", display: "standalone", background_color: "#121214", theme_color: "#121214", icons: [192, 512].map(n => ({ src: `/icon-${n}.png`, sizes: `${n}x${n}`, type: "image/png", purpose: "any" })) };

// src/stories.txt: "# Book", then a line for each story, as "first-last Title". Becomes [first, last, title] with chapter indexes
const app = read("app.js"), books = app.match(/const NAMES = "(.*?)"/)[1].split("|"), sizes = JSON.parse(app.match(/const SIZES = (\[.*?\])/)[1]);
const stories = []; let book = -1, from = 0, done = 0; // done: the chapters of this book that have a story
const fail = why => { throw new Error("src/stories.txt: " + why); };
for (const line of [...read("stories.txt").trim().split("\n"), "#"]) {
  if (line.startsWith("#")) {
    if (book >= 0) { if (done !== sizes[book]) fail(books[book] + " has " + sizes[book] + " chapters, but the stories end at " + done); from += sizes[book]; }
    book++; done = 0;
    if (line.slice(2) !== (books[book] ?? "")) fail("expected " + books[book] + ", found " + line);
    continue;
  }
  const [, a, z = a, title] = line.match(/^(\d+)(?:-(\d+))? (\S.*)$/) ?? fail("can't read: " + line);
  if (+a < 1 || +a > done + 1 || +z < +a || +z <= done && +z !== +a || +z > sizes[book]) fail("a gap or a wrong order at " + books[book] + " " + line); // sharing chapters with the story before is fine
  stories.push([from + +a - 1, from + +z - 1, title]); done = Math.max(done, +z);
}
const parts = { PAGE: read("page.html"), APP: app.replace("/* __STORIES__ */ []", () => JSON.stringify(stories)), STYLE: read("style.css"), WORKER: read("sw.js"), MANIFEST: JSON.stringify(manifest), ICON192: icon(192), ICON512: icon(512) };
writeFileSync(new URL("worker.js", import.meta.url), read("server.js").replace("/* __EMBED__ */", () => Object.entries(parts).map(([k, v]) => `const ${k} = ${JSON.stringify(v)};`).join("\n")));
