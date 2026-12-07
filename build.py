#!/usr/bin/env python3
"""Build the offline Discovery Arena from the live site.

Produces a self-contained bundle that plays the real 3D battle with no
server, no LLM and no MAMMAL call: the game's own JavaScript runs unchanged,
and a shim answers the handful of API calls it makes from a bundled pool of
molecules the pipeline already generated and scored.

Why render from the live site rather than re-implementing the templates: the
battle page is Jinja with ~96 expressions across two templates. Asking Flask
for the finished HTML is both less code and less likely to drift when the
templates change.

    python3 build.py [--host https://deep2lead.dlyog.com] [--target influenza_na]

Re-run it after changing the game's JS, CSS or templates. Bump CACHE in
sw.js when you publish, or installed clients keep the old shell.

Beyond vendoring the page, the build strips the parts of the web app that
cannot work without a server -- sign-in, XP, leaderboards, tutorials, the
other sections of the site -- and puts the three offline play modes in the
sidebar instead. Nothing offline should advertise a page that 404s.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import pathlib
import re
import shutil
import subprocess
import sys
import urllib.request

HERE = pathlib.Path(__file__).resolve().parent
FONT_CSS = HERE / "static" / "vendor" / "fonts.css"
FONT_DIR = HERE / "static" / "vendor" / "fonts"

# Fetched with a generic client string: this is a build tool pulling public
# web fonts, and there is no reason to put the user or their project in a
# third-party request log.
UA = "Mozilla/5.0 (compatible; offline-build/1.0)"


def fetch(url: str, timeout: int = 45) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def vendor_fonts(html: str) -> str:
    """Download the Google Fonts CSS + woff2 files and rewrite to local paths.

    Offline means offline: a remote font URL would leave the app waiting on a
    network that is not there. Falls back to leaving system fonts in place if
    the download fails, which costs typography but never breaks the build.
    """
    m = re.search(r'href="(https://fonts\.googleapis\.com/css2\?[^"]+)"', html)
    if not m:
        return html
    css_url = m.group(1).replace("&amp;", "&")
    FONT_DIR.mkdir(parents=True, exist_ok=True)
    try:
        css = fetch(css_url).decode("utf-8")
    except Exception as e:
        print(f"  ! fonts: {e} — leaving system fallbacks", file=sys.stderr)
        return html

    for furl in sorted(set(re.findall(r"url\((https://fonts\.gstatic\.com/[^)]+)\)", css))):
        name = furl.rsplit("/", 1)[-1].split("?")[0]
        dest = FONT_DIR / name
        if not dest.exists():
            try:
                dest.write_bytes(fetch(furl))
            except Exception as e:
                print(f"  ! font {name}: {e}", file=sys.stderr)
                continue
        css = css.replace(furl, f"fonts/{name}")
    FONT_CSS.write_text(css, encoding="utf-8")
    print(f"  fonts: {len(list(FONT_DIR.iterdir()))} files vendored")

    # Drop preconnects and point the stylesheet at the local copy.
    html = re.sub(r'<link[^>]+fonts\.(googleapis|gstatic)\.com[^>]*rel="preconnect"[^>]*>', "", html)
    html = re.sub(r'<link[^>]+rel="preconnect"[^>]+fonts\.(googleapis|gstatic)\.com[^>]*>', "", html)
    return html.replace(m.group(1), "static/vendor/fonts.css")


def rewrite_assets(html: str) -> str:
    """Absolute /static/... -> relative static/..., and strip cache-busters.

    Relative paths matter: the bundle must work from a file path, a local
    server and a project subdirectory on Pages without rewriting anything.
    """
    html = re.sub(r'(src|href)="/static/([^"?]+)(\?[^"]*)?"', r'\1="static/\2"', html)
    return html.replace('href="/"', 'href="index.html"')


# The sidebar the live site renders links to a dozen server-backed pages. None
# of them exist offline, so the whole nav is replaced by the three play modes.
SIDEBAR_NAV = """    <div class="sidebar-nav d2l-modes">
      <div class="nav-section-label">Play</div>
      <a href="index.html" data-mode="solo" class="d2l-mode-link" title="Solo run">
        <span class="nav-icon">&#9876;&#65039;</span><span class="nav-label">Solo Run<small>You against the target</small></span>
      </a>
      <a href="index.html?mode=rival" data-mode="rival" class="d2l-mode-link" title="Play with an agent">
        <span class="nav-icon">&#128752;&#65039;</span><span class="nav-label">You vs Agent<small>An agent races you to the bar</small></span>
      </a>

      <!--
        Agent Arena is not a third play mode and listing it as one was wrong.
        Solo Run and You vs Agent are the same 3D game with the same controls;
        the arena replaces that view entirely with a side-by-side panel and
        takes the controls away. Shown as a peer of the two play modes it reads
        as a bug -- the player clicks a third "mode" and lands somewhere that
        looks like a different product.

        So it keeps its own section and is labelled for what it is: something
        to watch, not something to play.
      -->
      <div class="nav-section-label">Visualizer</div>
      <a href="index.html?mode=arena" data-mode="arena" class="d2l-mode-link" title="Watch two agents search">
        <span class="nav-icon">&#129302;</span><span class="nav-label">Agent Arena<small>Watch two agents search &middot; no controls</small></span>
      </a>

      <!--
        The same Learn and Research sections the online site has, so the two
        read as one product rather than two apps. They are marked as needing a
        connection because this build genuinely cannot serve them -- an
        unmarked link that fails on a plane is worse than no link.
      -->
      <div class="nav-section-label">Learn</div>
      <a href="#" data-d2l-pipeline class="d2l-mode-link" title="The five-step discovery loop">
        <span class="nav-icon">&#128300;</span><span class="nav-label">How It Works<small>The discovery loop &middot; offline</small></span>
      </a>
      <a href="https://deep2lead.dlyog.com/learn" target="_blank" rel="noopener" class="d2l-online-link" title="Learning Hub (needs a connection)">
        <span class="nav-icon">&#129517;</span><span class="nav-label">Learning Hub<small>Online</small></span>
      </a>
      <div class="nav-section-label">Research</div>
      <a href="https://deep2lead.dlyog.com/papers" target="_blank" rel="noopener" class="d2l-online-link" title="Research Papers (needs a connection)">
        <span class="nav-icon">&#128196;</span><span class="nav-label">Research Papers<small>Online</small></span>
      </a>
    </div>
