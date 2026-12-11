# Local leaderboard

Keep leaderboard.js beside index.html. The panel below the game shows the ten players with the most wins in this browser profile on this site. Ties favor fewer losses, then alphabetical order. Use unique nicknames. Capitalization is ignored and identical names share one record.

The game records a result at seven points or when a Victory Drumstick wins a match. Both humans count in two-player games. In solo games only the human counts. Losses before the first victory and scores outside the top ten are retained in localStorage under castleLeaderboardV1. RESET EVERYTHING clears these records along with other game progress.

Scores can be edited locally and do not sync across devices. No account or server is involved.

## Browser checks

With Node.js and Playwright installed, run `node test-leaderboard.cjs` from the project root. Set CHROMIUM to a local Chromium executable if Playwright's bundled browser is unavailable.

The test loads the game in an isolated browser and calls the point handler directly to simulate goals. For a manual check, play to seven, check the panel below the game, and refresh to confirm the result remains.
