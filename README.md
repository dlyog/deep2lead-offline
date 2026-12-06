# Deep2Lead — Offline Discovery Arena

The **real** Discovery Arena — same 3D battle, same UI, same game code —
running with no server, no LLM and no MAMMAL call. Built for conference use,
where a network or GPU problem must not be able to take the demo down.

Self-contained: everything needed to play is in this repository. `build.py`
is the only thing that reaches outside it, and only when regenerating
`index.html` from the live site.

```
deep2lead-offline/
├── index.html          generated — do not hand-edit, re-run build.py
├── offline_shim.js     replaces window.fetch; answers the game's API calls
├── agent_modes.js      the two agent modes
├── agent_modes.css
├── manage.sh           start / stop / restart / status / log
├── Dockerfile          static bundle behind nginx
├── build.py            regenerates index.html
├── sw.js               service worker (offline shell)
├── data/pool.json      6,430 real molecules across 6 targets
└── static/             the game's own JS, CSS, textures, audio, vendored libs
```

## Honesty

Every molecule and pKd here is real output from Deep2Lead v2 — a fine-tuned
generator and the IBM MAMMAL binding model — **replayed, not generated live**.
No model runs in this app. The build says so without pinning a strip across a
3D game, because a replay presented as live inference would breach the lab's
own Principle VII:

- the live page's "ONLINE VERIFIED" badge is rewritten to a permanent
  **● OFFLINE BUILD** marker in the header, and "ONLINE LAB" to "REPLAY LAB" —
  both of those claims are false here. The arena carries its own copy of the
  marker, since it covers the page header;
- an **(i)** button next to that marker opens the full disclaimer: replay not
  inference, pKd is an estimate, the agents are search policies, educational
  use only;
- every shim response carries `simulated: true`.