"""

SIDEBAR_FOOTER = """    <div class="sidebar-footer">
      <button class="theme-toggle-btn nav-label" id="themeToggleBtn" title="Toggle theme">
        <span class="theme-toggle-icon" id="themeToggleIcon">&#9681;</span>
        <span id="themeToggleLabel">Classic Theme</span>
      </button>
      <button id="pwa-install-btn" style="display:none;width:100%;margin-top:8px;padding:5px 0;border-radius:5px;border:1px solid var(--accent,#58a6ff);background:transparent;color:var(--accent,#58a6ff);font-size:0.65rem;font-weight:600;cursor:pointer;letter-spacing:.04em;" title="Install the offline arena">
        &#11015; Install App
      </button>
      <button data-d2l-update class="nav-label" style="width:100%;margin-top:6px;padding:5px 0;border-radius:5px;border:1px solid var(--muted,#555);background:transparent;color:var(--muted,#888);font-size:0.62rem;font-weight:600;cursor:pointer;letter-spacing:.04em;" title="Clear the cached copy and reload the newest build">
        &#8635; Update App
      </button>
      <div class="nav-label" style="font-size:0.62rem;color:var(--muted,#555);margin-top:10px;text-align:center;line-height:1.5;">
        Offline build &middot; no server, no LLM<br>
        <a href="https://www.dlyog.com/responsible-ai" target="_blank" rel="noopener" style="color:var(--accent,#58a6ff);text-decoration:none;">DLYog AI constitution</a>
      </div>
    </div>
