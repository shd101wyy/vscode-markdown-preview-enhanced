/* global suite, test */

/**
 * The default keybindings share their keys with the workbench and the
 * terminal (`Ctrl/Cmd+Shift+V` pastes into a terminal, `Ctrl+K` starts the
 * chords of the shell). A `when` clause that does not require the focus of an
 * editor matches while the terminal or a panel has the focus, as long as a
 * Markdown file is the active editor, and takes the key from there
 * (vscode-markdown-preview-enhanced#2522).
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const keybindings = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'),
).contributes.keybindings;

suite('keybinding when clauses', () => {
  test('every default keybinding requires the focus of an editor', () => {
    for (const { command, when } of keybindings) {
      assert.match(String(when), /^editorFocus && /, command);
    }
  });
});
