# Changelog

For releases, please visit the [project releases page](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/releases).

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed

- **Wikilinks in code stay literal in the editor** — a Bash condition such as `[[ -n "$value" ]]` no longer offers a note preview, link or completion. Wikilinks in prose on the same line as a code span still work ([#2541](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2541) by @xftxyz2001, [#2540](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2540)).

### Security

- **papaparse updated from 5.7.0 to 5.7.2** — the copy the extension bundles is resolved by this repository's own lockfile, so it takes the update crossnote made in [crossnote#731](https://github.com/shd101wyy/crossnote/pull/731): a ` ```csv ` code block or an imported `.csv` file of one quoted column was parsed in time that grew with the square of the file, blocking the extension host — 200,000 rows for four seconds. That closes the advisory of the old version, [CVE-2026-127056](https://nvd.nist.gov/vuln/detail/CVE-2026-127056) ([#2539](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2539) by @shd101wyy).

## [0.8.44] - 2026-12-19

### Features

- **Opt-in inline Markdown diff preview** — adds `markdown-preview-enhanced.enableDiffPreview` (default: `false`). When on, a preview opened while a Markdown diff editor is active is the inline diff of its two sides, with `[Diff]` in the tab title and in the description of the Side Panel; it follows an edit of either side, and "Open Source" reopens the diff editor. A presentation has no inline diff: the note is shown and it is said once. With the setting off a diff preview shows the note and its titles say no `[Diff]`; the diff is shown again when the setting is turned back on. In a workspace that is not trusted, a side of a diff that lies outside the workspace is not opened ([#2530](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2530) by @tallavi).

### Changes

- **A checkbox anywhere in a line is made by the engine, and the scan of the extension is gone** — since 0.8.42 ([#2459](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2459) by @Frazer) the extension turned `[ ]`, `[x]` and `[X]` anywhere in prose into checkboxes by rewriting the note in front of the parser, and a marker it took for one inside code, a formula or a comment was set right one at a time. crossnote's parser makes them now, and a click toggles the marker at the line and the column the page reports. What changes: `markdown-yo` and pandoc make no checkbox anywhere in a line; an export shows the checkboxes too; a translation shows its markers as checkboxes that do nothing on a click; a checkbox that the engine gives no line of the note — in the title of a callout, in an inline footnote, in a list that was imported — is shown, and a click does nothing. The engine's half is under "Picked up from crossnote 0.9.51" ([#2536](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2536) by @shd101wyy).

### Bug fixes

- **A click on `[[note#Heading]]` with the modifier that follows a link lands on the heading** — `Cmd` on macOS, `Ctrl` elsewhere. The heading was looked for in the text of the note without its front matter, so the editor opened the file as many lines above the heading as the front matter has. It is looked for in the document as it is now, by crossnote, and a `#L<n>` fragment is read by crossnote on both sides, the page's and the editor's: the extension's reader of a line fragment is gone ([crossnote#715](https://github.com/shd101wyy/crossnote/pull/715) by @shd101wyy) ([#2536](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2536) by @shd101wyy).
- **The completion of `[[note#` and `[[note^` resolves the note as a click does** — the headings and blocks were looked for in a file of the name as written, with `.md` added, while a click resolves the name through the notebook; with a case transform, a default extension or `shortest` resolution, the completion found another file or none. It resolves through the notebook now ([#2536](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2536) by @shd101wyy).

### Security

- **The wiki export of a workspace in Restricted Mode refuses what its preview refuses** — `buildWiki` is given the trust of the workspace now; until then a wiki built from a restricted workspace read its `.crossnote` and followed a note to a file outside the workspace, which the preview refuses. The engine's half is under "Picked up from crossnote 0.9.51" ([#2536](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2536) by @shd101wyy).

### Picked up from crossnote 0.9.51

The extension now pins [crossnote 0.9.51](https://github.com/shd101wyy/crossnote/releases/tag/0.9.51), up from 0.9.50; the following entries are taken verbatim from its changelog. The engine's halves of the entries above are the first, the checkbox anywhere in a line, and the one of the wiki export and the server.

- **A task checkbox anywhere in a line, `enableTaskCheckboxSyntax`** — `[ ]`, `[x]` and `[X]` were checkboxes at the start of a list item only; the VS Code extension made them anywhere by rewriting the note in front of the parser. With the option on (it is off by default) the parser makes them anywhere in prose, and a click hands a host the line and the column of the marker (`data-source-line`, `data-checkbox-offset`; `toggleTaskCheckbox` toggles it in the text of a note, `toggleTaskCheckboxLine` in a line). Exports show the checkboxes; `markdown-yo` and pandoc do not get the feature ([#717](https://github.com/shd101wyy/crossnote/pull/717) by @shd101wyy).
- **Tables are diffed by rows in the inline diff preview** — `diffRenderedHtml` treated every `<table>` as one block, so the edit of one cell showed the whole table twice. A table at the top level of a note whose columns did not change is diffed row by row now, and two rows of it whose first cells are the same and not empty, and at least half of whose cells are equal, are diffed cell by cell. A table of more than 300 rows or 10,000 cells (its header row included), one with merged cells or an unusual structure, and one inside a list item or a quote is diffed as one block, as before ([#712](https://github.com/shd101wyy/crossnote/pull/712) by @tallavi).
- **`[[#Heading]]` links to the note it is written in** — a wikilink that named no file resolved to one named `.md.md`, so a click on it looked for that file instead of the heading of the note. It leads to the note itself now and is no mention of another note; `![[#Heading]]`, a part of the note that is not embedded, says so in the page ([#715](https://github.com/shd101wyy/crossnote/pull/715) by @shd101wyy).
- **A heading is found as it reads in a wikilink** — `[[note#Setup guide]]` kept the fragment as written while the anchor's id is `setup-guide`, and the line of such a heading was not found on a click; it is looked for once more by its id ([#715](https://github.com/shd101wyy/crossnote/pull/715) by @shd101wyy).
- **A backlink lands on its paragraph** — the Backlinks panel wrote `#L<n>` with a zero-based line, and a click landed one line above it. `lineFragment` and `parseLineFragment` are exported, so that a host writes and reads the line the same way ([#715](https://github.com/shd101wyy/crossnote/pull/715) by @shd101wyy).
- **A note that writes the element of an embed itself renders** — a `<wikilink-embed>` whose value is not percent-encoded made the decoding of it throw, and the rendering of the whole note failed; the value is taken as it is now, and the embed says that its file is not found ([#715](https://github.com/shd101wyy/crossnote/pull/715) by @shd101wyy).
- **An unclosed `\[` or `$$` at the start of a line is prose** — a line starting with a block delimiter was taken for the start of display math and every line after it was passed over as written when no closer followed, so block ids, embeds and imports in the rest of the note were not processed. A block is seen where a closer follows, as the parser reads one ([#716](https://github.com/shd101wyy/crossnote/pull/716) by @shd101wyy).
- **An inline formula with a space before its closing `$` renders again** — `$a $` stayed text while `$ a$` and `$ x $` were formulas, since the currency dollar signs were kept out of inline math (#545). A space before the closing `$` leaves a pair as text when what is between are words, as in `$HOME or $PATH`, or when a word follows that `$`, as in `$HOME $PATH`; otherwise a formula of one word or with TeX in it (`$x $`, `$a + b $`) renders ([#714](https://github.com/shd101wyy/crossnote/pull/714) by @shd101wyy; Reported by @MZMTab in [vscode-mpe#2534](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2534)).
- **`crossnote serve` closes at once** — on Node 18 the server waited five seconds for a connection a browser keeps alive to time out on its own before it stopped; the connections are ended when it closes ([#720](https://github.com/shd101wyy/crossnote/pull/720) by @shd101wyy).
- **The line of a block after a line that ends with a lone `\r` is right** — the transformer did not count a lone `\r` as a line break, as the parser and VS Code do, so every `data-source-line` after one was one too small, and the server and the output of a code chunk went to another line than the one named ([#717](https://github.com/shd101wyy/crossnote/pull/717) by @shd101wyy).
- **`\(...\)` and `\[...\]` are math and HTML5 players have a size by default** — these were the defaults of the VS Code extension alone: in `crossnote serve`, in the CLI and in an export made without the extension, `\(x\)` was text and an embedded audio or video had no width. They are crossnote's defaults now, so that every host renders the same page; a configuration that names its own delimiters or attributes is as before ([#716](https://github.com/shd101wyy/crossnote/pull/716) by @shd101wyy).
- **The wiki export and the server refuse what a notebook that is not trusted refuses** — `buildWiki`, `crossnote serve` and `crossnote build-wiki` read the directory's own `.crossnote` and followed a note to a file outside the directory with no notion of trust, so the wiki the VS Code extension built from a workspace in Restricted Mode showed what its preview refused. They take a `trusted` option now, and the commands a `--untrusted` flag: while it is false the directory's `.crossnote` is not read and a file of a note from outside the directory is refused, as in the preview — an image the wiki embeds, a script or a stylesheet it inlines and what that stylesheet names, a file the server gives and a file it writes, through a link inside the directory to one outside it too, a link to a file that is not there yet included ([#713](https://github.com/shd101wyy/crossnote/pull/713) by @shd101wyy).
- **An export of a notebook that is not trusted writes no file of its own outside it** — the HTML, Chrome, Prince and eBook exports wrote through a link committed in the notebook (`note.html` pointing outside it), on a save too when `export_on_save` is set, and the markdown and the pandoc export wrote wherever the front matter of the note said. The file, the folder of images and each image in it are judged before anything is written. What a note still gives a program on an export asked for — the arguments of pandoc, the `args` of the eBook — is its own, as before ([#719](https://github.com/shd101wyy/crossnote/pull/719) by @shd101wyy).

## [0.8.43] - 2026-12-19

### Features

- **Links to other applications can be opened from the preview** — adds `markdown-preview-enhanced.additionalLinkSchemes`, an application-scoped list of scheme names (`[]` by default) for links such as `[paper](zotero://select/items/ABC)`. Such a link was resolved as a file path, and a click tried to open a file that does not exist; with its scheme on the list it keeps its address, a click hands the URI to the application registered for the scheme, and a warning says when no application takes it. A list with a reserved scheme — `javascript`, `file`, and every scheme that begins with `vscode` — is refused as a whole with a warning, and the settings editor marks such a value. A change of the setting takes effect without a reload. It is the setting for crossnote's `securityPolicy.additionalLinkSchemes` ([crossnote#658](https://github.com/shd101wyy/crossnote/pull/658) by @mirinae3145) ([#2511](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2511), [#2529](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2529), [#2531](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2531) by @shd101wyy; [#2506](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2506) reported by @mirinae3145; [crossnote#706](https://github.com/shd101wyy/crossnote/pull/706) by @shd101wyy).
- **The extension runs in a workspace that is not trusted (Restricted Mode)** — until now it was disabled there, and a folder opened without trust had no preview. The settings that decide which programs run, from where the page loads its scripts, which protocols are accepted in links, where the text and images of a note are sent or saved, and where the user's own configuration lives are ignored in such a workspace — 25 of them, listed by `capabilities.untrustedWorkspaces.restrictedConfigurations` — so a repository cannot choose them by shipping its own `.vscode/settings.json`. The repository's own `.crossnote` folder is not applied there either, and script execution is off whatever the setting says; a note reads no file from outside the workspace. Nothing changes in a workspace the user trusts ([crossnote#672](https://github.com/shd101wyy/crossnote/pull/672) by @shd101wyy) ([#2512](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2512) by @shd101wyy; [#2498](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2498) reported by @shd101wyy; it replaces [#2497](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2497) by @shd101wyy).
- **Click a Mermaid diagram to zoom it** — adds `markdown-preview-enhanced.enableMermaidZoom` (default: on). A click on a Mermaid diagram, in the preview or in exported HTML, opens it fitted to the window, where it can be zoomed and panned; with `clickPreviewToRevealSource` on, such a click no longer reveals the diagram's source. The zoom itself is crossnote's ([crossnote#696](https://github.com/shd101wyy/crossnote/pull/696) by @xxjapp) ([#2524](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2524) by @xxjapp; [#2521](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2521) reported by @xxjapp).

### Bug fixes

- **The crossnote server is not started in a workspace that is not trusted, and does not survive trust being taken back** — `crossnote serve` reads the `.crossnote` directory of the workspace as it would for one the user vouches for, and serves the folder over HTTP. The command that starts it refuses in a workspace that is not trusted and says why, and a server that runs is stopped when the user takes trust back ([#2529](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2529) by @shd101wyy).
- **Markers inside code are no longer checkboxes** — a `[ ]` or `[x]` in an indented code block, in a raw HTML block such as `<pre>…</pre>`, in a `:::` fence of code or of a diagram, or between `<code>` and `</code>` was replaced by the checkbox tag before the note was rendered, so code showed a checkbox or the raw tag. The scan asks crossnote's parser which lines it shows as written and leaves them alone, and leaves the text of an inline `<code>` or `<pre>` as written up to its closing tag; a code span between backticks is left as written across a line break too, as markdown-it reads it, and a backtick that closes nothing is a character of the text, so the markers after it are checkboxes; a marker inside any raw HTML block — a `<div>`, a table cell — is text to the parser, as `**bold**` is there, and is no longer a checkbox ([#2528](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2528), [#2531](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2531) by @shd101wyy; fixes [#2527](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2527)).
- **A marker after an unfinished comment or a misread fence is a checkbox again** — a `<!--` with no `-->` in its paragraph, a fence indented by a tab, or a ``` inside a raw HTML block or a formula block made the scan leave every marker after it as written; and a note with a lone `\r` line ending counted its lines wrong, so a click on a checkbox edited nothing. The scan takes its fences from crossnote's parser, ends a comment with its paragraph, and counts lines as VS Code does ([#2531](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2531) by @shd101wyy).
- **A `[ ]` followed by a colon is a checkbox** — `[ ]: note` was left as text, as a link reference definition is (`[x]: address`); a space is no label, so markdown shows the marker as prose ([#2531](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2531) by @shd101wyy).
- **Markers inside formulas are no longer checkboxes** — `$[x]$`, `$\mathbb E [x]$` and the like showed the raw `<input type="checkbox" …>` tag inside the rendered formula, in `$…$`, `\(…\)` and `\[…\]` alike: the scan that turns `[ ]`, `[x]` and `[X]` anywhere on a line into checkboxes only skipped `$$…$$`, so a marker inside any other formula was replaced before the formula was rendered. The scan skips the math the notebook renders now — an inline pair on a line or over a line break, a block pair over lines, with the delimiters of the settings or of a `config.js`, and none when math rendering is off — while a marker between currency signs keeps its checkbox (`$5 [x] $10`); an opener written inside a line, as an escaped bracket `\[` is, no longer keeps the scan inside math past its paragraph, and a `$$` that starts a line and never closes no longer keeps the markers below it from being checkboxes ([#2526](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2526), [#2531](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2531) by @shd101wyy; fixes [#2525](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2525)).
- **The default keybindings no longer take their keys from the terminal** — with a Markdown file as the active editor, `Ctrl/Cmd+Shift+V` matched while the terminal had the focus and opened the preview instead of pasting, and the `Ctrl/Cmd+K` chords took `Ctrl+K` from the shell. The `when` clause of every default keybinding now requires the focus of an editor, as VS Code's own Markdown preview does; the keys do nothing with the Explorer or the preview focused, and the commands remain in the Command Palette ([#2523](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2523) by @shd101wyy; [#2522](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2522) reported by @nicolasmeric).
- **The HTML export of a note opened over a UNC path has its theme again** — in VS Code for Windows, a note opened through a UNC path (for example `\\wsl.localhost\Ubuntu\home\me\note.md`, a WSL folder opened without the Remote - WSL extension) was exported without the code block theme, the preview theme and the base page styles; only the user's own `style.less` was in the page, and no error was shown. The extension's styles lie on the local drive, but were read at the host of the workspace, where they do not exist. A Windows drive path is now always read on the local machine; every other path keeps taking the scheme and authority of the workspace ([#2520](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2520) by @xxjapp).
- **A note of a workspace folder whose path begins with another folder's path is a note of its own folder** — in a multi-root workspace with `/project` and `/project-docs`, a document whose scheme VS Code cannot place in a folder (a `git:` revision) was taken for a file of `/project`, the first folder its path begins with. The folder is matched up to a path separator now, and the most specific one is chosen; a document of a virtual scheme is no longer indexed in a window without a folder ([#2519](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2519) by @tallavi).
- **A pasted image that cannot be copied shows an error, and no link is inserted** — the copy of a pasted image had no error handler, so when it failed (the image file was gone, or the folder could not be written to), the error went uncaught to the extension host, the "Image has been copied" message was shown all the same, and a link to an image that was never written was inserted into the note. The error is shown now and nothing is inserted; the message and the link come once the copy has completed ([#2513](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2513) by @ofri-peretz).
- **A link clicked in the preview of a remote window opens the file again** — since 0.8.42, in a WSL, SSH or container window a click on a link to another file of the note did not open it: the link was handed to the remote host's opener, which in WSL can open it in a browser there. It opens in VS Code again, as before 0.8.42 ([#2518](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2518) by @mirinae3145).

### Security

- **cross-spawn updated from 7.0.6 to 7.1.2** — the copy the extension bundles is resolved by this repository's own lockfile, so it takes the update crossnote made in [crossnote#677](https://github.com/shd101wyy/crossnote/pull/677): on Windows the `npx` of the mermaid-cli and wavedrom-cli exports, a batch file there, is run by the file cross-spawn found with every argument quoted, and an argument with a line break is refused instead of reaching `cmd.exe`. That closes three advisories of the old version: two ways for an argument of a batch file to start a second command in `cmd.exe` ([GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m), [GHSA-w3gc-668g-rf8f](https://github.com/advisories/GHSA-w3gc-668g-rf8f)), and one for backslashes before a double quote to cut an argument in two ([GHSA-m6qr-m48x-3xhh](https://github.com/advisories/GHSA-m6qr-m48x-3xhh)) ([#2510](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2510) by @shd101wyy).

### Picked up from crossnote 0.9.46 to 0.9.50

The extension now pins [crossnote 0.9.50](https://github.com/shd101wyy/crossnote/releases/tag/0.9.50), up from 0.9.45; the following entries are taken verbatim from the changelogs of 0.9.46, [0.9.47](https://github.com/shd101wyy/crossnote/releases/tag/0.9.47), 0.9.48, 0.9.49 and 0.9.50, in the order of their releases. The first is the engine's half of [#2506](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2506), which the `additionalLinkSchemes` setting above builds on; the cross-spawn entry of 0.9.47 is not repeated, as the one under Security above says it. Not repeated either: the zoom of a Mermaid diagram ([crossnote#696](https://github.com/shd101wyy/crossnote/pull/696)), which the entry under Features says, and the export of `isDollarMathSpan` ([crossnote#701](https://github.com/shd101wyy/crossnote/pull/701)), which the checkbox scan of the extension uses since this release. The Image Helper ([crossnote#709](https://github.com/shd101wyy/crossnote/issues/709)) works as one piece: its half in the preview is the entry of 0.9.50; `pasteImageFile` writes the image through the file system of VS Code by URIs, so it lands where the note is — in VS Code for the Web as well, where the box never worked — and images handed over together are pasted one at a time, as VS Code refuses an edit made against a version of the note that another edit has left behind. The upload box of the Image Helper still reads a `path`, and is not in this release.

- **Host-approved links in previews** — links to desktop apps such as Zotero and Obsidian could be treated as file paths or lose their `href`. Hosts can now preserve them in the preview body, outline, and backlinks with `securityPolicy.additionalLinkSchemes` in `Notebook.init`, which throws `TypeError` for invalid or reserved scheme names ([#658](https://github.com/shd101wyy/crossnote/pull/658) by @mirinae3145).
- **A host can hand crossnote a notebook the user does not vouch for** — `Notebook.init({ trusted: false })`, for a workspace VS Code reports as not trusted ([vscode-mpe#2498](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2498)). While it is `false`, none of the notebook's own `.crossnote` directory is loaded, and a note gets no file of the user's from outside the notebook: an import, an embed, an image, a slide background, a style, a stylesheet, an iframe, a `.less` file, a data file of a Vega diagram, a link an eBook follows and whatever d2 or the PlantUML jar would read are refused where they stand, a PlantUML server being left to use; script execution stays off whatever the configuration says, preview scripts too. When a host takes trust back while the notebook is open, the notebook has the host's configuration alone again. Nothing changes for a notebook that is trusted, which is every notebook until a host passes `false` ([#672](https://github.com/shd101wyy/crossnote/pull/672) by @shd101wyy).
- **DOMPurify updated from 3.4.18 to 3.5.1** — the manual update behind closing the Dependabot PR [#661](https://github.com/shd101wyy/crossnote/pull/661). 3.5.0 and 3.5.1 fix further bypasses of `SAFE_FOR_TEMPLATES` and gaps in the fail-closed handling of `IN_PLACE`; the preview's sanitizer uses neither, and what it lets through is unchanged ([#664](https://github.com/shd101wyy/crossnote/pull/664) by @shd101wyy).
- **The npm package no longer carries the declarations of the tests and the build cache** — `build:typings` compiled the tests along with the library, which published 131 empty declarations under `out/types/test` and `out/types/tsconfig.tsbuildinfo` with every release. The declarations are built from the library's sources now, and are unchanged ([#667](https://github.com/shd101wyy/crossnote/pull/667) by @shd101wyy; [#656](https://github.com/shd101wyy/crossnote/issues/656) reported by @shd101wyy).
- **`pnpm test:coverage` passes again** — under coverage, 18 tests of the Chrome and Pele exports failed: istanbul inserts its counters into the sources, among them the text of the functions those tests run in a context of their own, where nothing defines them. Coverage is collected by V8 now, which leaves the sources as they are; its numbers run higher than istanbul's, and the two do not compare ([#667](https://github.com/shd101wyy/crossnote/pull/667) by @shd101wyy; [#656](https://github.com/shd101wyy/crossnote/issues/656) reported by @shd101wyy).
- **`linkify-it` 2.2.0 is no longer installed** — it came with the markdown-it 8 that `markdown-it-html5-embed` names as a dependency and never loads, and two advisories name it ([GHSA-22p9-wv53-3rq4](https://github.com/advisories/GHSA-22p9-wv53-3rq4), [GHSA-v245-v573-v5vm](https://github.com/advisories/GHSA-v245-v573-v5vm)); nothing of crossnote ran that copy. The plugin is given the markdown-it crossnote uses, 15.0.3, by a pnpm override, and nothing that runs changes ([#669](https://github.com/shd101wyy/crossnote/pull/669) by @shd101wyy).
- **A `.less` file a note imports can no longer run code** — where a sheet says `@plugin`, Less loads a Node module and runs it, and a note chooses which `.less` file is compiled: a note could run a program while `enableScriptExecution` was off, in any notebook. The file a plugin names is no longer read — in a sheet the compiled one imports, and in one fetched from the web, too — and the sheet shows an error instead, where the import stands and for the `style.less` of a configuration directory ([#674](https://github.com/shd101wyy/crossnote/pull/674) by @shd101wyy; found in the review of [#672](https://github.com/shd101wyy/crossnote/pull/672)).
- **Less is compiled by the ESM build of crossnote** — `import` from `@shd101wyy/crossnote` answered a `.less` file a note imports, and the `style.less` of a configuration directory, with `TypeError: …render is not a function` ([#674](https://github.com/shd101wyy/crossnote/pull/674) by @shd101wyy).
- **A PlantUML diagram follows a change between a server and the jar without a reload** — the task that draws a diagram is kept for the directory of the note with what it was made for, so a changed `plantumlServer` setting was not used until a reload, nor the server a workspace names in its own settings once the user comes to trust it, and a server set after the jar was used was not used either. The task is made anew when the configuration changes, and the one dropped is stopped ([#672](https://github.com/shd101wyy/crossnote/pull/672) by @shd101wyy).
- **The sidebar table of contents is no longer shown over a presentation** — the sidebar remembers that it is open, and a presentation shown next took that state: laid out for the whole window, its slides were covered on the right by an outline that could only say "(empty)". A presentation never shows the sidebar now; its top-bar button stays the overview toggle, and the saved state is kept for the documents shown next ([#663](https://github.com/shd101wyy/crossnote/pull/663) by @shd101wyy; [#662](https://github.com/shd101wyy/crossnote/issues/662) reported by @shd101wyy).
- **A sync's scroll animation no longer stops halfway when its scroll events come late** — the preview left the scroll events of its own animation alone for one animation frame, and VS Code's webview can deliver such an event a frame later: taken for a scroll of the user, it stopped the animation where it was and had the editor follow that place, which showed when the preview's timers ran slow. An event that finds the window where the animation put it is left alone, however late; a scroll of the user still wins ([#665](https://github.com/shd101wyy/crossnote/pull/665) by @shd101wyy; [#657](https://github.com/shd101wyy/crossnote/issues/657) reported by @shd101wyy).
- **A note whose files import or embed one another no longer runs the preview out of memory** — a file that imported itself, directly or through other files, was imported without end until the process ran out of memory, and so was an `![[note]]` embed inside a line of text. What is already being imported is not imported again, and an error is shown where it stands. An import is refused also when its files are nested more than ten deep or when the page has imported a thousand files in all, an embed in a line included. Importing a section of a note into that note by `@import "note.md#section"` works, where it ran out of memory too ([#666](https://github.com/shd101wyy/crossnote/pull/666) by @shd101wyy; [#656](https://github.com/shd101wyy/crossnote/issues/656) reported by @shd101wyy).
- **Scroll sync is right after MathJax's web font arrives** — a line with a formula is taller until the font is in, and a scroll map built before it landed stayed the map of that taller page: a sync then put a line several pixels off for every formula above it. The map is dropped when a web font lands, and the next sync measures the page as it is ([#670](https://github.com/shd101wyy/crossnote/pull/670) by @shd101wyy; [#656](https://github.com/shd101wyy/crossnote/issues/656) reported by @shd101wyy).
- **A repository's `config.js` can no longer name the format pandoc reads** — `pandocMarkdownFlavor` is given to pandoc as `--from` on every render of a note, and where a format names a file pandoc runs the file as a Lua reader, which can run programs of its own: a `.crossnote/config.js` could therefore start a program while `enableScriptExecution` is off. The key is on the list of those a `config.js` cannot set: it is honoured from the settings of VS Code only, and a standalone `crossnote serve` has nowhere to set it, as for the other keys of that list ([#673](https://github.com/shd101wyy/crossnote/pull/673) by @shd101wyy).
- **crossnote can be loaded in VS Code for the Web again, and a `.less` file runs no plugin there** — 0.9.46 made a Less of crossnote's own with `less.createFromEnvironment`, which only the module of Node has, so an extension bundling it for the web could not be activated. Less is compiled by the bundle's own Less now, with crossnote's loader of plugins in place for the moment a parse begins and the bundle's again once the compile has begun; `@plugin` is refused in VS Code for the Web as well, where none was refused before ([#678](https://github.com/shd101wyy/crossnote/pull/678) by @shd101wyy; found before pinning 0.9.46 for the extension half of [#672](https://github.com/shd101wyy/crossnote/pull/672)).
- **Chrome PDF export now includes document outline (bookmarks) by default** — Puppeteer PDF exports pass `outline: true` so headings are emitted as PDF bookmarks without per-file front matter; notes can still opt out via `puppeteer: { outline: false }` or `chrome: { outline: false }`, and notes that set `tagged: false` keep untagged output ([#682](https://github.com/shd101wyy/crossnote/pull/682) by @shd101wyy; [#681](https://github.com/shd101wyy/crossnote/issues/681) reported by @lengjingzju).
- **Inline Markdown diff rendering via `MarkdownEngine.parseDiffMD`** — hosts can now render a sanitized inline HTML diff between an original and modified Markdown document (with `.mpe-diff-*` preview styles, `WebviewConfig.isDiff`, diff-safe DOM text indexing, removed-block `id` deduplication and inert controls, and clean fallback with `diffFallbackReason: 'presentation'` for Reveal.js presentations) while leaving existing `parseMD` rendering unchanged ([#680](https://github.com/shd101wyy/crossnote/pull/680), [#687](https://github.com/shd101wyy/crossnote/pull/687), [#691](https://github.com/shd101wyy/crossnote/pull/691) by @tallavi).
- **`@shd101wyy/markdown-yo` updated from 0.0.27 to 0.0.38, and the `markdown-yo` parser is handed what crossnote hands markdown-it** — the WASM module and the JS API of 0.0.38 are those of 0.0.37; what changed since 0.0.27 are upstream parser fixes, and two more executables of the native binary (Linux arm64 and Windows arm64) for `markdownYoBinaryPath`, whose command line no longer reads an empty math delimiter as the name of a file, which failed the render. HTML5 embeds, the typographer, critic markup, tags, `enableLinkify`, `breakOnSingleNewLine`, GitHub-style piped wikilinks and the custom math delimiters reach markdown-yo now, and so do `codeBlockRole`, `attributes`, `embedding` and `svgDataUri`, and the `:::` fences and tags the transformer used to rewrite ahead of the parser — the two normalizers that patched these into its HTML afterwards are gone. A test renders one of each through `parseMD` with both parsers and compares the HTML. `markdownYoBinaryPath` needs markdown-yo 0.0.36 or newer: every option is passed to the binary as a flag, and an older binary takes a flag it does not know for a file name and fails ([#684](https://github.com/shd101wyy/crossnote/pull/684), [#697](https://github.com/shd101wyy/crossnote/pull/697), [#699](https://github.com/shd101wyy/crossnote/pull/699), [#700](https://github.com/shd101wyy/crossnote/pull/700) by @shd101wyy).
- **Wikilinks and math from markdown-yo come out as they do from markdown-it** — `postProcessMarkdownYo` resolves a wikilink through the wikilink rule's own code instead of appending `.md` to the address as written, so the link no longer carries `class="wikilink"`, which markdown-it's renderer does not write either; a formula written between a custom pair of `mathInlineDelimiters`/`mathBlockDelimiters` is rendered with KaTeX as well, where its placeholder stayed ([#699](https://github.com/shd101wyy/crossnote/pull/699) by @shd101wyy).
- **An added SVG or MathML copy in an inline diff no longer draws the removed copy's parts** — a removed block kept the ids of its `<svg>`/`<math>` tree as written, so when the added copy kept them too, its references resolved to the removed copy's elements, the first in the page: an added `<use>` drew the removed shape. The ids of a removed tree get a prefix now and what refers to them inside the tree follows (`href`, `url(#…)` in an attribute, a selector in a `<style>`), so each copy draws its own parts ([#695](https://github.com/shd101wyy/crossnote/pull/695) by @shd101wyy; [#692](https://github.com/shd101wyy/crossnote/issues/692) reported by @shd101wyy).
- **An inline formula written with a space on either side of it (`$ x $`) renders again** — the rule that keeps currency dollar signs out of inline math took any `$` after a space for the close of prose (`$HOME or $PATH`), so no such formula rendered. A space before the closing `$` now ends prose only when the opening `$` has no space after it: `$ x $` is a formula again, as in VS Code's built-in preview, while `$x $` and `use $HOME or $PATH` stay text, and so does an amount (`$ 5 $`). As in that preview and as before 0.9.43, two lone `$` in a paragraph are read as a formula between them ([#694](https://github.com/shd101wyy/crossnote/pull/694) by @shd101wyy; [#693](https://github.com/shd101wyy/crossnote/issues/693) reported by @lengjingzju).
- **A `run_on_save` code chunk no longer stays on "running..." when script execution is off** — the preview renders again on every save, and with `enableScriptExecution` off (the default) such a chunk was marked as running just before the check that skips it, so the flag was never cleared: the chunk showed "running..." on every later render and could not be run again. It is skipped without the flag now ([#690](https://github.com/shd101wyy/crossnote/pull/690) by @rome-xi; [#689](https://github.com/shd101wyy/crossnote/issues/689) reported by @shd101wyy).
- **Official MathJax 4 fonts in `config.js` (`mathjaxConfig.output.font`) are honored again** — stripping `font` and `fontExtensions` from `config.js` to block arbitrary script URLs also prevented choosing MathJax 4's built-in fonts such as `mathjax-fira`. Bare official MathJax 4 font names and font extensions on `output`, `chtml`, and `svg` are now kept (resolved strictly under `@mathjax/` while `loader` and `fontPath` remain stripped); URLs, bracketed prefixes, path traversals, and non-official values are still dropped ([#683](https://github.com/shd101wyy/crossnote/pull/683) by @shd101wyy; [vscode-mpe#2514](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2514) reported by @DeruiZhao).
- **The editor no longer scrolls away from the line being edited when a refresh leaves the preview shorter** — a refresh replaces the page of the preview, and when the new page is shorter than the window's place in the old one the browser moves the window to its end and sends a scroll event; the scroll that puts the window back afterwards is one too. Taken for scrolls of the user's, they had the editor follow the middle of what the preview showed. Both are known for the preview's own now, and the editor is still told of the window being put back when the user scrolled during the refresh ([#686](https://github.com/shd101wyy/crossnote/pull/686) by @shd101wyy; [#685](https://github.com/shd101wyy/crossnote/issues/685) reported by @Matrix-Aetheris).
- **A formula written right after a word of Chinese, Japanese, Korean, Thai, Lao, Khmer or Myanmar renders again** — the rule that keeps currency dollar signs out of inline math took a `$` glued to any letter for a currency prefix like `R$`, and those scripts write a formula glued to the words around it (`公式$x$`): none rendered, and the `$` before the next formula paired with the one after it, so the text between two formulas could come out as math. Such a `$` opens a formula again, as it does in VS Code's built-in preview. An amount stays prose when a word of the script is inside the signs and no TeX markup is, as prose there is written with the other TeX signs too and has no space to tell it by (`价格$5/份，运费$另计`); a formula has no word of the script inside (`解$2x+1=0$，得`). Every other `$` is decided as before — `R$ 10` and `café$x$` are text — except one after a word that ends in a Latin letter right next to a character of those scripts (`第n$2^n$项`), which opens a formula too ([#688](https://github.com/shd101wyy/crossnote/pull/688) by @shd101wyy; [vscode-mpe#2516](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2516) reported by @azurezhc).
- **A media link the HTML5 embed plugin throws on no longer fails the render** — `markdown-it-html5-embed` clears the tokens from a media link to the end of its paragraph and throws on anything but a text token and the link's close, so emphasis in the link's text, or an image or a second link after it, failed the whole note; the link stays a link ([#699](https://github.com/shd101wyy/crossnote/pull/699) by @shd101wyy).
- **With the embed's link syntax on, a plain image keeps its alt text** — the plugin keeps one fallback renderer for the two rules it overrides, so an image the plugin does not embed was rendered without its alt (markdown-it-html5-embed 1.0.0) ([#699](https://github.com/shd101wyy/crossnote/pull/699) by @shd101wyy).
- **`nix develop` gives macOS and arm64 Linux a Node they can run** — the shell imported Node 18 for `x86_64-linux` whenever Nix evaluated purely, as `nix develop` does, and those machines got `Exec format error` ([#699](https://github.com/shd101wyy/crossnote/pull/699) by @shd101wyy).
- **Every scheme of VS Code is reserved in `securityPolicy.additionalLinkSchemes`** — a host could approve `vscode-remote`, `vscode-vfs` or `vscode-webview-resource`, which the reserved list did not name, and a link of a note kept in the preview with `vscode-remote://…` would have VS Code connect to the host the link names once opened. A scheme that begins with `vscode` is refused with a `TypeError` now, as `javascript`, `file` and `vscode` were; no other application has such a scheme ([#706](https://github.com/shd101wyy/crossnote/pull/706) by @shd101wyy).
- **A fresh install opens a notebook again** — since markdown-it 15.1.0 (2026-12-15), `npm install crossnote` failed every `Notebook.init` with `TypeError: Cannot add property assign, object is not extensible`: crossnote wrote a helper back onto `md.utils` for `markdown-it-emoji` and `markdown-it-html5-embed`, and 15.1 freezes that object, while a lockfile still held 15.0.3. The two plugins get the instance with a copy of `utils` now, and `markdown-it` (15.0.3) and `linkify-it` (6.1.0) are pinned to the versions the suite runs on — with 6.1.2 two links that crossnote makes were lost — until the move to 15.1.0 is made ([#704](https://github.com/shd101wyy/crossnote/issues/704)) ([#705](https://github.com/shd101wyy/crossnote/pull/705) by @shd101wyy).
- **The Image Helper copies an image again in the preview** — "Browse file" and the drop area of the Image Helper did nothing in VS Code 1.95 and later: the preview gave the extension the file's `path`, which the page of a webview no longer has (Electron 32 took `File.path` away), so no image was copied, no link was inserted and no error was shown. A file goes as its bytes now, and the extension writes them into the folder of the images — in VS Code for the Web as well, where the box never worked ([#710](https://github.com/shd101wyy/crossnote/pull/710) by @shd101wyy; fixes [#709](https://github.com/shd101wyy/crossnote/issues/709)).

## [0.8.42] - 2026-12-04

### Features

- **The `"Preview "` prefix in preview tab titles can be turned off** — adds `markdown-preview-enhanced.showPreviewTabTitlePrefix` (default `true`). When set to `false`, preview tabs show `<filename>` (or `[Locked] <filename>` when locked) instead of `Preview <filename>` / `Preview [Locked] <filename>`, across regular preview panels, custom editor tabs, lock toggles, refreshes, and live configuration updates. Also fixes refreshing a locked single preview dropping `[Locked]` from its tab title ([#2505](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2505) by @shd101wyy; [#2503](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2503) reported by @wjkbfq).
- **`Ctrl`/`Cmd` + mouse wheel zoom in the preview can be turned off** — the new `mouseWheelZoom` setting (default: on). Turn it off so holding `Ctrl` (or `Cmd` on macOS) while scrolling no longer zooms the preview; other zoom controls (keyboard shortcuts, context menu, footer buttons, and commands) continue to work. It is the setting for crossnote's `mouseWheelZoom` option ([crossnote#648](https://github.com/shd101wyy/crossnote/pull/648) by @shd101wyy) ([#2500](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2500) by @shd101wyy; [#2499](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2499) reported by @allguitars).
- **The fade of the preview's context menu can be turned off** — the new `enablePreviewContextMenuAnimation` setting (default: on). Turn it off to take the fade off the right-click menu of the preview and off its submenus: the menu opens at once, and Escape or a click outside closes it at once, as the menus of VS Code do; an item that is clicked keeps a brief highlight before the menu closes. It is the setting for crossnote's `enablePreviewContextMenuAnimation` option ([crossnote#621](https://github.com/shd101wyy/crossnote/pull/621) by @shd101wyy) ([#2496](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2496) by @shd101wyy; [#2341](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2341) reported by @silv3rarr0w).

### Bug fixes

- **`Open Preview`, `Open Preview to the Side` and `Open Locked Preview to the Side` preview the file they are given, with no editor open** — the three commands take a file as an optional argument (VS Code passes it from a menu, and another extension can pass any file), but each returned at once when no text editor was active, so `vscode.commands.executeCommand('markdown-preview-enhanced.openPreviewToTheSide', uri)` did nothing until a file was open in an editor. And when a file was passed while the active editor showed another one, the preview carried the file's name and rendered the active editor's text. All four preview commands, the Side Panel's included, now find what to preview in one place: while a text editor shows the file, the preview reads what the editor shows and follows its cursor; otherwise it reads the file itself. With neither an argument nor an active editor the user is told to open a Markdown file first, and a file that cannot be opened is reported by all three commands, where `Open Preview` used to fail silently ([#2495](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2495) by @shd101wyy; [#2494](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2494) reported by @1684838553).
- **The `mermaidTheme` setting lists `neutral` and `null`** — crossnote has accepted these two themes since 2023-09 and passes the value to Mermaid as its `theme`, but the setting is an enum and listed three: they could only be typed into `settings.json` by hand. The description is brought up to date too; it named three CSS files that are not a choice any more. Every enum setting that is a type of crossnote is now checked against the crossnote the extension pins, so that a value crossnote gains fails CI until the setting lists it ([#2493](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2493) by @shd101wyy; [#2492](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2492) reported by @shd101wyy).
- **On Windows, the preview of a Markdown file on a network share (`\\NAS\docs\a.md`) renders on the first try** — VS Code keeps the server name's case in a URI's `fsPath` but lower-cases it in the URI's string form, and that string form is what the preview webview is given and sends back with every message it posts. The extension matched such a URI against the open editor's and the preview's by exact `fsPath`, so `\\NAS\docs\a.md` came back as `\\nas\docs\a.md` and counted as another file: in the default Single Preview mode the first render, which the webview asks for once it has loaded, was dropped, and the preview stayed on "Something is wrong. Please close and open the preview again." until an edit to the document triggered a render through the editor's own URI. Scrolling the preview to reveal the source, and pasting or uploading an image from it, found no editor; refreshing the preview from its own menu found no preview to restart. A URI that differs from an editor's or a preview's only in the server name's case is now recognised as the same file, and the current note is no longer offered in `[[` completions on a network share for the same reason ([#2489](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2489) by @shd101wyy; [#2451](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2451) reported by @cydhhp).
- **The `revealjsTheme` setting lists `dracula.css`, `black-contrast.css` and `white-contrast.css`** — crossnote's update to reveal.js 6 ([crossnote#579](https://github.com/shd101wyy/crossnote/pull/579) by @shd101wyy) brought these themes to the preview's theme menu, but the setting is an enum and did not list them, so they could not be picked in Settings ([#2491](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2491) by @shd101wyy; [#2490](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2490) reported by @shd101wyy).
- **The extension can be activated in VS Code for the Web** — Activation failed there with `global is not defined`: a package that crossnote depends on reads Node's `global` while it loads, and the extension host of the web is a web worker, which has no `global`. No preview could be opened in the browser; 0.8.41 fails the same way. The web build defines `global` as `globalThis` now ([#2507](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2507) by @shd101wyy).
- **In VS Code for the Web, a local image of a note is shown** — The path of the image was made a `file:` URI before it was handed to the preview, and a workspace of the web is on a file system of its own (`vscode-vfs:`, `vscode-remote:`, …), which a `file:` URI names nothing of: the image was asked for at an address that has no file. The path is put on the file system of the note now ([#2507](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2507) by @shd101wyy).
- **In VS Code for the Web, a click on a relative link opens the other note as a file of the folder** — The address of a link in the preview carries the file system of the note in the host of VS Code's webview resource endpoint (`vscode-vfs+github.vscode-resource.vscode-cdn.net`), and only a file on disk (`file+…`) was read from it: every other address lost its folder (`vscode-vfs:///…` where the file is at `vscode-vfs://github/…`), which is no file of the workspace. The scheme and the folder are read from the host now ([#2507](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2507) by @shd101wyy).
- **The Content-Security-Policy of the preview is written for the web too** — Since 0.8.32 it refused two things in VS Code for the Web: the `<base>` of the page, which there takes the scheme of the workspace's file system, so the page had no base but its own address; and, in the dev mode of the web extension only, the local server that crossnote's files are served from (`http://localhost:6789`), so no preview came up there. The scheme of the note is allowed as a base URI now, and the local server in the dev mode only; the policy of the shipped extension is otherwise as before ([#2507](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2507) by @shd101wyy).

### Picked up from crossnote 0.9.45

The extension now pins crossnote 0.9.45.

- **Pele diagrams: the `pele` fenced code block** — a `pele` code block holds Mermaid syntax and is drawn by [pele](https://pele.run) instead of mermaid.js, in the preview, `crossnote serve`, the wiki, presentations, the HTML export, the PDF export through Chrome and the pandoc and markdown exports (as an image); the export through Prince has not been tried. A colon fence (`:::pele`) and an import (`@import "x.pele";`) work too, and `{code_block=true}` shows the source, as for a mermaid block. Pele draws synchronously, so a diagram is there with the rest of the page; it takes its colors from the page, light or dark, and any `--pele-*` variable set in global CSS restyles it. The bundle is vendored like mermaid's (`dependencies/pele/pele.global.js`, pinned by SHA-256). A diagram that cannot be drawn shows its error as text, naming the line; in the pandoc and markdown exports that error is written behind a fence longer than any run of backticks in it, so it can no longer close its own code block ([#581](https://github.com/shd101wyy/crossnote/pull/581) by @shd101wyy).
- **Mermaid updated from 12.3.0 to 12.4.1** — the vendored bundle (`dependencies/mermaid/mermaid.min.js`, the official jsDelivr dist), the npm dependency and the CDN fallback URL move together. 12.4 is a minor feature release (the `agentflow` keyword, a grid layout, the beta `layered` layout with line hops); 12.4.1 fixes hangs in state, flowchart, ER and class diagrams. No breaking change for the API crossnote uses. The bundle calls `URL.canParse`, which VS Code 1.82–1.87 lack: a shim loaded before the bundle defines it, so a diagram with a link is drawn there too ([#624](https://github.com/shd101wyy/crossnote/pull/624), [#625](https://github.com/shd101wyy/crossnote/pull/625) and [#650](https://github.com/shd101wyy/crossnote/pull/650) by @shd101wyy).
- **markdown-it updated from 14.3.3 to 15.0.3** — the first major release since 14. It brings its own TypeScript declarations and loads on Node 18 as before; on the CommonMark spec and on markdown-it's own fixtures it gives the same HTML as 14.3.3. What changes in a preview: a link ends where punctuation of the text begins (`https://example.com/path。后面的文字` no longer takes the Chinese text into the link), its parentheses are balanced (`…/(a(b)c)` is one link), an IPv6 address is a link, and an address without a scheme inside a highlight, a superscript, a subscript or a strikethrough is a link now (`==example.com==`). A definition list is loose only when a blank line stands before its first definition or after its last one. The `alt` of an image is the plain text of its description, a link to an IPv6 host keeps its brackets, a code span of spaces only keeps its spaces, and a code span is made after an unclosed `[`, `~` or `^`. What crossnote asks linkify-it for does not change: `example.com` is still a link, `crossnote@0.9.44` is not, and a link written without its scheme keeps its port ([#630](https://github.com/shd101wyy/crossnote/pull/630) by @shd101wyy).
- **reveal.js updated from 4.6.0 to 6.0.2** — the vendored dist files (`dependencies/reveal/`) and the CDN fallback URLs move together. The `black` and `white` themes, with their new `-contrast` variants, carry their fonts and render offline; `dracula`, `black-contrast` and `white-contrast` join the bundled themes. Presentations keep the paginated layout in narrow preview panes, where reveal.js 5+ would switch to its scroll view (`presentation.scrollActivationWidth` or `view: 'scroll'` opts in). Speaker notes load the way reveal.js 6 requires, which also starts the notes plugin in HTML exports, and printing follows the theme a little further than before ([#579](https://github.com/shd101wyy/crossnote/pull/579) by @shd101wyy).
- **Scroll sync reaches the right text in a note where the same words repeat often** — to land inside a paragraph, the preview matched the text around the position, keeping only the first 200 matches from the top of the note: where a sentence repeated more often than that, scrolling the preview moved the editor to an earlier copy of it. The text is looked for where the block that has the line leads to expect it now — in a list and in a block of raw HTML too, and on every line of a paragraph written across several ([#655](https://github.com/shd101wyy/crossnote/pull/655) by @shd101wyy).
- **The preview waits for MathJax to be ready, goes on without it, and follows a late one** — the preview called MathJax while it was still only its config object, so the first preview came out as raw `$…$` source. It waits until MathJax is ready now; after four seconds it goes on without it, so a blocked or missing MathJax no longer leaves the first rendering waiting forever; and a MathJax that arrives after that typesets the page in place. The scroll map is dropped with that change of the page, so a sync after it lands on its line ([#654](https://github.com/shd101wyy/crossnote/pull/654) by @shd101wyy; [#570](https://github.com/shd101wyy/crossnote/pull/570) and [#577](https://github.com/shd101wyy/crossnote/pull/577) by @rome-xi).
- **"Sync Preview" reaches the cursor's line again when that line is out of the editor's view** — without a column the preview ignored a request for the line it had last revealed, forced or not, so after the preview was scrolled away from the cursor `Sync Preview` did nothing, and opening the preview in the side panel again did not bring it back. A forced request is answered for that line too; one that is not forced is still ignored for it, as before ([#653](https://github.com/shd101wyy/crossnote/pull/653) by @shd101wyy; [#652](https://github.com/shd101wyy/crossnote/issues/652) reported by @shd101wyy).
- **The reading position is kept when the sidebar table of contents opens or closes** — the sidebar changes the width of the preview, and the text reflowed under the scroll offset that was kept: the heading or paragraph being read moved out of view. The preview keeps what is being read where it was now ([#649](https://github.com/shd101wyy/crossnote/pull/649) by @shenxuanci; [vscode-mpe#2501](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2501) reported by @shenxuanci).
- **What the `onDidParseMarkdown` of a `parser.js` adds is sanitized** — the hook of a notebook runs after the sanitizer, so what it added reached every export of its notes as written: a workspace's `.crossnote/parser.js` could put an event handler and a script into them. What it changes is read and sanitized again; what it does not change costs nothing ([#647](https://github.com/shd101wyy/crossnote/pull/647) by @shd101wyy; found while fixing [#642](https://github.com/shd101wyy/crossnote/issues/642), reported by @shd101wyy).
- **A `.crossnote/config.js` no longer decides which programs run, or where a page loads its scripts from** — the file is evaluated in a sandbox, but only five keys were taken out of its result: `pandocArguments` made rendering a note run a `--filter` of the workspace, `d2Path` and `plantumlJarPath` named programs to run, and `puppeteerArgs`, `latexEngine`, `mathjaxScriptSrc` and `jsdelivrCdnHost` chose what Chrome, pandoc and a preview were given. All of them are taken out now, with a warning on the console that names each; they are honoured from the settings of VS Code only. Of the file's `mathjaxConfig` only what chooses how math is drawn is read. The `config.js` in the config directory of the user is read the same way ([#646](https://github.com/shd101wyy/crossnote/pull/646) by @shd101wyy; [#642](https://github.com/shd101wyy/crossnote/issues/642) reported by @shd101wyy).
- **`srcset`, `imagesrcset`, `poster` and `ping` are checked for a dangerous address** — the sanitizer took `javascript:`, `vbscript:` and `data:text/html` out of `href`, `src` and the like, but not out of these: `<img srcset="javascript:alert(1) 1x">` came out as written. Every address in them is read now, and an attribute that holds such a scheme is taken out; the sanitizer of WaveDrom data does the same ([#645](https://github.com/shd101wyy/crossnote/pull/645) by @shd101wyy; [#643](https://github.com/shd101wyy/crossnote/issues/643) reported by @shd101wyy).
- **A note runs no program and chooses no file to write while `enableScriptExecution` is off** — it is off by default, and four ways were open: the `pandoc_args` of a note ran a program of pandoc's (`--filter`, `--pdf-engine`), a save started a pandoc export that takes its options from the note, the `args` of an eBook export went to calibre, and a note said where a Chrome or an eBook export was written. The `pandoc_args` are given to pandoc only with the switch on, a save starts the pandoc export and gives the `args` to calibre only with it on, the file of a Chrome export is the file of the note, and a file type that is not a plain name is refused; a pandoc or eBook export asked for in the command palette takes the options of the note as before. A note named `n.p$df` no longer has its export written over itself, and an exporter of a save that is set to `false` is not run ([#644](https://github.com/shd101wyy/crossnote/pull/644) by @shd101wyy; [#642](https://github.com/shd101wyy/crossnote/issues/642) reported by @shd101wyy).
- **The speaker notes of a slide that are markdown are rendered by crossnote, and sanitized** — they were rendered by reveal.js itself, whose markdown keeps a `javascript:` link, and written into its speaker view as they were made: one click ran script. The notes are rendered before the page is sanitized now, and printed rendered in a PDF export with notes ([#636](https://github.com/shd101wyy/crossnote/pull/636) by @shd101wyy; [#600](https://github.com/shd101wyy/crossnote/issues/600) reported by @shd101wyy).
- **Configuration values are escaped for where the templates write them** — `jsdelivrCdnHost`, `mathjaxScriptSrc`, `mermaidConfig`, `mathjaxConfig`, `mermaidTheme` and `globalCss` were written as configured, so a value with a quote or `</script>` in it could end the attribute, the script or the style element of a preview or an export. Each is escaped for its place now; ordinary values are unchanged ([#641](https://github.com/shd101wyy/crossnote/pull/641) by @shd101wyy; [#613](https://github.com/shd101wyy/crossnote/issues/613) reported by @shd101wyy).
- **A slide marker written as text no longer starts a slide** — the marker named its slide by a plain number (`[CROSSNOTESLIDE:n]`), so wherever that text reached the page — in the note, in an imported or an embedded file — it cut the page there and gave the new slide the attributes of slide `n`. Every rendering has a token of its own in its markers now, and only a marker that carries it counts; one written as text stays in the page as written. A slide comment right after a table, with no blank line between, starts a slide as well. A note renders on the web too: the token is made there from the global `crypto`, as Node's `crypto` module has no `randomBytes` in the bundle of the web extension ([#640](https://github.com/shd101wyy/crossnote/pull/640) and [#659](https://github.com/shd101wyy/crossnote/pull/659) by @shd101wyy; [#589](https://github.com/shd101wyy/crossnote/issues/589) reported by @shd101wyy).
- **An image of the web that an eBook downloads is saved under a name every file system takes, a failed download names the image, and an export begun by a save reports a failure** — the name of such an image came from the whole address, so a query string or a fragment stayed in it and stopped the export on Windows, and a long last segment was too long for any file system; it comes from the last segment of the path now. A network failure said only `fetch failed`: it is reported as `Failed to download image from …`, with the original error as the cause. And a failed export on a save was an unhandled rejection: it is written to the console, naming the exporter and the note, and the other exporters of the save still start ([#639](https://github.com/shd101wyy/crossnote/pull/639) by @shd101wyy; [#614](https://github.com/shd101wyy/crossnote/issues/614) reported by @shd101wyy).
- **`presentation.dependencies` and `presentation.url` of a note take effect only with `enableScriptExecution` on** — reveal.js loads every entry of `dependencies` into the page as a script and builds the frames of its speaker view from `url`, and nothing gated the two: a `javascript:` address there ran script when the view was opened. They are left out unless the switch is on, as the JavaScript and CSS files a note names are; a presentation that loads a plugin or a script this way needs the switch from now on ([#638](https://github.com/shd101wyy/crossnote/pull/638) by @shd101wyy; [#602](https://github.com/shd101wyy/crossnote/issues/602) reported by @shd101wyy).
- **A section imported with a fragment is cut by the headings of its own file** — `@import "file.md#Heading"` came out empty, or as the wrong lines, when the file imported another with a heading of the same name or level. A fragment is resolved among the headings of the file itself now ([#637](https://github.com/shd101wyy/crossnote/pull/637) by @shd101wyy; [#629](https://github.com/shd101wyy/crossnote/issues/629) reported by @shd101wyy).
- **A PDF export with speaker notes on sheets of their own no longer ends with a blank sheet** — with `showNotes: separate-page`, the notes of the last slide ended the deck on a page break, and Chrome printed one more, empty sheet ([#635](https://github.com/shd101wyy/crossnote/pull/635) by @shd101wyy; [#634](https://github.com/shd101wyy/crossnote/issues/634) reported by @shd101wyy).
- **A slide taller than one page is printed as reveal.js lays it out** — in a PDF export through Chrome, reveal.js gives such a slide a page two or more sheets high, and Chrome broke that page into sheets itself, moving a Mermaid diagram or a list whole to the next sheet: the heading was printed alone and the block was cut off at the edge of the page. The page of every slide has its size contained now, so Chrome prints it as it is laid out; a slide that fits on one page is printed as before ([#632](https://github.com/shd101wyy/crossnote/pull/632) by @fstandhartinger; [#595](https://github.com/shd101wyy/crossnote/issues/595) reported by @shd101wyy).
- **The ESM output loads on Node 18.15–18.19** — `emoji.ts` imported the markdown-it-emoji JSON table with `with { type: 'json' }`, which Node understands from 18.20 only, so `import('crossnote')` failed on the VS Code 1.82–1.87 extension host. The library build inlines that one JSON file now ([#633](https://github.com/shd101wyy/crossnote/pull/633) by @rome-xi; [#631](https://github.com/shd101wyy/crossnote/issues/631) reported by @shd101wyy).
- **The eBook export keeps the images of the book with calibre 6.19 and later** — the page handed to `ebook-convert` was written to the temporary folder, outside of which calibre adds no local file, so every local image was left out of the book. It is written at the root of the notebook now, and removed after the conversion ([#618](https://github.com/shd101wyy/crossnote/pull/618) by @Kiddo4993).
- **Finding the slides of a presentation, and a `[toc]`, no longer takes quadratic time** — `parseSlides` looked for each marker with a pattern that scanned on from every `<p` with no `>`, and through all the line breaks that followed a line start, so a rendered page with many of either stalled the preview for seconds. Those pages are scanned in linear time now ([#620](https://github.com/shd101wyy/crossnote/pull/620) by @rome-xi; [#588](https://github.com/shd101wyy/crossnote/issues/588) reported by @shd101wyy).
- **The SVG Mermaid drew goes through the sanitizer before it is written into the preview** — Mermaid's own sanitizer at its default security level was the only thing between the text of a diagram and the page; with `securityLevel: 'loose'`, a `click` with a `javascript:` address was a live link. The SVG goes through the same sanitizer as the rest of the preview now, set to keep the labels of a diagram; at the default level a diagram comes out as Mermaid drew it. The HTML export, `crossnote serve` and the wiki draw in the page itself and are as before ([#628](https://github.com/shd101wyy/crossnote/pull/628) by @shd101wyy).
- **A section or a block of a file is imported from the lines of the output, not of the file** — under the pandoc parser a line of a file is not always one line of the output, so the lines after it lay lower than their numbers said: the end of an import came out in the section before its heading, and a block after it came out as its tail or empty. The cut begins where the line does in the output now; this reaches the pandoc and the markdown export ([#627](https://github.com/shd101wyy/crossnote/pull/627) by @shd101wyy; [#593](https://github.com/shd101wyy/crossnote/issues/593) reported by @shd101wyy).
- **A `--pele-*` variable set in global CSS restyles a Pele diagram on a dark page too** — the dark palette was declared on the diagram itself, where it won over a rule of the user's; it is declared on the root element with no weight of its own now, and a rule of the user's wins on a dark page as on a light one. When the font of the page cannot be read for a diagram, the diagram shows that error instead of being left as its source ([#623](https://github.com/shd101wyy/crossnote/pull/623) by @shd101wyy; [#603](https://github.com/shd101wyy/crossnote/issues/603) reported by @shd101wyy).
- **A pandoc export of a note with `<!-- slide -->` comments no longer has the marker of each slide written into the document** — the markers the page of a presentation is split on reached pandoc, which printed `[CROSSNOTESLIDE:0]` where a slide began. The comments are left out of the markdown pandoc is given, in the note and in the files it imports ([#622](https://github.com/shd101wyy/crossnote/pull/622) by @shd101wyy; [#591](https://github.com/shd101wyy/crossnote/issues/591) reported by @shd101wyy).
- **An `@import` or image in an indented code block is no longer rewritten** — a line is a code block to markdown-it only where it cannot continue a paragraph, and the transformer still treated `@import "part.md"` and `![](x.txt)` as imports there, so the preview showed `![@embedding](...)` instead of the source. Those lines are left as typed. Pandoc is not covered: a pandoc or markdown export still inlines an indented import ([#619](https://github.com/shd101wyy/crossnote/pull/619) by @rome-xi; [#594](https://github.com/shd101wyy/crossnote/issues/594) reported by @shd101wyy).
- **What a notebook includes in its head is sanitized, and a page can no longer be sent to, or pull in, what it names** — the notebook's `head.html` is written into every page, and nothing was taken out of it but `<script>`: an event handler on a `<link>` in it ran in an export, and a `<base>` in it moved every relative address to another site. The rest of the file is sanitized as a page is now; the scripts a host explicitly allows are kept. The sanitizer also takes out a `<base>` with an address and a `<meta http-equiv="refresh">`, which send the page to another address, and the address of a `<use>` element unless it is a fragment of the page ([#612](https://github.com/shd101wyy/crossnote/pull/612) by @shd101wyy; [#611](https://github.com/shd101wyy/crossnote/issues/611) reported by @shd101wyy).
- **A MOBI eBook downloads the images of the note that are on the web, as an EPUB does** — a typo made that happen for an EPUB only. As for an EPUB, an image that cannot be fetched stops the export now, and when one fails, the files the others wrote are removed again ([#615](https://github.com/shd101wyy/crossnote/pull/615) by @shd101wyy; [#614](https://github.com/shd101wyy/crossnote/issues/614) reported by @shd101wyy).
- **The eBook export writes the text of a link as text, reads no file but a theme, and takes a class of any kind** — the inner HTML of each link of the table of contents was written into the `heading` attribute of an entry as it was, so a link whose text held a quote gave it an event handler; the text is written escaped now, as the cover is. `ebook.theme` named a file that was read with no check on its name: it is checked now, as the theme of a presentation was. And a `class` of the front matter that is neither a name nor a list no longer fails every export of the note ([#610](https://github.com/shd101wyy/crossnote/pull/610) by @shd101wyy; [#609](https://github.com/shd101wyy/crossnote/issues/609) reported by @shd101wyy).
- **The sidebar table of contents of an HTML export is sanitized** — it was built from the headings of the note and written into the page outside the sanitizer, so a heading that held an event handler or a `javascript:` link put a live one into the export. It is sanitized where it is built now, and the id of a heading is written into its link escaped ([#607](https://github.com/shd101wyy/crossnote/pull/607) by @shd101wyy; [#606](https://github.com/shd101wyy/crossnote/issues/606) reported by @shd101wyy).
- **An SVG animation in the page can no longer give a link its address** — `<animate attributeName="href" values="javascript:…">` (or `set`, or `xlink:href`) put a `javascript:` address on a link once the page was read, and a click ran the script in an exported page. An `animate` or `set` whose attribute is an address is taken out; an animation of anything else stays ([#608](https://github.com/shd101wyy/crossnote/pull/608) by @shd101wyy; [#601](https://github.com/shd101wyy/crossnote/issues/601) reported by @shd101wyy).
- **The front matter can no longer end the title, the attributes of the page, or the script it is written into** — the `title`, `id` and `class` of the front matter were written into the export as they were, and its `presentation` into the script that starts reveal.js: a `title` with `</title>`, an `id` with a quote or a `presentation` value with `</script>` put markup of its own into the page. Each is escaped where it is HTML, and written as JSON without a `<` where it is script ([#598](https://github.com/shd101wyy/crossnote/pull/598) by @shd101wyy).
- **MathJax no longer typesets the source of a Mermaid, Pele or interactive Vega diagram** — the preview is typeset before the diagrams are drawn, and what stood between two `$` of their source was taken for a formula: `$$\frac{1}{2}$$` in a Mermaid label was garbled. MathJax leaves the elements of those diagrams alone now ([#605](https://github.com/shd101wyy/crossnote/pull/605) by @shd101wyy; [#599](https://github.com/shd101wyy/crossnote/issues/599) reported by @shd101wyy; [vscode-mpe#2116](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2116) reported by @yarakos95).
- **A page is read once more before the browser gets it** — the sanitizer reads the page with cheerio and the browser reads it again; in MathML and SVG the two readings can differ, and a note with such markup as raw HTML ran script when its HTML export was opened. The last page the engine hands back is read and sanitized again, as a browser reads it, until one reading more changes nothing — only where a page can be read differently. Where it keeps changing, its MathML and SVG are taken out ([#604](https://github.com/shd101wyy/crossnote/pull/604) by @shd101wyy).
- **The attributes of a slide and of a list item are sanitized** — the attributes that a `<!-- slide … -->` comment and an `<!-- .element: … -->` put on their element were written after the page had been sanitized, so an event handler reached the exported page as written. The markup of a presentation is sanitized again once it is built. The attributes are written as elements too, so a value with quotes in it is no longer cut, a class given to a slide no longer replaces the `slide` class, and a background written without an address is no background instead of failing the page; the notes reveal.js writes into its speaker view are sanitized again as well ([#597](https://github.com/shd101wyy/crossnote/pull/597) by @shd101wyy; [#587](https://github.com/shd101wyy/crossnote/issues/587), [#592](https://github.com/shd101wyy/crossnote/issues/592) and [#590](https://github.com/shd101wyy/crossnote/issues/590) reported by @shd101wyy).
- **An address that hides its scheme behind control characters is recognized** — with a tab or a newline inside it, or a control character in front of it, a `javascript:` address was left where it was, and a browser leaves those characters out: an anchor to `java` + a tab + `script:alert(1)` ran its script when it was followed. They are left out before the scheme is read now ([#597](https://github.com/shd101wyy/crossnote/pull/597) by @shd101wyy).
- **A PDF export of a presentation is taken from pages that are laid out, with every Mermaid diagram in place** — the export through Chrome printed while reveal.js was still building the pages of its print view, so the PDF came out with blank pages and no diagram, or the export stopped on an error thrown inside Mermaid. The export waits for reveal.js to report that the pages are laid out, and the diagrams are drawn before reveal.js starts. An HTML export printed at `?print-pdf` gets the same ([#596](https://github.com/shd101wyy/crossnote/pull/596) by @shd101wyy; [#582](https://github.com/shd101wyy/crossnote/issues/582) reported by @shd101wyy).
- **The slides of a file imported as a code block are no longer carried over to the importing file** — an import indented by four spaces is a code block to markdown-it, so nothing of the file reaches the page, but its slide configurations were brought along all the same and each took the place of a slide of the importing file. Every slide marker names its own configuration now, and a configuration whose marker is not in the page is not a slide ([#586](https://github.com/shd101wyy/crossnote/pull/586) by @shd101wyy; [#585](https://github.com/shd101wyy/crossnote/issues/585) reported by @shd101wyy).
- **A `<!-- slide -->` or a `[toc]` right after a code block, a math block or a diagram is recognised** — the marker did not start a line of the rendered page, so the rest of the document stayed on the slide and the page showed `[CROSSNOTESLIDE]` where the slide was to begin. It is recognised now; the slide marker written as HTML no longer makes the preview fail either ([#576](https://github.com/shd101wyy/crossnote/pull/576) by @shd101wyy; [#574](https://github.com/shd101wyy/crossnote/issues/574) reported by @shd101wyy).
- **Mermaid node labels no longer lose their last line under the `vue` preview theme** — Mermaid measured the labels of a diagram under `<body>`, where the styles of the preview do not apply, so a label that wrapped to three or more lines was taller than its box and was cut off at the bottom. It measures inside the diagram's own node now, under the styles the diagram is displayed with ([#565](https://github.com/shd101wyy/crossnote/pull/565) by @shd101wyy; [vscode-mpe#2454](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2454) reported by @nanzhi84).
- **Mermaid labels wrap again when the preview is zoomed, and in an exported presentation** — Mermaid measured every label in the scale of the zoom of the preview, and in the scale reveal.js puts on the slides, so no label was ever wrapped and a long one ran out of its node. The element Mermaid measures in undoes the zoom with a zoom of its own now, and is shown in the top layer while the diagram renders, where a `transform` on an ancestor does not reach it. A slide reveal.js does not display yet is displayed, invisibly, meanwhile, so that its diagrams are laid out as well ([#571](https://github.com/shd101wyy/crossnote/pull/571) and [#584](https://github.com/shd101wyy/crossnote/pull/584) by @shd101wyy; [#566](https://github.com/shd101wyy/crossnote/issues/566) and [#575](https://github.com/shd101wyy/crossnote/issues/575) reported by @shd101wyy).
- **Presentations use the configured `transition`, and the Mermaid diagrams of every slide render** — the preview switched Reveal's transition off to put the slide it opens on in place, and set `slide` back on rather than the configured transition; the diagrams of a slide were rendered at the end of the slide transition, an event Reveal does not emit when nothing animates, so with `transition: fade` they never rendered. The preview renders the diagrams of a slide when the slide becomes the current one now, and lays the slide out again once they are in ([#573](https://github.com/shd101wyy/crossnote/pull/573) by @shd101wyy; [#568](https://github.com/shd101wyy/crossnote/issues/568) reported by @shd101wyy).
- **Scroll sync holds when the preview is zoomed** — the scroll map was built from `offsetTop` and `scrollHeight`, which the zoom does not scale, so at any zoom but 1 moving the cursor in the editor scrolled the preview thousands of pixels off its line. Every position comes from the element's rectangle now, in the pixels the window scrolls in, and the map is built again when the zoom changes ([#583](https://github.com/shd101wyy/crossnote/pull/583) by @shd101wyy; [vscode-mpe#2455](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2455) reported by @liut14).
- **The slides of an imported file are kept** — a `<!-- slide -->` in a file imported with `![](part.md)` or embedded with `![[part.md]]` now starts its own slide in the importing deck. A file imported as a section or as a block brings only the slides of that part, and the backgrounds of its slides are found from that file's directory ([#580](https://github.com/shd101wyy/crossnote/pull/580) by @tlq5l; [#578](https://github.com/shd101wyy/crossnote/issues/578) reported by @shd101wyy).

## [0.8.41] - 2026-11-21

### Features

- **Markdown preview in the Secondary Side Bar, with optional auto-open** — adds a docked Side Panel preview (`viewsContainers.secondarySidebar` on VS Code >= 1.106, with an Activity Bar fallback container on VS Code 1.82–1.105) opened via `Markdown Preview Enhanced: Open Preview in Side Panel` in the Command Palette, editor title bar, editor context menu, and Explorer context menu. Enabling the new `markdown-preview-enhanced.automaticallyShowPreviewInSidePanel` setting (off by default) automatically opens and updates the Side Panel preview with `preserveFocus: true` when opening or focusing a Markdown file (including an already-active editor at activation), honours `disableAutoPreviewForUriSchemes` and `disableAutoPreviewForFilePatterns`, and suppresses opening a duplicate split-editor preview tab when `automaticallyShowPreviewOfMarkdownBeingEdited` is also enabled. Switching to non-Markdown files keeps the last preview visible, closing the source tab switches to an active Markdown editor or clears to an empty-state placeholder unless locked, and Side Panel title actions provide **Lock**/**Unlock**, **Refresh**, **Open Source File**, and **Open Preview in Editor Tab** across all ten localized bundles ([#2476](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2476) by @wahabtobibello).
- **File links can address source lines** — `[Key](src/main.ts#L100)` in the preview now puts the cursor on that line of the opened file, and `[Key](src/main.ts#L100-L104)` selects the whole line range, matching VS Code's built-in preview and GitHub anchors. The bare forms from [#2453](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2453) (`#100`, `#100-104`) work too; previously only `#L<number>` was parsed — no ranges, no bare numbers, so those links only opened the file. Line references now win over heading anchors when a fragment is all digits, so a heading whose text is only digits can no longer be linked that way ([#2453](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2453) reported by @zgj233).
- **The preview lines up with the editor at the same height, even with word wrap** — moving the cursor used to place the preview by counting source lines, so with `editor.wordWrap` on, where one line can fill many rows, the cursor's height on screen was misjudged; scrolling the editor sent its middle line without its position, so the preview put that line 37 % down instead of in the middle. The extension now works out the editor's wrapped rows itself — VS Code does not expose them — by laying out each visible line the way the editor's monospace wrapping does, using `editor.wordWrapColumn` when `editor.wordWrap` is `wordWrapColumn`, and otherwise inferring the column from where the viewport's rows start. It sends the cursor's line, column and height, and the preview puts that exact text at the same height (needs crossnote's text-level scroll sync) ([#2450](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2450) by @theoryshaw; [#745](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/745)).
- **Click the preview to jump to the source** — the new `markdown-preview-enhanced.clickPreviewToRevealSource` setting (off by default) makes a click on text in the preview scroll the editor so that text sits at the same height, and moves the cursor there; selecting text in the preview selects the same text in the editor. Focus stays in the preview, and links, checkboxes, buttons, text selection and double clicks keep their usual behavior ([#2450](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2450) by @theoryshaw; [#588](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/588)).
- **The editor selection is highlighted in the preview** — on by default; turn it off with `markdown-preview-enhanced.highlightEditorSelectionInPreview` ([#2450](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2450) by @theoryshaw).
- **Checkboxes in tables, and anywhere else on a line, update that checkbox in the source** — `[ ]`, `[x]`, and `[X]` render as checkboxes wherever they appear in the preview, including several in one table cell, the same way [Obsidian's Table Checkbox Renderer](https://community.obsidian.md/plugins/table-checkbox-renderer) does. Clicking one writes `[x]` or clears it back to `[ ]`, and the edit hits that occurrence rather than the first marker on the line. Markers inside code, math, links, images, wikilinks, HTML, and front matter stay as text. Other bracket markers such as `[/]` and `[-]` are left as text: they are not task markers in that plugin or in GitHub-flavored markdown, and a single character in brackets is common in ordinary prose ([#2459](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2459) by @Frazer; fixes #2458).

### Bug fixes

- **README's "presentation writer" link works again** — it pointed at a demo page on `rawgit.com`, a CDN that shut down, for a `docs/presentation-intro.html` file that no longer exists in the repo; it now links to the [presentation docs page](https://shd101wyy.github.io/markdown-preview-enhanced/#/presentation) like the neighboring features in that sentence ([#2487](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2487) reported by @keyral).
- **The markdown-yo WASM ships in fresh builds again after the parser rename** — the build's copy step still looked up the pre-rename package name (`markdown_yo`, with the old `markdown_yo_wasm_api.wasm` file name) and scanned the pnpm store for an unscoped prefix, so once crossnote's parser was repackaged as `@shd101wyy/markdown-yo` the copy silently skipped and a fresh `pnpm build` produced an `out/native/` without `markdown-yo-wasm-api.wasm` — the file the bundled emscripten glue loads from `__dirname` — leaving every install of the parser to its markdown-it fallback. The step now resolves `@shd101wyy/markdown-yo` across hoisted, nested, and pnpm-store layouts (a scoped package's store directory is encoded `@scope+name@version`) and copies the renamed WASM next to the bundle; the build logs the copy again. Both formerly lenient copy steps (this one and the jsdom `xhr-sync-worker.js` copy) now fail the build when their file is missing instead of warn-and-skip — with crossnote pinned exact a missing file is always a bug, and warn-and-skip is exactly how the rename shipped without the WASM while every build stayed green (the tex copy already threw). A new `build-artifacts` test also asserts every load-time file the bundle expects (`out/native` bundles + wasm + worker, `out/tex` data) so CI names the missing path even if a future change finds another silent way to drop one.
- **`Ctrl+Click` on a piped wikilink follows the target half, whichever side of the `|` it is on** — the editor-side link and hover providers always kept the text before the first `|` as the click target, which is the _display_ half when `useGitHubStylePipedLink` is on (`[[display|target]]`): ctrl+clicking `[[GitHub|getting-started]]` tried to open a note named `GitHub`. Both providers now pick the pipe half per the notebook's config — the same rule the preview applies — so the editor follows the same note the preview links to, and the target keeps its `#heading`/`^block` fragment and case transform ([#2480](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2480); [#2479](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2479)).
- **Editor `Ctrl+Click` on a wikilink follows `Wiki Link Target File Name Change Case`** — the preview renderer runs every wikilink through the notebook's case transform, but the editor-side resolver fed the raw note name straight into path resolution, so with the setting on `kebabCase`, ctrl+clicking `[[Wiki Link]]` in the editor created and opened `Wiki Link.md` while the same click in the preview used `wiki-link.md` — two different files for one link. The editor resolver now runs the note name through the notebook's `processWikilink` first — the same transform the preview applies — so both paths change the case, append `wikiLinkTargetFileExtension`, and keep directory prefixes identically ([#2477](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2477) reported by @otapiot).
- **AI translation stops reusing another model's cached blocks** — incremental translation keys each block by its source text, so the key said nothing about which provider or model produced the translation. The cache already recorded both in the block's `.meta.json`, but nothing read them back: after switching `aiTranslationProvider` or `aiTranslationModel`, every unchanged block kept showing the previous model's text and only edited blocks came from the new model. A hit is now valid only for the provider and model that wrote it — a mismatch is a normal miss, re-translates the block and overwrites the entry in place, and an entry with no metadata (an older cache) still counts as a hit ([#2475](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2475) by @KuljeetSinghXDA).
- **Pasted images land in a nested `imageFolderPath`, and a file with no extension keeps its whole name as alt text** — `fs.mkdir` ran without `recursive` and dropped the error handed to its callback, so with an `imageFolderPath` like `assets/images` that did not exist yet the copy had nowhere to land and no error reached the user; the folder chain is now created from a single call, and a real failure is shown. The alt text also lost its last character when the file name had no extension: `lastIndexOf('.')` returns `-1`, `-1` is truthy, so `diagram` became `diagra` in both the paste and the upload path. One shared `stripImageExtension` now strips a dot only past position 0, which leaves `diagram` whole and dotfiles like `.gitkeep` untouched, while `photo.png` still becomes `photo` ([#2473](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2473) by @KuljeetSinghXDA).
- **`Ctrl+Click` on a same-file wikilink jumps to its heading or block** — `[[#Heading]]` and `[[#^block-id]]` name no file, so the handler used to return as soon as the note name came out empty and the click did nothing at all; it now opens the current document and moves the cursor to the heading or block. The body is trimmed once, before it is split, so a space before the `#` can never become a note name, a whitespace-only `[[   ]]` is refused, and the fragment of `[[ #Heading ]]` arrives without its surrounding spaces — the trailing one used to stop `findFragmentTargetLine` from matching the heading ([#2472](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2472) by @KuljeetSinghXDA).
- **Auto preview works when VS Code itself is launched by opening a Markdown file** — double-clicking a `.md` in the file manager (or `code file.md`) opens VS Code with that editor already active, but the auto-preview logic only ran from the active-editor-_changed_ event, which fires before the extension finishes activating — so no preview appeared until something else changed the active editor (opening Settings or the Output panel, which is exactly why that made the preview show up). The check now also runs once, at activation, for the editor that is already active ([#2364](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2364) reported by @losvincent; second data point by @ike77).
- **AI translation "Model not found" errors now name the available models** — the model list comes from pi-ai's generated catalog, which can lag a provider's current API names (it listed only `deepseek-v4-flash`/`deepseek-v4-pro` when DeepSeek's docs advertised `deepseek-chat`), and the old `Model not found: deepseek/deepseek-chat` message looked like the extension was mangling the model id. The error now appends the provider's known model ids (capped at 20 — openrouter alone ships 300+, and the rest go to the MPE AI Translation output channel) so the fix is one paste away ([#2462](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2462) reported by @ricehull).
- **No more `punycode` deprecation warning on every startup** — the extension host printed `[DEP0040] DeprecationWarning: The punycode module is deprecated` on every startup because `crossnote → cross-fetch → node-fetch@2 → whatwg-url@5 → tr46@0.0.3` requires the deprecated builtin, and both native bundles (`out/native/extension.js`, `out/native/crossnote-serve.js`) carried it ([#2460](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2460) reported by @normalxxnavi). The bundles now alias `punycode` to the frozen npm package of the same code, so the builtin is never touched; nothing else changes (that package has been frozen since 2016 and is the algorithm whatwg-url@5 expects).
- **The preview title button and keybindings also match markdown by file extension** — the editor-title **Open Preview** items and the preview keybindings keyed on the editor's language mode (the `markdown`/`quarto`/`prompt`/`instructions`/`chatagent`/`skill` set, in place since 0.8.36), so a markdown-named file whose language VS Code had assigned to something else had no button and no keybinding even though the extension previews it (seen with some Cursor Markdown editor modes). The `when` clauses now also match `resourceExtname` against the known markdown extensions ([#2456](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2456) by @r8e8cd8). The extension comparison is case-sensitive (VS Code `when`-clause regexes take no flags), so an uppercase `README.MD` still relies on its language mode for the button.
- **Hovering a wikilink previews the same file ctrl+click opens** — the hover provider kept resolving the raw note name (no case transform, no extension append through the notebook's transform), so with `Wiki Link Target File Name Change Case` on, ctrl+click opened `wiki-link.md` while the hover reported "Note not found: Wiki Link". Hover now runs the name through the notebook's `processWikilink` — the same transform the click resolver and the preview apply ([#2477](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2477) reported by @otapiot).
- **Hovering a same-file wikilink previews its heading or block** — `[[#Heading]]` and `[[#^block-id]]` got no hover at all while ctrl+click navigated; the hover now previews the fragment from the current document, matching the click ([#2472](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2472)).
- **A Side Panel preview opened from the Explorer survives unrelated tab and document closes** — the close handler treated any close event as "the source went away" when the previewed file had no editor tab of its own (exactly the case for a preview opened from the Explorer context menu), so the next unrelated close cleared it. It now only acts when the close actually involves the previewed file ([#2476](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2476) follow-up).
- **A Side Panel preview no longer freezes if the preview mode changes during its first render** — `closeAllPreviews` (the preview-mode switch) dropped the view from the provider's maps while the render was in flight, and the side panel latched its "has rendered" flag anyway, so every later open of the same file took the scroll-message fast path and the view sat on stale HTML until a different file was opened in it. The flag now only latches when the provider actually tracks the finished render.
- **Click-to-reveal and selection sync land on the right character on task-list lines** — the preview's source text is what the webview matches clicks and selections against, and it was the checkbox-transformed markdown: the injected `<input>` tag (~175 characters replacing `[ ]`) shifted every later column of the line, so with `clickPreviewToRevealSource` on, clicking text on a task line put the cursor at the end of the line. The webview now receives the untransformed markdown for source mapping; the rendered HTML keeps the checkboxes.
- **The editor selection is no longer highlighted into a preview of a different file** — posting to a preview fell back to the single-preview panel for any source, so selecting text in an editor whose file was never previewed painted that selection's line range as a highlight onto whatever the single preview was showing. The highlight is now only sent to a preview actually showing that file.
- **Checkbox clicks can only edit markdown files** — the click handler's open-document fallback ran for any URI the webview named; it now accepts only the configured markdown extensions, the same allowlist the updateMarkdown write path enforces.
- **The editor-side wikilink tests run green on Windows** — the test scaffold's `Uri` stub parsed and stringified Windows drive paths differently from `vscode-uri` (a hand-built `file://C:\…` put the whole drive path in the URI authority), which made the new wikilink, file-name-case and image-paste suites fail locally on Windows while staying green on the Linux CI. The stub now mirrors `vscode-uri`'s drive-path behavior on the load-bearing observables (`file()` shape and native `fsPath`) and the tests build URIs the way production does (`Uri.file(…).toString()`).

### Improvements

- **The TypeScript source is type-checked in CI again** — nothing in the pipeline ran `tsc`: `check:all` was ESLint (not type-aware) + Prettier, and esbuild transpiles without checking, so the `strict: true` tsconfig was never enforced (crossnote has gated on `tsc` all along). A new `check:tsc` (`tsc --noEmit`) joins `check:all`, and the one error it surfaced — `crossnote/cli` is declared only through crossnote's `exports` map, which classic Node resolution does not read — is fixed with a `paths` mapping to the declaration the map names. The mocha suites stay JavaScript on purpose (each bundles the TS source against the stubs and requires the fresh bundle, so the code under test is untyped either way); a `test/jsconfig.json` gives them editor IntelliSense for the mocha/node/assert APIs.

### Picked up from crossnote 0.9.43 and 0.9.44

The extension now pins crossnote 0.9.44.

- **The `markdownParser` setting's third value is now `markdown-yo`** — crossnote's optional high-performance renderer was renamed upstream (`markdown_yo` → `markdown-yo`, npm `@shd101wyy/markdown-yo`), and the setting's enum follows. A stored `markdown_yo` value keeps working: VS Code flags it as no longer offered in the Settings UI dropdown, but crossnote accepts the old spelling as a deprecated alias, so nothing changes in behavior until you update the value ([crossnote#546](https://github.com/shd101wyy/crossnote/pull/546)).
- **crossnote keeps the drive letter of a native Windows notebook path** — `Notebook.init` used to parse a native `C:\notes` as scheme `C` with a drive-less path that only worked while the process happened to sit on the same drive; the extension always passes well-formed URIs and was unaffected, but the editor-side wikilink tests and `crossnote serve D:\notes` from another drive hit it ([crossnote#563](https://github.com/shd101wyy/crossnote/pull/563)).
- **Mermaid 12.3.0, KaTeX 0.19.1, and a security refresh of markdown-it (14.3.3), DOMPurify (3.4.18) and undici (6.29.1)** — mermaid 12.1–12.3 brings new edge markers and mindmap coloring; a small shim now emitted before the mermaid bundle covers `Object.groupBy` for the oldest supported webviews (VS Code 1.82 / Electron 25). markdown-it 14.3.3 fixes two quadratic-time DoS paths that sat exactly on this extension's attack surface (untrusted markdown parsed with `html: true`); DOMPurify 3.4.16–3.4.18 fix three bypass scenarios, none matching this extension's sanitizer configuration ([crossnote#553](https://github.com/shd101wyy/crossnote/pull/553), [crossnote#554](https://github.com/shd101wyy/crossnote/pull/554), [crossnote#556](https://github.com/shd101wyy/crossnote/pull/556)).
- **No more console windows popping up on Windows for every diagram, code chunk or pandoc run** — a Pandoc export with N mermaid diagrams stole focus N times (already in the crossnote 0.9.42 that 0.8.40 shipped) with flashing `cmd.exe` windows; every child process crossnote starts now passes `windowsHide: true` ([vscode-mpe#2465](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2465) reported by @daujyungx; [crossnote#547](https://github.com/shd101wyy/crossnote/pull/547)).
- **Open in Browser renders correctly in Safari and Firefox** — the temp document now embeds its assets instead of linking them across directory trees as `file://` URLs, which those browsers refuse to load (the page was unstyled and KaTeX equations appeared twice) ([vscode-mpe#2452](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2452) reported by @Yue-Zhengyuan; [crossnote#549](https://github.com/shd101wyy/crossnote/pull/549)).
- **WaveDrom waveforms render again** — the sanitizer allowlists SVG `<use>` (same-document fragments only) so WaveDrom's waveform marks survive sanitization instead of rendering as empty boxes ([vscode-mpe#2463](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2463) reported by @Zhu-ZiXuan; [crossnote#550](https://github.com/shd101wyy/crossnote/pull/550)).
- **`mermaidConfig.theme` from the config script is no longer overwritten by the `mermaidTheme` setting** ([vscode-mpe#2457](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2457) reported by @MZMTab; [crossnote#548](https://github.com/shd101wyy/crossnote/pull/548)); **Chrome PDF/PNG/JPEG exports wait for Mermaid diagrams to finish rendering** and close Chrome on failure ([crossnote#537](https://github.com/shd101wyy/crossnote/pull/537) by @MonsterXia); **Pandoc export embeds diagram images again** (the cache-busting query no longer breaks the image path, [vscode-mpe#2350](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2350) reported by @notstrings; [crossnote#551](https://github.com/shd101wyy/crossnote/pull/551)); **a code fence left open at the end of a list item no longer swallows the rest of the document** ([vscode-mpe#2337](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2337) reported by @LWshu0; [crossnote#552](https://github.com/shd101wyy/crossnote/pull/552)); **currency dollar signs no longer turn the text between them into a formula** (`R$ 10 … R$11`, `$5 to $10`, `use $HOME or $PATH`) while `H$_2$O` and `$1+1=2$` still render ([crossnote#545](https://github.com/shd101wyy/crossnote/pull/545) by @xlordz); **a `#word` inside link text no longer becomes a tag** so `[#irssi](https://…)` stays a link ([crossnote#559](https://github.com/shd101wyy/crossnote/pull/559) by @0z5a); **inline code `^` and `>` table cells are no longer taken for merge markers** ([vscode-mpe#2163](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2163) reported by @Build101Wsy; [crossnote#539](https://github.com/shd101wyy/crossnote/pull/539) by @mohsensc)).
- **Text-level scroll sync** — the preview engine side of [#2450](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2450): scrolling now lands on the exact matched text rather than the start of its block, with fallbacks for text that cannot be matched ([crossnote#538](https://github.com/shd101wyy/crossnote/pull/538) by @theoryshaw).

## [0.8.40] - 2026-10-09

### Picked up from crossnote 0.9.42

The extension now pins crossnote 0.9.42.

- **Non-ASCII (and spaced) relative image/link paths load again in HTML/PDF export, `Open in Browser` and `crossnote serve`** — crossnote's path resolver fed markdown-it's already-percent-encoded link destinations (`./图.png` → `./%E5%9B%BE.png`) to `pathToFileURL`, which encoded the `%` signs a second time, so every exported `<img src>` with non-ASCII characters in its relative path was a URL no browser resolves (`ERR_FILE_NOT_FOUND`, [#2441](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2441) reported by @NarrowWoodBridge). The fix also repairs `@import`-ed images (the `?cache-buster` no longer becomes part of the file name, [#2328](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2328) reported by @ahoy123), keeps `#heading`/`#gh-dark-mode-only` fragments working, and fixes base64 image embedding for such files. A file whose name contains a literal `%xx` sequence is now read the way a browser reads the link (`a%20b.png` means `a b.png`), and notebook-root-relative destinations in relative renders (`/img.png` with relative paths) are written as URL paths (forward slashes, `%`/`#`/`?`/spaces/parentheses escaped, query and fragment preserved) instead of raw OS paths ([crossnote#522](https://github.com/shd101wyy/crossnote/pull/522) by @eneskemalergin). Together with this extension's [#2443](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2443), images under folders whose name contains `#` or `?` now load in the preview as well.
- **`<picture>`/`srcset` images follow the preview theme and load everywhere** — GitHub-style light/dark markup (`<source media="(prefers-color-scheme: dark)" srcset="…">`) left the dark candidate resolving against the webview origin (broken image with no fallback — Chromium commits to the matched `<source>` and never falls back to the `<img>`, [#2271](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2271) reported by @garysassano); `srcset` on `<img>` and `<source>` is now resolved exactly like `src` (one candidate at a time, `1x`/`480w` descriptors kept — this also fixes Open in Browser and Chrome PDF/PNG export), and the matched variant follows the preview's rendered background rather than the system scheme, re-evaluated on theme change; other media queries and exported HTML keep standard browser behavior ([crossnote#521](https://github.com/shd101wyy/crossnote/pull/521) by @eneskemalergin).
- **Imports work again without an extension, from absolute paths and `file://` URLs** — `@import "Caddyfile"` now imports the file as written (shown as a code block, per the documented behaviour) instead of failing on `Caddyfile.md`, while `@import "note"` still finds `note.md` ([#2236](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2236) reported by @traits); a lone `![](data:…)` renders as an ordinary image instead of being treated as a file import, and `![]()` now also accepts `data:image/svg+xml` URIs — raw HTML `<img src="data:image/svg+xml,…">` already rendered, and `javascript:`/`data:text/html` links are still rejected ([#2241](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2241) reported by @piknockyou); Windows drive paths, UNC paths (`\\server\share\…`) and `file:///…` URLs are used as written again instead of being joined under the note's folder ([#2349](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2349) reported by @suminosin). `.js` imports keep their notebook-directory-only rule — an absolute or `file://` `.js` import still emits no script — and a `file://` `.css` import is still linked by its `file://` URL, which the VS Code preview cannot load (`.less` compiles inline and works) ([crossnote#523](https://github.com/shd101wyy/crossnote/pull/523), [crossnote#524](https://github.com/shd101wyy/crossnote/pull/524) by @eneskemalergin).
- **` ```csv ` fenced blocks render as tables** — parsed with papaparse (the same parser `@import "file.csv"` uses: quoted commas, auto-detected delimiter), first row as the header, every cell HTML-escaped; `{code_block=true}` shows the CSV source instead, and a malformed block (e.g. an unterminated quote) shows the parse error in place of the table ([crossnote#527](https://github.com/shd101wyy/crossnote/pull/527) by @iryansa; [#1534](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1534)).
- **Pandoc ≥ 3.11 math rendering no longer shows a deprecation error block** — pandoc 3.11 deprecated `--mathjax`/`--katex`, and crossnote renders any pandoc stderr above the document, so every pandoc-parser preview of a note with MathJax or KaTeX showed `[WARNING] Deprecated: --mathjax…`; crossnote now passes `--math-method=…` when the installed pandoc understands it (probed once per binary) and keeps the legacy flags otherwise — pandoc before 3.11 rejects the new flag, and the rendered output is unchanged either way ([crossnote#531](https://github.com/shd101wyy/crossnote/pull/531); [crossnote#529](https://github.com/shd101wyy/crossnote/issues/529) reported by @nredick).
- **Large notebooks index faster** — the note-index walk stat'ed every file twice (once to dispatch, once again to decide whether it was indexable markdown) and processed each directory's files sequentially; on a 1,850-note notebook stat calls drop from ~15,300 to ~8,300 and the load phase drops ~25 % warm-cache (more on a cold cache), with the index contents identical. `.gitignore` handling, symlink refusal and the runaway-walk warning are unchanged, and the remaining cost is the per-note tokenization itself, which is unchanged ([crossnote#532](https://github.com/shd101wyy/crossnote/pull/532)).

### Features

- **The global config directory's `head.html` can load the scripts beside it** — crossnote 0.9.36 added `Notebook.trustedScriptRoots`, the host-set list of directories whose `head.html` scripts may load besides the notebook's own ([crossnote#446](https://github.com/shd101wyy/crossnote/issues/446), [shd101wyy/crossnote#499](https://github.com/shd101wyy/crossnote/pull/499)), but nothing here ever filled it, so the feature was unreachable from VS Code: with `markdown-preview-enhanced.enablePreviewScripts` on, a `<script src>` in the _global_ config directory's `head.html` was still dropped, because the file beside it lives outside every workspace — exactly the directory whose whole point is behaviour the user wants in every preview. The extension now names that directory as a trusted root wherever it decides whether preview scripts run at all, so the roots are empty whenever the opt-in is off or the workspace is untrusted. The root is taken from the **user-scope** value of `configPath` only: that setting is window-scoped, so a repository's `.vscode/settings.json` could otherwise name any directory on disk as trusted, extending script loading beyond the repository (whose own scripts already load under the opt-in). Everything crossnote already enforced is unchanged — each candidate must be an existing file contained (realpath, symlinks included) in the notebook directory or a named root, and inline scripts, URL-scheme sources, the `@import "*.js"` channel and every export path stay blocked.

### Bug fixes

- **Images and imports under a folder whose name contains `#` or `?` load in the preview** — the webview URL mapper turned the `%23` and `%3F` that `asWebviewUri` produces back into `#` and `?`, because crossnote used to pass `?cache-buster` suffixes inside the file path. A `#` in a workspace or folder name therefore cut the image URL short. crossnote now passes clean file paths and appends the query itself ([crossnote#522](https://github.com/shd101wyy/crossnote/pull/522)), so the mapper keeps them encoded. Takes effect with the crossnote 0.9.42 pin in this release ([#2443](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2443) by @eneskemalergin; [#2328](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2328) reported by @ahoy123).
- **A file opened outside the workspace no longer collapses the notebook root to `$HOME`** — opening a markdown file that lives outside every workspace folder (e.g. `code ~/doc.md` while a workspace window is open) rooted the notebook at the file's own directory, so a file directly in `~` (or under a drive root) hit the home-directory/filesystem-root index refusal: wikilinks, backlinks, tags and the graph found nothing and a warning toast suggested opening a folder even though one was open. Such files are now indexed against the first open workspace folder — the same association unsaved buffers already get — and only fall back to the document directory (or the refusal, with its warning) when no folder is open. Images beside the out-of-workspace file keep rendering: the preview adds the document's own directory to the webview's `localResourceRoots` ([#2445](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2445) by @shd101wyy; [#2444](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2444) reported by @F1LT3R).

## [0.8.39] - 2026-09-27

### Picked up from crossnote 0.9.41

The extension now pins crossnote 0.9.41.

- **WaveDrom diagram labels can no longer inject live SVG event handlers (XSS)** — crossnote's earlier fix for WaveDrom code execution (vscode-mpe#2315) made the diagram source inert strict JSON, but valid-but-malicious _data_ passed through: WaveDrom interprets an array-valued signal label as an SVG element description, so `name: ["image", {href: "missing.png", onerror: "alert(1)"}]` had the client-side renderer build a real `<image onerror=…>` element — _after_ sanitization had finished. Opening an exported HTML file executed the handler with code chunks disabled, and a hosted export ran the script in the site's origin; the preview was equally reachable. Reportedly a bypass of CVE-2026-11422; reported by @avrlab233 ([GHSA-xgfr-fvr6-h5qv](https://github.com/shd101wyy/crossnote/security/advisories/GHSA-xgfr-fvr6-h5qv), fixed in [shd101wyy/crossnote#518](https://github.com/shd101wyy/crossnote/pull/518)). The diagram data is now sanitized before any renderer sees it: event-handler attributes and `javascript:`/`vbscript:`/`data:text/html` URLs are stripped, elements that could execute script, embed an HTML document, or retarget attributes via SMIL animation are dropped, and — because WaveDrom's markup library emits attribute values and label text without XML escaping — quotes and angle brackets in those positions are escaped, closing the attribute-value and text-injection breakouts found while reviewing the fix. Benign label elements (like `["image", {href: "icon.png"}]`) render exactly as before, an image-label href containing `&` now renders instead of failing XML parsing, and every render path (preview, presentation, HTML export) is covered.

## [0.8.38] - 2026-09-26

### Bug fixes

- **Opening a second markdown document as the preview custom editor renders into its own tab** — with markdown files associated to the preview custom editor (a hand-added `"*.md": "markdown-preview-enhanced"` entry in `workbench.editorAssociations`, or any other way of opening two files as custom editors) while `previewMode` is the default _Single Preview_, the second document's tab stayed completely blank and the first tab, still open in the background, was re-titled and rendered the second document's content instead of its own. Custom editor panels are created and managed by VS Code, one per document — but the extension registered the first one as the shared "single preview" panel, so every subsequent open reused that panel and the render output for the new document was written into the old tab. Custom editor panels are now tracked as their own class, pinned to the document they were resolved for and never retargeted through the single-preview machinery: each tab renders its own file, live updates and refreshes reach the right panel, closing one tab no longer unregisters the others, and _Close All Previews_ also closes them ([#2433](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2433) reported by @Andrea79).

## [0.8.37] - 2026-09-25

### Bug fixes

- **A hand-added `"*.md": "markdown-preview-enhanced"` editor association survives restarts** — on every activation (and every `markdown-preview-enhanced.*` setting change) the extension synced `workbench.editorAssociations` to `previewMode`, and outside _Previews Only_ that meant deleting every markdown pattern mapped to `markdown-preview-enhanced` from the user settings — including one the user had added by hand to open markdown files in the preview custom editor while keeping the regular preview mode, so the entry was gone after each VS Code restart ([#2429](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2429) reported by @Andrea79, fixed in [#2431](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2431) by @Waynting). The extension now remembers which patterns it wrote itself for _Previews Only_ and only ever removes those; a manually added association is left alone, and one whose value the user has since changed is not touched either. Switching away from _Previews Only_ still removes the associations that mode added. Setups that are in _Previews Only_ when this version first starts are adopted, so switching away later still cleans up after the older version.
- **Note indexing refuses the home directory as a notebook root, and says so** — the no-workspace fallback of `getWorkspaceFolderUri` resolves a markdown file that lives outside every workspace folder to its parent directory, so a loose file opened directly from `~` made the note index (backlinks, tags, wikilink completion, the graph view — reachable without any preview open, e.g. by typing `[` / `#`) recursively stat and read everything under the home directory. On macOS that walks `~/Library` (Mail, Messages, iCloud data) — the [#2376](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2376) filesystem scan, again, one directory lower. The home directory is now refused exactly like filesystem-root notebooks: the index build is skipped extension-side (so the refusal holds on the currently pinned crossnote, not only from crossnote 0.9.40 on) and a once-per-root notification explains why notes are not indexed, localized in all ten languages and offering _Open Folder…_. Unlike drive roots it also warns when no folder is open: a markdown file directly in `~` is rare, and the walk it would trigger is exactly what #2376 reported (reported by @prawnsalad; the runtime refusal and an oversized-walk warning land in crossnote via [shd101wyy/crossnote#514](https://github.com/shd101wyy/crossnote/pull/514)).

### Picked up from crossnote 0.9.40

The extension now pins crossnote 0.9.40.

- **Local fonts and images in `.crossnote/style.less` load in the preview** — a relative `url(...)` in the user stylesheet (`@font-face { src: url('fonts/MyFont.woff2') }`, `background-image: url(./bg.png)`) never resolved: crossnote compiles style.less and inlines it into a `<style>` tag, so the browser resolved those references against the preview document instead of the stylesheet — inside a VS Code webview nothing exists there. Local fonts silently fell back to the default while remote ones (Google Fonts, any `https://` URL) kept working, which made the failure look arbitrary ([#2424](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2424) reported by @patriknusszer; fixed in [shd101wyy/crossnote#513](https://github.com/shd101wyy/crossnote/pull/513) by @Waynting). References are now resolved against style.less's own directory when it is loaded and rewritten into webview-loadable URLs for the preview (`file://…` in every export format). Absolute URLs, `url(#fragment)` paint servers, paths escaping the stylesheet's directory, and missing files are left untouched, and `_Start Crossnote Server_` keeps its own root-relative `url(/files/…)` references working ([shd101wyy/crossnote#516](https://github.com/shd101wyy/crossnote/pull/516)).
- **Mermaid and wavedrom CLI exports no longer run through a shell ([CVE-2022-45026](https://nvd.nist.gov/vuln/detail/CVE-2022-45026))** — exporting a mermaid diagram to PNG or a wavedrom diagram to SVG spawned the CLI with `shell: true`, handing it an output path built from the diagram's `filename` attribute (untrusted markdown), the notebook's `imageFolderPath`, and the project directory. Only the filename part was sanitized, so a project or image folder whose name contains a shell metacharacter allowed command injection on export. Both CLIs now spawn with every argument passed literally. This also fixes the long-standing plain failure that exporting from any project whose path contains a space produced a broken command ([shd101wyy/crossnote#512](https://github.com/shd101wyy/crossnote/pull/512) by @Waynting; [shd101wyy/crossnote#274](https://github.com/shd101wyy/crossnote/issues/274) reported by @yuriisanin).
- **The note-index home-directory refusal is now enforced by crossnote itself** — completing the entry above: the pinned library now refuses a home-directory notebook root in every refresh entry point (case-insensitively on Windows, where the vscode-uri round-trip lowercases the drive letter), so the refusal no longer depends on the extension's own check, and a single refresh that stats more than 10,000 filesystem entries logs one warning naming the notebook root, so a runaway index walk is diagnosable from a user report alone ([shd101wyy/crossnote#514](https://github.com/shd101wyy/crossnote/pull/514)).
- **Diagrams render with mermaid 12** — the vendored bundle (and the CDN fallback of the offline HTML export) move from mermaid 11.17.2 to 12.0.0. Guard tests pin that the bundle still parses on crossnote's Node 18 runtime floor, uses no browser APIs newer than the oldest supported webview (Electron 25 / Chromium 114), and that the five mermaid API entry points the preview calls (`initialize`, `init`, `run`, `render`, `registerExternalDiagrams`) are all still functions.

## [0.8.36] - 2026-09-20

### Features

- **Start/Stop crossnote Server in the context menus** — right-clicking inside a markdown editor now offers _Markdown Preview Enhanced: Start Crossnote Server_ next to the existing _Open Preview to the Side_ and _Open Graph View_ entries, and both context menus (editor and Explorer right-click on a `.md`/`.qmd`/… file) also offer _Markdown Preview Enhanced: Stop Crossnote Server_ while a server is actually running, so the wiki server is startable and stoppable in one click without the command palette. Both entries are hidden in the web extension (the server needs to spawn a process); Stop only appears while the `crossnoteServerRunning` context key is set, so it adds no clutter when nothing runs. The product name is capitalized as _Crossnote_ in the titles, consistent with the project branding, and the titles are localized in all ten supported languages.
- **New commands "Open Current Source in Editor" and "Open Current Source in Editor and Close Preview"** ([#2420](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2420) by @HappyOnigiri) — Open the Markdown file the focused preview is rendering in a text editor, either alongside the preview or replacing it. This is the way back to the source after following links inside the preview, where the preview shows `subdir/c.md` but the tab it was opened from still refers to `a.md`; it also gives `"previewMode": "Previews Only"` an exit into the editor, since the preview occupies the tab there. The editor opens in the preview's own editor group, and the preview tab is only closed once the editor has opened, so a failure to open leaves the preview in place.

- **Build standalone Wiki command** — `Markdown Preview Enhanced: Build standalone Wiki (HTML)` packs the folders of the current workspace (or the folder of the loose file, when no workspace is open) into one standalone, read-only HTML file, with the same config resolution as the extension. A save dialog asks where to store the file (default `index.html`) and the result can be opened right away; the preview context menu's **Export ▸ Wiki** item builds the same file for the whole workspace and shares the dialog. What the exported file actually is — since crossnote 0.9.37 a frozen, read-only copy of the whole serve app — is described in the crossnote section below. Desktop only.

- **Start/Stop crossnote Server commands** — `Markdown Preview Enhanced: Start Crossnote Server` runs the `crossnote serve` CLI as a child process for the folders of the current workspace (multi-root workspaces serve every folder, exactly like the CLI), loading config the same way the extension does, and offers the server URL in an "Open in browser" notification. `Markdown Preview Enhanced: Stop Crossnote Server` stops it. The port defaults to 3000 (auto-increments when busy) and is configurable via `markdown-preview-enhanced.crossnoteServePort`. The server runs in its own process because crossnote's serve server mutates process-global state (build directory, the file-URL mapper) that the extension host's own previews rely on. The CLI is bundled at build time from the `crossnote/cli` export; a build against a crossnote without it skips the bundle and the commands explain at runtime. Desktop only — the web extension cannot spawn processes.

### Bug fixes

- **The wiki export progress notification closes when the file is saved** — `Build standalone Wiki` showed "Building the standalone wiki…" with a progress notification that stayed open after the "Standalone wiki saved (N notes)" message appeared, until the user dismissed that message: the progress task was awaiting the _saved_ notification's promise, so the progress legitimately considered itself still running until then. The task now ends when the file is written, and the saved message (with its localized **Open** button) is shown after it.

- **Start Crossnote Server no longer opens a blank page** — the command's build directory (the `crossnote/` folder populated by `gulp copy-files`) did not include crossnote's `server-app/` output, so the served app shell loaded but its script and stylesheet (`/assets/server-app/server-app.js|css`) 404'd and the browser showed an empty page, while `npx crossnote serve` (whose package ships the folder) worked. The gulp copy now ships `server-app/`, and crossnote is pinned to 0.9.39 — everything that pin brings is listed in the crossnote sections below.

- **No more "Markdown: Markdown Preview Enhanced: …" double prefix in the command palette** — ten commands (open preview ×3, toggle preview lock, copy source ×3, start/stop crossnote server, build standalone wiki) still carried a leftover `category: "Markdown"` from the 2018-era manifest where titles had no extension prefix; now that every title already reads "Markdown Preview Enhanced: …", VS Code rendered those ten as "Markdown: Markdown Preview Enhanced: …" while the other twenty-four showed without a prefix. The stray category is removed — including from the two new Open Current Source commands of #2420, which arrived with it — and the palette list is uniform. Verified live on macOS with the latest stable VS Code.

- **`cmd`/`ctrl+F` now searches the preview in Previews-Only mode** — the regular preview panel enables VS Code's webview find widget, but the custom-editor preview (used when `previewMode` is _Previews Only_, or via _Reopen Editor With… → Markdown Preview Enhanced_) never did, so pressing `cmd`/`ctrl+F` with the preview focused silently did nothing there ([#2412](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2412) reported by @zhangdengjie). The custom editor now registers with `enableFindWidget: true`, giving it the same find bar (match highlighting, `enter`/`shift-enter` navigation, scroll markers) as the panel preview. Verified on macOS with the latest stable VS Code.
- **No more "notes are not indexed" notification spam when no folder is open** — the filesystem-root warning introduced with #2376 fired whenever the resolved notebook root was a filesystem root, including the no-workspace fallback root (the standalone file's own directory): opening a markdown file directly under a drive root (e.g. `d:\notes.md` with no folder open) nagged with a notification on every markdown editor activation, even for users who never opened a preview or asked for note indexing ([#2413](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2413) reported by @ArtemGr). The warning now only fires when the root is an actual workspace folder — i.e. the user deliberately opened a drive root as their workspace — and remains once per root per session there. Note indexing is still refused for filesystem roots either way; only the notification is skipped, so #2376's whole-machine walk protection is unchanged.

### Picked up from crossnote 0.9.39

The extension now pins crossnote 0.9.39 (this PR originally pinned 0.9.38; the sections below still describe those releases).

- **All export formats work in `crossnote serve`** — the preview's Export submenu in the serve app (opened by _Start Crossnote Server_) offered only **Wiki**; it now carries the full set the VS Code extension has: HTML (offline / CDN-hosted), Chrome (Puppeteer) PDF/PNG/JPEG, Prince PDF, ePub/Mobi/PDF/HTML eBooks, Pandoc, and Save as Markdown. The serve server runs the same engine exporters the extension host does, writes the output next to the source file, and reports the destination — or the failure — as a toast in the app (presentation-mode Prince returns its print-it-yourself link, as in the extension). Chrome auto-detects when `chromePath` is empty, and a failed export no longer can kill the server: a third-party library leaking a promise rejection (puppeteer's launch-failure cleanup on Windows does exactly that) is logged while the server keeps serving. The read-only standalone wiki keeps the submenu hidden — it has no host process.
- **Zen mode toggles the preview, not the shell** — the context menu's "Zen Mode" item in the serve app and the standalone wiki hid the app shell's title bar while leaving the preview untouched: the preview's `enablePreviewZenMode` config was never flipped, so the item always left the preview in zen mode and could never turn it off — which also made "Open In-preview Editor" (hidden while zen is on) unusable. The item now flips `enablePreviewZenMode` exactly like the extension's setting toggle: the serve server persists the flipped value and reloads every preview with it, and a wiki file stores the override in `localStorage` (keyed per wiki, defaulting to the build-time value, which now ships in the payload). The shell-level zen mode — hidden title bar, "Exit zen mode" button, Esc-forwarding, and the welcome card's "Esc — exit zen mode" hint — is removed; Esc inside a preview keeps toggling the outline.
- **`--vscode` serve no longer corrupts `settings.json` with a trailing `//` comment** — inserting a new `markdown-preview-enhanced.*` key appended its separator comma directly after the last entry, but when that entry is a commented-out setting the comma lands _inside_ the comment: the new key ends up without a separator and the whole file stops parsing. The damage cascaded silently — the VS Code settings layer failed to load (the serve preview fell back to the default light theme and the zen toggle appeared dead) and every later theme/zen change refused to edit the "unparseable" file, so switching themes stopped working entirely. The writer now tries each separator placement and keeps the first whose result still parses (never writing a file the reader cannot load), and a failed persist surfaces as an error toast in the app instead of only in the server console.
- **The preview notice stays readable** — the transient alert (e.g. "The in-preview editor is unavailable in Zen Mode…") auto-dismissed after 4 s at the bottom of the preview; it now renders at the top, keeps itself on screen for 10 s, and gains a close button (localized in all eleven languages).
- **`About ▸ Crossnote` shows the logo on the right** — the logo moved from the left of the label to after it (20px, matching the menu's other icons), lining up with the trailing 😊 of "Sponsor This Project 😊".
- **crossnote's API docs on GitHub Pages deploy again** — the Pages workflow only triggered on pushes to crossnote's dormant `master` branch, so https://shd101wyy.github.io/crossnote/ had been stuck at 0.9.31 since June; it now deploys on every release (pushes to `develop`), and crossnote's README heading no longer says `[WIP]`.

### Picked up from crossnote 0.9.36–0.9.38

The user-visible changes of everything crossnote shipped after the bundled 0.9.35 follow, grouped per crossnote release (the two 0.9.36 CLI mega-features are the engines behind the extension commands described above).

**crossnote 0.9.36** (the `crossnote serve` and `crossnote build-wiki` CLIs — driven by the extension's Start Crossnote Server and Build standalone Wiki commands, including the serve server's loopback hardening: `Host`/`Origin` gating so websites cannot drive `/api/command`, and `CSP: sandbox` on untrusted workspace documents):

- **`notebook.trustedScriptRoots` — head.html scripts can load from host-named directories** — The 0.9.35 opt-in (`notebook.previewScriptsEnabled`) re-enabled `<script src>` tags in `.crossnote/head.html`, but only for files inside the notebook directory, so the _global_ config directory's head.html (whose whole point is behaviour the user wants in every preview) could not load the scripts sitting next to it — those files live outside every workspace. Host applications can now set `Notebook.trustedScriptRoots: string[]` (absolute paths, default `[]`) to name extra roots — e.g. the `markdown-preview-enhanced.configPath` directory, taken from its user-scope value only, so a repository's `.vscode/settings.json` cannot redirect the "global" directory at itself. When opted in, a relative `src` that doesn't resolve inside the notebook directory is tried against each trusted root; the first candidate that is an existing file and contained (realpath, symlinks included) in the notebook directory or a root is kept and rewritten to a file URL. Inline scripts, URL-scheme sources, the `@import "*.js"` channel (still notebook-directory-only — it is untrusted note content, unlike the host-passed head.html), and the script-stripping export paths are unchanged. Like `previewScriptsEnabled`, the field is deliberately not part of `NotebookConfig`: repository files can never name a trusted root ([#446](https://github.com/shd101wyy/crossnote/issues/446), proposal by @brian-mann).
- **Fix script smuggling through body-leading head.html content** — `resolvePathsInHeader` stripped `<script>` tags from the parsed head.html tree but returned `$('head').html() || header`: when the fragment's content landed in `<body>` instead of `<head>` (any leading text, `<div>`, `<p>`, … — the parser routes body elements there), the stripped head came back as the empty string, the `||` fell back to the _raw_ header, and the very scripts that had just been removed were shipped into the preview `<head>` unstripped — partially defeating the [0.9.31](#0931---2026-06-08) hardening (GHSA-mcwg-4j78-qwv3) for such head.html files. The fallback now only triggers when there is no `<head>` at all; an emptied head correctly returns `''`. Found while testing the trusted-script-roots feature above, whose script-only global head.html hits the same empty-head path whenever a tag is removed.
- **Code text is selectable again in blocks using `{highlight=...}`** — the band wrapper is an absolutely positioned overlay whose box covers the full width of every line preceding a band, and its only content is the invisible newlines that push the band down. Mousedown landed on the wrapper instead of the code, so dragging selected its newlines and no code text — in the lines above a highlight nothing could be selected at all ([vscode-mpe#2409](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2409) reported by @chz-cn). `pointer-events: none` now lives on the wrapper (inherited by the band, which previously declared it redundantly), so the whole overlay stays out of hit-testing in every theme and export path.
- **`{highlight=...}` bands no longer paint over the code text** — the absolutely positioned highlight bands rendered above the code, so with the github-dark code theme (opaque band) the highlighted lines were completely hidden, and with the vscode code theme (translucent band) the token colors were washed out by the overlay ([vscode-mpe#2403](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2403), [vscode-mpe#2404](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2404), follow-ups to #2378, reported by @chz-cn). The shared `style-template.css` now raises the `code` element — and the line-number gutter — above the bands, turning them into an underlay in every theme and export path; github-dark's dead `pre[class*='language-'] > code[class*='language-']` guard (its `code` never carries a `language-` class, so the selector never matched crossnote markup) is removed.

**crossnote 0.9.37**:

- **The standalone wiki is now a read-only `crossnote serve`** — `crossnote build-wiki` no longer packs the notes into a custom shell with its own file-list sidebar: the single file now embeds the _serve app itself_ (titlebar, tabs, split panes, `Ctrl/Cmd+P` fuzzy picker, zen mode) and every note as a regular preview page — the exact page the serve server renders at `/preview?file=…` — shown in sandboxed (`allow-scripts`) iframes. The shell replays each note's `updateHtml` payload when its frame finishes loading, the same message the serve server broadcasts, so previews initialize identically (live-bound links, TOC sidebar, diagrams, math). Shared assets (preview.js, mermaid, KaTeX/MathJax, themes, `@import`ed workspace js/css) are stored once and referenced by `crossnote-wiki-asset:<id>` tokens that the shell inlines when a note is opened; stylesheet `url(…)` references (KaTeX and Font Awesome fonts) are rewritten to data URIs at build time so inlined styles keep working without a base URL; local images travel as data URIs in both the first-paint `data-html` and the update payload. Note-to-note links resolve against the embedded payload (opening a tab), non-note targets get an explanatory toast, and external links open new browser tabs. Everything writable is hidden or inert via the new `WebviewConfig.isWiki` flag (`wiki-readonly` body class): the Edit Markdown submenu, the in-preview editor, code-chunk run buttons, task-list checkbox toggles and every export — the file is read-only by construction. The old `src/wiki-app` client is gone. `MarkdownEngine.generateHTMLTemplateForPreview` accepts an optional `parsedOutput` so callers that need the parse result anyway (the wiki builder, which also ships it as the update payload) don't render every note twice.
- **`Export ▸ Wiki` replaces the top-level "Export standalone HTML (wiki)" context-menu item** — the wiki export moved under the existing Export submenu and is now called simply **Wiki** (like **Pandoc** next to it). The Export submenu is also shown in the standalone serve app — where it contains just the Wiki item, since the other exports need a VS Code host — and is hidden entirely in the read-only wiki.
- **Inter-note links work again in `crossnote serve`** — the serve server rewrites local link hrefs to its `/files/…` mount, but the browser app resolved clicked hrefs as if they were bare root-relative paths, producing `<root>/files/notes/other.md` — a path that doesn't exist — so clicking a wikilink or a markdown link to another note opened a "Failed to render" tab. The app now undoes the mount prefix (honoring the `?root=` hint the mapper adds for multi-root setups) before resolving, so clicked links open the actual target note.
- **NUL bytes in a document don't truncate the preview** — regression tests for [vscode-mpe#2394](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2394), where a document containing a `\0` byte reportedly rendered only up to that byte. The pipeline was audited end-to-end (file read → front matter → parser → render enhancers → sanitizer → the `data-html` attribute the preview template embeds in `<body>` → the VS Code webview transport) and is NUL-safe: markdown-it's normalize rule — and markdown_yo likewise — replaces `\0` with U+FFFD before tokenization, so no raw NUL reaches the output and everything after the byte keeps rendering. The new tests lock that in for both parsers, for NULs in paragraphs, code blocks, inline code, headings, inline raw HTML and at the document start, and assert the preview template never contains a raw NUL, so a future parser or transformer change cannot silently reintroduce truncation.

**crossnote 0.9.38**:

- **Graph view follows the shell theme and the focused note** — the graph pane was stuck in light mode outside VS Code (it only sniffed VS Code's vscode-dark body class) and never highlighted the focused note. The shell now pushes its light/dark mode to every frame (`__serverAppShellTheme`, alongside the zen-mode signal), which the graph view applies immediately — including live re-toning when the title-bar toggle flips; outside VS Code it initializes from the OS color scheme until the shell's mode arrives. The active node now follows the focused preview like VS Code's sendActiveFile: whenever the active tab changes, the shell tells each graph pane the focused note's graph-relative path (the last focused note stays highlighted while the graph tab itself is focused). Node ids are also posix-normalized on receipt, so notes in subdirectories match on Windows (ids may carry backslashes there).
- **Light/dark shell theme matching the preview theme** — the serve app and the standalone wiki chrome (title bar, tabs, panes, welcome card, file picker) was dark-only; it now follows the tone of the first workspace's preview theme (light themes like `github-light.css` → light chrome, dark themes → dark chrome; previews themselves keep their own per-workspace themes, and multi-root setups follow the first root's config — the one that anchors the shell). Themes without an opinion (`none.css`, unknown names) follow the OS color scheme. A sun/moon toggle on the title bar flips the chrome and persists the choice in `localStorage`, overriding the theme-derived mode until cleared. In serve, switching the preview theme from the context menu re-tones the chrome live; in the wiki, the chrome follows the stored theme selection.
- **Graph view opens as a pane, and works in the standalone wiki** — the preview footer's graph view button no longer opens a separate browser tab: the graph view now opens beside the active pane (like VS Code's `ViewColumn.Beside`), as a "Graph" tab in the tab strip; clicking it again refreshes its anchor note in place, and exactly one graph tab exists at a time. In serve, the page runs the unmodified graph-view webview bundle behind an injected shim fed by the new `/api/graph` endpoint (first call walks the vault, later ones hit the note cache), and the backlinks toggle computes real backlinks server-side from the note index, delivering them into the preview over SSE — no more eternal loading spinner. The wiki supports both too: the graph data and the graph-view bundle are embedded in the file, the pane's sandboxed frame reads them through a shim, node clicks resolve back into the wiki by note key, and the shell answers `showBacklinks` directly from the embedded payload.
- **Backlinks work in the standalone wiki** — every note's backlinks are computed at export time and embedded in the payload (paths scrubbed to note keys; the reference snippets' link hrefs rewritten to `file:///<key>` so they navigate inside the wiki), and the shell answers the preview's `showBacklinks` request directly — same message the extension and the serve server send. The footer's "Toggle backlinks" and "Open graph view" buttons are no longer hidden in the wiki.
- **Theme switching works in the standalone wiki** — the preview's right-click menu (Preview Theme / Code Block Theme / Reveal.js Theme) now switches themes in a wiki file, persisting the choice in `localStorage` (keyed per wiki) and re-rendering the open tabs with it — same reload semantics as the serve server's theme change. Every available stylesheet (~300 KB) ships in the file once: the three theme slots use stable `crossnote-wiki-theme:<slot>` tokens that the shell resolves against the stored selection when assembling a note, `auto.css` code-block themes follow the (possibly just switched) preview theme via the embedded resolution map, and the page's config meta is rewritten so the menu marks the active theme. Unknown stored names (an older build of the file, or a different wiki sharing the origin's storage) fall back to the build-time themes per slot.
- **Empty panes can be closed** — after splitting, a pane showing only its welcome card had no way to be dismissed. Empty panes now have a close button in their tab strip (`removePane` removes the pane and collapses single-child splits; the last pane stays). The welcome card of a wiki also describes the snapshot ("a read-only snapshot of N notes from <folder name>") instead of a markdown preview server, and shows no absolute paths.
- **Wiki notes are keyed by root-relative paths** — the standalone wiki file no longer carries the exporting machine's absolute paths anywhere (payload keys, `sourceUri` in the embedded pages' config, recents, tab titles); multi-root keys are prefixed with the root's folder name. The "Open file" buttons also use a search icon instead of the download-style arrow.
- **`Esc` exits zen mode from inside previews** — the welcome card advertised "Esc — exit zen mode", but with focus inside a preview (the common case) Esc toggled the sidebar TOC and never reached the app, so zen mode could only be left by clicking its button. The injected frame shim now learns from the shell whether zen mode is active (`__serverAppZenMode`) and forwards Esc to it in that case — the TOC toggle keeps Esc when zen is off, the promise on the welcome card becomes true, and both the serve server and wiki files get the behavior.
- **The crossnote app uses the real crossnote logo** — the titlebar and welcome card showed a placeholder "c" glyph; both now show the crossnote logo (vendored from [crossnote-app](https://github.com/0xGG/crossnote-app)'s `public/logo.svg`, inlined as a data URI so it travels inside standalone wiki files too).
- **`About ▸ Crossnote` context-menu item** — the preview's About submenu gains a "Crossnote" entry (the logo on its left) opening https://github.com/shd101wyy/crossnote — in the VS Code extension (via the new `openCrossnote` message and host command), the serve server and standalone wiki alike.
- **Previews opened from links showed only "Something is wrong" (serve)** — tabs are keyed by whatever string opened them, and the three producers disagree: the file picker and the watcher hand out native paths (`c:\…\x.md`), link resolution produces posix-style ones (`c:/…/x.md`), and the server echoes `path.resolve`d native paths. The app routed SSE updates (`updateHtml`, `iframeMessage`) and file deletions by exact string match, so an update for `c:\…\ASYNC_AWAIT.md` never reached the tab keyed `c:/…/ASYNC_AWAIT.md` — the preview hung on its loading screen while the same file opened fine from the picker. Routing now compares spellings tolerantly (`sameServeFile`: separator-insensitive always, case-insensitive for windows drive paths, posix stays case-sensitive), and opening a file that is already open under another spelling activates the existing tab instead of duplicating it.
- **Serve previews and wiki exports from the extension showed dead `file:///` image links on Windows** — VS Code hands hosts workspace paths with a lowercase drive letter (`c:\…` from `fsPath`) while the engine normalizes paths to `C:\…` (through vscode-uri), and the serve URL mapper's root-containment check compared case-sensitively — so every workspace file fell through to the `file:///` fallback: preview images 404'd in the browser and wiki exports embedded `file:///` srcs instead of data URIs (the request gate also 400'd URLs whose drive-letter case differed from the spawn). `isPathWithinRoot` now compares case-insensitively on Windows (posix stays case-sensitive; the name-prefix sibling still fails), covering the serve mapper, the `/files` mount resolver, the request gate and the wiki builder's asset/image mapping alike.
- **Preview images display again in `crossnote serve` (and load reliably in the wiki)** — the preview app appends a `<base href={sourceUri}>` on load so interactive vega can read local data files, but in the serve server that base pointed at a local filesystem path, hijacking every root-relative URL: preview images resolved to `file:///C:/files/…` and rendered blank although the server served them fine. The base is now only injected in the VS Code webview (the one context where it is meaningful). Wiki image embedding also resolves percent-encoded srcs (`./my%20image.png`) against the decoded filename, and remote `http(s)` images are fetched once per build and embedded as data URIs (10s timeout, 8 MB cap, best-effort — a URL that fails keeps its remote reference), making the wiki a truly self-contained file in the TiddlyWiki sense.

### Improvements

- **The new wiki/server notifications are localized** — the sixteen user-facing strings added with the Build standalone Wiki and Start/Stop Crossnote Server features (the "Building the standalone wiki…" progress, "Standalone wiki saved (N notes)", the save-dialog title, the server running/stopped/failed messages and their **Open** / **Open in browser** buttons) were English-only; they are now routed through `vscode.l10n.t` with entries in the source bundle and translations for every supported locale, with the message buttons compared against their localized labels so the actions work in every language.
- **CI now guards the shipped bundle against Node-20-only dependencies** — extensions 0.8.32–0.8.34 bundled cheerio 1.2.0 and failed to activate with `ReferenceError: File is not defined` on VS Code versions whose extension host runs Node 18 ([#2394](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2394)). crossnote 0.9.35 pinned cheerio back to 1.0.0; a new unit test now loads `out/native/extension.js` in a `File`-less child process (and CI builds before running the tests) so a future dependency bump that reintroduces Node-20-only module-scope code fails CI instead of shipping.
- **Development and CI are pinned to Node.js 18** — the runtime of the VS Code extension host the extension supports (`engines.vscode` ≥ 1.82), mirroring crossnote's equivalent change. The nix dev shell brings `nodejs_18` from a pinned nixpkgs-24.11 import, both GitHub workflows install the version declared in `.tool-versions` (18.17.1), and Node-18-incompatible dev tooling is held back: eslint at the 9.x line and lint-staged at 15.x. The vsce packaging/publishing steps run on Node 20 instead, since every released vsce line fails to load on Node 18 (its bundled undici references the `File` global).

### Documentation

- The README gains a **Getting Started** section explaining that the preview opens manually — right-click → _Markdown Preview Enhanced: Open Preview to the Side_, <kbd>ctrl-k v</kbd>, or the Command Palette — and that opening an entire drive as the workspace disables note indexing with a warning, the two points raised in [#2396](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2396).

## [0.8.35] - 2026-09-08

### Features

- **Extension messages are now localizable (`vscode.l10n`)** — the ~43 user-facing strings shown via `vscode.window.show*Message` (export notifications, copy/warning prompts, activation failure, tag and wikilink errors, …) are routed through the standard `l10n` API with a new `l10n/bundle.l10n.json` source bundle and translated bundles for **every supported locale** (`az` — continuing [#2395](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2395) by @jamalkamaladdin — plus `zh-cn`, `zh-tw`, `ja`, `ko`, `es`, `fr`, `nl`, `pt-br`, `tr`); a new test enforces that every bundle ships the exact key set and `{placeholder}` set of the source bundle and that each `package.nls` locale has an `l10n` counterpart, so drift fails CI instead of silently falling back to English. `package.nls.az.json` also now keeps the backtick example identifiers (`#tag-name`, `#parent/child`, `[[Note]]`) in English, matching every other locale (review nits on #2395). The filesystem-root warning ([#2396](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2396)) gains a localized **Open Folder…** action button (desktop only) so drive-root workspaces can be replaced with a real folder in one click. This adopts the `l10n` API (VS Code ≥ 1.73), so `engines.vscode` moves to `^1.82.0` — the floor already required by the bundled crossnote runtime (cheerio 1.0.0 needs the Node 18.15+ extension host of VS Code ≥ 1.82; on 1.70–1.81 the extension cannot activate at all).

### Bug fixes

- **Re-running the preview command now focuses the existing preview panel** — when a preview for the file was already open, `markdown-preview-enhanced.openPreview` and its keybinding only refreshed the content without revealing the panel; the reused panel (and the first matching one in multiple-preview mode) is now revealed and focused exactly like a freshly opened one, while side and locked previews keep the editor focused ([#2397](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2397) by @Li-Mingshuang).

The following entries are taken verbatim from [crossnote 0.9.35](https://github.com/shd101wyy/crossnote/releases/tag/0.9.35), which this release picks up; the first one is the fix for the extension failing to activate with `File is not defined` on VS Code versions with a Node 18 extension host (e.g. [#2394](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2394)).

- **Keep Crossnote loadable on its supported Node.js 18 runtime** — pin Cheerio to 1.0.0 instead of allowing its prerelease range to resolve to Node.js 20-only releases that fail with `ReferenceError: File is not defined`. The declared minimum is now Node.js 18.17, matching Cheerio's runtime requirement ([#493](https://github.com/shd101wyy/crossnote/issues/493) reported by @qiyu-lu).
- **The hover "…" action button no longer flashes at the preview's top-right corner while moving the pointer between blocks** — the button is anchored to the hovered block through a class that the un-hover listener stripped a frame before the button unmounted, so for that frame it re-anchored to the preview container. The highlight and the button now stay on the last hovered block until another block is hovered or the pointer leaves the preview, so scanning the document no longer makes the button strobe on and off.
- **"Open In-preview Editor" stays in the context menu in Zen mode** — the item was hidden there, so users in Zen mode had no discoverable path to the feature. Clicking it in Zen mode now shows a notice explaining that the editor is unavailable until Zen mode is disabled (translated in all supported preview languages). Presentation mode still hides the item, as before.

### Improvements

The following entries are also taken verbatim from [crossnote 0.9.35](https://github.com/shd101wyy/crossnote/releases/tag/0.9.35).

- **Pin development and CI to Node.js 18** — the VS Code extension host runs Node 18, which lacks globals such as `File` that Node-20-only dependency releases require, so a green test run on Node 20+ proves nothing for real users. All GitHub workflows now install Node 18.17.1 from `.tool-versions` (previously Node 20), and the Nix dev shell brings `nodejs_18` via a pinned nixpkgs-24.11 import, since the rolling nixpkgs channel no longer packages EOL Node 18. The pre-commit toolchain moves with it: lint-staged is held to 15.x, the last line that loads on Node 18 (16.x requires Node ≥ 20.17), and sharp moves to the 0.34.x line — 0.35's prebuilt platform binaries declare Node ≥ 20.9 and get skipped entirely by installs on Node 18, which made graph rasterization fail with `Could not load the "sharp" module` ([#493](https://github.com/shd101wyy/crossnote/issues/493) reported by @qiyu-lu).
- **Azerbaijani (az) localization for the preview UI** — the context menu, footer, top bar, backlinks panel, image helper, in-preview editor strings and notices now ship in Azerbaijani (`vscode.env.language: az`), joining the existing ten languages.

## [0.8.34] - 2026-09-06

### Features

- **New commands "Copy Current Source Path" and "Copy Current Source Relative Path"** — Copy the Markdown file that the focused preview is actually rendering, as a full filesystem path/URI or as a workspace-relative path. Following a link inside the preview leaves the preview and the editor resource it was opened from out of sync (the drift behind the stale breadcrumb in [#2235](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2235)), so VS Code's built-in **Copy Path** / **Copy Relative Path** can copy a different file than the one on screen — most visibly with `"markdown-preview-enhanced.previewMode": "Previews Only"`, where the preview is the tab and no text editor is open. The commands read the source of the focused preview panel only and never guess: with no preview focused, with two previews active, or before a preview has rendered, they warn instead of copying, as does asking for a relative path outside the workspace. `file:` sources are copied as filesystem paths (Windows drive letters and UNC spellings preserved), while remote and virtual sources keep their scheme and authority.

### Performance

All of the following ship with [crossnote 0.9.34](https://github.com/shd101wyy/crossnote/releases/tag/0.9.34).

- **Cheaper preview updates while editing** — every preview refresh used to copy the full rendered HTML (multi-MB on large documents) into a React state variable, re-rendering the entire preview component tree on each debounced keystroke; nothing ever read that value, so the copy is gone and updates skip the redundant re-render.
- **Prism syntax highlighting and KaTeX formulas are cached across preview updates** — every refresh used to re-highlight every code block and re-render every formula from scratch, so editing a code- or math-heavy note re-processed all of its unchanged blocks on each keystroke. Both renderers now keep a bounded, content-keyed cache (Prism: 200 blocks up to 64 KB; KaTeX: 1000 formulas up to 16 KB, keyed on the KaTeX configuration so config changes still take effect) with byte-identical output. On a 195 KB document with 240 code blocks and 360 formulas, a typical edit-keystroke render drops from ~540 ms to ~460 ms.
- **The in-preview editor and the sidebar TOC do less repeated work per render** — the editor's jump-to-line effect no longer accumulates a new decoration collection on every preview update (it reuses one), its minimap is disabled and it no longer scrolls past the last line; the sidebar TOC reuses a single markdown-it instance per notebook instead of building a fresh 18-plugin instance for every render.

### Bug fixes

- **"Open In-preview Editor" works offline** — right-clicking the preview and choosing _Edit Markdown → Open In-preview Editor_ mounted the editor shell but loaded the monaco editor itself at runtime from `cdn.jsdelivr.net`, so offline or firewalled setups sat on "Loading editor..." forever and the menu item looked like it did nothing ([#2164](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2164) reported by @CVStratACGrant). The editor is now bundled locally (monaco-editor upgraded 0.43.0 → 0.55.1) and opens instantly with zero network requests ([crossnote 0.9.34](https://github.com/shd101wyy/crossnote/releases/tag/0.9.34)).
- **"Open In-preview Editor" no longer silently does nothing** — the menu item attached the editor to the first `.final-line` element on the page and gave up when none was visibly usable: while a render was in flight, the _hidden_ preview copy also held a `.final-line` element, so a click there portaled the editor into an invisible element that the next render deleted, and in zen mode (or a file with no source map) no anchor existed at all. The lookup is now scoped to the real preview container, and when no anchor exists a fresh one is appended at the end of the preview so the editor always opens; the menu item is hidden in zen mode, where the in-preview editor cannot be shown ([crossnote 0.9.34](https://github.com/shd101wyy/crossnote/releases/tag/0.9.34)).
- **Fix the preview's file watcher deleting a freshly recreated Markdown file (data loss)** — when Git removed and then recreated a Markdown file during a branch checkout, the watcher's delayed deletion notification could delete the freshly recreated replacement, surfacing as unstaged deletions in `git status`. The underlying `deleteNote(path, alreadyDeleted)` call had its flag wired backwards: `true` — which the watcher passes for every deletion event — guaranteed an `unlink()` ran instead of skipping it. The watcher no longer deletes a file that exists at the path; internal bookkeeping still runs when a note really is gone ([crossnote#481](https://github.com/shd101wyy/crossnote/issues/481) reported by @Josh-Cena; fixed in [crossnote 0.9.34](https://github.com/shd101wyy/crossnote/releases/tag/0.9.34)).

## [0.8.33] - 2026-09-02

### Features

- **New setting `markdown-preview-enhanced.exportColorScheme`** (default `"theme"`) — 0.8.32 made HTML/browser exports follow the reader's system color scheme, so a document explicitly themed light rendered dark on a dark-OS machine (and one themed dark rendered light on a light-OS machine). Exports render in the configured `previewTheme`/`codeBlockTheme` again by default; set `"auto"` to follow the reader's system color scheme (light/dark theme pairs embedded under `prefers-color-scheme`), overridable per file with front matter `html: { export_color_scheme: auto }`. Paper exports (Chrome PDF, Prince) are not affected. Ships with [crossnote 0.9.33](https://github.com/shd101wyy/crossnote/releases/tag/0.9.33) ([#2382](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2382) reported by @dada-xiv).
- **Offline HTML export produces a portable single file** — "Export HTML (offline)" used to emit `file://` `<link>`/`<script src>` tags pointing at the local `crossnote/dependencies/` directory (KaTeX CSS, Mermaid, WaveDrom, Vega, Reveal, Font Awesome), which break as soon as the file is copied to another machine. Those assets are now inlined into the document, with CSS font references rewritten to `data:` URIs (woff2 preferred). Open in Browser / Chrome PDF / Prince keep using local files so temporary documents are not bloated with a ~3.5MB mermaid bundle, and CDN export is unchanged ([crossnote 0.9.33](https://github.com/shd101wyy/crossnote/releases/tag/0.9.33)).
- **New `markdown-preview-enhanced.frontMatterRenderingOption` value: `"vertical table"`** — renders front matter as a table with one key and value per row instead of one column per key, so the table stays inside the preview pane when there are many keys or long values (the layout VS Code's built-in preview uses). The setting also gained localized descriptions for all four values ([#2371](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2371) reported by @JaeyeongYang; renders via [crossnote 0.9.33](https://github.com/shd101wyy/crossnote/releases/tag/0.9.33)).

### Security

- **Stop the note index from scanning outside the workspace** — when the resolved notebook root was the filesystem root itself (VS Code opened on `/` or a Windows drive root, a standalone Markdown file directly under it, or an untitled document whose fallback root `/.` resolves to `/`), building the wikilink/backlink/tag/graph index recursively stat'ed and read files across the whole machine; a symbolic link inside the workspace could similarly let the walk escape it. crossnote now refuses to index a filesystem-root notebook and never follows symbolic links during the walk (link entries are not indexed), and permission errors (`EACCES`/`EPERM`) encountered while walking are no longer logged as errors per directory. The extension shows a one-time warning when the notebook root is a filesystem root, since wikilinks/backlinks/graph will find nothing until a real folder is opened ([#2376](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2376) reported by @prawnsalad; ships with [crossnote 0.9.33](https://github.com/shd101wyy/crossnote/releases/tag/0.9.33)).
- **Unsaved (`untitled:`) Markdown buffers now index against the current workspace** — the notebook root for a non-file document used to resolve to the `/.` spelling of the filesystem root, the exact path that let clicking backlinks on an unsaved buffer trigger the whole-machine scan in [#2376](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2376) (confirmed by the reporter). It is now the first workspace folder, so backlinks, wikilink completions and the graph view work on scratch buffers too; with no folder open, indexing is refused as before.
- **Validate the imgur upload endpoint override** — the `IMGUR_API_URL` environment override was sent uploads (and the client id) without validation; it is now required to be an http(s) URL at a public host — localhost, `*.local`/`*.internal`, private, link-local (including cloud metadata addresses), and reserved ranges are rejected with a clear error ([crossnote 0.9.33](https://github.com/shd101wyy/crossnote/releases/tag/0.9.33)).

### Bug fixes

- **Fix preview crash (`TypeError: Cannot read properties of null (reading 'length')`) on callouts with a blank line under the marker** — an Obsidian-style callout whose `[!NOTE]` marker line stands alone or is followed by a blank quoted line crashed the entire preview; 0.8.32 introduced it via a crossnote callout change ([#2375](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2375) reported by @GodExious; fixed in [crossnote 0.9.33](https://github.com/shd101wyy/crossnote/releases/tag/0.9.33)).
- **Fix footnotes rendered inside a callout title** — an empty copy of the document's footnotes section appeared inside the callout title in addition to the real one at the bottom; footnotes now appear exactly once ([#2377](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2377) reported by @chz-cn; fixed in [crossnote 0.9.33](https://github.com/shd101wyy/crossnote/releases/tag/0.9.33)).
- **Fix `{highlight=...}` bands rendering below the code block in most code themes, and covering code text with the `vscode` theme** — only a couple of code themes carried the structural CSS for the highlight band, so it rendered in flow below the code; the structure now lives in the shared stylesheet, themes override just the band color, and with the `vscode` theme the band is blended to 35% opacity instead of painting VS Code's opaque selection color over the code ([#2379](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2379) and [#2378](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2378) reported by @chz-cn; fixed in [crossnote 0.9.33](https://github.com/shd101wyy/crossnote/releases/tag/0.9.33)).

## [0.8.32] - 2026-08-31

Updated [crossnote](https://github.com/shd101wyy/crossnote) to [0.9.32](https://github.com/shd101wyy/crossnote/releases/tag/0.9.32).

### Features

- **New setting `markdown-preview-enhanced.enablePreviewContextMenu`** (default `true`) — Disable it to turn off the custom right-click menu in the preview and fall back to the browser's native context menu with its usual Copy/Paste entries. The custom menu also gains a **Copy** item at the top when text is selected (the selection is captured as it changes, so clicking the item copies what was selected when the menu opened) and closes on **Escape** like native menus. Fixes [#2356](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2356) and [#2363](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2363). Reported by @andy-clapham and @miblooming.
- **AI translation preview** — Translate the current Markdown preview into another language and switch back to the original content ([#2353](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2353) by @loorr). Translations are cached per Markdown block, so contiguous changed blocks can be retranslated after edits without retranslating the entire document. New commands set the AI translation API key (stored in VS Code SecretStorage), translate the current preview, and show the original content; the preview context menu also gains a **Translate** / **Show Original** toggle that switches between the two states. New settings: `aiTranslationProvider` (provider id such as `openai`, `anthropic`, `minimax-cn`, `deepseek`), `aiTranslationModel`, and `aiTranslationAutoUpdate` (re-translate changed blocks 3 s after typing stops; off by default to avoid unattended API usage).
- **Localize the preview webview UI** — The preview's UI widgets (context menu, footer, topbar, backlinks, in-preview markdown editor, image helper, floating actions) now follow the VS Code display language (`vscode.env.language`), covering the same ten locales as this extension's settings: English, 简体中文, 繁體中文, 日本語, 한국어, Español, Français, Nederlands, Português (Brasil) and Türkçe. The translations live in crossnote; unknown locales and unknown keys fall back to English (then to the key), so a missing translation can never break the UI, and universal terms (HTML, ePub, Pandoc, theme file names, `VS Code`) stay untranslated.
- **Explicit opt-in for custom preview scripts (`markdown-preview-enhanced.enablePreviewScripts`)** — Restores an escape hatch for the script injection that [0.8.30](#0830---2026-06-08) removed ([crossnote#446](https://github.com/shd101wyy/crossnote/issues/446)). When enabled (default `false`), `<script src>` tags in `.crossnote/head.html` and `@import "*.js"` file imports load again — but only workspace-local files: resolved paths (symlinks included) cannot escape the workspace, and inline scripts and URL-scheme sources (`https://`, `file://`, `data:`, …) stay blocked. The setting is **application-scope** (user settings only — a repository's `.vscode/settings.json` cannot enable it), matching crossnote's rule that untrusted `.crossnote/config.js` content can never turn the channel on, and it is ignored in untrusted workspaces. HTML/eBook exports continue to strip all scripts unconditionally.
- **Browser/HTML exports follow the reader's system color scheme** — Exports used to hardcode the light `github` page/code theme for every export path whenever `printBackground` was off. That forced-light behavior is now scoped to paper output (Chrome PDF / Prince), while screen output (Open in Browser, HTML export) embeds the configured theme together with its dark counterpart under `@media (prefers-color-scheme: dark)` — plus `<meta name="color-scheme" content="light dark">` so the page background and GitHub-style `<picture>` images resolve correctly on dark-OS readers. Ported from @TaurusWood's extension-side PR [#2327](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2327) ([#2271](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2271)).

### Security

- **Add a Content-Security-Policy to the preview webview** — The preview webview shipped without any CSP, so nothing constrained what injected content could load or connect to. The new policy restricts scripts and styles to webview resources and https CDNs, blocks `object-src`/`form-action` entirely, and leaves images/media/frames permissive since those come from arbitrary user markdown (iframes are already forced into `sandbox=""` by the sanitizer). Inline script/style remain allowed because crossnote emits its configuration as inline blocks; the executable-script surface is gated by crossnote's script stripping plus the new opt-in flag.
- **Harden `@import "*.js"` script emission in the preview webview** — crossnote's `generateJSAndCssFilesForPreview()` used to emit `<script src>` tags for any collected path, including remote `https?://` URLs written in note content (reachable when script execution was enabled). Script emission now additionally requires the host opt-in, rejects URL-scheme and protocol-relative sources, and confines resolved paths to the workspace (via `realpath`, so symlinks cannot escape). Stylesheet imports are unaffected.

### Updates

- Update `mermaid` to `11.17.2`, including the vendored offline preview bundle (now downloaded from the official jsDelivr dist via `scripts/update-mermaid-bundle.mjs`) and the CDN fallback.

### Bug fixes

- **Preserve Preview Only scroll position when switching tabs** — Custom-editor previews now retain their webview context while hidden, preventing a reload and scroll-position jump when returning to a rendered Markdown tab. Fixes [#2147](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2147).
- **Fix "Open in Browser" doing nothing on WSL distros without xdg-utils** — crossnote's `openFile()` unconditionally ran `xdg-open` on Linux, but WSL has no Linux browser by default and plain Ubuntu images don't even ship xdg-utils, so the spawn failed with ENOENT and nothing opened. On WSL it now tries `wslview` (wslu) first, then `xdg-open` (WSLg setups with a real Linux browser), and finally falls back to `wslpath -w` + `explorer.exe` — opening the Windows default browser. This also fixes clicked links in the preview opening nothing on the same setups. All spawns remain shell-free, preserving the injection hardening.
- **Fix blockquote/list markers leaking into `$$…$$` display math** — The block-level math rule scanned the raw document source for the closing `$$`, so a display-math block inside a blockquote absorbed the `>` quote markers of its continuation lines and rendered them as greater-than signs inside the formula. The rule now reconstructs the block's logical text line by line via markdown-it's marker-stripped block boundaries, which also stops list-item indentation from leaking into math. Fixes [#2361](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2361). Reported by @calculus1437.
- **Fix `#` in project path breaking image loading in preview** — crossnote built `file://` URLs by string concatenation without percent-encoding, so a `#` in a directory name (e.g. `2026-06-10#1-AI-platform-arch/`) was parsed as a fragment separator by the browser and every image (and `@import`ed script/stylesheet) under it 404'd. URLs are now built via `pathToFileURL()` (also normalizing Windows backslashes). Fixes [crossnote#453](https://github.com/shd101wyy/crossnote/issues/453). Reported by @Hubbitus.
- **Fix `toc: ordered: true` front matter option having no effect** — crossnote's `generateSidebarToCHTML()` accepted the `ordered` option but never read it, so both the `[TOC]` block and the sidebar TOC always rendered as the default collapsible `<details>` tree. When `toc.ordered: true` is set in the front matter, the TOC now renders as a nested ordered list (`<ol>`/`<li>`) with browser-provided numbering, in both the document body `[TOC]` and the sidebar TOC. Fixes [crossnote#451](https://github.com/shd101wyy/crossnote/issues/451). Reported by @KarlYao-SystemDesign.
- **Fix embedded `d2` diagrams failing to render when they reference relative images** — ` ```d2 ` fences using local assets (e.g. `icon: ./icons/x.svg`) rendered blank because `renderD2` wrote its temp input to `os.tmpdir()`, and d2 resolves relative image paths against the input file's own directory. The temp input is now written beside the source document (falling back to the temp dir when it is missing or not writable), and `fileDirectoryPath` is included in the render checksum to avoid cross-folder cache collisions.
- **Fix `d2` image/render errors and a missing `d2` binary both rendering blank** — d2's own "failed to bundle local images … no such file or directory" error was misclassified as a missing binary, so a missing icon silently hid the whole diagram; the heuristic is now limited to a genuine `ENOENT`/"not recognized as an internal or external command". Separately, when the `d2` binary is not installed the ` ```d2 ` fence now falls back to a plain-text code block instead of being removed entirely.
- **Fix slow rendering of documents with long lines** — crossnote's `^block-id` transform's cost grew quadratically with line length, so large documents written one sentence per line could take seconds per preview refresh. It now runs in linear time, including on lines ending in long whitespace runs. ([crossnote#455](https://github.com/shd101wyy/crossnote/pull/455) by @zeyutang)

## [0.8.30] - 2026-06-08

Updated [crossnote](https://github.com/shd101wyy/crossnote) to [0.9.31](https://github.com/shd101wyy/crossnote/releases/tag/0.9.31).

### Security

- **Fix blind command dispatch via unvalidated webview message handler** — The webview message handler at `preview-provider.ts` blindly dispatched any `_crossnote.{command}` with attacker-supplied arguments, allowing a compromised webview to invoke dangerous commands (e.g. `updateMarkdown`, `chromeExport`, `pandocExport`) with arbitrary parameters. Now enforces a strict allowlist of 37 commands that the webview legitimately sends, validates that `args` is always an array, and — for `updateMarkdown` — verifies that the target URI matches the preview's own source URI. Additionally, `updateMarkdown` in `extension-common.ts` now validates that the target path has a markdown file extension, preventing writes to `.bashrc`, `authorized_keys`, or other non-markdown files. Thanks to @ritikchaddha for the responsible disclosure.
- **Strip `<script>` tags from `.crossnote/head.html` content injected into webview templates** — `.crossnote/head.html` was read raw and injected into the webview's `<head>` without sanitization, executing before the React app and any DOMPurify or CSP defenses. A malicious repository could include scripts in `head.html` that traverse React internals to reach `acquireVsCodeApi()` and send arbitrary messages to the extension host. `resolvePathsInHeader()` now removes all `<script>` tags from the header content before injection. `<style>`, `<meta>`, and `<link>` tags continue to work as before. Fixes [GHSA-mcwg-4j78-qwv3](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/security/advisories/GHSA-mcwg-4j78-qwv3). Thanks to @ritikchaddha for reporting the issue.

### Bug fixes

- **Fix `^block-id` being incorrectly injected inside `$$...$$` display math blocks** — When a display math block contained a line ending with ` ^<single-char>` (e.g. `a ^n` for superscript), the transformer's `^block-id` regex would match it and inject `<span id="n" class="block-id"></span>`, corrupting the LaTeX before it reached either the KaTeX or MathJax renderer. The transformer now tracks display math block boundaries (using the configured `mathBlockDelimiters`) and passes content inside them through verbatim. Fixes [#2321](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2321). Reported by @MZMTab.
- **Fix invisible scrollbar thumb in dark mode** — The preview scrollbar thumb used a fixed `rgba(150, 150, 150, 0.66)` color that blended into dark backgrounds, making it invisible unless hovered. Now uses VS Code's `--vscode-scrollbarSlider-background` and `--vscode-scrollbarSlider-hoverBackground` CSS variables which adapt to the active color theme, with the original gray as a fallback for non-VSCode contexts. Fixes [#2322](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2322). Reported by @deviesoft.
- **Stop forcing the preview tab to the front when switching markdown files (Multiple Previews)** — In Multiple Previews mode, activating a markdown file that already had a preview open would always reveal that preview tab to the front of its group, disrupting the editor layout on every file switch — even though focus was preserved. This auto-reveal is now gated behind the existing `automaticallyShowPreviewOfMarkdownBeingEdited` setting (default `false`), matching that setting's intent: leave it off to keep your layout, or turn it on to have the relevant preview surface as you edit. Fixes [#2286](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2286). Reported by @RandellTsen.

## [0.8.29] - 2026-06-06

Updated [crossnote](https://github.com/shd101wyy/crossnote) to [0.9.30](https://github.com/shd101wyy/crossnote/releases/tag/0.9.30).

### Security

- **Fix a remote code execution vulnerability in `.crossnote/config.js` and `.crossnote/parser.js` evaluation**. These workspace files are now evaluated inside a [QuickJS](https://github.com/justjake/quickjs-emscripten) WebAssembly sandbox so untrusted code from a repository can no longer reach the host environment. Thanks to @ritikchaddha for reporting the issue.

### Bug fixes

- **Fix heading auto-ID generation for underscore-based italic/bold** — When a heading used underscore-based emphasis at the beginning or end (e.g., `_Toy Story_` or `__Bold Title__`), the generated heading ID would retain the underscores (e.g., `_toy-story_`), which markdown-it would interpret as emphasis markers, splitting the `{#id data-source-line="N"}` attribute block across multiple tokens and leaving it visible in the rendered output. Heading IDs now strip underscore emphasis markers following CommonMark rules — boundaries include punctuation (`# x _foo bar_! end` → `x-foo-bar-end`), adjacent runs both match (`_a_ _b_` → `a-b`), and intraword underscores are kept (`foo_bar_` → `foo_bar_`) — matching the anchors GitHub generates for the same headings. Additionally, ids embedded in the internal `{#id}` attribute block are now backslash-escaped so that any id still containing `_`/`*` survives inline parsing intact and rendered heading ids always match TOC anchors. Fixes [#2319](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2319). Reported by @skycommand.
- **Fix `@import` / `![[wikilink]]` file resolution when the file path contains `#`** — When a project directory name contains `#` (e.g., `[#11111111]`), the `@import` and wikilink-based file imports would fail because the `#` in the directory name was incorrectly treated as a heading anchor fragment separator during post-resolution path splitting. The `#fragment` is now extracted from the original import syntax before path resolution, so literal `#` characters in directory paths are preserved (and `%23` can be used to write a literal `#` in import paths). Also fixed line-level `![[note^block-id]]` embeds (bare block reference without `#`), which previously failed to resolve the target block. Fixes [#2317](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2317). Reported by @LY1806620741.

## [0.8.28] - 2026-06-05

Updated [crossnote](https://github.com/shd101wyy/crossnote) to [0.9.29](https://github.com/shd101wyy/crossnote/releases/tag/0.9.29).

### Bug fixes

- **Harden external file/link opening against command injection** — Opening links and files from the preview no longer goes through a shell, and untrusted inputs (the diagram `filename` attribute, imported file paths, and the `latex_engine` code-chunk attribute) are passed as literal arguments or validated before use. This closes a security issue affecting Windows. Thanks to @byte16384 for the responsible disclosure.
- **Eliminate arbitrary code execution in WaveDrom rendering** — WaveDrom diagrams were parsed by evaluating untrusted markdown content with `eval()`, enabling arbitrary JavaScript execution. This affected every render path: the live preview (`window.eval`), and presentation mode plus HTML export (the bundled `WaveDrom.ProcessAll()`/`eva()` helpers). The live preview now parses with `JSON5.parse()`, and — because a malicious `<script type="WaveDrom">` can also be injected via raw HTML in markdown — the HTML sanitizer now validates and normalizes every WaveDrom data script to inert strict JSON, so no downstream `eval`/`ProcessAll` can execute attacker-controlled code. Fixes the security vulnerability reported in [#2315](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2315).
- **Replace `interpretJS` with `JSON5.parse` in Bitfield renderer** — Bitfield fenced code blocks were parsed using `interpretJS()` which evaluates user input via `vm.runInNewContext`, enabling arbitrary code execution on the server side. Replaced with `JSON5.parse()` since bitfield register definitions are purely data (arrays of objects).
- **Improve MathJax 4 rendering performance** — MathJax 4's combined `tex-mml-chtml` component runs accessibility _semantic enrichment_ (the speech-rule-engine) on every typeset, which dominates per-formula cost and made formula-heavy previews re-render slowly on each edit (measured ~890 ms vs ~42 ms for 127 formulas in Chrome — a ~21× difference). Semantic enrichment is now disabled by default (`options.enableEnrichment: false`), restoring MathJax-3-like performance; users who need screen-reader speech output can set `enableEnrichment: true` in their `mathjaxConfig`. Addresses [#2312](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2312).

### Improvements

- **Localized menus and settings (incl. Simplified Chinese)** — The bundled Simplified-Chinese translation shipped as `package.nls.zh.json`, but VS Code loads `package.nls.zh-cn.json`, so it never applied and menus stayed English; renamed so command/menu titles localize. In addition, all settings descriptions (and enum option descriptions) in the Settings UI — previously hardcoded English — are now localizable via VS Code's NLS mechanism and translated for every bundled display language (Simplified & Traditional Chinese, Japanese, Korean, Spanish, French, Brazilian Portuguese, Dutch, Turkish). Addresses [#2310](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2310).

## [0.8.27] - 2026-05-24

Updated [crossnote](https://github.com/shd101wyy/crossnote) to [0.9.26](https://github.com/shd101wyy/crossnote/releases/tag/0.9.26) / [0.9.27](https://github.com/shd101wyy/crossnote/releases/tag/0.9.27) / [0.9.28](https://github.com/shd101wyy/crossnote/releases/tag/0.9.28).

### New features

- **Graph View link direction filter** — Add All/Direct/Front/Back filter buttons in local Graph View mode. "Direct" shows only links connected to the current file, "Front" shows outgoing links, "Back" shows incoming links. ([crossnote#434](https://github.com/shd101wyy/crossnote/pull/434), thanks @substitute5)

### Bug fixes

- **Wikilink preview + Ctrl+Click now respect `wikiLinkResolution` config** — `shortest` and `absolute` modes now correctly affect both the preview `<a href>` and Ctrl+Click navigation. Previously the wikilink renderer never called `resolveWikilink()`, so all links resolved relative to the current file regardless of config. The Ctrl+Click handler now also ensures the note index is populated before resolution in `shortest` mode. Fixes [crossnote#424](https://github.com/shd101wyy/crossnote/issues/424). ([crossnote#434](https://github.com/shd101wyy/crossnote/pull/434) + [#2301](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2301), thanks @substitute5)
- **`#heading` and `^block-id` transclusion slicing** — Fix `^block-id` transclusion not working in `@import`/markdown-link syntaxes. Fix `#heading` lookup falling through to full-file render on slug/case mismatch. Fix wikilink embed heading-section and block extraction missing auto-generated slugs. Fix recursive imports sharing `HeadingIdGenerator` state. Fix URL-encoded paths and fragments not being decoded. ([crossnote#438](https://github.com/shd101wyy/crossnote/pull/438), thanks @marcpbailey)
- Fix markdown export generating image URLs with `?Math.random()` query strings — exported image references now contain clean paths without query strings that would break preview. Fixes [crossnote#435](https://github.com/shd101wyy/crossnote/issues/435).
- Fix MathJax block math (`$$...$$`) inside HTML table cells losing the `$$` delimiters — the placeholder is now protected from inline re-scanning. Fixes [#2302](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2302).
- Fix colon fences (`:::name`) being recognized when indented or inside list items — colon fences are now only recognized at the top level with no additional indentation. Fixes [#2275](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2275).
- Fix preview link clicks not working for workspaces opened on remote hosts (WSL via `\\wsl.localhost\` UNC paths, SSH-Remote) — the webview resource URL authority is now decoded and preserved so `fs.stat` resolves the correct target. ([#2305](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2305), thanks @xxjapp)
- Fix workspace `.crossnote/style.less` not being applied when the workspace is opened via a UNC network path (`\\server\share\project`) — `getUri()` now uses `vscode.Uri.file()` to correctly decompose UNC paths into authority + path components instead of putting the full filesystem path into the URI `path`. Fixes [#2290](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2290).
- Fix `enableWikiLinkSyntax` only disabling wikilinks in the preview panel but not in the editor — the setting now also gates editor-side features: wikilink autocomplete, hover preview, Ctrl+Click navigation, and the Copy Block Reference command. Fixes [#2303](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2303).
- Fix colon fence `{data-source-line}` attribute injection leaking into `:::` lines inside backtick and indented code blocks — the transformer now skips colon fence matching when inside a code block. ([crossnote 0.9.27](https://github.com/shd101wyy/crossnote/releases/tag/0.9.27))

### Improvements

- **Suffix-matching in `shortest` wiki link resolution** — `[[summary/report]]` now resolves to notes whose path ends with that sub-path, disambiguating same-named files in different directories. ([crossnote#434](https://github.com/shd101wyy/crossnote/pull/434), thanks @substitute5)
- **Replace deprecated `temp` package with Node built-ins** — eliminates four deprecation warnings (`inflight`, `rimraf@2`, `glob@7`, `mkdirp@0.5`) on every install. ([crossnote#437](https://github.com/shd101wyy/crossnote/pull/437), thanks @dougborg)
- **Localized command titles** — Add translations for 8 languages: 繁體中文, 日本語, 한국어, Français, Español, Português, Nederlands, Türkçe.

## [0.8.26] - 2026-05-16

Updated [crossnote](https://github.com/shd101wyy/crossnote) to [0.9.25](https://github.com/shd101wyy/crossnote/releases/tag/0.9.25).

### Breaking changes

- Rename the `markdown-preview-enhanced.mathjaxV3ScriptSrc` setting to `markdown-preview-enhanced.mathjaxScriptSrc`. The default MathJax script source now loads MathJax 4 (`https://cdn.jsdelivr.net/npm/mathjax@4/tex-mml-chtml.js`) instead of MathJax 3. Users who have customized the old setting must rename it; the MathJax v4 configuration API is backward-compatible with v3 configurations.

### New features

- **MathJax v4 support** — Upgrade the default MathJax CDN URL from `mathjax@3` to `mathjax@4`. The script loading attribute is changed from `async` to `defer` (per MathJax v4 recommendation). The `MathJax.startup.document.state(0)` call is removed from the client-side typesetting pipeline — `MathJax.typesetPromise()` already resets state internally. Fixes [#2298](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2298).
- **Block-level `$$` math parsing** — A new `math_block` block rule (inserted before markdown-it's `lheading` Setext parser) prevents multi-line `$$…$$` blocks from being split by Setext heading detection. Previously, a `$$` block containing `=` on its own line (e.g. matrix multiplication `\end{pmatrix} = \begin{pmatrix}`) would be split into an `<h1>` heading and a dangling paragraph. The new block rule consumes the full `$$…$$` block before the Setext or paragraph parsers see it. Works for both KaTeX and MathJax renderers, and respects user-configured `mathBlockDelimiters`.
- **Obsidian-style wiki link resolution** — New `markdown-preview-enhanced.wikiLinkResolution` setting (`shortest` | `relative` | `absolute`, default `relative`) controls how bare-filename wiki links like `[[Note]]` are resolved. `shortest` searches all notes globally by filename, preferring the shortest unique path (with same-directory tiebreaking). `absolute` resolves from the workspace/notebook root. `relative` preserves the existing behavior (resolve relative to the current note's directory). Links starting with `/` always resolve from the notebook root regardless of this setting. Fixes [crossnote#424](https://github.com/shd101wyy/crossnote/issues/424).

### Bug fixes

- Fix `openPreviewToTheSide` and `openLockedPreviewToTheSide` opening the preview as a tab in the same editor group instead of creating a side-by-side split when only one editor group is open. Changed `vscode.ViewColumn.Two` to `vscode.ViewColumn.Beside`, which is the symbolic column representing "beside the active editor" and always creates a split when needed. ([#2287](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2287), thanks @SuperLazyDog)
- Fix the preview refresh button not picking up external file edits (e.g. from another editor, across WSL boundary). The refresh now reads content from disk via `vscode.workspace.fs.readFile()` when the buffer has no unsaved edits, instead of always using the cached `TextDocument`. Unsaved in-flight edits are preserved. Also fixes the `forEach(async...)` → `for...of` serialization bug in `refreshPreviewPanel`. ([#2296](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2296), thanks @xxjapp)
- Fix global `~/.crossnote` config (`style.less`, `config.js`, `parser.js`, `head.html`) being silently dropped for workspaces on remote hosts (WSL via `\\wsl.localhost\` UNC paths, SSH-Remote). Since 0.8.23 the notebook's fs carried the workspace's authority, misrouting the global config URI (e.g. `file://wsl.localhost/C:/Users/...`) instead of using the local path. Global config now loads via a dedicated local fs with empty authority. ([#2297](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2297), thanks @xxjapp)
- Fix preview toolbar buttons and editor features (commands, keybindings, wikilink autocomplete/hover/link, context menu) not appearing for files with newer VS Code language IDs (`skill`, `prompt`, `instructions`, `chatagent`) such as `SKILL.md` and `copilot-instructions.md`. MPE now matches the same `editorLangId` regex pattern as the built-in markdown extension. ([#2291](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2291), [#2294](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2294))
- Fix multi-line `$$` math blocks (matrices, aligned equations, etc.) being split by markdown-it's Setext heading parser when the block contains `=` on its own line.
- Fix `#tag` CSS pill styling overriding Prism syntax highlighting for XML/HTML tags in code blocks. The `.markdown-preview span.tag` selector now uses `span.tag:not(.token)` so it no longer matches `<span class="token tag">` elements inside `<code>` blocks. Fixes [#2295](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2295).
- Fix Pandoc-style fenced div attributes (`::: {.class1 .class2 #id}`) not being parsed. The colon fence parser and transformer now properly extract classes, ids, and `key=value` attributes from `{...}` blocks so `::: {.test .vertical}` renders as `<div class="test vertical">` instead of raw `:::`. Fixes [#2275](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2275).
- Fix PlantUML server rendering producing raw binary image data in the output when the server responds with `Content-Type: image/*` instead of SVG text. The renderer now detects image responses and converts them to base64 `<img>` data URIs instead of treating binary data as text. Fixes [crossnote#416](https://github.com/shd101wyy/crossnote/issues/416).

### Performance

- **Parallel mermaid rendering with client-side cache** — Fix the `forEach(async)` fire-and-forget bug that caused mermaid rendering promises to be silently lost. Parse all mermaid diagrams in parallel (`Promise.all`) instead of sequential `for` loop. Add a client-side SVG cache keyed by source code so unchanged diagrams are not re-parsed or re-rendered on preview refresh. Add a 30-second per-diagram timeout to prevent a single malformed or extremely large diagram from hanging the entire preview.

### Updates

- Update `mermaid` to `11.15.0`.
- Update `katex` to `0.16.47`.

## [0.8.25] - 2026-05-05

Updated [crossnote](https://github.com/shd101wyy/crossnote) to [0.9.24](https://github.com/shd101wyy/crossnote/releases/tag/0.9.24) (via [0.9.23](https://github.com/shd101wyy/crossnote/releases/tag/0.9.23)).

### New features

#### Obsidian-style note linking and indexing

- **Note embedding via `![[note]]`** — inline embed syntax renders the referenced note's content directly inside the preview. Supports heading fragments (`![[note#section]]`), block references (`![[note^block-id]]`), aliases (`![[note|Title]]`), and a recursion depth limit of 3. Image wikilinks (`![[image.png]]`) continue to render as standard images.
- **Block references via `^block-id`** — append `^block-id` at the end of a paragraph or list item to assign an explicit block ID. Reference one with `[[note^block-id]]` or `![[note^block-id]]`; combined `[[note#heading^block-id]]` extracts a single block within a heading section.
- **`#tag` syntax** — `#tag-name` renders as a clickable anchor with theme-aware pill styling. Click a tag to open a quick-pick listing every note that mentions it. Nested tags (`#parent/child`) and case-insensitive matching are supported. Toggle via the new `enableTagSyntax` setting (default: `true`).
- **`Markdown Preview Enhanced: Copy Block Reference` command** — adds (or reuses) a `^block-id` on the current paragraph and copies a `[[note#^id]]` link to the clipboard, ready to paste in another note.

#### Editor-side authoring help

- **Wikilink autocomplete** — typing `[[` / `![[` lists notes; `[[Note#` lists the note's headings; `[[Note^` lists its `^block-ids` (with the block body shown as item detail). Insert text drops the markdown extension to match what users typically write — crossnote's `wikiLinkTargetFileExtension` adds it back on resolution.
- **`#tag` autocomplete** — typing `#` in body text lists tags already used elsewhere in the notebook. Suppressed at line start when the line is only `#`s (so `# Heading` doesn't trigger tag completion).
- **Hover preview for wikilinks** — hovering `[[Note]]`, `[[Note#Heading]]`, or `[[Note^block]]` shows the target's relevant fragment (full file head / heading section / block body) inline. Includes a "did-you-mean" hint listing the closest matching IDs when a block / heading reference doesn't resolve.
- **`Follow link` (alt+click / Ctrl+click) on `[[wikilinks]]`** — VS Code's built-in markdown link provider already handled `[text](./Note.md)`; the new `WikilinkDocumentLinkProvider` extends the same UX to `[[Note]]`, `![[Note]]`, `[[Note#Heading]]`, and `[[Note^block]]`. Click navigates to the target file (auto-creating it if missing — see below) and jumps to the heading/block line for fragment-bearing links.
- **Click-to-create wikilinks** — clicking `[[NewNote]]` (in the preview, in an editor via Follow link, or as an orphan node in the graph view) auto-creates `NewNote.md` with a `# NewNote` stub instead of failing with a "file not found" prompt. Only fires for extensions configured in `markdownFileExtensions`; attachments / images / unrecognised extensions still surface the standard not-found error.
- **Click-to-jump for `[[Note^block-id]]`** — clicking a block-reference wikilink in the preview now navigates to the target file _and_ scrolls to the line of the `^id` marker.

#### Preview features

- **Click-to-enlarge image lightbox** — click any image in the preview to view it full-screen in an overlay; press Escape or click the backdrop to close. Toggle via `enableImageLightbox` (default: `true`). ([vscode-mpe#2267](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2267))
- **Preview locking** — `Markdown Preview Enhanced: Open Locked Preview to the Side` (`Ctrl+K Shift+L`) and `Toggle Preview Lock` (`Ctrl+K Ctrl+Shift+L`) commands lock a preview to a specific file so it doesn't switch when the active editor changes. ([#2225](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2225))
- **Preview zoom controls** — zoom in / zoom out / reset zoom commands accessible via the context menu (with current zoom level shown), the footer toolbar (magnifier icons), and `Ctrl/Cmd + mouse wheel`. Zoom is clamped to 20%–500% and applied via `document.body.style.zoom`; fixed-position elements (`.fixed`, `.contexify`) are counter-zoomed so toolbars and menus stay at their original size. ([#418](https://github.com/shd101wyy/crossnote/pull/418), thanks @nielsvdc)
- **VS Code-themed context menu** — new `useVSCodeThemeForContextMenu` setting (default: `false`). When enabled inside a VS Code webview, the right-click context menu inherits VS Code's menu colors, font, and border via `--vscode-menu-*` CSS variables instead of using the bundled Contexify light/dark theme. ([#419](https://github.com/shd101wyy/crossnote/pull/419), thanks @nielsvdc)

### Bug fixes

- Fix math formulas not rendering inside HTML blocks (e.g. `$a^2+b^2=c^2$` written inside `<table><tr><td>…</td></tr></table>`) — markdown-it treats top-level HTML blocks as verbatim content, so the inline math rule never saw the formula. The math plugin now also post-processes `html_block` content for math delimiters (skipping `<code>` / `<pre>` / `<script>` / `<style>` regions so embedded code samples aren't rewritten). Works for both KaTeX and MathJax, and respects user-configured `mathInlineDelimiters` / `mathBlockDelimiters`. Fixes [vscode-mpe#2280](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2280).
- Fix sidebar TOC inserting huge vertical gaps for headings that start with `<digits>. ` (e.g. `# 1. Introduction`) — `generateSidebarToCHTML` was passing heading text through `md.render()` which interpreted the leading digit-dot-space as an ordered list. Switched to `md.renderInline()`. Fixes [vscode-mpe#2276](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2276) and [#2277](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2277).
- Fix `:::name … :::` Pandoc-style fenced divs being rendered as `<pre>` code blocks (markdown-it) or as literal `:::name {data-source-line="…"}` text (pandoc / markdown_yo) since 0.8.23. The colon-fenced plugin now distinguishes a small whitelist of diagram languages (mermaid, plantuml, wavedrom, graphviz, vega/vega-lite, d2, tikz, …) from arbitrary div-class names; only the former takes the `<pre>` path, everything else renders as `<div class="name">` with the inner content parsed as markdown. Fixes [vscode-mpe#2275](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2275).
- Fix crash when using Remote SSH with a Windows client and Linux host — a Windows-style URI was passed to the Linux remote, producing an invalid notebook path that caused continuous `"notebookPath is not valid"` errors in the Extension Host log. ([#2224](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2224))
- Fix note titles keeping the file extension on non-`.md` notebooks — only literal `.md` was stripped, so notebooks configured with `.markdown` / `.mdx` / `.qmd` showed titles like `readme.markdown`. Now strips whichever configured extension matches.
- Fix wikilink and tag click handlers producing malformed `file://` URIs on Windows — the path was being concatenated as a string (`file://C:\path\foo.md`); now goes through `vscode.Uri.file().toString()` for proper `file:///C:/path/foo.md` form on every platform.

### Improvements

- **Workspace memory model** (crossnote 0.9.23) — note bodies are no longer pinned in the in-memory cache. `Notebook.notes` keeps metadata (title, aliases, front-matter config), the search index, and the reference / tag graph; bodies are read lazily from disk via `getNoteMarkdown(filePath)`. For prose-heavy notebooks this drops cache RSS by roughly the total markdown size. New `maxNoteFileSize` setting (default: `5 MiB`) skips oversized files at index time so a checked-in 50 MB log file with a `.md` extension can't blow up the cache.
- **Reference graph stays slim** — wikilink references no longer hold markdown-it Token objects; each reference now carries a pre-rendered HTML fragment (what the Backlinks panel renders) plus an integer source line for `#L<n>` click-through. Compute happens once at index time, not on every Backlinks panel open.
- **Incremental refresh** — the "force refresh" buttons in the graph view and Backlinks panel now use `refreshNotesIncremental`, which walks the workspace and re-tokenises only files whose mtime has advanced since the last refresh. Same cost on cold cache, dramatically faster on warm cache where the file watcher has been keeping indices in sync.
- **Per-keystroke autocomplete is no longer per-keystroke `findFiles`** — note-name completion reads from the in-memory `notebook.notes` map; image completion in `![[…` context now caches the workspace image list with file-watcher invalidation instead of running a full-workspace scan on every keystroke.
- **`markdownFileExtensions` / `wikiLinkTargetFileExtension` honoured throughout** — block-id, heading, and note-name completion providers all respect the configured markdown extensions instead of hardcoding `.md`. A notebook configured with `.markdown` / `.mdx` / `.qmd` now resolves wikilinks, autocompletes note names, and renders backlinks consistently.
- **Backlinks panel** — `getBacklinkedNotes` / `getNotesReferringToTag` / `getTagBacklinks` now read from the in-memory `notes` map directly instead of re-loading each referrer from disk. Same observable behaviour, eliminates N async fs round-trips per panel render.
- **Concurrency safety** — added a mutex around `Notebook.refreshNotes` so two concurrent callers can't interleave the wipe-and-rebuild cycle and leave the indices half-rebuilt.
- **Editor-side `findFragmentTargetLine`** — the heading / block-id resolver now matches explicit `{#custom-id}` heading attributes (e.g. `## Foo {#bar}` resolves a wikilink to `#bar`) and stays in sync with crossnote's renderer for ATX heading syntax.

### New configuration settings

- `markdown-preview-enhanced.enableTagSyntax` — toggle Obsidian-style `#tag` parsing (default: `true`).
- `markdown-preview-enhanced.enableImageLightbox` — toggle the click-to-enlarge image overlay (default: `true`).
- `markdown-preview-enhanced.maxNoteFileSize` — bytes; markdown files larger than this are skipped during workspace indexing (default: `5242880`, i.e. 5 MiB; set to `0` to disable).
- `markdown-preview-enhanced.useVSCodeThemeForContextMenu` — inherit VS Code's menu colors / font in the preview right-click menu (default: `false`).

### Internal

- 18 commits cleanly separated by feature on the `0.8.25` branch.
- 58 mpe unit tests (Mocha, no vscode runtime needed) covering trigger-context parsing for all four autocomplete shapes, the `findFragmentTargetLine` resolver, and the rank-by-closeness "did you mean" suggester.
- Crossnote bumped to 0.9.24 — full rebuild is clean against the new types (`Note.markdown` removed, `Reference` no longer carries `parentToken` / `token`).

## [0.8.24] - 2026-04-21

Updated [crossnote](https://github.com/shd101wyy/crossnote) to version [0.9.22](https://github.com/shd101wyy/crossnote/releases/tag/0.9.22).

### Bug fixes

- Fix KaTeX fonts corrupted during build — Gulp 5's default `encoding: 'utf8'` was mangling binary font files (`.woff2`, `.woff`, `.ttf`), causing "Failed to decode downloaded font" errors and broken math rendering in VS Code preview ([vscode-mpe#2263](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2263))
- Fix KaTeX MathML stripped by DOMPurify 3.4.0 — `<semantics>`, `<annotation>`, `<annotation-xml>` elements and the `encoding` attribute are now preserved in the client-side sanitizer, restoring accessibility and copy-paste of math expressions

### Improvements

- Modernize sidebar TOC panel — resizable via drag handle, persistent width, subtle border, hover states, and left accent bar for active heading
- Fix TOC alignment — replace mixed `<details>`/`<div list-item>` rendering with consistent `data-level`-based indentation so headings at the same level always align ([vscode-mpe#2204](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2204))
- TOC sections with sub-headings are now collapsible via disclosure triangles (both sidebar and inline `[TOC]`)
- Add "VS Code" theme options for Preview Theme, Code Block Theme, and Reveal.js Theme that automatically match the editor's current color theme (light, dark, or high-contrast). Code Block theme uses VS Code's Default Light+/Dark+ syntax colors. Only shown in the context menu when running inside VS Code.

## [0.8.23] - 2026-04-19

Updated [crossnote](https://github.com/shd101wyy/crossnote) to version [0.9.21](https://github.com/shd101wyy/crossnote/releases/tag/0.9.21).

### Breaking changes

- **`usePandocParser` and `useMarkdownYoParser` config fields have been removed.** Use the new unified `markdownParser` field instead:
  - `usePandocParser: true` → `markdownParser: 'pandoc'`
  - `useMarkdownYoParser: true` → `markdownParser: 'markdown_yo'`
  - Default (markdown-it) → `markdownParser: 'markdown-it'` (or omit the field)

### New features

- Add experimental support for [markdown_yo](https://github.com/shd101wyy/markdown_yo), a high-performance Markdown-to-HTML renderer written in the [Yo programming language](https://github.com/shd101wyy/Yo) and compiled to WebAssembly.
  - Enable with `markdownParser: 'markdown_yo'` in notebook config (previously `useMarkdownYoParser: true`).
  - Replaces markdown-it for HTML rendering; markdown-it is still used for token-based operations (backlink extraction, note mention processing, etc.).
  - Supports CommonMark, GFM tables, strikethrough, subscript, superscript, mark/highlight, math, emoji, wikilinks, CriticMarkup, abbreviations, definition lists, admonitions, callouts, footnotes, source maps, and line breaks.
  - KaTeX and MathJax math rendering are both supported via post-processing.
  - Wikilink href post-processing applies the same file extension rules as markdown-it.
  - Performance comparison (median of 10 runs, Apple M4):

    | Input Size | markdown-it (JS) | Native  | Speedup | WASM     | Speedup |
    | ---------- | ---------------- | ------- | ------- | -------- | ------- |
    | 64 KB      | 1.6 ms           | 0.4 ms  | 4.5×    | 12.9 ms  | 0.1×    |
    | 256 KB     | 6.7 ms           | 1.2 ms  | 5.3×    | 13.1 ms  | 0.5×    |
    | 1 MB       | 28.8 ms          | 4.8 ms  | 6.0×    | 13.5 ms  | 2.1×    |
    | 5 MB       | 158.9 ms         | 23.3 ms | 6.8×    | 32.6 ms  | 4.9×    |
    | 20 MB      | 722.8 ms         | 95.4 ms | 7.6×    | 121.5 ms | 6.0×    |

    _Native: clang -O3 -flto. WASM: Emscripten, Node.js, -O3 -flto. WASM overhead at small sizes is dominated by one-time WASM compilation startup (~12ms). Crossnote uses the WASM version for cross-platform compatibility._

  - Pre-built binaries for Linux, macOS, and Windows are available at [github.com/shd101wyy/markdown_yo/releases](https://github.com/shd101wyy/markdown_yo/releases). To use them, set `markdownYoBinaryPath` in your notebook config.

- Support rendering [D2](https://d2lang.com) diagrams via the `d2` CLI. D2 fenced code blocks are rendered as SVG diagrams in the preview. If the `d2` executable is not installed, blocks are silently rendered as plain code blocks. https://github.com/shd101wyy/crossnote/pull/405 by @kvdogan
  - New settings: `markdown-preview-enhanced.d2Path`, `d2Layout`, `d2Theme`, `d2Sketch`
  - Per-block overrides supported in the fence info string: ` ```d2 layout=elk theme=200 sketch `

- Support colon-fenced code blocks. https://github.com/shd101wyy/crossnote/pull/409 by @hryktrd

  Exampe:

  ```
  :::mermaid
  graph TD
  A --> B
  :::
  ```

- Support rendering [TikZ](https://tikz.dev/) diagrams via ` ```tikz ` fenced code blocks. https://github.com/shd101wyy/crossnote/issues/380
  - In Node.js (desktop VS Code): renders TikZ to SVG server-side using [node-tikzjax](https://github.com/prinsss/node-tikzjax), with caching.
  - In web (VS Code web extension) and HTML export: falls back to client-side rendering via [tikzjax.com](https://tikzjax.com).
  - Per-block options supported in the fence info string: `texPackages` / `tex_packages`, `tikzLibraries` / `tikz_libraries`, `addToPreamble` / `add_to_preamble`, `showConsole` / `show_console`, `embedFontCss` / `embed_font_css`, `fontCssUrl` / `font_css_url` (both camelCase and snake_case accepted).
  - Automatically wraps code in `\begin{document}...\end{document}` if not present.
  - Automatically loads base TeX packages for every render: `amsmath`, `amssymb`, `amsfonts`, `amstext`, `array`.
  - Auto-detects and loads specialized packages from the code: `tikz-cd` (for `\begin{tikzcd}`), `pgfplots` (for `\begin{axis}`), `circuitikz` (for `\begin{circuitikz}`), `chemfig` (for `\chemfig`), `tikz-3dplot` (for `\tdplotsetmaincoords`). Additional packages can be specified via `texPackages`.

- **Graph view** — Obsidian-style interactive note graph, accessible via "Markdown Preview Enhanced: Open Graph View" in the command palette, the editor right-click context menu, or the button in the preview bottom bar.
  - Force-directed D3 canvas layout; supports pan and zoom.
  - **Global / Local** toggle: Global shows all notes; Local shows only the current file and its connected neighbors (configurable depth 1–5 via a slider).
  - Node sizing by connection count (more links → larger node).
  - **By Folder** toggle: color nodes by their parent directory using stable HSL hues.
  - Search/filter input to highlight matching nodes.
  - Click a node to open the corresponding file in the editor.
  - Hover highlights direct neighbors and dims the rest.
  - Directional arrowheads on edges (scales with zoom).
  - Adapts to the VS Code light/dark/high-contrast theme.
  - Last-used Global/Local mode and By Folder preference are persisted across sessions.
  - Refreshes automatically when any markdown file in the workspace is saved.

- Add `disableAutoPreviewForFilePatterns config option`. https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2245 by @xxjapp

### Fixes

- Fix preview scroll fighting the user: when a file opened with the cursor at line 0, the scroll-to-cursor animation kept overriding the user's manual scrolling for ~620ms. User scroll now cancels any in-progress programmatic scroll animation immediately. https://github.com/shd101wyy/crossnote/pull/412 by @giftcharles
- Fix SVG file path by removing random parameter. https://github.com/shd101wyy/crossnote/pull/404 by @fs570714
- Fix a bug exporting files in WSL on Windows. https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/2246
- Fix `gulp-less` failing to compile during `pnpm build` when Google Fonts URLs in theme `.less` files were unreachable (e.g., in offline/CI environments). Remote `@import url(...)` directives are now passed through as plain CSS without being fetched at compile time.
- Fix some markdown preview loading hang bugs.

### Updates

- Update `mermaid` version to the latest `11.14.0`.
- Update `katex` version to the latest `0.16.45`.

## [0.8.22] - 2026-03-22

Updated [crossnote](https://github.com/shd101wyy/crossnote) to version [0.9.20](https://github.com/shd101wyy/crossnote/releases/tag/0.9.20).

### Added

- Support publishing the extension to [Open VSX](https://open-vsx.org) Registry.

### Security

- Fix RCE vulnerability in `.crossnote/parser.js` hooks, by @0079522-Z461.

### Updates

- Update `sval` javascript interpreter to the latest `0.6.9`.

## [0.8.21] - 2026-03-15

Update [crossnote](https://github.com/shd101wyy/crossnote) to version [0.9.17](https://github.com/shd101wyy/crossnote/releases/tag/0.9.17), [0.9.18](https://github.com/shd101wyy/crossnote/releases/tag/0.9.18), and [0.9.19](https://github.com/shd101wyy/crossnote/releases/tag/0.9.19).

### New features

- Add markdown-it callout feature with styling https://github.com/shd101wyy/crossnote/pull/387 by [@EmmetZ](https://github.com/EmmetZ).
- Add WebSequenceDiagrams support in `wsd` code blocks https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2228 by [@smhanov](https://github.com/smhanov).

### Bug fixes

- Remove the wrapper of custom head in HTML page https://github.com/shd101wyy/crossnote/pull/386 by [@TanShun](https://github.com/TanShun).
- Fix sanitizer for mermaid and wavedrom diagrams.
- Fix `code_block=true` not preventing mermaid diagram rendering.
- Fix "Open in Browser" file paths on WSL.

### Security

- Fix CVE-2025-65716: Sanitize rendered HTML to prevent arbitrary JavaScript execution via malicious markdown files. Added two-layer defense: server-side sanitization using cheerio (strips `<script>`, `<object>`, `<embed>`, `<applet>` tags, `on*` event handlers, dangerous URL schemes, and sandboxes all `<iframe>` elements) and client-side sanitization using DOMPurify as defense-in-depth at all `innerHTML` injection points https://github.com/shd101wyy/crossnote/pull/394

### Updates

- Update `mermaid` version to the latest `11.13.0`.
- Update `katex` version to the latest `0.16.38`.

## [0.8.20] - 2025-11-01

Updated [crossnote](https://github.com/shd101wyy/crossnote) to version [0.9.16](https://github.com/shd101wyy/crossnote/releases/tag/0.9.16).

### Updates

- Update `mermaid` version to the latest `11.12.1`.
- Update `katex` version to the latest `0.16.25`.

### Bug fixes

- Fix preview selection in loop iteration [PR#2182](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/2182).

## [0.8.19] - 2025-08-15

Updated [crossnote](https://github.com/shd101wyy/crossnote) to version [0.9.15](https://github.com/shd101wyy/crossnote/releases/tag/0.9.15).

### Changes

- Add `markdown-preview-enhanced.liveUpdateDebounceMs` setting to control the live update debounce time in milliseconds. Default is `300ms`.
- Allow to disable auto-preview config for specific URI schemes. Fixed the issue [#604](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/604) by @alonsorobots.

### Bug fixes

- Fixed splitting logic to handle diagrams starting with `<svg>` correctly [crossnote#376](https://github.com/shd101wyy/crossnote/issues/376) by @shiftdownet.

### Updates

- Updated `katex` version to the latest `0.16.22`.
- Updated `mermaid` version to the latest `11.9.0`.

## [0.8.18] - 2025-03-16

Updated [crossnote](https://github.com/shd101wyy/crossnote) to version [0.9.13](https://github.com/shd101wyy/crossnote/releases/tag/0.9.14).

### Bug fixes

- Fixed the build for vscode-web caused by prismjs.

## [0.8.17] - 2025-03-16

Updated [crossnote](https://github.com/shd101wyy/crossnote) to version [0.9.13](https://github.com/shd101wyy/crossnote/releases/tag/0.9.13).

### Bug fixes

- Fixed a bug of bundling caused by importing the [sharp](https://www.npmjs.com/package/sharp) package.

## [0.8.16] - 2025-03-16

Updated [crossnote](https://github.com/shd101wyy/crossnote) to version [0.9.12](https://github.com/shd101wyy/crossnote/releases/tag/0.9.12).

### Changes

- Use [sharp](https://www.npmjs.com/package/sharp) to convert svg element to png file if `imageMagickPath` is empty. [crossnote#366](https://github.com/shd101wyy/crossnote/issues/366)

### Updates

- Updated `mermaid` version to the latest `11.5.0`.
- Updated `katex` version to the latest `0.16.21`.
- Updated `prismjs` version to the latest `1.30.0`.
- Updated `bit-field` version to the latest `1.9.0`.

### Bug fixes

- Fixed the import the crossnote as nodejs esm module. [crossnote#357](https://github.com/shd101wyy/crossnote/issues/357)
- Fixed a bug of using `enableExtendedTableSyntax`. [crossnote#369](https://github.com/shd101wyy/crossnote/issues/369)

## [0.8.15] - 2024-09-07

Updated [crossnote](https://github.com/shd101wyy/crossnote) to version [0.9.11](https://github.com/shd101wyy/crossnote/releases/tag/0.9.11).

### Changes

- Enabled the preview zen mode by default.

### Updates

- Updated `mermaid` version to the latest `11.4.0`.

## [0.8.14] - 2024-09-07

Updated [crossnote](https://github.com/shd101wyy/crossnote) to version [0.9.10](https://github.com/shd101wyy/crossnote/releases/tag/0.9.10).

### Changes

- Added `.mdx` to the default `markdownFileExtensions`.

### Updates

- Updated `mermaid` version to the latest `11.1.1`.
- Updated `katex` version to the latest `v0.16.11`.

### Bug fixes

- Fixed a scroll sync bug.

## [0.8.13] - 2024-03-18

Updated [crossnote](https://github.com/shd101wyy/crossnote) to version [0.9.9](https://github.com/shd101wyy/crossnote/releases/tag/0.9.9).

### Bug fixes

- Fixed [a bug of link redirection in preview](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1951) by @byte-clown
- Fixed [Long sidebarToc does not display completely](https://github.com/shd101wyy/crossnote/pull/354) by @moonlitusun
- Removed the `text` as the default language selector for code block.

### Chore

- Updated [flake.nix](./flake.nix) and node.js to 20.

## [0.8.12] - 2024-03-10

Updated [crossnote](https://github.com/shd101wyy/crossnote) to version [0.9.8](https://github.com/shd101wyy/crossnote/releases/tag/0.9.8).

### New features

- @moonlitusun sidebarToc supports local caching

### Updates

- @oneWaveAdrian updated the `mermaid` version to the latest `10.9.0`.

### Bug fixes

- Fixed [[BUG] #tag is treated as Header 1](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1937)
- Fixed [[BUG] toml code block support is not very good](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1920)
- Fixed [[BUG] If URL encoding is used, the preview cannot be displayed.](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1934)

## [0.8.11] - 2023-12-10

Updated [crossnote](https://github.com/shd101wyy/crossnote) to version [0.9.7](https://github.com/shd101wyy/crossnote/releases/tag/0.9.7).

### New features

- Added `enablePreviewZenMode` option and reorganized the right-click context menu.

  ![image](https://github.com/shd101wyy/crossnote/assets/1908863/26e2237e-c6e2-433e-a063-6de2c01a64bb)

### Bug fixes

- Fixed rendering `vega-lite` in `Reveal.js` slide: https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1880
- Removed one github-dark background css attribute: https://github.com/shd101wyy/crossnote/issues/344

## [0.8.10] - 2023-10-26

Updated [crossnote](https://github.com/shd101wyy/crossnote) to version [0.9.6](https://github.com/shd101wyy/crossnote/releases/tag/0.9.6).

### Changes

- Updated mermaid.js to the latest version 10.6.0.

### Bug fixes

- Fixed importing file with spaces in the path: https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1857
- Fixed a bug of updating the vscode `workbench.editorAssociations`: https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1860

## [0.8.9] - 2023-10-23

Updated [crossnote](https://github.com/shd101wyy/crossnote) to version [0.9.5](https://github.com/shd101wyy/crossnote/releases/tag/0.9.5).

### Bug fixes

- Fixed of bug of rendering the KaTeX math expression: https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1853

## [0.8.8] - 2023-10-22

Updated [crossnote](https://github.com/shd101wyy/crossnote) to version [0.9.4](https://github.com/shd101wyy/crossnote/releases/tag/0.9.4).

### New features

- Updated [fontawesome](https://fontawesome.com/) from version 4.7 to version 6.4.2 (Free).
  A list of available icons can be found at: https://kapeli.com/cheat_sheets/Font_Awesome.docset/Contents/Resources/Documents/index
- Updated WaveDrom to the latest version 3.3.0.

### Changes

- Changed the markdown parser process to be like below. We removed the `onWillTransformMarkdown` and `onDidTransformMarkdown` hooks as these two caused the confusion.

  ```markdown
  markdown
  ↓
  `onWillParseMarkdown(markdown)`
  ↓
  markdown
  ↓
  **crossnote markdown transformer**
  ↓
  markdown
  ↓
  **markdown-it or pandoc renderer**
  ↓
  html
  ↓
  `onDidParseMarkdown(html)`
  ↓
  html, and then rendered in the preview
  ```

- (Beta) Supported to export the selected element in preview to .png file and copy the blob to the clipboard:

  ![image](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/assets/1908863/046759d8-6d89-4f41-8420-b863d2094fe7)

### Bug fixes

- Fixed a bug of importing files that contains empty heading: https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1840
- Fixed a bug of rendering inline math in image name: https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1846
- Fixed a bug of parsing inline code: https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1848

## [0.8.7] - 2023-10-15

Updated [crossnote](https://github.com/shd101wyy/crossnote) to version [0.9.2](https://github.com/shd101wyy/crossnote/releases/tag/0.9.2) and version [0.9.3](https://github.com/shd101wyy/crossnote/releases/tag/0.9.3).

### New features

- Added `ID` button to copy the element id to clipboard:

  ![Screenshot from 2023-10-15 15-34-27](https://github.com/shd101wyy/crossnote/assets/1908863/ede91390-3cca-4b83-8e30-33027bf0a363)

- Supported to import section of markdown by header id:

  ```markdown
  @import "test.md#header-id"

  or

  ![](test.md#header-id)

  or

  ![[test#header-id]]
  ```

### Bug fixes

- URL fragments on image links do not load: https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1837
- Supported matplotlib-type preview for other Python tools like `pipenv`: https://github.com/shd101wyy/crossnote/issues/332
- Fixed jump to header from link like `[link](test.md#header-id)`.
- Better handling of source map for importing files.

## [0.8.6] - 2023-10-14

This MPE version reduced the VS Code version requirement to 1.70.0 or above.

Updated [crossnote](https://github.com/shd101wyy/crossnote) to version [0.9.0](https://github.com/shd101wyy/crossnote/releases/tag/0.9.0) and [0.9.1](https://github.com/shd101wyy/crossnote/releases/tag/0.9.1).

### New features

- Added two more syntaxes to import files in addition to the `@import` syntax. Please note that these syntaxes only work on new lines. For example, they won't work within list items.
  - Use the image syntax but with other file extensions:
    ```markdown
    ![](path/to/file.md)
    ![](path/to/test.py){.line-numbers}
    ![](path/to/test.js){code_block=true}
    ```
  - Use the wikilink syntax but with other file extensions:
    ```markdown
    ![[file]]
    ![[path/to/test.py]]{.line-numbers}
    ![[path/to/test.js]]{code_block=true}
    ```

### Bug fixes

- Fixed a header id generation bug https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1833
- Fixed parsing block attributes from curly bracket when `enableTypographer` is enabled https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1823
- Fixed the bug of not rendering the `@import` file:
  - https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1832
  - https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1834
- Fixed rendering `vega` and `vega-lite`. Also fixed `interactive=true` attribute for `vega`.

## [0.8.5] - 2023-10-10

Please note this version requires VS Code 1.82.0 or above.

Updated [crossnote](https://github.com/shd101wyy/crossnote) to version [0.8.24](https://github.com/shd101wyy/crossnote/releases/tag/0.8.24).

### Bug fixes

- Improved the handling of `[toc]`: https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1825
- Supported to set env variables in paths of configuration: https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1826
- Fixed the footer style: https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1822
- Fixed the bug of generating the header id: https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1827
- Fixed the bug of `@import` files that contains unicode characters: https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1823
- Now use node.js 18 for the project.

## [0.8.4] - 2023-10-10

Updated [crossnote](https://github.com/shd101wyy/crossnote) to version [0.8.23](https://github.com/shd101wyy/crossnote/releases/tag/0.8.23).

### Bug fixes

- Fixed exporting reveal.js presentation.

## [0.8.3] - 2023-10-10

Updated [crossnote](https://github.com/shd101wyy/crossnote) to version [0.8.22](https://github.com/shd101wyy/crossnote/releases/tag/0.8.22).

### Bug fixes

- Fixed a bug of loading image https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1819
- Fixed a bug of parsing slides https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1818

## [0.8.2] - 2023-10-09

Special Thanks to [@mavaddat](https://github.com/mavaddat) for creating the awesome extension logo for MPE in this [pull request](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/pull/1808) 🎉 We finally have a beautiful logo for MPE.

Updated [crossnote](https://github.com/shd101wyy/crossnote) to version [0.8.20](https://github.com/shd101wyy/crossnote/releases/tag/0.8.20) and [0.8.21](https://github.com/shd101wyy/crossnote/releases/tag/0.8.21).

### New features

- Supported prefix in front of Kroki diagram types https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1785.
  So now all diagrams below will get rendered using Kroki:

  ````markdown
  ```kroki-plantuml
  @startuml
  A -> B
  @enduml
  ```

  ```plantuml {kroki=true}
  @startuml
  A -> B
  @enduml
  ```
  ````

- Improved the source map handling for `@import "..."` syntax.

### Bug fixes

- Exporting files no longer includes the source map.
- Fixed some Reveal.js presentation related bugs:
  - https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1815
  - https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1814
- Both the `style.less` from `Markdown Preview Enhanced: Customize Css (Global)` and the `style.less` from `Markdown Preview Enhanced: Customize Css (Workspace)` will now be loaded. The `style.less` from `Markdown Preview Enhanced: Customize Css (Workspace)` will have higher priority.
- Fixed the bug where deleting config files from workspace did not update the preview.

## [0.8.1] - 2023-10-06

Updated [crossnote](https://github.com/shd101wyy/crossnote) to version [0.8.19](https://github.com/shd101wyy/crossnote/releases/tag/0.8.19).

### Changes

- Deprecated the `processWikiLink` in `parser.js`. Now `crossnote` handles how we process the wiki link.
  We also added two more options:
  - `wikiLinkTargetFileExtension`: The file extension of the target file. Default is `md`. For example:
    - `[[test]]` will be transformed to `[test](test.md)`
    - `[[test.md]]` will be transformed to `[test](test.md)`
    - `[[test.pdf]]` will be transformed to `[test](test.pdf)` because it has a file extension.
  - `wikiLinkTargetFileNameChangeCase`: How we transform the file name. Default is `none` so we won't change the file name.
    A list of available options can be found at: https://shd101wyy.github.io/crossnote/types/WikiLinkTargetFileNameChangeCase.html

### Bug fixes

- Reverted the markdown transformer and deleted the logic of inserting anchor elements as it's causing a lot of problems.
  The in-preview editor is not working as expected. So we now hide its highlight lines and elements feature if the markdown file failed to generate the correct source map.
- Fixed the bug that global custom CSS is not working.

## [0.8.0] - 2023-10-05

Updated [crossnote](https://github.com/shd101wyy/crossnote) to version [0.8.17](https://github.com/shd101wyy/crossnote/releases/tag/0.8.17) then version [0.8.18](https://github.com/shd101wyy/crossnote/releases/tag/0.8.18).

### New features

- 📝 Supported in-preview editor that allows you to edit the markdown file directly in the preview 🎉.
  This feature is currently in beta.
  When the editor is open, you can press `ctrl+s` or `cmd+s` to save the markdown file. You can also press `esc` to close the editor.
- Deprecated the VS Code setting `markdown-preview-enhanced.singlePreview`.
  Now replaced by `markdown-preview-enhanced.previewMode`:
  - **Single Preview** (_default_)
    Only one preview will be shown for all editors.
  - **Multiple Previews**
    Multiple previews will be shown. Each editor has its own preview.
  - **Previews Only** 🆕
    No editor will be shown. Only previews will be shown. You can use the in-preview editor to edit the markdown.

    🔔 Please note that enable this option will automatically modify the `workbench.editorAssociations` setting to make sure the markdown files are opened in the custom editor for preview.

- Added two new VS Code commands `Markdown Preview Enhanced: Customize Preview Html Head (Workspace)` and `Markdown Preview Enhanced: Customize Preview Html Head (Global)`, which will open the `head.html` file for you to customize the `<head>` of the preview.

- Supported to set attribute to image and link, e.g.:

  ```markdown
  ![](path/to/image.png){width=100 height=100}
  ```

- Improved the markdown transformer to better insert anchors for scroll sync and highlight lines and elements.
  Added more tests for the markdown transformer to make sure it works as expected.
- Added the reading time estimation in the preview footer ⏲️.
- Added `Edit Markdown` menu item to the context menu of the preview, which offers two options:
  - **Open VS Code Editor**
    Open the markdown file in VS Code editor.
  - **Open In-preview Editor**
    Open the markdown file in the in-preview editor.
- Updated the mermaid version to the latest `10.5.0`
- Updated the `katex` version to `0.16.9`.
- Added the API website: https://shd101wyy.github.io/crossnote/

### Bug fixes

- Fixed the font size of the `github-dark.css` code block theme.
- Fixed the anchor jump bugs: https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1790
- Fixed list item style bug: https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1789
- Fixed a data race bug that caused the preview to hang.

## [0.7.10] - 2023-09-24

Updated [crossnote](https://github.com/shd101wyy/crossnote) to version [0.8.16](https://github.com/shd101wyy/crossnote/releases/tag/0.8.16)

### New features

- Added `head.html` config file to allow you to include custom HTML in the `<head>` of the preview.
  This could be useful for adding custom CSS or JavaScript to the preview.

### Bug fixes

- Fixed the `none.css` preview theme bug https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1778.
- Fixed the bug of copying texts in preview https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1775.
- Added `<code>` in `<pre>` while rendering code blocks in preview.

## [0.7.9] - 2023-09-17

Updated [crossnote](https://github.com/shd101wyy/crossnote) to version [0.8.15](https://github.com/shd101wyy/crossnote/releases/tag/0.8.15)

### New features

- Added the `includeInHeader` option, which allows you to include custom HTML in the `<head>` of the preview.
  This could be useful for adding custom CSS or JavaScript to the preview.

### Bug fixes

- Fixed the bug of missing the backlinks on the `vue.css` theme.
- Fixed the back to top button. https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1769

## [0.7.8] - 2023-09-15

Updated [crossnote](https://github.com/shd101wyy/crossnote) to version [0.8.14](https://github.com/shd101wyy/crossnote/releases/tag/0.8.14)

### New features

- (Beta) Added the [bitfield](https://github.com/wavedrom/bitfield) diagram support. Supported both `bitfield` and `bit-field` code fences. https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1749
  ````
  ```bitfield {vspace=100}
  [
    {name: 'IPO',   bits: 8},
    {               bits: 7},
    {name: 'BRK',   bits: 5, type: 4},
    {name: 'CPK',   bits: 1},
    {name: 'Clear', bits: 3, type: 5},
    {               bits: 8}
  ]
  ```
  ````

### Bug fixes

- Fixed the `vue.css` theme bug that caused the missing scroll bar in the preview. Also fixed a context menu bug for selecting the `vue.css` theme.

## [0.7.7] - 2023-09-15

### Updated to crossnote 0.8.13

https://github.com/shd101wyy/crossnote/releases/tag/0.8.13

#### Bug fixes

- Fixed rendering MathJax in preview https://github.com/shd101wyy/crossnote/pull/311.
- Fixed the preview background color https://github.com/shd101wyy/crossnote/pull/312.
- Added error message when failed to parse the YAML front-matter. Also escaped the HTML rendered in the front-matter table in preview. https://github.com/shd101wyy/crossnote/pull/312.

## [0.7.6] - 2023-09-14

Fixed the extension for https://vscode.dev.
Will migrate vsce publish to GitHub action.

## [0.7.5] - 2023-09-14

Fixed reading file as base64

## [0.7.4] - 2023-09-14

### New features 🆕

1. Complete rewrite of the webview, and improved the UI. 🌐💅
2. Backlinks supported in the preview. Clicking the bottom right link icon will display the backlinks. This feature is currently in beta and might not be stable yet.
   If you want the backlinks to be always on in the preview, you can enable the setting:

   ```
   "markdown-preview-enhanced.alwaysShowBacklinksInPreview": true,
   ```

3. Updated [reveal.js](https://revealjs.com/) to the latest `4.6.0`.

### Bug fixes 🐛

1. 🐞 [Issue 1752](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1752)

### Future plan 📋

We will further improve the markdown-it parser ~~and we might remove the pandoc parser support~~. You can still use the pandoc export. This will not be affected. 📝✂️

We will add in-preview editing capability in the future. 🖋️

We will also add the backlinks graph view. 📈

## [0.7.3] - 2023-09-06

### New features 🆕

- ⭐ Added `markdown-preview-enhanced.markdownFileExtensions` config that allows users to specify the file extensions for preview.
- 🌟 Supported pandoc-like code blocks, for example:

  ````
  ``` {.python}
  def add(x, y):
    return x + y
  ```

  ``` {.mermaid}
  graph LR
  A --> B
  ```
  ````

  The first class in the `{...}` will be regarded as the `language`.

### Bug fixes 🐞

- :bug: [Single preview bug](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1740)

### MISC 🛠️

- Refactored some [crossnote](https://github.com/shd101wyy/crossnote) code.

## [0.7.2] - 2023-09-05

**0.7.2** is a breaking update! And yes, it might break many things and introduce more bugs. But don't worry, we'll fix them! 😅

### What's new? 🚀

- MPE is now available on [VSCode for the Web](https://vscode.dev) 🥇 Yes, you can now use MPE in your browser. But some features are limited, like exporting files and code chunks, which are disabled in the browser environment. I am writing this CHANGELOG right now in [vscode.dev](https://vscode.dev) using the MPE extension 😃.

  ![image](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/assets/1908863/9222fc77-6bf2-4fd6-bc94-bd8c1953bc24)

- The `mume` library, which powers MPE, is now renamed as [crossnote](https://github.com/shd101wyy/crossnote). This is a complete refactor of the project. We will support more features like backlinks and in-preview editor in the future.
  - Now you can have a `.crossnote` directory for configuring the MPE extension for your workspace. In VSCode, running the command `Markdown Preview Enhanced: Customize CSS (Workspace)` will automatically generate several configuration files for you. There is also a global `.crossnote` directory located at `~/.crossnote` if you are using Windows, or `$XDG_CONFIG_HOME/.crossnote` or `~/.local/state/crossnote` if you are using \*nix. The global configuration has lower priority than the workspace one. 🛠️

### Bug Fixes 🐛

- Fixed [Issue 1736](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1736)
- Fixed [Issue 1737](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/issues/1737) 🚗

## [0.7.1] - 2023-09-02

- Fixed the puppeteer export: https://github.com/shd101wyy/mume/pull/299
- Replaced BabyParse with PapaParse: https://github.com/shd101wyy/mume/pull/298

## [0.7.0] - 2023-09-01

- 🆕 Added `editor-light`, `editor-dark`, `system-light`, `system-dark` class names to the preview panel.
- ✨ Reduced the size of the bundled vscode MPE extension from 40mb to 8mb.
- ➕ Supported to configure: `markdown-preview-enhanced.mathjaxV3ScriptSrc`, `markdown-preview-enhanced.plantumlJarPath`, and `markdown-preview-enhanced.krokiServer`.
- 🔰 Updated [@shd101wyy/mume](https://github.com/shd101wyy/mume) to version [0.7.8](https://github.com/shd101wyy/mume/pull/297).
  - :robot: Completely refactored the `mume` project. It's not done yet, but it's a good start. The next release will be a major release.
    - 🎉 Now use the esbuild to bundle the project.
    - 🎉 Better support of both commonjs and esm.
    - 🔧 Replaced tslint with eslint.
  - :newspaper: Removed the `plantuml.jar` file from the `mume` project. Now you need to download the plantuml.jar file manually from [here](https://plantuml.com/download).
    - If you are using `mume`, you will need to pass `plantumlJarPath` to the `mume.init({})`.
    - If you are using VSCode, you can set the `markdown-preview-enhanced.plantumlJarPath` option in the VSCode settings.
  - 🗑 Removed `ditaa.jar` file from the `mume` project. Also removed the native support of rendering ditaa diagrams. But you can now use [Kroki](https://kroki.io/) to render the `ditaa` diagrams.
  - 🗑 Removed rendering the `js-sequence-diagram` and `flowchart.js` charts.
  - 🎉 Updated `MathJax` to **V3**. `MathJax` V2 is no longer supported.
  - 🎉 Added [Kroki](https://kroki.io/) support to render diagrams. This is a beta feature. For example:

    ````
    ```ditaa {kroki=true}
    +--------+   +-------+    +-------+
    |        | --+ ditaa +--> |       |
    |  Text  |   +-------+    |diagram|
    |Document|   |!magic!|    |       |
    |     {d}|   |       |    |       |
    +---+----+   +-------+    +-------+
        :                         ^
        |       Lots of work      |
        +-------------------------+
    ```
    ````

  - 🎉 Updated `mermaid` to version `10.4.0`, and supported rendering [zenuml](https://mermaid.js.org/syntax/zenuml.html) chart using `mermaid`.
  - 🎉 Updated `vega` to the latest version `5.25.0`.
  - 🎉 Updated `vega-lite` to the latest version `5.14.1`.
  - 🎉 Updated `cheerio` to the latest version `1.0.0-rc.12`.
  - 🎉 Updated `prismjs` to the latest version `0.12.9`.
  - 🎉 Updated `viz.js` to the latest version `3.1.0`.