"""


def cut(html: str, start: str, end: str, replacement: str, label: str) -> str:
    """Replace the block from `start` up to the first `end` after it."""
    i = html.find(start)
    if i < 0:
        print(f"  ! {label}: start marker not found - left as is", file=sys.stderr)
        return html
    j = html.find(end, i)
    if j < 0:
        print(f"  ! {label}: end marker not found - left as is", file=sys.stderr)
        return html
    return html[:i] + replacement + html[j + len(end):]


def simplify_chrome(html: str, win_threshold: float | None = None) -> str:
    """Remove everything offline cannot honour, and wire up the mode menu.

    A dead link in a conference demo is worse than no link: it looks broken and
    it invites someone to click into a 404 while the room watches.
    """
    html = cut(html, '    <div class="sidebar-nav">', "\n    </div>\n", SIDEBAR_NAV, "sidebar nav")
    html = cut(html, '    <div class="sidebar-footer">', "\n    </div>\n", SIDEBAR_FOOTER, "sidebar footer")

    # Header buttons that point at server-only pages.
    for dead in (
        '<a href="/game/pathohunt-3d/tutorial" class="btn btn-sm btn-info me-2">\u2753 How to Play</a>',
        '<a href="/game/pathohunt-3d" class="btn btn-sm btn-outline-secondary me-1">\u25c0 Select Target</a>',
    ):
        html = html.replace(dead, "")

    # Two more dead ends inside overlays: the welcome card's Learning Hub link
    # and the error screen's Experiment Studio link.
    html = cut(html, '<a href="/learn" id="gcWelcomePaper"', "</a>", "", "welcome learn link")
    html = cut(html, '<a href="/run-3d"', "</a>", "", "error studio link")

    # Anything still pointing at a site path restarts the arena instead.
    html = re.sub(r'href="/(?!/)[^"]*"', 'href="index.html"', html)

    # The service worker is registered at an absolute path, which only works
    # when the bundle is served from a domain root. Relative keeps it working
    # from a subdirectory (GitHub Pages) and from a local folder.
    # app_update.js owns service-worker registration (it needs
    # updateViaCache:"none" and an update check on every start). Neutralise the
    # live site's inline call rather than leaving two registrations racing,
    # one of which would revalidate sw.js against the HTTP cache.
    html = html.replace(
        "navigator.serviceWorker.register('/sw.js', { scope: '/' })",
        "Promise.resolve(/* registered by app_update.js */)")
    html = html.replace(
        "navigator.serviceWorker.register('sw.js', { scope: './' })",
        "Promise.resolve(/* registered by app_update.js */)")

    # The animated discovery loop. Self-contained (its own CSS and markup), so
    # it needs nothing from static/ and survives being re-rendered from the
    # live site. Opened by anything carrying data-d2l-pipeline.
    if "pipeline_loop.js" not in html:
        html = html.replace("</body>",
                            '<script src="pipeline_loop.js?b=' + build_stamp()
                            + '"></script>\n</body>')
    if "app_update.js" not in html:
        html = html.replace("</body>",
                            '<script src="app_update.js?b=' + build_stamp()
                            + '"></script>\n</body>')

    # The live page is rendered with the current community record baked in, and
    # the game seeds the player's "best" from it. Offline there is no community:
    # that leaves the run opening at someone else's 73.5% with a "WINNING!" badge
    # lit before the player has fired anything, and in this build it can sit
    # above the win bar, so the run is over before it starts. Clear it.
    html = re.sub(r'window\.GAME_COMMUNITY_SEED = "[^"]*";',
                  'window.GAME_COMMUNITY_SEED = "";', html)
    html = re.sub(r'window\.GAME_COMMUNITY_SEED_SCORE = [0-9.]+;',
                  'window.GAME_COMMUNITY_SEED_SCORE = 0;', html)

    # The client sets its win line to known+5% and never updates it from the
    # session, while the scoring rule is known+9%. Online that shows a bar a
    # player can cross without winning; offline both sides are ours, so pin the
    # page to the same threshold the bundled pool carries.
    if win_threshold:
        html = re.sub(r"window\.GAME_WIN_SCORE = [0-9.]+;",
                      f"window.GAME_WIN_SCORE = {win_threshold};", html)

    # The page's own disclaimer is a bar pinned across the bottom of the
    # screen. The offline build keeps a permanent "OFFLINE BUILD" marker in the
    # header and puts the same text behind the (i) button beside it, so the
    # claim is always on screen without a strip across a 3D game.
    html = cut(html, '<div id="disclaimerBanner"', "</div>\n", "", "disclaimer banner")

    # Deprecated since iOS 15; the modern name is what browsers read now, and
    # the old one alone logs a console warning on every load.
    html = html.replace('<meta name="apple-mobile-web-app-capable" content="yes">',
                        '<meta name="apple-mobile-web-app-capable" content="yes">\n'
                        '<meta name="mobile-web-app-capable" content="yes">')

    # Stripping an element leaves the page's own scripts reaching for it. The
    # welcome modal did exactly that -- removing its dead "Learning Hub" link
    # made getElementById("gcWelcomePaper").addEventListener throw, which also
    # killed the click-outside-to-dismiss handler on the line after it. Make
    # every such lookup null-safe rather than chase them one at a time.
    html = re.sub(r'(document\.getElementById\(("|\')[^)]+\2\))\.addEventListener',
                  r"\1?.addEventListener", html)

    # A help chat that cannot reach a model would just be a broken widget.
    html = re.sub(r'\s*<script src="static/js/help_chat\.js"></script>', "", html)
    html = re.sub(r'\s*<link rel="stylesheet" href="static/css/help_chat\.css"[^>]*>', "", html)
    return html


def inject_modes(html: str) -> str:
    """Add the agent-mode stylesheet and script."""
    if "agent_modes.js" in html:
        return html
    b = build_stamp()
    html = html.replace("</head>",
        '<link rel="stylesheet" href="agent_modes.css?b=' + b + '">\n</head>')
    return html.replace("</body>",
        '<script src="agent_modes.js?b=' + b + '"></script>\n'
        '<script src="tour.js?b=' + b + '"></script>\n</body>')


def inject_shim(html: str) -> str:
    """Load the offline shim before the game's own scripts.

    It must come first: the shim replaces window.fetch, and the game captures
    no reference to it before DOMContentLoaded, so installing early is enough
    to intercept every call the game makes.
    """
    if "offline_shim.js" in html:
        return html
    tag = ('<script src="static/vendor/smiles-drawer.min.js"></script>\n'
           '<script src="offline_shim.js?b=' + build_stamp() + '"></script>\n')
    # Ahead of the first game script, whichever it happens to be.
    m = re.search(r'<script src="static/js/[^"]+"></script>', html)
    return html[:m.start()] + tag + html[m.start():] if m else html.replace("</body>", tag + "</body>")


def build_stamp() -> str:
    """Short hash of the app's own JS/CSS, used to bust browser caches.

    index.html is served no-cache, so changing the query on these three tags is
    enough to guarantee a rebuilt app never runs against a stale cached script.
    Without it, any browser that cached a previous build keeps serving it until
    the cache expires -- which is how a fixed bug appears to come back.
    """
    h = hashlib.sha256()
    for fname in ("offline_shim.js", "agent_modes.js", "agent_modes.css",
                  "tour.js", "pipeline_loop.js", "app_update.js"):
        f = HERE / fname
        if f.is_file():
            h.update(f.read_bytes())
    return h.hexdigest()[:10]


def write_manifest() -> str:
    """Emit an offline manifest and return the filename index.html should link.

    The game's own static/manifest.json is the live site's: start_url points at
    /game/pathohunt-3d, which does not exist here. Installed, the app opened on
    a 404 -- masked in the container by nginx's SPA fallback, but a hard 404 on
    the native server. Everything here is relative so the build also works when
    it is served from a subpath, and the icon purposes are split because Chrome
    warns that "any maskable" on one entry renders badly on some platforms.
    """
    name = "manifest.webmanifest"
    modes = [("Solo Run", "index.html"),
             ("You vs Agent", "index.html?mode=rival"),
             ("Agent vs Agent", "index.html?mode=arena")]
    icons = []
    for size in (192, 512):
        src = f"static/images/icon-{size}.png"
        for purpose in ("any", "maskable"):
            icons.append({"src": src, "sizes": f"{size}x{size}",
                          "type": "image/png", "purpose": purpose})
    doc = {
        "name": "Deep2Lead — Offline Discovery Arena",
        "short_name": "Deep2Lead",
        "description": "Replay-driven drug discovery arena. Runs with no server, "
                       "no LLM and no network.",
        "start_url": "index.html",
        "scope": "./",
        "display": "standalone",
        "orientation": "landscape-primary",
        "background_color": "#0d1117",
        "theme_color": "#00d4ff",
        "categories": ["games", "education"],
        "icons": icons,
        "shortcuts": [
            {"name": n, "short_name": n, "url": u,
             "icons": [{"src": "static/images/icon-192.png", "sizes": "192x192"}]}
            for n, u in modes
        ],
    }
    (HERE / name).write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n",
                             encoding="utf-8")
    print(f"  manifest: wrote {name} (start_url=index.html)")
    return name


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", default="https://deep2lead.dlyog.com")
    ap.add_argument("--target", default="influenza_na")
    ap.add_argument("--src", default="", help="gemmacure-v2 checkout to copy static/ from")
    args = ap.parse_args()

    src = pathlib.Path(args.src) if args.src else HERE.parent / "gemmacure-v2"
    static_src = src / "backend" / "static"
    if static_src.is_dir():
        shutil.copytree(static_src, HERE / "static", dirs_exist_ok=True)
        print(f"  static: copied from {static_src}")
    else:
        print(f"  static: {static_src} not found — using what is already here")

    # The bundled pool is the source of truth for this target's numbers.
    win_threshold = None
    pool_path = HERE / "data" / "pool.json"
    if pool_path.is_file():
        pool = json.loads(pool_path.read_text(encoding="utf-8"))
        meta = next((t for t in pool.get("targets", []) if t.get("id") == args.target), None)
        if meta:
            win_threshold = meta.get("win_threshold")
            print(f"  pool: {args.target} win_threshold={win_threshold}")
        else:
            print(f"  ! pool has no target '{args.target}'", file=sys.stderr)

    url = f"{args.host}/game/pathohunt-3d/{args.target}"
    print(f"  fetching {url}")
    html = fetch(url).decode("utf-8")
    if "game_battle_3d.js" not in html:
        print("  ! that page does not look like the battle page", file=sys.stderr)
        return 1

    manifest = write_manifest()
    html = re.sub(r'<link rel="manifest" href="[^"]*">',
                  f'<link rel="manifest" href="{manifest}">', html)

    html = vendor_fonts(html)
    html = rewrite_assets(html)
    html = simplify_chrome(html, win_threshold)
    html = inject_shim(html)
    html = inject_modes(html)

    # The shim reads this to know which target the bundle was built for.
    html = html.replace("</head>",
                        f'<script>window.D2L_OFFLINE_TARGET = "{args.target}";</script>\n</head>')

    out = HERE / "index.html"
    out.write_text(html, encoding="utf-8")
    print(f"  wrote {out} ({len(html):,} bytes)")

    left = [u for u in re.findall(r'https?://[^"\' )]+', html)
            if "fonts.g" in u or "/static/" in u]
    print("  remaining external asset refs:", left or "none")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
