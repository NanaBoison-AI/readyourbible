# Read Your Bible: guide for Claude Code

A phone-first web app for reading the King James Version or the Berean Standard Bible from Genesis to Revelation, alone or with friends. Reading a chapter in the app marks it, so progress is tracked automatically. Anyone can sign up. People can create groups, join several by invite, and each group has its own rank board.

- **Live:** https://readyourbible.nanaboison-ai.workers.dev
- **Repo:** https://github.com/NanaBoison-AI/readyourbible (public)
- **Runs on:** one Cloudflare Worker and one D1 database. No framework and no runtime dependencies.
- **Status on 1 January 2027:** live, with real readers and real progress. Treat every push as a production release.

## Rules that matter most

**Always work in the `dev` branch.** Commit and push there, even if the session starts on another branch. Merge `dev` into `main` only when the owner asks for a release. The one exception is the Android app in `android/`, which is built in the branch `bible_android`.

1. **Pushing to `main` deploys to production.** Cloudflare builds and deploys on each push. Run `npm test` first, and push only when the owner has asked for the release.
2. **Edit `src/`, never `worker.js`.** `worker.js` is built from `src/` by `build.mjs`. Commit the rebuilt `worker.js` with the source, because Cloudflare deploys the committed file.
3. **Never lose reading progress.** There are no migration files and no automatic backup. Follow "Changing the database".
4. **The repo is public.** Never commit sign-in codes, invite codes, widget links (`/w/...`), names of readers or database exports.
5. **Keep three contracts stable:** the chapter index (0 to 1188), the `/w/<key>` response and the `/#/read/<book>/<chapter>` links. The owner's phone widget and the Android app depend on all three. The Android app also reads `me` in `localStorage`.

## Commands

```bash
npm install        # miniflare and wrangler, both for development only
npm run build      # src/ -> worker.js
npm test           # builds, then runs test.mjs in Cloudflare's local runtime with a real D1
npx wrangler dev   # serves worker.js locally with a local database. Run the build after each edit in src/
npm run deploy     # builds and deploys by hand. Needs a Cloudflare sign-in. Normally just release to main
```

Notes:

- `wrangler dev` uses its own local database in `.wrangler/`, which is ignored by git.
- The Bible text comes from `cdn.jsdelivr.net`. In a sandbox that blocks it, chapters fail to load, but everything else works. To test reading there, serve the JSON files of `aruljohn/Bible-kjv` through Miniflare's `outboundService`.

## Files

| Path | What it is |
| --- | --- |
| `src/server.js` | The Worker: routes, API, database, security headers |
| `src/app.js` | The whole front end: state, offline queue, all screens, hash router |
| `src/style.css` | All styles and design tokens |
| `src/stories.txt` | The stories: `# Book`, then a line for each story, such as `1-3 Creation & the fall of man` |
| `src/page.html` | The HTML shell: `<main id="view">`, the tab bar, the toast |
| `src/sw.js` | Service worker for offline use |
| `src/icon-192.png`, `src/icon-512.png` | App icons |
| `bsb/` | The Berean Standard Bible, one file for each book. `bsb/README.md` says where it is from |
| `android/` | The Android app with its widget. Read `android/README.md` first. Cloudflare doesn't use it |
| `build.mjs` | Embeds all of the above in `worker.js`, and holds the web manifest |
| `worker.js` | Build output, and what Cloudflare runs |
| `test.mjs` | Tests against the built Worker |
| `wrangler.jsonc` | Worker name, entry file and the `DB` binding |

`build.mjs` replaces the line `/* __EMBED__ */` in `server.js` with the constants `PAGE`, `APP`, `STYLE`, `WORKER`, `MANIFEST`, `ICON192` and `ICON512`. Editors will show them as undefined in `server.js`. That is expected.

## Core ideas

### The chapter index

All progress uses one number for each chapter, in Bible order:

- `0` is Genesis 1, `929` is Matthew 1 and `1188` is Revelation 22.
- There are 66 books and 1,189 chapters: 929 in the Old Testament and 260 in the New.
- `SIZES` (chapters in each book) is in both `server.js` and `app.js`, and the two must match. `FILES` in `server.js` has the same order.
- Never reorder or renumber anything here. Saved progress would point at the wrong chapters.

### Translations

