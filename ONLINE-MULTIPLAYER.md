# Private online play

Online play uses the existing GitHub Pages site and the Supabase Free project. The game can host up to two private rooms at once. Each room lasts up to ten minutes and admits a host and one approved guest. The invite goes in the URL fragment and the game removes it after reading it. Supabase stores only a hash of the invite. Reloading restores the waiting room from the signed-in player's membership. The host's original tab keeps its invite link.

## Choose where to test

A separate preview keeps the test rooms, accounts, and scores apart from the live game. It uses a second GitHub Pages site and a second Supabase project. Supabase includes up to two Free projects across organizations where you are an owner or administrator. Check for a free slot before creating one. [Supabase Free plan](https://supabase.com/docs/guides/platform/billing-on-supabase)

The main-site option below takes fewer steps and is easy to roll back. While it is enabled, anyone visiting the game can see **Play Online** and create a room. Joining a specific room still requires its invite and the host’s approval.

## Option A. Create a separate preview

### 1. Make a GitHub Pages preview

1. On GitHub, create an empty **public** repository named `castle-clash-pong-preview` in your account. Leave the README, license, and gitignore options unchecked. GitHub Pages supports public repositories on GitHub Free.
2. On a computer with Git installed, run these commands. Replace `YOUR-GITHUB-USER` with the preview repository owner. The `preview` remote points only to the new repository.

   ```sh
   git clone https://github.com/noahatwood/castle-clash-pong.git castle-clash-pong-preview
   cd castle-clash-pong-preview
   git remote add preview https://github.com/YOUR-GITHUB-USER/castle-clash-pong-preview.git
   git push -u preview main
   ```

3. In the **preview repository**, open **Settings → Pages**. Under **Build and deployment**, choose **Deploy from a branch**, then **main** and **/ (root)**. Save, wait for publication, and open the URL shown there. It usually looks like `https://YOUR-GITHUB-USER.github.io/castle-clash-pong-preview/`. Use this same HTTPS link on both devices. [GitHub Pages instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

### 2. Create and prepare a separate Supabase project

1. In the Supabase dashboard, choose **New project**. Select an organization on the Free plan, name the project `castle-clash-pong-preview`, and save the database password privately. Use this new project throughout the preview setup.
2. Copy its **Project URL** and **Publishable key** from **Connect** or **Project Settings → API Keys**. The project reference is the part before `.supabase.co` in the Project URL.
3. From the preview checkout above, use the Supabase CLI to link to that project and apply the repository’s migrations. Use Node.js 20 or later for `npx`. Replace `YOUR-PREVIEW-PROJECT-REF` with the new reference. Check the reference against the preview dashboard before the push. The dry run lists the migrations without applying them.

   ```sh
   npx supabase@latest login
   npx supabase@latest link --project-ref YOUR-PREVIEW-PROJECT-REF
   npx supabase@latest db push --linked --dry-run
   npx supabase@latest db push --linked
   ```

   A fresh database should receive the leaderboard, waiting-room, room-recovery, and private match channel migrations. [Supabase CLI reference](https://supabase.com/docs/reference/cli/supabase-db-push)

### 3. Configure anonymous sign-ins and private channels

These settings apply to whichever Supabase project serves the test. For Option A, make them in the preview project.

1. In Cloudflare’s **Turnstile** dashboard, add a **Managed** widget. For its allowed hostname, use the hostname of the test website, such as `YOUR-GITHUB-USER.github.io`. Enter the hostname without `https://` or the repository path. Copy the site key and keep the secret private. [Turnstile setup](https://developers.cloudflare.com/turnstile/get-started/)
2. In Supabase **Authentication**, find the sign-in providers settings and enable **Anonymous Sign-Ins**. In the Auth attack protection settings, turn on **CAPTCHA protection**, select **Cloudflare Turnstile**, and paste the Turnstile **secret key** there. [Anonymous sign-ins](https://supabase.com/docs/guides/auth/auth-anonymous) · [CAPTCHA setup](https://supabase.com/docs/guides/auth/auth-captcha)
3. In the project’s **Realtime Settings**, turn off **Allow public access**. The game uses private topics. The existing leaderboard uses HTTP. [Realtime authorization](https://supabase.com/docs/guides/realtime/authorization)

### 4. Enable online play on the preview

Replace the contents of `supabase-config.js` in the preview checkout with the following, filling in the three **public** values for that preview. The Turnstile secret, database password, and any Supabase secret or service-role key stay out of Git and the browser.

```js
window.castleSupabase = Object.freeze({
  projectUrl: 'https://YOUR-PREVIEW-PROJECT-REF.supabase.co',
  publishableKey: 'YOUR-PREVIEW-PUBLISHABLE-KEY',
  onlineEnabled: true,
  onlineCaptchaSiteKey: 'YOUR-PUBLIC-TURNSTILE-SITE-KEY'
});
```

Publish the config to the preview repository.

```sh
git add supabase-config.js
git commit -m "Enable online play on the preview site"
git push preview main
```

Wait for the Pages deployment, then open the preview URL in a fresh browser tab. **Play Online** should appear. Create a room to confirm the Turnstile check and anonymous sign-in work.

## Option B. Test on the main site and roll back with one change

1. Use the existing Supabase project. The multiplayer migrations are already in `main`. Confirm your Supabase GitHub deployment applied the waiting-room, recovery, and private match channel migrations before switching on the menu.
2. Follow the Auth, Turnstile, and Realtime steps in **Option A, step 3** on that project. Use the production site hostname for the Turnstile widget, currently `noahatwood.github.io`.
3. In a small PR against `main`, keep the existing production Project URL and publishable key in `supabase-config.js`. Add only `onlineEnabled: true` and `onlineCaptchaSiteKey: 'YOUR-PUBLIC-TURNSTILE-SITE-KEY'`. Merge and wait for GitHub Pages to publish it.
4. To roll back, revert that config PR or set `onlineEnabled: false` in a new commit. Wait for Pages to publish and reload both devices. **Play Online** should disappear. The database migrations can stay installed. Ask testers in open matches to leave and reload, since already loaded tabs can keep running the previous code until they reload or their room expires.

## Run the two-device test

1. Open the same HTTPS game URL on an iPhone in Safari and on a second device. Create a room, share the invite, approve the guest, and pick an unlocked map and ball. Try reloading in the waiting room before starting.
2. Play two full games, swapping who hosts. Check that both screens show the same map, ball, equipped skins, and score. Finish one with a host win and one with a guest win. Each winner should earn exactly 15 coins.
3. Briefly disconnect one device and check that the match pauses and resumes. Check that leaving frees the room. Verify from a third browser that someone outside the room cannot receive private match updates and that the approved guest can send only to the guest topic.

The menu option appears when `onlineEnabled` is true. Art is served from `assets/art/`. Match messages carry catalog IDs for the two sprites, the host's map, and the host's ball. The two browsers reuse the same art files.

The host's browser runs the simulation. The devices send only short state or input messages, about 10 host sends and 5 guest sends each second during play. With each message delivered to one other subscriber, that is about 30 metered messages per second per room. Use for casual play with friends. Coins are stored on the winning device. The host determines the result, so this mode uses the room's score and leaves public rankings to existing play modes.
