# Flipside

A free scoreboard for 2 to 6 players that turns to face you. It works offline and has no accounts, ads or tracking.

**Open it:** https://jimmy-sites.github.io/flipside/

On an iPhone, open that address in Safari, tap Share, then Add to Home Screen.

## For developers

```
npm install
npx playwright install webkit chromium
npm test                    # scoring, undo, saving, layouts, rotation
sh tests/browser/both.sh    # real browsers, both engines side by side
npm run serve               # http://localhost:4173/flipside/
node tools/build.js         # after any change in docs/ (add --icons to redraw icons)
```

The choices behind the app are in [DECISIONS.md](DECISIONS.md).
