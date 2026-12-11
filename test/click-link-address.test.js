/* global suite, test, suiteSetup, suiteTeardown, setup, teardown */

/**
 * Unit tests for the address a clicked link brings back from the preview
 * (`clickTagA` in src/extension-common.ts).
 *
 * The engine gives a local file of a note to the page through VS Code's
 * webview resource endpoint, whose host carries the scheme and the authority
 * of the file system: `file+.vscode-resource.vscode-cdn.net` for a file on
 * disk, `vscode-vfs+github.vscode-resource.vscode-cdn.net` for the folder of
 * a GitHub repository in the web extension. The host was decoded for `file+…`
 * only, so in the web extension the link lost the folder of its file system
 * (`vscode-vfs:///…` for `vscode-vfs://github/…`), which is no file of the
 * workspace. Compiled on the fly with esbuild like the other tests.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const {
  recorder,
  stubPlugin,
  setWorkspaceFolderResolver,
  setMarkdownEngine,
  setConfiguration,
  setOpenTextDocumentResolver,
} = require('./vscode-stub');

const CDN = '.vscode-resource.vscode-cdn.net';

let bundle;
let tmpFile;
/** The URIs `openTextDocument` was asked for. */
let opened;
/** The editor `showTextDocument` returned. */
let shownEditor;

suite('the address of a link clicked in the preview', function () {
  this.timeout(30000);

  suiteSetup(async function () {
    const result = await esbuild.build({
      stdin: {
        contents: [
          "import * as vscode from 'vscode';",
          "export { initExtensionCommon } from './src/extension-common';",
          'export { vscode };',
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
    tmpFile = path.join(__dirname, '.click-link-address.bundle.cjs');
    fs.writeFileSync(tmpFile, result.outputFiles[0].text);
    bundle = require(tmpFile);
  });

  suiteTeardown(function () {
    setOpenTextDocumentResolver(undefined);
    setConfiguration({});
    delete globalThis.__vscodeStubShowTextDocument;
    delete globalThis.__vscodeStubFsStat;
    if (tmpFile && fs.existsSync(tmpFile)) {
      fs.unlinkSync(tmpFile);
    }
  });

  // The commands are registered by the activation, which the reset undoes.
  setup(async function () {
    recorder.reset();
    opened = [];
    shownEditor = undefined;
    globalThis.__vscodeStubTabGroups = [];
    // Every file the links name exists.
    globalThis.__vscodeStubFsStat = async () => ({ type: 1 });
    setOpenTextDocumentResolver(async (uri) => {
      opened.push(uri.toString());
      return makeDocument(uri, '# a\n\nparagraph\n');
    });
    globalThis.__vscodeStubShowTextDocument = (_document, editor) => {
      // A real editor shows its document from its first line.
      editor.selection = { active: { line: 0 } };
      shownEditor = editor;
      return editor;
    };
    setWorkspaceFolderResolver(() => ({ uri: bundle.vscode.Uri.file('/ws') }));
    setConfiguration({});
    setMarkdownEngine();
    await bundle.initExtensionCommon(makeExtensionContext());
  });

  /** The page posts the click: the address percent-encoded, with the scheme of the note. */
  async function click(href, scheme) {
    const handler = recorder.commands.get('_crossnote.clickTagA');
    assert.ok(handler, '_crossnote.clickTagA is registered');
    await handler({
      uri: `${scheme}:///ws/a.md`,
      href: encodeURIComponent(href),
      scheme,
    });
  }

  test('a link of the desktop preview is a file on disk', async function () {
    await click(`https://file+${CDN}/home/user/notes/a.md`, 'file');
    assert.deepStrictEqual(opened, ['file:///home/user/notes/a.md']);
    assert.strictEqual(
      shownEditor.document.uri.toString(),
      'file:///home/user/notes/a.md',
    );
    assert.strictEqual(
      recorder.shownDocuments[0].options.viewColumn,
      bundle.vscode.ViewColumn.One,
    );
  });

  test('the authority of a folder on a remote host is decoded', async function () {
    await click(
      `https://file+ssh-002dremote-002bhost${CDN}/home/user/a.md`,
      'file',
    );
    assert.deepStrictEqual(opened, ['file://ssh-remote+host/home/user/a.md']);
  });

  test('a link of the web preview is a file of its own file system', async function () {
    await click(
      `https://vscode-vfs+github${CDN}/owner/repo/notes/a.md`,
      'vscode-vfs',
    );
    assert.deepStrictEqual(opened, [
      'vscode-vfs://github/owner/repo/notes/a.md',
    ]);
    assert.strictEqual(
      recorder.shownDocuments[0].options.viewColumn,
      bundle.vscode.ViewColumn.One,
    );
  });

  test('the encoded authority of a file system is decoded', async function () {
    await click(
      `https://vscode-remote+ssh-002dremote${CDN}/home/user/a.md`,
      'vscode-remote',
    );
    assert.deepStrictEqual(opened, [
      'vscode-remote://ssh-remote/home/user/a.md',
    ]);
  });

  test('a link of the preview of a remote window is a file of the remote host', async function () {
    // The extension runs on the remote host (WSL, SSH, a container), where
    // the note is a `file:` URI; VS Code gives that file to the page as
    // `vscode-remote+<authority of the window>`, and lowercases the authority.
    await click(
      `https://vscode-remote+wsl-002bubuntu${CDN}/home/user/notes/a.md`,
      'file',
    );
    assert.deepStrictEqual(opened, ['file:///home/user/notes/a.md']);
    assert.strictEqual(
      shownEditor.document.uri.toString(),
      'file:///home/user/notes/a.md',
    );
  });

  test('an office file of a remote window is handed on as a file of the remote host', async function () {
    await click(
      `https://vscode-remote+wsl-002bubuntu${CDN}/home/user/notes/a.pdf`,
      'file',
    );
    assert.deepStrictEqual(opened, []);
    assert.deepStrictEqual(recorder.openedFiles, [
      ['file:///home/user/notes/a.pdf'],
    ]);
  });

  test('a line reference stays out of the document and goes to the editor', async function () {
    await click(
      `https://vscode-vfs+github${CDN}/owner/repo/a.md#L3`,
      'vscode-vfs',
    );
    assert.deepStrictEqual(opened, ['vscode-vfs://github/owner/repo/a.md']);
    assert.strictEqual(shownEditor.selection.active.line, 2);
  });

  test('a web address is opened by VS Code, as before', async function () {
    await click('https://example.com/page', 'file');
    assert.deepStrictEqual(opened, []);
    // (The activation runs a few `setContext` commands of its own.)
    assert.deepStrictEqual(
      recorder.executedCommands
        .filter(({ id }) => id === 'vscode.open')
        .map(({ id, args }) => [id, ...args.map(String)]),
      [['vscode.open', 'https://example.com/page']],
    );
  });

  test('another resource host without a scheme is a file on disk, as before', async function () {
    await click('https://example.vscode-cdn.net/notes/a.md', 'file');
    assert.deepStrictEqual(opened, ['file:///notes/a.md']);
  });
});

function makeDocument(uri, text) {
  return {
    uri,
    fileName: uri.fsPath,
    languageId: 'markdown',
    isDirty: false,
    lineCount: text.split('\n').length,
    getText: () => text,
  };
}

function makeExtensionContext() {
  return {
    subscriptions: [],
    extensionUri: bundle.vscode.Uri.file('/ext'),
    extensionPath: '/ext',
    extensionMode: 1,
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
