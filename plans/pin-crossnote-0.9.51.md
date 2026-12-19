# Pin crossnote 0.9.51 and take what it made the engine's

crossnote [0.9.51](https://github.com/shd101wyy/crossnote/releases/tag/0.9.51) made the engine do what the extension did in front of it, or beside it with helpers of its own — `AGENTS.md`, "Where a Change Belongs". This pins it and removes what it replaces. Design of the engine side: crossnote's `plans/task-checkboxes.md`.

## Moves

1. **The pin.** `crossnote` is pinned to `0.9.51` exactly, as every pin is.

2. **The checkbox scan goes** (`src/task-checkbox.ts`, `media/task-checkbox.css`, `media/task-checkbox.js`). The parser makes a checkbox of `[ ]`, `[x]` and `[X]` anywhere in prose with `enableTaskCheckboxSyntax`, which the extension turns on for every notebook. The page posts the line and the column of the marker, and `_crossnote.clickTaskListCheckbox` toggles it with crossnote's `toggleTaskCheckboxLine`. What the scan got wrong in 0.8.43 is the engine's to get right now. What changes for a user:
   - `markdown-yo` and pandoc lose "checkbox anywhere": they have no token API to tell prose from code (crossnote#717).
   - An export shows the new checkboxes too; the attributes that make a click are for the preview alone.
   - A translation of a note shows its markers as checkboxes, which do nothing on a click: the translation is not the text of the note. Before, nothing was rewritten there and the markers stayed text.
   - A checkbox of a list that was imported, of an embedded note, or inside the title of a callout is shown and not clicked: its lines are another file's, or another reader's.

3. **The wiki export takes the trust of the workspace.** `buildWiki` gets `trusted: vscode.workspace.isTrusted`: until now the wiki built from a workspace in Restricted Mode showed what its preview refuses (crossnote#713).

4. **One reader of a line fragment.** `src/line-fragment.ts` goes; crossnote's `parseLineFragment` is the reader of both the links of the preview and the backlinks of crossnote's own page (crossnote#715).

5. **The editor's links agree with the page's.**
   - alt+click on `[[note#Heading]]` no longer strips the front matter before the heading is looked for: it landed above the heading by as many lines as the front matter has.
   - The completion of `[[note#` and `[[note^` resolves the note as a click does — through the notebook's `processWikilink` and `resolveWikilink`, so the case transform, the default extension (`0.7.4` is a note without one, not `0.7.4` with `.4`) and the `shortest` resolution apply.

6. **The defaults are held equal.** A test holds the defaults of `package.json` against `getDefaultNotebookConfig()` of the crossnote the extension pins — what a notebook opened without configuration receives: a setting that maps to a crossnote option one to one keeps crossnote's default, and a setting that names no option is one of the host alone, known by name, so the two do not drift again as the math delimiters and the size of the HTML5 players did (crossnote#716).

## What stays in the host, checked

- The wikilink helpers that find a link in the editor's text (`wikilink-helpers.ts`), `markdown-blocks.ts`, the theme pairing and the lightbox: they read the editor for the editor, not the note for the page.
- `additionalLinkSchemes` is matched without regard to case on both sides (crossnote's `isAdditionalLinkUrl`, the extension's `linkScheme`).

## Checks

- `pnpm check:all`, `pnpm build`, `pnpm test:unit`, `pnpm test:web`.
- In a real VS Code: a checkbox in the middle of a line, in a table cell, after a formula and inside code (not one), a click on each; a translation; `[[note#Heading Text]]` by alt+click and by a click in the page; a note with front matter; the wiki export in a restricted workspace; the diff preview.
