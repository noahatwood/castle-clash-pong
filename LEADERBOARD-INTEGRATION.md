# Castle leaderboards

Serve index.html, leaderboard.js and supabase-config.js together over HTTPS or localhost. The local board works without the config file. Each browser ranks nicknames by wins, then fewer losses, then name. Matching names ignore case. Losses before a first win are saved.

## Shared standings

Choose Show standings to read the online top ten. Check Share results to submit future games from that browser. Both humans count in a two-player game. Solo games count the human only, including Victory Drumstick wins. A shared nickname earns one win without a loss. Local results survive network failures. Failed uploads are not retried.

Each local nickname gets a random private browser token. The database stores its hash and assigns a public knight number. After sharing a match, the Blue player can explicitly save or clear a separate public nickname. The game keeps in-game nicknames on the device and sends only the chosen public nickname and the equipped nameplate's catalog ID. The other seat keeps its existing profile. The same nickname on another device gets a separate record. RESET EVERYTHING clears local scores, tokens and consent. Public totals remain. There is no account recovery.

Shared results are self-reported. The database denies direct table access, increments totals itself and limits each token to one update per five seconds. A player can still invent results or generate new tokens. Use for casual play only. Monitor usage before wider release.

## GitHub deployment

The linked Supabase GitHub integration must use the repository root and deploy migrations from supabase/migrations. Verify the preview check and production deployment settings before merging. The project_id in supabase/config.toml is a local CLI label. The GitHub integration selects the hosted database.

supabase-config.js contains only the public project URL and publishable key. Never commit a service-role key, database password or private access token. For preview testing, point a local copy of this file at the preview URL and publishable key. The committed settings target production.

After deployment, click Show standings and verify an empty state or table loads. Opt in and finish a match, then refresh standings in a second browser. No manual table policies are needed. The migration grants only the two game functions to the anonymous API role.

## Automated checks

Install Playwright, Chromium and @electric-sql/pglite for testing. Run `node test-leaderboard.cjs` and `node test-online.cjs` in the project root. Set CHROMIUM to an installed Chromium executable if needed. The first suite drives the game scoring handler. The second uses two isolated browser contexts and runs the migration in local PostgreSQL through a test adapter. Neither writes live scores.
