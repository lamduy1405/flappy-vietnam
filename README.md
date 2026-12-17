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
| `.github/workflows/deploy.yml` | Puts the game on GitHub Pages after every push to `main` |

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

## Publish it on GitHub Pages (one time)

In the GitHub repository: **Settings > Pages > Build and deployment > Source: GitHub Actions**. After that, every push to `main` updates the live game at `https://<your-username>.github.io/<repository-name>/`.

## Good to know

- Each browser is one player. A new phone or a cleared browser starts as a new player with zero points.
- Points live in the player's browser and are copied to the ranking. Someone who knows coding could still fake their own numbers, but never another player's.
