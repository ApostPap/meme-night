# Meme Night

A party game for captioning your own photos. One screen (TV, projector or laptop) shows the photo,
everyone plays from their phone, and the funniest caption wins the round.

![The TV after a round: the winning caption printed on the photo, the other captions and the scores](docs/screenshots/tv-result.png)

- **Your photos.** Upload them from the decks page (works from a phone's camera roll too), or copy a folder onto the mini PC and import it with one command.
- **Phones are the controllers.** Scan the QR code on the TV, type a name and you're in. No app or account needed.
- **Two ways to play.** Each round shows a photo and everyone plays a caption, or shows a caption and everyone plays the photo that fits it best from a hand of photos.
- **Two ways to caption.** Deal hands of caption cards (the classic way), let everyone write their own, or allow both.
- **Two ways to judge.** A judge that rotates each round, or everyone votes (you can't vote for yourself).
- **Survives real life.** Refreshing, locking a phone or dropping off Wi-Fi keeps your seat, your hand and your score.

It's self-hosted: the web app goes on Vercel (free tier is plenty) and the game server runs on a computer you own.
This README calls that computer "the mini PC", but anything always on that runs Docker or Node 22 works.
The repo ships no photos, only caption sets (see [Caption decks](#caption-decks)), so bring your own.

## Screenshots

**On the TV**

| | |
|---|---|
| ![TV lobby with the QR code, room code, players and game settings](docs/screenshots/tv-lobby.png) | ![TV during judging: the photo and the captions everyone played](docs/screenshots/tv-judging.png) |
| The lobby: scan the QR code, the host picks the deck and rules | Judging: everyone's captions, face up |
| ![TV in a caption-first round: one caption and the photos everyone played for it](docs/screenshots/tv-judging-caption.png) | ![TV at the end of the game: the winner, final scores and the night's winning memes](docs/screenshots/tv-gameover.png) |
| Caption-first rounds: everyone plays a photo (captions in any language) | Game over: final scores and the night's best memes |

**On the phones**

<p>
  <img src="docs/screenshots/phone-submit.png" width="24%" alt="Phone: pick a caption card from your hand">
  <img src="docs/screenshots/phone-judging-vote.png" width="24%" alt="Phone: vote for the funniest caption">
  <img src="docs/screenshots/phone-submit-caption.png" width="24%" alt="Phone: pick the photo that fits the caption">
  <img src="docs/screenshots/phone-result.png" width="24%" alt="Phone: the round's winner">
</p>

Pick a caption, vote for the funniest, play a photo for a caption, see who won.
The photos in these screenshots are the placeholder drawings from the built-in preview page (`/preview` in dev mode).

## Quick start (one computer, 2 minutes)

```bash
git clone https://github.com/ApostPap/meme-night.git && cd meme-night
cd server && cp .env.example .env && npm install && npm run dev     # set ADMIN_PASSWORD in .env first
# in a second terminal:
cd web && npm install && npm run dev
```

Open `http://localhost:5180/deck`, unlock it with your `ADMIN_PASSWORD`, make a deck and drop some photos in.
Then open `http://localhost:5180/tv` on the big screen and join from phones on the same Wi-Fi with the QR code.
To play over the internet instead, follow [Set up the mini PC](#set-up-the-mini-pc) and [Deploy the web app to Vercel](#deploy-the-web-app-to-vercel).

## How it fits together

```
 phones ──┐                          ┌──────────────────────────────────────────────┐
          ├── https ──► Vercel ──────┤ web/  TV screen, phone controller, decks page │
 TV ──────┘      │                   └──────────────────────────────────────────────┘
                 │
                 └──── wss + https ──► Cloudflare Tunnel ──► mini PC
                                                              server/  game rooms (Socket.IO),
                                                                       deck API, photo files
```

Vercel only serves the static web app. It can't keep a long-lived game server running, so the real-time
game runs on the mini PC next to the photos, reachable through a Cloudflare Tunnel hostname.

| Folder | What it is | Runs on |
|---|---|---|
| `web/` | React + Vite app: `/tv`, `/play`, `/deck` | Vercel |
| `server/` | Node + Express + Socket.IO: game rules, deck storage, image hosting | Mini PC |
| `tv-app/` | Android TV app that opens the TV screen full screen | The TV (sideloaded with adb) |

## Play

1. Open `https://<your-vercel-app>/tv` on the TV (its browser, a cast Chrome tab, or a laptop on HDMI). A room opens with a four-letter code and a QR code.
2. Everyone scans the QR code or goes to `/play` and enters the code.
3. The first person to join is the host. They (or the TV) pick the deck and rules, then start.
4. Each round: the photo appears on the TV, players pick or write a caption on their phone, the captions are dealt face up on the TV, and the judge (or everyone, in voting mode) picks the winner.

## Run it locally

Needs Node 22.9 or newer.

```bash
cd server
cp .env.example .env        # set ADMIN_PASSWORD
npm install
npm run dev                 # http://localhost:3001

cd ../web
npm install
npm run dev                 # http://localhost:5180
```

Phones on the same Wi-Fi can join at `http://<this-computer's-ip>:5180`. Without `VITE_SERVER_URL`, the web app looks
for the server on port 3001 of whatever host it was loaded from.

`npm test` in `server/` runs the rules tests and an end-to-end game over real sockets.
`http://localhost:5180/preview` (dev only) renders every screen from sample data, which is handy for design work.

## Set up the mini PC

### 1. Run the server

**With Docker** (from the repo root on the mini PC):

```bash
cp server/.env.example server/.env    # set ADMIN_PASSWORD and ALLOWED_ORIGINS
docker compose up -d --build
```

Photos and decks are stored in `./data`. Back that folder up if the photos matter to you.

**Without Docker:**

```bash
cd server
cp .env.example .env
npm ci --omit=dev
npm start
```

Keep it running with whatever the mini PC already uses (systemd, pm2, NSSM or Task Scheduler on Windows).

### 2. Point Cloudflare at it

In the Cloudflare dashboard: **Zero Trust > Networks > Tunnels**.

- **cloudflared already runs on the mini PC:** open that tunnel, add a **public hostname** such as
  `memes-api.yourdomain.com` with service `http://localhost:3001`.
- **No tunnel yet:** create one, copy its token into `.env` at the repo root as `TUNNEL_TOKEN=...`, add the public hostname
  with service `http://server:3001`, then run `docker compose --profile tunnel up -d`.

Check it: `https://memes-api.yourdomain.com/health` should answer `{"ok":true,...}`.

Things to know:
- WebSockets work through tunnels without extra settings.
- Photos are served with year-long immutable caching, so Cloudflare's edge serves repeat views instead of your home connection.
- Don't put Cloudflare Access in front of this hostname: guests' phones would hit a login page.

## Deploy the web app to Vercel

```bash
cd web
vercel link                                   # once
vercel env add VITE_SERVER_URL production     # https://memes-api.yourdomain.com
vercel deploy --prod
```

Or import the repo in the Vercel dashboard with **Root Directory** `web` and the same environment variable.
`VITE_SERVER_URL` is baked in at build time, so redeploy after changing it.

Then put the Vercel address in `ALLOWED_ORIGINS` in `server/.env` on the mini PC (the `*` form covers preview deploys) and restart the server.

## The Android TV app

`tv-app/` is a small Android TV / Google TV app that opens the TV screen full screen. Over a TV browser it adds:
a tile in the TV's app row, no screensaver mid-game, automatic retry when the network drops, and remote (D-pad)
control of the buttons. It loads the live website, so web updates reach the TV without reinstalling.

Build and install (needs JDK 17+ and the Android SDK; on the TV, turn on Developer options and network debugging):

```bash
cd tv-app
gradlew.bat assembleRelease                  # or ./gradlew on macOS/Linux
adb connect <tv-ip>:5555                     # accept the prompt on the TV once
adb install -r app/build/outputs/apk/release/app-release.apk
```

First tell it which page to open: add `memeNightUrl=https://<your-vercel-app>/tv` to `tv-app/local.properties`
(git ignores that file), or pass `-PmemeNightUrl=https://<your-vercel-app>/tv` to the build. Without it the app
opens a placeholder address and the build prints a warning.

## Adding photos

- **Decks page:** `https://<your-vercel-app>/deck`, unlocked with `ADMIN_PASSWORD`. Drag photos in or pick them from a phone.
  Big photos are shrunk in the browser before upload. Captions go in the same page, one per line.
- **A folder on the mini PC:**

  ```bash
  cd server
  npm run import -- "/path/to/folder"                     # new deck named after the folder
  npm run import -- "/path/to/folder" --name "Ski trip"
  npm run import -- "/path/to/folder" --deck <deckId>     # add to an existing deck
  ```

  A `captions.txt` in the folder (one caption per line) is added to the deck's caption cards.

  With Docker (no Node needed on the host), put the folder inside `import/` next to `docker-compose.yml` and run:

  ```bash
  docker compose exec server node scripts/import-folder.js "/import/Ski trip"
  ```

Every photo is converted to WebP (max 1600 px) with a thumbnail. Animated GIFs stay animated.

## Rules and settings

| Setting | Options |
|---|---|
| Each round starts with | A photo (players play captions) or a caption (players play a photo from a hand of 6) |
| Captions | Caption cards only, write your own, or both (a hand of cards plus a blank card). Hidden when rounds start with a caption |
| Who picks | A judge that rotates each round, or everyone votes (ties share the point) |
| Play to | 3, 5, 7 or 10 points, or until the last photo (or caption) |
| Timer | Off, 30 s, 45 s, 60 s, 90 s or 2 min to answer. With a timer, voting also gets 45 s |

- 3 to 12 players. Hands are 7 cards, so with card-only captions a deck needs about 8 captions per player.
  With "both", a deck with too few captions quietly switches to writing.
- Caption-first rounds need at least one caption in the deck and about 4 photos per player (hands are 6 photos).
  Each caption is used once, so the deck's captions set how many rounds there can be.
- The host (TV or first phone) can skip a photo, remove a player or end the game. If the judge drops out, the host can pick the winner.

## Caption decks

`decks/classic-memes/` has ready-made caption cards to paste into any deck (one per line on the decks page):

| File | Captions |
|---|---|
| `captions-clean.txt` | English, family-friendly |
| `captions-nsfw.txt` | English, adult (drinking, dating, sex jokes). Add on top of the clean set for adults-only nights |
| `captions-el-clean.txt` | Greek, family-friendly |
| `captions-el-nsfw.txt` | Greek, adult |

The photos those decks were played with are blank meme templates, which are other people's images, so they aren't
included. See [decks/classic-memes/README.md](decks/classic-memes/README.md).

## Keeping secrets out of git

Everything secret lives in files that `.gitignore` already excludes. Keep it that way:

| File | Holds | Where |
|---|---|---|
| `server/.env` | `ADMIN_PASSWORD` (unlocks deck editing), `ALLOWED_ORIGINS` | The mini PC |
| `.env` (repo root) | `TUNNEL_TOKEN` for the optional Cloudflare Tunnel container | The mini PC |
| `web/.env.local` | Written by `vercel env pull` / `vercel link`, can contain a Vercel token | Your computer |
| `web/.vercel/` | Links the folder to your Vercel project | Your computer |
| `tv-app/local.properties` | Android SDK path and your `memeNightUrl` | Your computer |
| `data/`, `import/` | Your photos and decks | The mini PC |

Only the `.env.example` files are committed, with placeholder values. `VITE_SERVER_URL` is not a secret (it ends up in
the public JavaScript anyway), but it's still set in Vercel rather than in the repo, so forks point at their own server.

## Good to know

- **Photo privacy:** photo addresses are random and unlisted, but anyone who has one can open it. Only the deck list (names and counts) is public. Uploading, editing and deleting need the password.
- **Running games live in memory.** Restarting the server ends games in progress. Decks and photos are on disk and stay.
- **Fonts:** meme text uses Anton. Greek and Cyrillic captions fall back to Fira Sans Extra Condensed, which only downloads when those letters appear.

## License

[MIT](LICENSE). The caption files in `decks/` are covered by it too.
