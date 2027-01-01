// Puts the page, its code, its style and the icons into one file: worker.js
import { readFileSync, writeFileSync } from "node:fs";
const read = f => readFileSync(new URL("src/" + f, import.meta.url), "utf8"), icon = n => readFileSync(new URL(`src/icon-${n}.png`, import.meta.url)).toString("base64");
const manifest = { name: "Read Your Bible", short_name: "Read Your Bible", start_url: "/", display: "standalone", background_color: "#121214", theme_color: "#121214", icons: [192, 512].map(n => ({ src: `/icon-${n}.png`, sizes: `${n}x${n}`, type: "image/png", purpose: "any" })) };
const parts = { PAGE: read("page.html"), APP: read("app.js"), STYLE: read("style.css"), WORKER: read("sw.js"), MANIFEST: JSON.stringify(manifest), ICON192: icon(192), ICON512: icon(512) };
writeFileSync(new URL("worker.js", import.meta.url), read("server.js").replace("/* __EMBED__ */", () => Object.entries(parts).map(([k, v]) => `const ${k} = ${JSON.stringify(v)};`).join("\n")));
