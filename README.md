# Flappy Vietnam

A little Flappy Bird-inspired journey through Vietnam. Fly through five cities (a new one every 10 pipes), earn a point per pipe, spend points in the boutique, and see every player in the public ranking.

## Files

| File | What it does |
|---|---|
| `index.html` | The page |
| `src/styles.css` | All styles |
| `src/game.js` | The game, the boutique and all pixel art |
| `src/online.js` | Player names and the public ranking |
| `src/config.js` | Your Supabase URL and publishable key |
| `src/vendor/supabase.js` | Supabase browser library, version 2.119.2 (MIT licence) |
| `supabase/setup.sql` | Creates the ranking table and its safety rules |
| `supabase/2-player-accounts.sql` | Adds name + password accounts, so points come back on any device |

## Run it on your computer

```bash
npm run dev
```

Then open http://127.0.0.1:5173

## Switch on the online ranking (one time)

1. Create a free project at supabase.com.
2. Open **SQL Editor**, paste all of `supabase/setup.sql` and press **Run**.
3. Open **Authentication > Sign In / Providers** and turn on **Allow anonymous sign-ins**.
4. Open **Project Settings > API Keys**. Copy the **Project URL** and the **publishable key** (or the legacy **anon public** key) into `src/config.js`.

Never put the **secret** or **service_role** key in this project. The publishable key is safe in a public page because the rules in `setup.sql` only let each player change their own row.

## Live game

GitHub Pages serves the `main` branch as it is (**Settings > Pages > Deploy from a branch > main, / (root)**). Every push to `main` updates https://lamduy1405.github.io/flappy-vietnam/ within a minute or two. No build step is needed.

## Good to know

- Each player has a name and a password. Logging in on any device brings back their points, best score, purchases and look. Logging out clears that browser, but the account stays safe online.
- The game screen is wide (16:9). The world is 960 x 540; city artwork is drawn on its original 480 x 640 grid and stretched sideways.
- Points live in the player's browser and are copied to the ranking. Someone who knows coding could still fake their own numbers, but never another player's.
