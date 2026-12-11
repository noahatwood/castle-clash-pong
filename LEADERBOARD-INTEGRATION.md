# Local leaderboard integration

This branch adds `leaderboard.js`, a self-contained browser-local top-ten leaderboard module. The existing game still needs three integration hooks in `index.html` before the feature will be usable. GitHub's file-content upload for this repository currently fails because `index.html` is approximately 4.5 MB of inline image assets; no change has been made to that file.

## Wire into index.html

1. Insert immediately before the existing `<script>` game block (after `<div id="status"></div>` and the closing game wrapper):

```html
<section class="panel" id="localLeaderboard" aria-label="Local leaderboard">
  <b>🏆 CASTLE LEADERBOARD</b>
  <div class="small">Top 10 players on this browser only. Scores do not sync to other devices. No account required.</div>
  <div id="localLeaderboardRows" aria-live="polite"></div>
</section>
<script src="leaderboard.js"></script>
```

2. In `award(i)`, inside `if(scores[i]>=7)` insert, before the `if(!winnerPaid&&count===1)` reward block:

```js
if(window.castleLeaderboard)window.castleLeaderboard.recordWinner(names[i], names[1-i], count);
```

3. In the `if(instantWin)` block inside `$('start').onclick`, call the same method with `names[0],names[1],count` after assigning `scores[0]=7`, so power-up wins are recorded once.

The existing `RESET EVERYTHING` action deletes every localStorage key starting with `castle`, so it already clears `castleLeaderboardV1` too.

## Verification

- Complete a standard 1-player victory at seven points; the human winner's wins increase.
- Complete a 2-player match; the winner's wins and the other player's losses increase.
- Use a Victory Drumstick power-up; the winner is recorded exactly once.
- Refresh; entries persist in that browser.
- In a different browser, the scores are empty (intentional).
- Try a name containing `<script>`; the table uses `textContent`, not HTML insertion.
- Reset everything; saved entries disappear.
- Verify the game still loads and plays normally.

The local leaderboard is **not online**. Shared/cross-device standings would require an authenticated backend and server-side score validation to limit tampering.