The King James Version (`kjv`, the default) and the Berean Standard Bible (`bsb`), both in the public domain. They have the same chapters, so progress counts for either. The switch is on the chapter page, and the choice is kept on the phone, as `text` in `localStorage`.

- `TEXTS` in `server.js` holds where each text comes from, fixed to one commit. The BSB comes from `bsb/` in this repo through jsDelivr, so editing those files changes nothing until the commit in `TEXTS` changes.
- Phones keep books for good by address. A corrected text needs a new address, or readers keep the old one.
- 16 verses are empty in the BSB, such as Mark 9:44. The app says so in their place.

### Stories

`src/stories.txt` divides the whole Bible into stories, in Bible order. They are whole chapters within one book, and two stories in a row can share chapters. `build.mjs` puts them in `app.js` as `STORIES` and stops if a chapter has no story. They are only a view: progress is still by chapter, so a shared chapter counts in both. Story numbers can change when the file does, so never save them.

### Progress

Each person has one row for each plan start month. `bits` is a string of 1,189 characters, `1` for read and `0` for unread. `n` (chapters) and `books` are counts derived from it and saved for the rank boards. A book counts only when all its chapters are read, in any order.

`log` holds the net chapters marked on each day, by the reader's own local date. It drives "12 of 39 chapters today". Marks sent with `before: true` (from "Read some already?") count as progress but not as today's reading.

### The plan

Each person has their own plan, in `users`. The owner chose this over a shared plan for each group:

- `month`: the month it starts in, such as `2027-01`. It is also the key of the progress rows.
- `length`: 1, 3, 6 or 12 months. Missing means 1.

Changing `length` keeps all progress, since the key stays the same. Changing `month` moves that person to a different row, starting from 0. The old row stays and comes back if the month is switched back.

Someone who signs up with an invite starts on the plan of whoever runs that group. Rank boards count each person by their own plan, and show the plan of anyone whose plan differs from yours.

The daily goal is the chapters left at the start of today, divided by the days left including today, rounded up. Nothing rolls over by itself when a plan ends. Each person picks their next month.

### Up next

`last` is the chapter marked most recently. Up next is the first unread chapter at or after `last`. If there is none, it is the earliest unread chapter. `-1` means nothing is known yet, so it starts from Genesis 1. When chapters were skipped before it, Home shows "Go back to ...".

`nextOf()` is in both `server.js` and `app.js`. Change both together.

### Groups, accounts and codes

Anyone can sign up, with or without a group. A person has one account and one reading, which counts in all their groups. There are three different secrets, so don't mix them up:

| Secret | Length | What it does | How it is stored |
| --- | --- | --- | --- |
| Sign-in code | 20 | Full access to one account. It is also the cookie value | Only its SHA-256 hash |
| Invite code | 10 | Lets anyone, new or existing, join one group | Plain, in `reading_groups` |
| Widget key | 24 | Read-only counts for one person | Plain, in `users` |

- There are no emails or passwords. A lost sign-in code can't be recovered.
- Whoever creates a group runs it. When they leave, the longest-standing member takes over. A group with nobody left is deleted.
- Everyone in a group is on its rank board. Only members can see it, so `board` must always check membership.
- Names have 24 characters at most, and no two people in the same group can have the same one, ignoring case. Across groups they can. That is why `lname` ends in the user's id, except for people from the time of one group.
- Codes use 32 characters with no I, L, O or U, to avoid misreading.

## Database

D1, bound as `DB`. `setUp()` in `server.js` creates and upgrades the tables on the first API request of each Worker instance.

- **`users`**: `id`, `name`, `lname` (lowercase name, a line break, then the id. Unique), `code_hash` (unique), `widget` (unique), `show` (no longer used, kept for old versions), `made`, `month` and `length` (their plan)
- **`progress`**: `user`, `month`, `bits`, `n`, `books`, `log` (JSON), `reached` (when the count last went up, for ties), `rev`, `last`. Primary key: `user` and `month`
- **`reading_groups`**: `id`, `name`, `owner`, `invite` (unique), `made`
- **`members`**: `grp`, `user`, `joined`. Primary key: `grp` and `user`
- **`meta`**: `k`, `v`. Only from the time of one group, with the keys `owner`, `invite`, `month` and `length`. Nothing writes to it now, but `moveIn()` reads it

