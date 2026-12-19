/* global suite, test, suiteSetup, suiteTeardown, setup, teardown */

/**
 * The completion of a wikilink's headings and blocks reads the note the link
 * names. It resolves the name as a click on the link does — through the
 * notebook's `processWikilink` and `resolveWikilink` — so that the case
 * transform, the default extension (`0.7.4` is a note without one, not a file
 * named so with `.4`) and the resolution of the configuration apply. The
 * notebook is a stand-in that says where a name leads; what is checked is
 * which file the completion reads.
 */

const assert = require('assert');
const path = require('path');
const fs = require('fs');
const esbuild = require('esbuild');
const {
  setWorkspaceFolderResolver,
  setWorkspaceFolders,
  setWorkspaceTrusted,
  stubPlugin,
} = require('./vscode-stub');

let bundle;
let tmpFile;

function makeExtensionContext() {
  return {
    subscriptions: [],
    extensionPath: path.join(__dirname, '..'),
    globalState: {
      get: (_key, defaultValue) => defaultValue,
      update: async () => {},
    },
    workspaceState: {
      get: (_key, defaultValue) => defaultValue,
      update: async () => {},
    },
  };
}

/** A document whose cursor is after `textBeforeCursor` on its first line. */
function documentWith(textBeforeCursor) {
  return {
    uri: bundle.vscode.Uri.file('/ws/a.md'),
    lineAt: () => ({ text: textBeforeCursor }),
  };
}

suite('the completion of a wikilink reads the note a click opens', function () {
  this.timeout(30000);
  let read;
  let provider;

  suiteSetup(async function () {
    const result = await esbuild.build({
      stdin: {
        contents: [
          "import * as vscode from 'vscode';",
          'export { vscode };',
          "export { WikilinkCompletionProvider } from './src/block-id-completion-provider';",
          "export { default as NotebooksManager } from './src/notebooks-manager';",
        ].join('\n'),
        resolveDir: path.join(__dirname, '..'),
        loader: 'ts',
      },
      bundle: true,
      platform: 'node',
      format: 'cjs',
      target: 'node18',
      write: false,
      logLevel: 'silent',
      plugins: [stubPlugin()],
    });
    tmpFile = path.join(
      __dirname,
      '.wikilink-completion-resolution.bundle.cjs',
    );
    fs.writeFileSync(tmpFile, result.outputFiles[0].text);
    bundle = require(tmpFile);
  });

  suiteTeardown(function () {
    if (tmpFile && fs.existsSync(tmpFile)) {
      fs.unlinkSync(tmpFile);
    }
  });

  setup(function () {
    const ws = bundle.vscode.Uri.file('/ws');
    setWorkspaceFolders([{ uri: ws, name: 'ws', index: 0 }]);
    setWorkspaceFolderResolver(() => ({ uri: ws, name: 'ws', index: 0 }));
    setWorkspaceTrusted(true);
    // The notebook: every name gains `.md` and lies in `notes/`.
    globalThis.__crossnoteStubNotebookInit = (args, init) => {
      const notebook = init(args);
      notebook.notebookPath = { fsPath: '/ws' };
      notebook.processWikilink = (name) => ({ link: `${name}.md` });
      notebook.resolveWikilink = (fileName) => `notes/${fileName}`;
      return notebook;
    };
    read = [];
    globalThis.__vscodeStubFsReadFile = async (uri) => {
      read.push(uri.toString());
      return new TextEncoder().encode('# Heading\n\nbody ^abc\n');
    };
    provider = new bundle.WikilinkCompletionProvider(
      new bundle.NotebooksManager(makeExtensionContext()),
    );
  });

  teardown(function () {
    provider.dispose();
    globalThis.__crossnoteStubNotebookInit = undefined;
    globalThis.__vscodeStubFsReadFile = undefined;
  });

  test('the headings of `[[0.7.4#` are read from the note the notebook names', async function () {
    const items = await provider.provideCompletionItems(
      documentWith('see [[0.7.4#'),
      new bundle.vscode.Position(0, 12),
    );
    assert.deepStrictEqual(read, ['file:///ws/notes/0.7.4.md']);
    assert.deepStrictEqual(
      items.map((item) => item.insertText),
      ['heading'],
    );
  });

  test('the blocks of `[[0.7.4^` are read from the same note', async function () {
    const items = await provider.provideCompletionItems(
      documentWith('see [[0.7.4^'),
      new bundle.vscode.Position(0, 12),
    );
    assert.deepStrictEqual(read, ['file:///ws/notes/0.7.4.md']);
    assert.deepStrictEqual(
      items.map((item) => item.insertText),
      ['abc'],
    );
  });
});