pKd is a model estimate, never a measured Ki or IC50. Real-time generative
design is not part of this app by design — it is available under contract.
See the [DLYog AI constitution](https://www.dlyog.com/responsible-ai).

## Run

Two ways, same bundle on the same port. `manage.sh` drives both.

```sh
./manage.sh start              # serve the files directly (needs python3)
./manage.sh start --container  # run it under Docker or Podman instead
```

Then open <http://localhost:8778>, and install from the address bar
(Chrome/Edge) or File → Add to Dock (Safari) for a desktop window and icon.

| Command | |
|---|---|
| `./manage.sh start [--container] [--port=N]` | start it |
| `./manage.sh stop [--container]` | stop it |
| `./manage.sh restart [--container]` | stop then start |
| `./manage.sh status [--container]` | is it up, and on what |
| `./manage.sh log [--container] [-f]` | show output, `-f` follows |
| `./manage.sh build` | build the container image locally |

### Container

The image is a static bundle behind nginx — no model, no Python, nothing
calling out. `start --container` pulls the published image, and falls back to
building locally if it cannot reach the registry.

```sh
docker run -d -p 8778:80 --name deep2lead-offline ghcr.io/dlyog/deep2lead-offline:latest
```

Published for `linux/amd64` and `linux/arm64`, so Apple Silicon and Intel both
get a native image.

**For a venue with bad or no WiFi, pre-pull and carry it:**

```sh
docker pull ghcr.io/dlyog/deep2lead-offline:latest
docker save ghcr.io/dlyog/deep2lead-offline:latest | gzip > d2l-offline.tar.gz
# on the day, on any machine with Docker:
docker load < d2l-offline.tar.gz
```

A container still needs Docker installed and a registry to pull from, so it is
not a replacement for the offline bundle — it is the portable option for people
who would rather not think about Python versions.

## The three modes

Picked from the sidebar, or by URL:

| Mode | URL | What happens |
|---|---|---|
| **Solo Run** | `index.html` | the normal single-player battle, untouched |
| **You vs Agent** | `index.html?mode=rival` | you play; an agent answers each of your scored shots with one of its own and races you to the bar |
| **Agent vs Agent** | `index.html?mode=arena` | two agents play each other on any of the six targets while the audience watches — pause, speed (0.5×–4×) and rematch |

The rival answers each **scored attack**, not each trigger pull: a shot that
misses the pathogen never reaches the scoring pipeline, so it does not earn the
agent a turn either.

### What an "agent" is here

A search policy over the bundled corpus, nothing more. Each turn it decides how
far above its current best to look and how often to reach at all:

| | reaches for better | reach above best | behaviour |
|---|---|---|---|
| **Agent Optimiser** | 72% of turns | +0.010 | creeps steadily |
| **Agent Explorer** | 34% of turns | +0.022 | lurches, misses more |
| **Agent Rival** | 62% of turns | +0.090 | exactly the human's odds |

The two arena agents are deliberately matched on expected gain per turn and
differ only in variance. Over 250 simulated matches on each of the six targets
that comes out 46–52% each, median 18–21 rounds — so any given match is
genuinely open. A demo whose winner is a foregone conclusion is theatre.

Both arena agents start holding the **known drug** for the target, which is
where a real campaign starts; the gap to the win bar is the whole problem.

## What the shim answers

| Endpoint | Offline behaviour |
|---|---|
| `game/session/start` | creates a local session from the bundled pool |
| `game/session/<id>/attack` | draws a molecule, returns its real stored scores |
| `game/attack/<id>/ai-result` | always `done` — scoring is synchronous offline |
| `molecule/svg` | drawn client-side with the vendored SmilesDrawer |
| `game/validate` | accepts |
| `game/leaderboard` | empty — there are no other players offline, and inventing entries would be a lie |
| `game/tts` | no audio |

Anything else returns 501 rather than failing silently, and non-API requests
fall through to the network so a hosted copy still behaves normally.

## Build

```sh
python3 build.py                      # defaults to influenza_na
python3 build.py --target covid19_mpro
```

It copies `gemmacure-v2/backend/static/`, fetches the rendered battle page from
the live site, vendors the Google Fonts, rewrites asset paths to relative,
strips everything offline cannot honour, and injects the shim and agent modes.
Rendering from the live site avoids re-implementing ~96 Jinja expressions
across two templates and will not drift when they change.

What the build strips, and why — a dead link in a conference demo looks broken
and invites someone to click into a 404 while the room watches:

- the whole sidebar (Learning Hub, Tutorial, Quantum Lab, Agents, Experiment
  Studio, Leaderboard, Top Candidates, Competitions, Research Paper, My
  Experiments, Game History) → replaced by the three play modes;
- sign-in, the Explorer avatar and the XP bar — there are no accounts offline;
- "How to Play" and "Select Target" in the header;
- the help chat, which cannot reach a model;
- the page's own "Educational Use Only" bar pinned across the bottom — its text
  now lives behind the (i) button instead;
- **the community-best seed.** The live page bakes in the current community
  record and the game seeds the player's "best" from it. Offline that opened
  every run at someone else's 73.5% with the "WINNING!" badge already lit —
  above the win bar, so the run was over before it started.
- it also pins `GAME_WIN_SCORE` to the pool's threshold. The client sets its
  win line to known+5% and never updates it from the session, while the scoring
  rule is known+9%; left alone, the HUD shows a bar you can cross without
  winning. *(That mismatch is live-site behaviour too, and worth fixing there.)*

Re-run after changing the game's JS, CSS or templates. **Bump `CACHE` in
`sw.js` when publishing**, or installed clients keep the old shell.

## Pool

`data/pool.json` — 6,430 molecules across 6 targets (0.47 MB): influenza
neuraminidase, SARS-CoV-2 main protease, HIV-1 protease, EGFR, BRAF V600E and
SIRT1. Regenerate from curated molecules (`gate_passed`, no structural alerts)
for public releases.

## Verified

Played in a browser at 1440×900:

- **Solo** — session created through the shim, turns completed, HUD updated,
  service worker active, run opens at 0% with no false "WINNING!" badge, and
  client and shim agree on the 71.6% bar.
- **You vs Agent** — real spacebar fires; the rival answered each scored attack
  and drew its molecule; panel sits clear of both the assay pipeline and the
  molecule dock.
- **Agent vs Agent** — full match to a result (19 rounds), structures rendered
  for both sides, honest result copy, ticks measured at the configured rate.
- The disclaimer opens and closes from the header in every mode, and nothing
  is left pinned across the bottom of the viewport.

And in the container, on arm64 (Docker 29.10, nginx 1.27-alpine):

- `manage.sh build` → `start --container` → `status` → `log` → `restart` →
  `stop`, with the healthcheck reporting `healthy` and `status` reading the
  port off the running container rather than assuming the default.
- Every asset served with the right content type — `index.html`,
  `offline_shim.js`, `agent_modes.js`/`.css`, `sw.js`, `data/pool.json`,
  `static/vendor/fonts.css` — `no-cache` on `index.html` and `sw.js`, a
  week on the fingerprinted assets, and unknown paths falling back to the
  page rather than a 404.
- A full Agent vs Agent match from the container: Optimiser cleared the bar
  at 71.8% in 25 rounds against Explorer's 70.5%. (On the native server the
  same match went the other way in 17 rounds — the balance is not fixed.)

**Not yet verified:** relaunching with the network genuinely off after install,
and the service worker itself. Worth one manual check in Chrome before relying
on it at a venue.

## Licence

Code: **Apache-2.0** — see [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE).
Molecule dataset (`data/pool.json`): **CC BY 4.0**.

Bundled third-party software and fonts keep their own licences, all of them
permissive and all compatible with Apache-2.0: three.js, Chart.js and
SmilesDrawer are MIT; chroma.js (inside SmilesDrawer) is BSD-3-Clause; the
ColorBrewer colour specifications it uses are Apache-2.0; JetBrains Mono and
Space Grotesk are SIL OFL 1.1. Attribution and the conditions that apply are in
[`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

Do not strip the licence headers from the minified files in `static/vendor/` —
they are part of the required notice. This build contains no audio files.
