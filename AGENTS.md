# Agent Instructions for vscode-markdown-preview-enhanced

This file provides context for AI coding agents (GitHub Copilot, Claude, etc.) working in this repository.

## Project Overview

This is the **VS Code extension** for Markdown Preview Enhanced. It wraps the [crossnote](https://github.com/shd101wyy/crossnote) markdown rendering library and exposes it as a VS Code webview preview, custom editor, and notebook support.

## Architecture

- **`src/extension.ts`** — Extension entry point (Node.js / desktop VS Code)
- **`src/extension-web.ts`** — Web extension entry point (VS Code for the Web / vscode.dev)
- **`src/extension-common.ts`** — Shared activation logic used by both entry points
- **`src/preview-provider.ts`** — Webview panel provider for the live markdown preview
- **`src/notebooks-manager.ts`** — Manages per-workspace notebook instances
- **`src/config.ts`** — Reads and writes VS Code settings, bridges to crossnote's `NotebookConfig`
- **`src/backlinks-provider.ts`** — Provides backlink references in the editor
- **`build.js`** — esbuild config: bundles `extension.ts` → `out/native/extension.js` and `extension-web.ts` → `out/web/extension.js`
- **`gulpfile.js`** — Copies crossnote's `out/styles`, `out/webview`, and `out/dependencies` into `crossnote/` for packaging

## Key Conventions

### Code Style

- **Single quotes** everywhere (Prettier-enforced)
- **TypeScript**: `strict: true` — no implicit `any`
- Package manager: **pnpm** (not npm or yarn), pinned via the `packageManager` field in `package.json`
- **nix shell**: the dev environment (node, pnpm, vsce, playwright browsers) is provided by `flake.nix` → `shell.nix`. With direnv (`use flake` in `.envrc`) the tools are available automatically; otherwise prefix commands with `nix develop -c` (e.g. `nix develop -c pnpm build`).

### Runtime Support

- **`engines.vscode` floor is `^1.82.0`** (decided 2026-09-08, after [crossnote#493](https://github.com/shd101wyy/crossnote/issues/493) / [crossnote#494](https://github.com/shd101wyy/crossnote/pull/494)) — VS Code 1.82 is the first release whose extension host runs Node 18 (Electron 25 → Node 18.15.0). Older VS Codes run Node 16, where the bundled cheerio cannot load at all (`ReadableStream is not defined`). Use `^1.82.0`, not a higher floor such as `^1.86.0`: VS Code 1.82–1.85 sit below cheerio's declared Node minimum (18.17) but were verified working, and crossnote's full test suite passes on Node 18.15.0.
- **cheerio must resolve to exactly `1.0.0`** — never widen crossnote's pin back to a `^` range. A floating `^1.0.0-rc.12` resolved to cheerio 1.2.0 (requires Node ≥ 20.18) in extension 0.8.32+ and crashed activation with `ReferenceError: File is not defined`. See crossnote's `AGENTS.md` → "Runtime Support" for the VS Code/Electron/Node mapping and the full evidence.
- **Development and CI run Node 18** (decided 2026-09-09, mirroring [crossnote#495](https://github.com/shd101wyy/crossnote/pull/495)) — a green run on Node 20+ proves nothing for the VS Code versions the extension supports, whose extension host runs Node 18. `shell.nix` brings `nodejs_18` from a pinned nixpkgs-24.11 import (the rolling channel dropped EOL Node 18; derive the platform via `pkgs.system`, `builtins.currentSystem` is unavailable under pure eval) and both GitHub workflows install the version in [`.tool-versions`](.tool-versions) (18.17.1) — keep the two on the same major version. Dev-only tools must stay Node-18-loadable too: eslint is held at the 9.x line (10 requires Node ≥ 20.19) and lint-staged at 15.x (16 requires Node ≥ 20.17). The exception is `vsce`: every released line fails to load on Node 18 (its bundled undici references the `File` global at load — 2.32.0 crashes with `File is not defined` despite engines claiming `>= 16`; 3.x declares engines ≥ 20) — so CI runs the vsce packaging/publishing steps on Node 20 while everything gating the extension itself stays on 18.

### Build & Lint

- Build: `pnpm build`
- Lint: `pnpm check:all` (ESLint + Prettier + tsc)
- Fix: `pnpm fix:all`
- Watch mode (for extension dev): `pnpm watch`

### Working with Local crossnote

The extension depends on `crossnote` as a local path dependency. When making changes to crossnote:

1. In `~/Workspace/crossnote`: run `pnpm build`
2. In this repo: run `pnpm add ../crossnote` to update `node_modules/crossnote` with the new build
3. Then run `pnpm build` to rebundle the extension

> **Note**: pnpm copies `file:` dependencies into its virtual store (`node_modules/.pnpm`) rather than symlinking the source directory, so you must re-run `pnpm add ../crossnote` after any crossnote build to pick up changes.

> **Note**: pnpm 10 blocks dependency build scripts by default, so `pnpm install` warns about "Ignored build scripts" (esbuild, sharp, fsevents, …). This is expected — those packages work via prebuilt platform binaries, and playwright browsers are provided by the nix shell.

## Where a Change Belongs

**Whatever is wrong with how a note is read or rendered is fixed in [crossnote](https://github.com/shd101wyy/crossnote), not here.** This repository is crossnote's host: it hands the engine VS Code's editor, settings, file system and webview, and it is not a second implementation of the engine. A bug whose cause is in crossnote is fixed there, released there, and picked up here with the next pin bump — and a new way of rendering a note is made there first, the setting that turns it on following here. (Written down on 2026-12-19 after the audit of 0.8.43: most of what that release fixed in this repository was crossnote's business done over again in the host.)

**Ask where the cause is before changing anything here:**

- **Does it reproduce with crossnote alone?** Render the note with `Notebook.init` in a script, open it in `crossnote serve`, export it. What is wrong there too is crossnote's, whatever the extension shows.
- **Is it a reading of the markdown, or of the page crossnote makes of it?** Which lines are code, where a formula begins and ends, what a link or a wikilink points at, what a marker becomes on the page: the parser knows, and only the parser knows. The host asks it — a function crossnote does not export yet is exported there, not written again here.
- **Is it a list, a default or a rule crossnote also holds?** The schemes a link may have, the delimiters of a formula, the names of the themes, what a setting means for the page: crossnote decides, and the setting here hands the user's value over. The default of a setting that maps onto a `NotebookConfig` key is crossnote's (`getDefaultNotebookConfig()`); it is not chosen a second time in `package.json` or `src/config.ts`.

**What is VS Code's stays here:** commands and keybindings, editors and their selections, the workspace and its folders, the settings and their mapping onto `NotebookConfig`, the URIs and the file system of the host, trust, the CSP and the webview's addresses, the messages between the page and the host, and what a click becomes — an edit, a reveal, a prompt. The host validates the final URI before it is opened.

**A feature with a half on each side is made in crossnote first.** crossnote owns the reading and says in a message what the host needs to act on (the line and the column of a marker, the address of a link); the host turns the message into VS Code's API. The host does not rewrite the markdown before it is rendered, does not read the page's HTML again to find what the engine wrote, and does not parse a note with a regex to learn what the parser knows: two readings of one note disagree sooner or later, and the user sees it. Every fix of the checkbox scan in 0.8.43 ([#2526](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2526), [#2528](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2528), [#2531](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2531)) was the host's own reader disagreeing with the parser, and a default written in both repositories had drifted apart (`mathInlineDelimiters`, `mathBlockDelimiters`).

**What stands against this rule today is not extended** — a bug in one of these is fixed where its cause is, or is a reason to move it:

- `src/task-checkbox.ts` and `media/task-checkbox.js` make `[ ]` anywhere on a line a checkbox by rewriting the markdown before `parseMD`, with a reading of their own of code, formulas, comments and fences.
- `src/markdown-blocks.ts` splits a note into blocks for the AI translation with its own reading of front matter and fences.
- `src/wikilink-helpers.ts` splits the target of a wikilink as `Notebook.processWikilink` does, and the completion of `src/block-id-completion-provider.ts` resolves a target without `Notebook.resolveWikilink`.
- `src/line-fragment.ts`, `isInFencedBlock` in `src/extension-common.ts` and the `WIKILINK_RE` of the wikilink providers read a link or a note that the engine reads too.
- The light/dark pairing of the preview theme (`getPreviewThemeByLightOrDark` in `src/notebooks-manager.ts`), the defaults written as literals in `src/config.ts`, and the image lightbox of `media/` — the Mermaid zoom is the same kind of feature, and it is crossnote's (`enableMermaidZoom`).

## Extension Bundling Notes

The native extension (`out/native/extension.js`) is bundled by esbuild with `platform: 'node'`. Some packages require special handling:

- **`node-tikzjax`**: WASM data files (`tex.wasm.gz`, `core.dump.gz`, `tex_files.tar.gz`) are copied to `out/tex/` by `build.js` at build time, because `node-tikzjax` uses `__dirname`-relative paths to locate them.
- **`markdown_yo`**: `markdown_yo_wasm_api.wasm` is copied to `out/native/` by `build.js` because the Emscripten module resolves it relative to `__dirname` at runtime.
- **`jsdom`** (used by node-tikzjax): `xhr-sync-worker.js` is copied to `out/native/` because `jsdom` calls `require.resolve('./xhr-sync-worker.js')` at load time.
- **`vscode`**: always marked as external (provided by the VS Code runtime).

## Testing

- Run tests: `pnpm test` (alias for `pnpm test:unit`, the mocha unit tests in `test/`)
- For manual testing, press **F5** in VS Code to launch the Extension Development Host.
- After making changes to `build.js` or `src/`, run `pnpm build` then reload the Extension Development Host (`Developer: Reload Window`).

### Test the web extension too

The extension also ships as a web extension (the `"browser"` entry of `package.json`), and there it is built and runs differently: crossnote and its Node dependencies are bundled for the browser, and the extension runs in a web worker of the browser. A change that passes every test and every check on the desktop can still keep the extension from activating, or a file of a note from loading, on the web.

**After a change to `build.js`, to `src/` or to the pinned crossnote, test the web extension in VS Code for the Web as well. A run on the desktop is not a test of it.**

- CI runs `pnpm test:web` on every push and pull request (the `Test the web extension` job of `.github/workflows/test.yml`): it builds the web bundle in its dev mode, runs VS Code for the Web in Playwright's Chromium and checks what the preview does there (`test/web/checks.js`: the extension activates and the note renders with a Mermaid diagram and math, scroll sync in both directions, zoom, the page's base, a local image, a relative link opening the other note, a presentation with the theme of the setting). When it fails, the job uploads the screenshots and the report.
- Run it yourself before pushing: `pnpm test:web` with Node 20 or later (`@vscode/test-web` and Playwright need it), after `pnpm exec playwright-core install chromium`. It builds the dev-mode web bundle into `out/web/`; `pnpm build` makes the production one again.
- To look at it by hand, `pnpm run-in-browser` starts the same dev-mode build on `http://localhost:3000/`, with crossnote's files served from `http://localhost:6789/`. Open the address in a browser, open a folder in it, open a Markdown file and run `Markdown Preview Enhanced: Open Preview to the Side`.
- A packaged web extension does not use the local server: it loads crossnote from `https://cdn.jsdelivr.net/npm/crossnote@<version>/out/`. After the pin changes, that version has to be on npm before a packaged build can be tested.

When something does not show:

- The server has to be bound to `localhost`, not `127.0.0.1`: bound to `127.0.0.1` the extension host does not start (`Failed to construct 'URL': Invalid URL`) and no extension runs, while their commands are still listed in the palette.
- An extension that fails to activate says so in the browser console (`Activating extension '…' failed`, with the error) and under `Developer: Show Running Extensions`. A preview command that cannot run shows a dialog.
- In VS Code for the Web 1.149 a webview that is created right after another one was closed stayed without its page in every run we saw, with VS Code's own Markdown preview as well. Before blaming the extension for an empty preview that follows a closed one, reload the window and open the preview once.
- Quick Open does not find the files of the folder there (the test server has no file search provider): open files from the Explorer.
- The Settings editor opens as a floating editor. With it focused, `View: Close Editor` closes the active editor of the group behind it as well.

## Release Process

Releases are automated via [`.github/workflows/release.yml`](.github/workflows/release.yml), triggered manually (**workflow_dispatch**) with a `bump` level of `patch` / `minor` / `major` / `prerelease`. Do **not** bump `package.json` or cut tags by hand.

What the workflow does, in order:

1. Runs `pnpm run check:all`, `pnpm test`, and `pnpm run build`
2. Bumps `package.json` (`npm version <level>`)
3. Rewrites `CHANGELOG.md`: renames `## [Unreleased]` to `## [X.Y.Z] - <today>` and prepends a fresh empty `## [Unreleased]` section — **write changelog entries under `[Unreleased]` before dispatching a release**
4. Packages the `.vsix` once, then publishes it to the Visual Studio Marketplace (up to **3 attempts** around vsce's ~3-minute request timeout — the gallery's server-side validation step stalls for hours at a time; "version already exists" counts as success so recovery re-runs stay green; a failure after all attempts is **tolerated** and surfaces as an `::error` annotation, not a failed run) and Open VSX (`skipDuplicate` keeps re-runs safe). To retry a failed Marketplace publish once the gallery recovers: `gh run rerun <run-id>` — re-runs reuse the original ref and inputs (same version), skip already-published targets, and skip the tag/release/PR bookkeeping that the first attempt already completed. Do **not** dispatch a fresh run to retry a publish — it would bump a new version.
5. Commits the bump + changelog on a `release/vX.Y.Z` branch, tags it, pushes the branch + tag (idempotent: skipped when the tag already exists), creates/updates the GitHub Release with the `.vsix` attached (master is deprecated and not pushed to)
6. Opens a `release/vX.Y.Z` → `develop` PR, approves it via the `RELEASE_TOKEN` secret, and auto-merges it

### Changelog content

The extension's `CHANGELOG.md` should carry everything users of **this** extension experience — including the user-visible changes that ship inside [crossnote](https://github.com/shd101wyy/crossnote) releases:

- When a crossnote release is picked up (dependency pin bump), copy its changelog entries into the extension's `[Unreleased]` **verbatim** — same bold lead, same body wording, same links — under an umbrella line naming the crossnote release (e.g. "The following entries are taken verbatim from crossnote X.Y.Z"). Do not rewrite or paraphrase them.
- Remove duplicates: omit a crossnote entry whose content an extension-specific entry already covers, and keep extension-specific entries (new commands, settings, `engines.vscode` changes) separate and unique to this repo. Extension-only context (e.g. linking the extension issue a crossnote fix resolves) belongs in the umbrella line, not inside the copied entries.
- Verbatim copying preserves the crossnote issue/PR links and contributor credits (`by @author` / `Reported by @author`) automatically — never strip them. Note the release tag has no `v` prefix: `…/crossnote/releases/tag/0.9.35`.
- **One entry per change, kept short** (the rule crossnote's changelog follows too): an entry of this extension's own is a bold lead that says what changed, a sentence or two on what was wrong and what is different now (a behavior change a user has to know about included), and its links — how something was found, verified or implemented belongs in the pull request. A PR that continues a change that is still under `[Unreleased]` extends that change's entry instead of adding one, and its entry is written once the PR is open, with its number. Before dispatching a release, go through `[Unreleased]` and fold what describes one change into one entry — the steps of one dependency upgrade, a fix and its follow-up — keeping every link and credit of the entries folded. The entries picked up verbatim from crossnote stay as crossnote wrote them.

### Branch protection on `develop`

- Classic branch protection: requires a PR + **1 approving review** before merging; admins (the maintainer) may merge without waiting via "Merge without waiting for requirements"
- No force pushes or deletions; conversation resolution required
- The release PR satisfies the review requirement through the `RELEASE_TOKEN` secret — a fine-grained PAT of the maintainer (Contents + Pull requests: read/write on this repo only). If the token expires, the release PR will stall at the approval step; rotate it and re-run the failed job.

## Adding New Settings

1. Add the setting to `package.json` under `contributes.configuration`
2. Add it to the `NotebookConfig` interface in crossnote if it's a rendering option, with its default in `getDefaultNotebookConfig()` there — a rendering option is crossnote's setting, and this repository only hands the user's value over (see [Where a Change Belongs](#where-a-change-belongs))
3. Wire it up in `src/config.ts` where VS Code settings are mapped to crossnote config
4. Document it in the CHANGELOG under `[Unreleased]`
5. The extension runs in a workspace that is not trusted (Restricted Mode): it declares `capabilities.untrustedWorkspaces.supported: "limited"`, and `test/workspace-trust.test.js` and `test/restricted-configurations.test.js` hold what it does there. A setting that names a program (the parser a note is rendered with included), the arguments of one, or a script one loads; from where the page loads its scripts; which protocols are accepted in links; where the text of a note is sent — to a diagram server, to the provider of the AI translation, to the math service of a Markdown export —, where a pasted image is saved or uploaded, and the credentials sent with it; a path that is written to — and `configPath`, the directory of the user's own configuration — goes on `capabilities.untrustedWorkspaces.restrictedConfigurations` in `package.json`, unless it is of `machine` or `application` scope, which a workspace cannot set. `test/restricted-configurations.test.js` keeps that list equal to the settings whose names say so (`NAMES_A_REPOSITORY_MUST_NOT_SET` there): name a new setting of that kind so that the test finds it, and nothing is restricted without its name saying why. Without the entry, the `.vscode/settings.json` of a repository sets it there. The same keys written in a repository's `.crossnote/config.js` are taken out by crossnote itself (`SECURITY_SENSITIVE_CONFIG_KEYS`, `src/notebook/config-helper.ts` there): a setting of that kind goes on both lists, which crossnote does not export — compare them by hand when either changes. In a workspace that is not trusted none of its `.crossnote` directory is read at all; a command that needs the directory has it made, and reads nothing of it — `trusted` is passed to crossnote from `workspace.isTrusted` (`applyHostFlags` in `src/notebooks-manager.ts`) — and `enableScriptExecution` is off whoever turned it on (`src/config.ts`). When trust is taken back, the manager opens its notebooks again and every preview takes the one that is current (`syncTrust` there, `takeTheCurrentNotebook` in `src/preview-provider.ts`): whatever else keeps a notebook across a change of trust has to be told too. An opening that spans a change of trust is begun again (`openNotebook` there), and a notebook whose opening failed is tried again at the next change of trust, at no other use.
