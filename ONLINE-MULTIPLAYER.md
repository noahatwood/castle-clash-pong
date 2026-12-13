# Private online waiting rooms

This migration adds the database functions for creating, joining, approving, and leaving a waiting room. It uses Supabase Auth identities. The browser can use anonymous sign-in when the lobby screen is built. Each room has one host, one guest seat, and a ten-minute lifetime. At most two rooms can be active. A guest gets the room state after asking to join, and only the host can approve them.

Share the random invite in a URL fragment, remove the fragment after reading it, and keep the invite out of logs. The database stores its hash. Players can look up their own room status without exposing the room or their identity to other users.

Reloading can restore an active waiting room from the signed-in player's membership. The invite link stays in the host's original tab.

The next step is a lobby screen with anonymous sign-in, host map and ball selection, and a ready prompt. Before exposing the screen publicly, set up anonymous sign-in abuse protection and test the flow against a Supabase project. Gameplay will use a private Realtime channel restricted to the host and approved guest. Test channel access separately in Supabase before adding games or rewards.
