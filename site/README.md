# PUNCHER support site

Next.js App Router and Tailwind CSS documentation, alongside the Vite sequencer in `../app`.

## Run locally

From the repository root:

```sh
pnpm install
pnpm --dir site dev
```

The support site starts at http://localhost:3001. If that port is occupied, the terminal prints the next available port, starting with 3002. `pnpm start` at the repository root starts both workspaces; the sequencer prefers port 3000. To start only the sequencer, use `pnpm --dir app dev`. Set `PORT` to request an exact site port.

## Build and check

```sh
pnpm --dir site build
pnpm --dir site typecheck
pnpm --dir site test
pnpm --dir site dev
# In a second terminal, while the site is running:
pnpm --dir site test:smoke
```

`test` validates guide URLs, section anchors, cross-references, and screenshot files. `test:smoke` checks all rendered routes, local links, images, and the 404 response. Set `SITE_TEST_URL` to test a different port. The site uses self-hosted font packages; a production build does not fetch fonts from Google. A production build writes static files to `site/out`.

## Configure the app link

Copy `.env.example` to `.env.local` and set `NEXT_PUBLIC_APP_URL` to the sequencer URL if needed. It defaults to `http://localhost:3000` in development and `/edit` in production. Next.js includes the URL in the browser bundle at build time.

## Publish the docs and editor together

From the repository root, run `pnpm build:publish`. This builds the Next.js documentation as static HTML and the Vite editor with an `/edit/` asset base, then assembles both into `dist/publish`. The docs live at `/` and `/docs/*`; the editor lives at `/edit`. Deploy `dist/publish` as one static site.

For Cloudflare Pages, connect the repository with its root as the build directory, use `pnpm build:publish` as the build command, and set `dist/publish` as the output directory. Attach `punchermidi.app` to that Pages project. An apex domain on Pages requires Cloudflare nameservers, so add the domain to Cloudflare and change its nameservers at GoDaddy. Keep any existing email or other DNS records when moving DNS. The default production app link is `/edit`; set `NEXT_PUBLIC_APP_URL` at build time only if the editor URL changes. No publishing credentials or hosting service are required for local development.

## Analytics

A production build loads the Google Tag Manager container set in `lib/config.ts` on every page; `pnpm dev` doesn't. Search, editor launches, theme changes, and enlarged screenshots are pushed to its data layer through `lib/analytics.ts`.

## Design system and skins

`app/globals.css` defines the skin contract at the top of the file. Components use semantic tokens exposed to Tailwind through `@theme inline`:

| Tokens | Purpose |
| --- | --- |
| `--page`, `--surface`, `--soft` | Page, cards, and inset surfaces |
| `--ink`, `--muted`, `--line` | Text and dividers |
| `--accent`, `--accent-soft`, `--accent-bright`, `--on-accent` | Interactive color and emphasis |
| `--stage`, `--shadow` | Screenshot framing |
| `--screen`, `--screen-ink`, `--overlay` | Image frames and modal surfaces |

Moss and Iris demonstrate two skins, each with light and dark modes. Add or change token values without editing components. The selector is in `components/header.tsx`. Theme preferences persist in local storage; the initial mode follows the system. A fixed inline bootstrap applies saved preferences before paint.

Typography uses **DM Sans** for body text, **Space Grotesk** for headings, and **IBM Plex Mono** for labels and keys. These Google Fonts are served locally through Fontsource packages with their OFL licenses.

## Update the documentation

Edit the guide files in `content/docs`. Each `.md` filename is its URL slug (for example, `getting-started.md` becomes `/docs/getting-started`). The frontmatter sets the title, group, description, and navigation order. Use `## Section title {#section-id}` for sections so their links remain stable. The site reads these files for navigation, search, page metadata, section links, and previous/next guides. Keep existing filenames and section IDs stable for incoming links.

The guides are translated into French, Japanese, Slovak, Simplified Chinese, Korean, Thai, and Persian: `content/i18n/<lang>/<slug>.md`, one file for each English guide, with the same filename, section IDs, screenshots, and working links. `pnpm --dir site test` checks all eight languages. The site's own words (header, home page, footer) are in `locales/<lang>.ts`, following `locales/en.ts`. English is served at the root; other languages use their tag, such as `/ko/docs/voices`. Persian is right-to-left, with `<html dir>` set before first paint in `app/layout.tsx`.

Update every translation in the same pull request as the English guide. Register new languages in `lib/i18n.ts`, `app/layout.tsx` (the browser-language redirect), and the editor's `GUIDE_LANGUAGES` in `../app/src/localize/localization.ts`, which routes Help links to translated guides. Keep UI labels consistent with the editor's locale files. Screenshots are shared English-language captures; translate their captions, not the pixels.

Screenshots in `public/screenshots` are copies of the application's documented screenshots in `../screenshots`, including the existing feature slices. Register a new image in `lib/screenshots.ts`, then add `![Caption](/screenshots/filename.png)` at the end of a section in its Markdown file. Static imports provide image dimensions. The screenshot component opens the original image in a keyboard-accessible dialog.

The support site's UI follows its skin; screenshots deliberately retain the app's appearance at capture time. Refresh the source screenshots when app controls change, then copy the revised files here.

Capture the current desktop, phone, settings, and feature examples from this worktree:

```sh
pnpm --dir app dev --host 127.0.0.1 --port 3010
# In a second terminal; choose a scratch directory outside the checkout:
node app/scripts/docs-shots.mjs --url http://127.0.0.1:3010 --out <scratch>/docs
```

The script uses `verify-shot.ts` and isolated headless Edge profiles with fake MIDI ports. It seeds the same patch for every capture, uses valid core pace identifiers, and fails on page errors or missing controls. `--only velocity` refreshes one recipe; `--from modulation` resumes at a recipe. `verify-shot.ts --clip <selector>` captures a focused UI region. Review the images, copy the generated PNGs to `site/public/screenshots`, and update matching files in `screenshots` used by the repository README. Update translated captions whenever the example changes. The recipes cover all 27 registered images, including the first chord and the chord progression dialog. Check that the piano roll is visible in the workspace and that Voice 2’s band wraps on step 2.

Search is local and indexes guide titles, descriptions, section titles, and prose. It opens from the header or **Ctrl/⌘ K**. Use Tab to reach a result, Enter to open it, and Escape to close. Mobile navigation and image enlargement also use native dialogs for focus trapping and Escape handling.

## Content sources

The guides were checked against the repository's README, keyboard handlers, sequencer defaults, and existing UI screenshots. The visual organization draws on [Tailwind's documentation](https://tailwindcss.com/docs). Setup follows [Next.js](https://nextjs.org/docs/app/getting-started/installation) and [Tailwind's PostCSS integration](https://tailwindcss.com/docs/installation/using-postcss).
