/* global suite, test, suiteSetup, suiteTeardown, setup, teardown */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const {
  recorder,
  stubPlugin,
  setActiveTextEditor,
  setConfiguration,
  setTabGroups,
  setTextDocuments,
  setWorkspaceFolderResolver,
  setWorkspaceFolders,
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

function makeDocument(uri, languageId = 'markdown') {
  return {
    uri,
    fileName: uri.fsPath,
    languageId,
    getText: () => '',
  };
}

function makeDiffTabGroup(original, modified, isActive = true) {
  return {
    isActive,
    activeTab: {
      input: new bundle.vscode.TabInputTextDiff(original, modified),
    },
    tabs: [
      {
        input: new bundle.vscode.TabInputTextDiff(original, modified),
      },
    ],
  };
}

suite('diff-preview helpers & virtual URI handling', function () {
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
    setConfiguration({});
    setWorkspaceFolders([]);
    setWorkspaceFolderResolver(() => undefined);
    setActiveTextEditor(undefined);
    setTextDocuments([]);
    setTabGroups([]);
  });

  teardown(function () {
    setConfiguration({});
    setWorkspaceFolders([]);
    setWorkspaceFolderResolver(() => undefined);
    setActiveTextEditor(undefined);
    setTextDocuments([]);
    setTabGroups([]);
  });

  suite('isSameDiffDocumentUri & getDiffPairSide', function () {
    test('distinguishes two revisions of the same path by query', function () {
      const older = bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD~1');
      const newer = bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD');

      assert.strictEqual(bundle.isSameDiffDocumentUri(older, newer), false);
      assert.strictEqual(bundle.isSameDiffDocumentUri(older, older), true);
    });

    test('ignores fragments while preserving query and normalizing authority case', function () {
      const a = bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD#intro');
      const b = bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD#summary');
      assert.strictEqual(bundle.isSameDiffDocumentUri(a, b), true);

      const uncUpper = bundle.vscode.Uri.parse('file://NAS01/share/a.md');
      const uncLower = bundle.vscode.Uri.parse('file://nas01/share/a.md');
      assert.strictEqual(
        bundle.isSameDiffDocumentUri(uncUpper, uncLower),
        true,
      );
    });

    test('identifies modified, original, and unrelated URIs on a diff pair', function () {
      const originalUri = bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD~1');
      const modifiedUri = bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD');
      const pair = { originalUri, modifiedUri, anchorUri: modifiedUri };

      assert.strictEqual(
        bundle.getDiffPairSide(
          pair,
          bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD#heading'),
        ),
        'modified',
      );
      assert.strictEqual(bundle.getDiffPairSide(pair, originalUri), 'original');
      assert.strictEqual(
        bundle.getDiffPairSide(
          pair,
          bundle.vscode.Uri.parse('git:///ws/a.md?ref=OTHER'),
        ),
        undefined,
      );
    });
  });

  suite('isBackingFileUri & resolveDiffAnchorUri', function () {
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

    test('prefers backing modified, then backing original, then non-empty virtual path', function () {
      const fileOrig = bundle.vscode.Uri.file('/ws/old.md');
      const fileMod = bundle.vscode.Uri.file('/ws/new.md');
      const gitOrig = bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD');
      const gitMod = bundle.vscode.Uri.parse('git:///ws/a.md?ref=WORK');
      const untitledMod = bundle.vscode.Uri.from({
        scheme: 'untitled',
        authority: '',
        path: 'Untitled-1',
      });
      const emptyMod = bundle.vscode.Uri.from({
        scheme: 'empty',
        authority: '',
        path: '',
      });
      const rootOnlyMod = bundle.vscode.Uri.from({
        scheme: 'empty',
        authority: '',
        path: '/',
      });

      assert.strictEqual(
        bundle.resolveDiffAnchorUri(fileOrig, fileMod),
        fileMod,
      );
      assert.strictEqual(
        bundle.resolveDiffAnchorUri(gitOrig, fileMod),
        fileMod,
      );
      assert.strictEqual(
        bundle.resolveDiffAnchorUri(fileOrig, untitledMod),
        fileOrig,
      );
      assert.strictEqual(bundle.resolveDiffAnchorUri(gitOrig, gitMod), gitMod);
      assert.strictEqual(
        bundle.resolveDiffAnchorUri(gitOrig, emptyMod),
        gitOrig,
      );
      assert.strictEqual(
        bundle.resolveDiffAnchorUri(gitOrig, rootOnlyMod),
        gitOrig,
      );
    });
  });

  suite('resolveActiveDiffPair', function () {
    test('resolves a Git working-tree diff from vscode.window.tabGroups', function () {
      const original = bundle.vscode.Uri.parse('git:///ws/doc.md?ref=HEAD');
      const modified = bundle.vscode.Uri.file('/ws/doc.md');
      setTabGroups([makeDiffTabGroup(original, modified)]);

      const pair = bundle.resolveActiveDiffPair();
      assert.deepStrictEqual(pair, {
        originalUri: original,
        modifiedUri: modified,
        anchorUri: modified,
      });
    });

    test('resolves an AI virtual diff and a VS Code for the Web diff', function () {
      const aiOriginal = bundle.vscode.Uri.parse(
        'jetski-diff:///snap-1/plan.md',
      );
      const localModified = bundle.vscode.Uri.file('/ws/plan.md');
      setTabGroups([makeDiffTabGroup(aiOriginal, localModified)]);
      assert.strictEqual(
        bundle.resolveActiveDiffPair()?.anchorUri,
        localModified,
      );

      const webOriginal = bundle.vscode.Uri.parse(
        'git:///repo/guide.md?ref=HEAD',
      );
      const webModified = bundle.vscode.Uri.parse(
        'vscode-vfs://github/owner/repo/guide.md',
      );
      setTabGroups([makeDiffTabGroup(webOriginal, webModified)]);
      assert.strictEqual(
        bundle.resolveActiveDiffPair()?.anchorUri,
        webModified,
      );
    });

    test('returns undefined for non-diff active tabs or empty tab groups', function () {
      assert.strictEqual(bundle.resolveActiveDiffPair(), undefined);

      setTabGroups([
        {
          isActive: true,
          activeTab: {
            input: new bundle.vscode.TabInputText(
              bundle.vscode.Uri.file('/ws/a.md'),
            ),
          },
          tabs: [],
        },
      ]);
      assert.strictEqual(bundle.resolveActiveDiffPair(), undefined);

      setTabGroups([
        {
          isActive: true,
          activeTab: {
            input: new bundle.vscode.TabInputCustom(
              bundle.vscode.Uri.file('/ws/a.md'),
              'markdown-preview-enhanced',
            ),
          },
          tabs: [],
        },
      ]);
      assert.strictEqual(bundle.resolveActiveDiffPair(), undefined);
    });

    test('returns undefined for non-Markdown diffs and accepts renames with one Markdown side', function () {
      setTabGroups([
        makeDiffTabGroup(
          bundle.vscode.Uri.parse('git:///ws/app.ts?ref=HEAD'),
          bundle.vscode.Uri.file('/ws/app.ts'),
        ),
      ]);
      assert.strictEqual(bundle.resolveActiveDiffPair(), undefined);

      const txtOrig = bundle.vscode.Uri.parse('git:///ws/notes.txt?ref=HEAD');
      const mdMod = bundle.vscode.Uri.file('/ws/notes.md');
      setTabGroups([makeDiffTabGroup(txtOrig, mdMod)]);
      assert.strictEqual(bundle.resolveActiveDiffPair()?.anchorUri, mdMod);

      const mdOrig = bundle.vscode.Uri.parse('git:///ws/notes.md?ref=HEAD');
      const txtMod = bundle.vscode.Uri.file('/ws/notes.txt');
      setTabGroups([makeDiffTabGroup(mdOrig, txtMod)]);
      assert.strictEqual(bundle.resolveActiveDiffPair()?.anchorUri, txtMod);
    });

    test('recognizes extensionless or untitled Markdown documents from open documents and active editor', function () {
      const left = bundle.vscode.Uri.from({
        scheme: 'untitled',
        authority: '',
        path: 'Untitled-1',
      });
      const right = bundle.vscode.Uri.from({
        scheme: 'untitled',
        authority: '',
        path: 'Untitled-2',
      });
      setTabGroups([makeDiffTabGroup(left, right)]);

      assert.strictEqual(bundle.resolveActiveDiffPair(), undefined);

      setTextDocuments([makeDocument(left, 'markdown')]);
      assert.strictEqual(bundle.resolveActiveDiffPair()?.anchorUri, right);

      setTextDocuments([]);
      setActiveTextEditor({ document: makeDocument(right, 'quarto') });
      assert.strictEqual(bundle.resolveActiveDiffPair()?.anchorUri, right);
    });

    test('respects configured markdownFileExtensions and case-insensitive extensions', function () {
      const upperOriginal = bundle.vscode.Uri.parse(
        'git:///ws/README.MD?ref=HEAD',
      );
      const upperModified = bundle.vscode.Uri.file('/ws/README.MD');
      setTabGroups([makeDiffTabGroup(upperOriginal, upperModified)]);
      assert.strictEqual(
        bundle.resolveActiveDiffPair()?.anchorUri,
        upperModified,
      );

      const original = bundle.vscode.Uri.parse(
        'git:///ws/note.custommd?ref=HEAD',
      );
      const modified = bundle.vscode.Uri.file('/ws/note.custommd');
      setTabGroups([makeDiffTabGroup(original, modified)]);

      assert.strictEqual(bundle.resolveActiveDiffPair(), undefined);

      setConfiguration({ markdownFileExtensions: ['.custommd'] });
      assert.strictEqual(bundle.resolveActiveDiffPair()?.anchorUri, modified);

      // Explicit config without `.md` should not match `.md` by extension.
      setTabGroups([
        makeDiffTabGroup(
          bundle.vscode.Uri.parse('git:///ws/plain.md?ref=HEAD'),
          bundle.vscode.Uri.file('/ws/plain.md'),
        ),
      ]);
      assert.strictEqual(bundle.resolveActiveDiffPair(), undefined);
    });

    test('rejects diffs involving MPE own virtual scheme on either side', function () {
      const ownUri = bundle.vscode.Uri.parse(
        'markdown-preview-enhanced:///ws/a.md',
      );
      const fileUri = bundle.vscode.Uri.file('/ws/a.md');

      setTabGroups([makeDiffTabGroup(ownUri, fileUri)]);
      assert.strictEqual(bundle.resolveActiveDiffPair(), undefined);

      setTabGroups([makeDiffTabGroup(fileUri, ownUri)]);
      assert.strictEqual(bundle.resolveActiveDiffPair(), undefined);
    });

    test('matches explicit targetUri against either diff side and rejects unrelated URIs', function () {
      const original = bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD');
      const modified = bundle.vscode.Uri.file('/ws/a.md');
      setTabGroups([makeDiffTabGroup(original, modified)]);

      assert.strictEqual(
        bundle.resolveActiveDiffPair(
          bundle.vscode.Uri.parse('file:///ws/a.md#section'),
        )?.anchorUri,
        modified,
      );
      assert.strictEqual(
        bundle.resolveActiveDiffPair(original)?.anchorUri,
        modified,
      );
      assert.strictEqual(
        bundle.resolveActiveDiffPair(bundle.vscode.Uri.file('/ws/other.md')),
        undefined,
      );
      assert.strictEqual(
        bundle.resolveActiveDiffPair(
          bundle.vscode.Uri.parse('git:///ws/a.md?ref=OTHER'),
        ),
        undefined,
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