`moveIn()` turns that one group into a normal group with the id `FIRST`. It only touches users whose `month` is `''`, so it can run again and again. Every new user must get a `month`.

`rev` prevents lost updates. `mark` reads the row, changes it and writes only if `rev` is unchanged, trying up to 6 times. Any new code that writes `bits` must do the same.

### Changing the database

- Only add. Don't rename or drop columns, and don't change what existing values mean.
- Add a column in `setUp()` the way `last` was added: `ALTER TABLE ... ADD COLUMN` with a default, ignoring only the "duplicate column" error. It has to be safe to run again and again.
- Extend the test "old database upgraded" in `test.mjs`, which starts from an early schema and checks that the reading survives.
- Before anything risky, export a copy. Keep it out of git.

```bash
npx wrangler d1 list
npx wrangler d1 export <database name> --remote --output backup.sql
```

## API

JSON in and out. Errors are `{ "error": "a sentence to show the reader" }` with a fitting status. Throw `Fail(status, message)` for expected errors. Anything else becomes a general 500 and is logged.

Every POST must come from the same origin with a JSON content type, and is limited to 20,000 characters. The cookie `reader` is HttpOnly, Secure and SameSite=Lax.

| Route | Who | What |
| --- | --- | --- |
| `GET /api/start?join=` | Anyone | `{ given, valid, name, people, member }`: what an invite opens. `member` is the group id if the reader is in it already |
| `POST /api/join` | Anyone | `{ name, invite, day }`. Makes an account. `invite` is optional, and can be a code or a whole link. Sets the cookie |
| `POST /api/signin` | Anyone with a code | `{ code }`. Sets the cookie |
| `GET /api/me` | Member | Everything the app needs about the reader |
| `GET /api/code` | Member | Their own sign-in code |
| `POST /api/mark` | Member | `{ month, day, add, remove, before }`. Returns `{ bits, log, last }` |
| `POST /api/settings` | Member | `{ name }` |
| `POST /api/plan` | Member | `{ month, length }`, each optional. Their own plan |
| `POST /api/newgroup` | Member | `{ name }`. Returns `{ group, me }` |
| `POST /api/joingroup` | Member | `{ invite }`. Returns `{ group, me }` |
| `POST /api/leavegroup` | Member | `{ group }`. The account and reading stay |
| `GET /api/board?group=` | In that group | Everyone in the group, in rank order |
| `POST /api/group` | Runs that group | `{ group, name, newInvite, remove }`. All but `group` are optional. `remove` takes someone out of the group only |
| `POST /api/signout` | Anyone | Clears the cookie |
| `POST /api/leave` | Member | Deletes the person and all their progress |
| `GET /w/<key>` | Anyone with the key | Read-only counts for the widget |
| `GET /bible/<0-65>` and `GET /bible/bsb/<0-65>` | Anyone | One book as JSON, KJV or BSB, passed through from jsDelivr |

To add a route, add a function to `GETS` or `POSTS`. Call `await need()` first if it needs a signed-in reader.

## Front end

Plain JavaScript with no framework and no build step beyond embedding.

- `h(tag, props, ...children)` makes elements. `p` sets the CSS variable `--p` (a share from 0 to 1) and `c` sets `--c` (a color). Text always goes in as text, never as HTML, so names can't inject markup. Keep it that way.
- `ico(name)` draws an icon from `ICONS`, and `bar(part, whole)` draws a progress bar.
- Home shows the books by section, all in one list, or as stories. The choice is kept on the phone, as `books` in `localStorage`.
- `show(...)` replaces the screen. `draw()` is the router.
- Routes: `#/` (Home), `#/book/<0-65>`, `#/story/<number>`, `#/read/<0-65>/<chapter from 1>`, `#/groups`, `#/groups/<id>`, `#/groups/new`, `#/join` (an opened invite, asks before joining) and `#/me`. `#/board` still opens the groups. Signed-out visitors always see `Join`.

### State and offline use

