# Decisions

Choices made while building Flipside, in plain English.

## How it works
- **Your panel colours never move.** When you turn the phone, only the numbers, names and tap zones turn. The app also cancels out the phone's own auto-rotate, so nothing turns twice.
- **A tap counts when your finger lifts.** That leaves room for a long press, and lets the app ignore swipes and touches the phone cancels.
- **The menu button sits where panels meet.** It slides along the join, or the score shrinks, so it never covers a number.
- **Scores that nobody named use their colour**, such as "Red wins", because that is what you see on the board.
- **Starting a new game never loses the old one.** If anyone has scored, it goes to history. Undo brings it back.
- **Reset scores** does ask first, does not save to history, and can also be undone.
- **Undo** goes back at least 500 actions, through finished games, sets, matches and new games.
- **A manual flip sticks** until you really turn the phone. Lock rotation keeps it for good.
- **"Face each player" ignores phone turning**, because each score already points to its own edge.
- **A plain winning score needs a clear leader.** A tie at the target carries on.
- **Number entry uses its own keypad**, so it can face the player who opened it.

## Sport rules (checked 29 December 2026)
All limits can be edited in the menu.

- **Badminton:** the Badminton World Federation (BWF) changes to games of 15 on 4 January 2027: win by 2, first to 21 at 20-all, interval at 8, and a change of ends at 8 in the last game. Before that it is games of 21, cap 30, interval 11. The default switches by date, and both stay available.
- **Padel:** the 2026 rules add the "Star Point": two chances at advantage, then one deciding point. All three options are there. Golden point is the default because it is common in club play.
- **Tennis:** advantage, best of 3 sets, tie-break to 7 at 6-6. Final set options are included.
- **Tennis and padel ends:** change after every odd game, and every 6 points in a tie-break. In a tie-break the first server serves once, then each side serves twice.
- **Minus in two-sided games** takes back the last point if that side won it. Taking one point off in the middle of a tennis match would not make sense. Use Undo for anything older.
- **Doubles** shows which side serves, not which partner.
- **Pool:** race to 5 frames, taking turns to break. "Winner breaks" is an option.
- **Magic:** out at 0 life, 10 poison, or 21 damage from one commander. Commander damage also lowers life. The last player left wins.

What the sources were: the BWF and International Tennis Federation (ITF) sites and the International Padel Federation (FIP) rulebook blocked automatic reading. The badminton and tennis details come from search extracts of official pages plus news reports. The Star Point and the padel change of ends come from independent guides and general knowledge of the rules, so check the FIP rulebook if a match depends on it.

## Small additions
- "Swap sides on screen" when it is time to change ends
- A running total such as +5 after quick taps
- "Finish game" for games with no winning score
- Arrow keys work on a computer

- Recent names (the last 12) can be reused with a tap. They stay on your phone, and "Forget recent names" removes them.

## Left out for now
- Spoken scores (agreed)
- Vibration, because iPhone web apps can't rely on it

## Technical
- Plain HTML, CSS and JavaScript with nothing to install. Playwright and qrcode are used only for testing and the QR code.
- Only the `docs` folder is published. After changing it, run `node tools/build.js` so phones pick up the new version. A test fails if this is forgotten.
- The app updates itself: a new version downloads in the background and appears the next time you open it.
