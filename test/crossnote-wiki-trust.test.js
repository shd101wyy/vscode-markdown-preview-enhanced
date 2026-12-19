/* global suite, test, suiteSetup, suiteTeardown, setup */

/**
 * The wiki export reads the `.crossnote` directory of the workspace and
 * follows a note to the files it names, as a preview does for a workspace the
 * user vouches for. crossnote takes a `trusted` option; the extension hands
 * over the trust of the workspace, so that the wiki built from a workspace in
 * Restricted Mode refuses what its preview refuses. The build itself is
 * crossnote's; what is checked here is what the extension asks for.
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const esbuild = require('esbuild');
const {
  recorder,
  setWorkspaceFolders,
  setWorkspaceTrusted,
  stubPlugin,
} = require('./vscode-stub');

let bundle;
let tmpFile;
let extensionDir;

suite('the wiki export takes the trust of the workspace', function () {
  this.timeout(30000);

  suiteSetup(async function () {
    const result = await esbuild.build({
      stdin: {
        contents: [
          "import * as vscode from 'vscode';",
          'export { vscode };',
          "export { buildWikiHTML, isBuildWikiSupported } from './src/crossnote-wiki';",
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
    extensionDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mpe-wiki-trust-'));
    tmpFile = path.join(__dirname, '.crossnote-wiki-trust.bundle.cjs');
    fs.writeFileSync(tmpFile, result.outputFiles[0].text);
    bundle = require(tmpFile);
  });

  suiteTeardown(function () {
    if (tmpFile && fs.existsSync(tmpFile)) {
      fs.unlinkSync(tmpFile);
    }
    if (extensionDir) {
      fs.rmSync(extensionDir, { recursive: true, force: true });
    }
  });

  setup(function () {
    recorder.buildWikis = [];
    setWorkspaceFolders([
      { uri: bundle.vscode.Uri.file('/ws'), name: 'ws', index: 0 },
    ]);
  });

  test('tells crossnote the user does not vouch for the files of the workspace', async function () {
    setWorkspaceTrusted(false);
    await bundle.buildWikiHTML({
      subscriptions: [],
      extensionPath: extensionDir,
    });
    assert.strictEqual(recorder.buildWikis.length, 1);
    assert.strictEqual(recorder.buildWikis[0].trusted, false);
  });

  test('tells crossnote the user vouches for a trusted workspace', async function () {
    setWorkspaceTrusted(true);
    await bundle.buildWikiHTML({
      subscriptions: [],
      extensionPath: extensionDir,
    });
    assert.strictEqual(recorder.buildWikis.at(-1).trusted, true);
  });
});
