# Private online play

Online play uses the existing GitHub Pages site and the Supabase Free project. The game can host up to two private rooms at once. Each room lasts up to ten minutes and admits a host and one approved guest. The invite goes in the URL fragment and the game removes it after reading it. Supabase stores only a hash of the invite. Reloading restores the waiting room from the signed-in player's membership. The host's original tab keeps its invite link.

## Set up a hosted test

1. Apply the waiting-room migration and the private Realtime channel migration in a Supabase test project.
2. Enable anonymous sign-in in Supabase Auth. Configure Turnstile to protect new anonymous sign-ins. Keep the Turnstile secret in Supabase and use its public site key in the browser config.
3. Turn off Allow public access in the project's Realtime settings. This keeps subscriptions private. The existing leaderboard uses HTTP and needs no Realtime access.
4. In a local copy of `supabase-config.js`, set the test project's public URL and publishable key. Add `onlineEnabled: true` and `onlineCaptchaSiteKey` with the Turnstile public site key. Preview that copy over HTTPS or localhost.
5. Verify that an outside browser can't read either match topic and that guests can send only on their own topic. Play two complete games with the two devices swapping seats. Check iPhone Safari, leaving a room, reconnecting, and earning the winner's 15 coins once.

The menu option appears when `onlineEnabled` is true. Art is served from `assets/art/`. Match messages carry catalog IDs for the two sprites, the host's map, and the host's ball. The two browsers reuse the same art files.

The host's browser runs the simulation. The devices send only short state or input messages, about 10 host sends and 5 guest sends each second during play. With each message delivered to one other subscriber, that is about 30 metered messages per second per room. Use for casual play with friends. Coins are stored on the winning device. The host determines the result, so this mode uses the room's score and leaves public rankings to existing play modes.