- `me` is the last known account state, and `queue` holds marks not yet sent. Both are in `localStorage`, so the app opens with no signal.
- `mark()` updates the screen at once, queues the change and sends it. The queue goes out again on reconnect, on return to the app and on load.
- Server answers replace local state, then queued marks are applied on top. Keep that order, or unsent reading disappears from the screen.
- `session` goes up at sign-in and sign-out, so late answers for a previous account are ignored.
- `applyMark()` in `app.js` and `mark` in `server.js` must follow the same rules.
- The service worker fetches the app from the network first. Bible books and fonts come from its cache first.

## Design

The owner likes the current look, so extend it rather than replace it.

- Black `#121214` and yellow `#f4ce23`, matching the phone widget, with glass panels over soft yellow, pink and blue light.
- Yellow means the main action or "you". Friends get other colors on the rank boards.
- Each of the seven parts of the Bible has its own color, set in `PARTS`.
- Bricolage Grotesque for the interface and Literata for Bible text, both from Google Fonts.
- Chapter pages stay calm: text first, with a text size button and a light page (`html.paper`).
- Design for phones from 360 px wide. Keep tap targets at 44 px or more, and respect reduced motion and reduced transparency.
- The sign-in code must stay easy to find on the You page, with its copy button.

**Wording:** plain, friendly and short. Sentence case. Buttons say what they do. Errors say what happened and what to do next. The app is always called "Read Your Bible".

**Security headers:** the content security policy in `SAFE` allows no inline scripts and only the hosts listed there. A new font, image or API host has to be added, or the browser blocks it without an error on screen.

## The Android widget

The owner has a home screen widget built in the Claude app. Its code is not in this repo. It loads `/w/<key>` about every 30 minutes and expects:

```json
{ "month": "2027-01", "length": 1, "chapters": 211, "books": 6, "next": 211, "log": { "2027-01-01": 12 } }
```

- `next` is a chapter index, or `null` when the whole Bible is read.
- Its Read button opens `/#/read/<book>/<chapter>`.
- Adding fields is safe. Removing or renaming one breaks the widget.
- Changes to the widget itself are made in a Claude app chat, not here.

## The Android app

`android/` holds an app that shows the live site and adds a real Home screen widget. Website releases reach it by themselves. People can't be made to update an installed app, so the website must keep working with old versions of it: see "How it works" in `android/README.md` for what it reads. After changing `facts()`, `nextOf()` or the plan in `src/app.js`, run `node android/facts.mjs` and the Android unit test. Never commit a signing key.

## Testing

`npm test` starts the built Worker with an in-memory database and plays several readers: joining, invites, marking, writing at the same time, groups, rank boards, owner rights, plans, Up next and an upgrade from an old database. Add checks with `ok("what it proves", condition)`.

There are no browser tests in the repo. After changing a screen, run `npx wrangler dev` and check at a width of 360 px:

1. Sign up with no invite, and as a friend with an invite link. Open an invite link when signed in already.
2. Read a chapter, tap Done, and see the counts and Up next change.
3. Go offline, mark a chapter, reconnect, and see it saved.
4. Create a second group, switch between the two rank boards, and leave one.
5. Copy the sign-in code, and use it to sign in from a private window.

After a push, wait a minute or two, then open the live site. `GET /api/start` should answer with JSON. That shows that both the Worker and the database work.

## Deployment

Cloudflare Workers Builds is connected to `main` and runs `npx wrangler deploy`. It must be a **Worker** project (`.workers.dev`), not a Pages project, because Pages would not run `worker.js`.

- The live database was created by the first deployment, since `wrangler.jsonc` names it without an id.
- Don't change `name`, the `DB` binding or `database_name` in `wrangler.jsonc`. That could attach a new, empty database.
- To undo a bad release, use `git revert` and push, or roll back to an earlier version in the Cloudflare dashboard. Neither undoes database changes.

## Known limits

- A lost sign-in code means a lost account.
- Two translations only. Most modern translations need a licence. To add another public-domain text, first check that its chapters match the index.
- Progress from other Bible apps, such as YouVersion, can't be read.
- No reminders or notifications.
- No rate limits beyond Cloudflare's own. Codes are long enough that guessing isn't practical.
- Anyone can make accounts, and nothing stops a script from making many.
- At most 500 people in a group (`MAX_PEOPLE`) and 20 groups for a person (`MAX_GROUPS`).

## Ideas, not decided

Ask the owner before starting any of these:

- Daily reminders
- Reading streaks, built from `log`
- Browser tests in the repo
