# My Money — Official Website

Scroll-driven 3D marketing site for **My Money**, the free Android expense tracker by
Arnesh Karunagaran (Trezinox Innovations).

Live project: <https://github.com/arnesh-code/my-money-app>

## Stack

- **Vite 5** — static multi-page build (7 HTML pages), `base: './'` so `dist/` works from any subpath
- **Hand-written HTML/CSS** — no framework, no GSAP; design tokens in `assets/css/main.css`
- **Three.js** (`scene.js`) — one fixed WebGL canvas, ~24k particles morphing between four
  scroll-driven formations (orb → bar chart → wave sheet → coin stacks)
- **Vanilla JS** (`main.js`) — nav, IntersectionObserver reveals, tilt, dark-band switching,
  GitHub release detection, changelog renderer, mailto contact form

## Commands

```bash
npm install
npm run dev        # dev server on :3100
npm run build      # outputs dist/
npm run preview    # serves dist/ on :4173
```

> If `npm` fails in your shell ("Could not determine Node.js install directory"), call Vite directly:
> `node node_modules/vite/bin/vite.js build` / `node node_modules/vite/bin/vite.js preview --port 4180 --strictPort`

## Automatic version detection

No manual edits per release. On load, `assets/js/main.js` fetches
`https://api.github.com/repos/arnesh-code/my-money-app/releases/latest` and:

- updates every `[data-version]` element (badges, buttons, meta lines, changelog)
- rewrites APK download links from the release asset URL
- caches the response in `localStorage` for 15 minutes
- falls back to a bundled snapshot (v1.0.1, 9 Dec 2026, 51.7 MB) when offline or
  rate-limited, and labels it honestly (`offline snapshot`)

## Structure

```
index.html        Home — hero, features, 3D analysis band, screenshots, why/steps, CTA
features.html     Full feature list (7 groups)
screenshots.html  App screenshots grid
download.html     Dark hero, download card, changelog, install steps, FAQ
about.html        Story, principles, developer, facts table
privacy.html      Privacy policy (links to the canonical GitHub Pages copy)
contact.html      Contact cards, mailto composer, quick answers
assets/css/main.css   design system (tokens, header, sections, dark band, reveals, responsive)
assets/js/main.js     interactions + GitHub release sync
assets/js/scene.js    Three.js scroll-morph scene (window.__mmScene debug hook)
img/screenshots/      screenshot placeholders (SVG — swap for real PNGs)
public/robots.txt
scripts/check-links.mjs   static QA: verifies every href/src/anchor in dist/ resolves
```

### Replacing the screenshot placeholders

`img/screenshots/*.svg` are generated mockups. Drop the real PNGs in that folder with the
same file names (`01-dashboard`, `02-add-transaction`, `03-transactions`, `04-budgets`,
`05-analysis`, `06-dark-mode`) and rebuild — the `<img>` tags are bundled by Vite.

## 3D scene notes

- Formation is chosen by `data-scene="0|1|2|3"` on the section in view; particles lerp
  between precomputed formations, coins float only in formation 0
- Dark sections toggle `.backdrop-dark.is-on` + `body[data-theme="dark"]`; the scene lerps
  particle colours to match. Pages that **start** dark (download.html) ship with
  `is-on`/`data-theme="dark"` in the markup so there is no flash of light background
- Adaptive quality: FPS is sampled for 1.5 s; below 42 fps the pixel ratio drops and the
  particle draw range is cut to 55 %
- `prefers-reduced-motion` freezes the scene and disables reveals/transitions

## QA

```bash
node scripts/check-links.mjs   # 146 relative refs across 7 pages — must all resolve
```

Lighthouse (homepage): **Accessibility 100 · Best Practices 100 · SEO 100**

## Deploying (GitHub Pages)

1. `npm run build`
2. Publish `dist/` (e.g. with an Action, or push to `gh-pages`)
3. `base: './'` already makes relative asset paths safe under a subpath
4. Once the final domain is known, add `sitemap.xml` + a `Sitemap:` line in `robots.txt`
