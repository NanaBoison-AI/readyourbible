# Read Your Bible
Track your bible reading progress

Read the King James Version or the Berean Standard Bible and follow your progress, alone or in groups that each have a rank board. One Cloudflare Worker and one D1 database.

## Put it online from a browser

1. In the Cloudflare dashboard, open Workers & Pages, create a Worker from the Hello World template, name it and deploy it.
2. Open Edit code, replace everything with the contents of `worker.js`, and deploy.
3. On the D1 SQL database page, create a database. Any name will do. Leave it empty: the app makes its own tables.
4. In your Worker, open Bindings, add a D1 database binding with the variable name `DB`, pick that database and save.
5. Open the Worker's address and enter your name.

## Or from a computer

Clone this repo, open a terminal in it, then run `npm install` and `npm run deploy`.

## Good to know

- Anyone can sign up and read. No invite is needed.
- Anyone can create a group and share its invite link. New and existing readers can both join with it, and a person can be in up to 20 groups.
- Each group has its own rank board with everyone in it. Only members can see it.
- Each person has their own plan. It starts in a month and lasts 1, 3, 6 or 12 months. Changing the length keeps the reading. Each start month has its own count.
- There are no passwords or emails. Each person has a sign-in code under You. A lost code can't be recovered.
- The Bible text comes through the jsDelivr CDN, fixed to one version: the King James from github.com/aruljohn/Bible-kjv, and the Berean Standard Bible from the folder `bsb` here. Both are free to use.
- To change the app, edit the files in `src`, then run `npm run build` and commit the new `worker.js` too. To test: `npm install`, then `npm test`.
