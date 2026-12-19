/* global suite, test, suiteSetup, suiteTeardown, setup, teardown */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const {
  recorder,
  setWorkspaceFolderResolver,
  setWorkspaceFolders,
  stubPlugin,
} = require('./vscode-stub');

let bundle;
let tmpFile;

function makeExtensionContext() {
  return {
    subscriptions: [],
    extensionPath: '/ext',
    globalStorageUri: { fsPath: '/ext/storage' },
  };
}

suite('a document VS Code cannot place in a folder', function () {
  this.timeout(30000);

  suiteSetup(async function () {
    const result = await esbuild.build({
      stdin: {
        contents: [
          "import * as vscode from 'vscode';",
          "export * from './src/diff-preview';",
          "export { getWorkspaceFolderUri } from './src/utils';",
          "export { default as NotebooksManager } from './src/notebooks-manager';",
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
    tmpFile = path.join(__dirname, '.diff-preview.bundle.cjs');
    fs.writeFileSync(tmpFile, result.outputFiles[0].text);
    bundle = require(tmpFile);
  });

  suiteTeardown(function () {
    if (tmpFile && fs.existsSync(tmpFile)) {
      fs.unlinkSync(tmpFile);
    }
  });

  setup(function () {
    recorder.reset();
    globalThis.__vscodeStubNotebookRefreshes = [];
    setWorkspaceFolders([]);
    setWorkspaceFolderResolver(() => undefined);
  });

  teardown(function () {
    setWorkspaceFolders([]);
    setWorkspaceFolderResolver(() => undefined);
  });

  suite('isBackingFileUri', function () {
    test('recognizes file, remote, vfs, and workspace-backed custom schemes', function () {
      const customUri = bundle.vscode.Uri.parse('memfs://repo/docs/a.md');
      setWorkspaceFolderResolver((uri) =>
        uri.scheme === 'memfs'
          ? { uri: bundle.vscode.Uri.parse('memfs://repo') }
          : undefined,
      );

      assert.strictEqual(
        bundle.isBackingFileUri(bundle.vscode.Uri.file('/outside/a.md')),
        true,
      );
      assert.strictEqual(
        bundle.isBackingFileUri(
          bundle.vscode.Uri.parse('vscode-remote://ssh-remote+box/ws/a.md'),
        ),
        true,
      );
      assert.strictEqual(
        bundle.isBackingFileUri(
          bundle.vscode.Uri.parse('vscode-vfs://github/owner/repo/a.md'),
        ),
        true,
      );
      assert.strictEqual(bundle.isBackingFileUri(customUri), true);

      assert.strictEqual(
        bundle.isBackingFileUri(
          bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD'),
        ),
        false,
      );
      assert.strictEqual(
        bundle.isBackingFileUri(
          bundle.vscode.Uri.parse('jetski-diff:///snap/a.md'),
        ),
        false,
      );
      assert.strictEqual(
        bundle.isBackingFileUri(
          bundle.vscode.Uri.from({
            scheme: 'untitled',
            authority: '',
            path: 'Untitled-1',
          }),
        ),
        false,
      );
    });
  });

  suite('virtual URI workspace & notebook safety', function () {
    test('does not match a sibling workspace folder sharing a path prefix', function () {
      const ws = { uri: bundle.vscode.Uri.file('/ws'), index: 0, name: 'ws' };
      const wsDocs = {
        uri: bundle.vscode.Uri.file('/ws-docs'),
        index: 1,
        name: 'ws-docs',
      };
      setWorkspaceFolders([ws, wsDocs]);

      const gitUri = bundle.vscode.Uri.parse(
        'git:///ws-docs/guide.md?ref=HEAD',
      );
      assert.strictEqual(
        bundle.getWorkspaceFolderUri(gitUri).toString(),
        wsDocs.uri.toString(),
      );
    });

    test('picks the most specific nested workspace folder for a virtual URI', function () {
      const root = { uri: bundle.vscode.Uri.file('/ws'), index: 0, name: 'ws' };
      const nested = {
        uri: bundle.vscode.Uri.file('/ws/docs'),
        index: 1,
        name: 'docs',
      };
      setWorkspaceFolders([root, nested]);

      const gitUri = bundle.vscode.Uri.parse(
        'git:///ws/docs/guide.md?ref=HEAD',
      );
      assert.strictEqual(
        bundle.getWorkspaceFolderUri(gitUri).toString(),
        nested.uri.toString(),
      );
    });

    test('matches a filesystem root workspace folder for a virtual URI', function () {
      const root = { uri: bundle.vscode.Uri.file('/'), index: 0, name: '/' };
      setWorkspaceFolders([root]);

      const gitUri = bundle.vscode.Uri.parse('git:///a.md?ref=HEAD');
      assert.strictEqual(
        bundle.getWorkspaceFolderUri(gitUri).toString(),
        root.uri.toString(),
      );
    });

    test('reuses the workspace notebook for virtual diff URIs and indexes the workspace', async function () {
      const folder = {
        uri: bundle.vscode.Uri.file('/ws'),
        index: 0,
        name: 'ws',
      };
      setWorkspaceFolders([folder]);
      setWorkspaceFolderResolver((uri) =>
        uri.scheme === 'file' && uri.fsPath.startsWith('/ws/')
          ? folder
          : undefined,
      );

      const manager = new bundle.NotebooksManager(makeExtensionContext());
      const fileNotebook = await manager.getNotebook(
        bundle.vscode.Uri.file('/ws/a.md'),
      );
      const gitNotebook = await manager.getNotebook(
        bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD'),
      );
      const aiNotebook = await manager.getNotebook(
        bundle.vscode.Uri.parse('jetski-diff:///snap-1/a.md'),
      );

      assert.strictEqual(gitNotebook, fileNotebook);
      assert.strictEqual(aiNotebook, fileNotebook);
      assert.strictEqual(recorder.notebookInits.length, 1);
      assert.strictEqual(recorder.notebookInits[0].notebookPath, 'file:///ws');

      await manager.getNoteBacklinks(
        bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD'),
      );
      assert.deepStrictEqual(globalThis.__vscodeStubNotebookRefreshes, [
        'ifNotLoaded',
      ]);
    });

    test('reuses a vscode-vfs workspace notebook for virtual diff URIs on the web', async function () {
      const vfsFolder = {
        uri: bundle.vscode.Uri.parse('vscode-vfs://github/owner/repo'),
        index: 0,
        name: 'repo',
      };
      setWorkspaceFolders([vfsFolder]);
      setWorkspaceFolderResolver((uri) =>
        uri.scheme === 'vscode-vfs' ? vfsFolder : undefined,
      );

      const manager = new bundle.NotebooksManager(makeExtensionContext());
      const vfsNotebook = await manager.getNotebook(
        bundle.vscode.Uri.parse('vscode-vfs://github/owner/repo/a.md'),
      );
      const gitNotebook = await manager.getNotebook(
        bundle.vscode.Uri.parse('git:///owner/repo/a.md?ref=HEAD'),
      );

      assert.strictEqual(gitNotebook, vfsNotebook);
      assert.strictEqual(recorder.notebookInits.length, 1);
      assert.strictEqual(
        recorder.notebookInits[0].notebookPath,
        'vscode-vfs://github/owner/repo',
      );
    });

    test('matches an exact workspace folder path and skips unrelated root folders', function () {
      const other = {
        uri: bundle.vscode.Uri.file('/other'),
        index: 0,
        name: 'other',
      };
      const ws = { uri: bundle.vscode.Uri.file('/ws'), index: 1, name: 'ws' };
      setWorkspaceFolders([other, ws]);

      assert.strictEqual(
        bundle
          .getWorkspaceFolderUri(bundle.vscode.Uri.parse('git:///ws?ref=HEAD'))
          .toString(),
        ws.uri.toString(),
      );
    });

    test('skips note indexing for a virtual diff URI when no workspace folder is open, while still indexing standalone files', async function () {
      const manager = new bundle.NotebooksManager(makeExtensionContext());
      const virtualUri = bundle.vscode.Uri.parse(
        'jetski-diff:///virtual-123/plan.md',
      );

      const notebook = await manager.getNotebook(virtualUri);
      assert.strictEqual(notebook.notebookPath, 'file:///virtual-123');

      await manager.getNoteBacklinks(virtualUri);
      assert.deepStrictEqual(globalThis.__vscodeStubNotebookRefreshes, []);

      // Positive control: a real standalone file with no workspace still indexes.
      await manager.getNoteBacklinks(
        bundle.vscode.Uri.file('/standalone/note.md'),
      );
      assert.deepStrictEqual(globalThis.__vscodeStubNotebookRefreshes, [
        'ifNotLoaded',
      ]);
    });
  });
});
