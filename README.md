# Read Your Bible
Track your bible reading progress

Read the King James Version and follow your progress, with friends and an opt-in rank board. One Cloudflare Worker and one D1 database.

## Put it online from a browser

1. In the Cloudflare dashboard, open Workers & Pages, create a Worker from the Hello World template, name it and deploy it.
2. Open Edit code, replace everything with the contents of `worker.js`, and deploy.
3. On the D1 SQL database page, create a database. Any name will do. Leave it empty: the app makes its own tables.
4. In your Worker, open Bindings, add a D1 database binding with the variable name `DB`, pick that database and save.
5. Open the Worker's address and enter your name straight away. The first person to join runs the group.

## Or from a computer

Clone this repo, open a terminal in it, then run `npm install` and `npm run deploy`.

## Good to know

- Friends join with the invite link from the app. Without it, nobody can sign up.
- Everyone starts off the rank board and chooses whether to join it.
- A plan starts in a month and lasts 1, 3, 6 or 12 months. Changing the length keeps everyone's reading. Each start month has its own count.
- There are no passwords or emails. Each person has a sign-in code under You. A lost code can't be recovered.
- The Bible text comes from github.com/aruljohn/Bible-kjv through the jsDelivr CDN, fixed to one version.
- To change the app, edit the files in `src`, then run `npm run build` and commit the new `worker.js` too. To test: `npm install`, then `npm test`.
