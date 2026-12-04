/* global suite, test, suiteSetup, suiteTeardown, setup, teardown */

/**
 * Unit tests for how a local file of a note reaches the preview
 * (`asCrossnoteWebviewPanel` in src/preview-provider.ts).
 *
 * Crossnote resolves the local file of a note to a path and asks for the
 * webview URI of `vscode.Uri.file(path)`. On the web the workspace is on a
 * file system of its own (`vscode-vfs:`, `vscode-remote:`, …), which a `file:`
 * URI does not name: the image asked for this way did not load. Compiled on
 * the fly with esbuild like the other tests.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const { stubPlugin } = require('./vscode-stub');

const WEB = 'IS_VSCODE_WEB_EXTENSION';

let asCrossnoteWebviewPanel;
let Uri;
let tmpFile;

suite('a local file of a note in the preview', function () {
  this.timeout(30000);

  suiteSetup(async function () {
    const result = await esbuild.build({
      stdin: {
        contents: [
          "import * as vscode from 'vscode';",
          "export { asCrossnoteWebviewPanel } from './src/preview-provider';",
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
    tmpFile = path.join(__dirname, '.preview-local-files.bundle.cjs');
    fs.writeFileSync(tmpFile, result.outputFiles[0].text);
    ({
      asCrossnoteWebviewPanel,
      vscode: { Uri },
    } = require(tmpFile));
  });

  suiteTeardown(function () {
    delete process.env[WEB];
    if (tmpFile && fs.existsSync(tmpFile)) {
      fs.unlinkSync(tmpFile);
    }
  });

  /**
   * A preview surface that notes the URIs it is asked to load, and answers
   * each with itself.
   */
  function surface() {
    const asked = [];
    return {
      asked,
      webview: {
        asWebviewUri: (uri) => {
          asked.push(uri.toString());
          return uri;
        },
      },
    };
  }

  test('on the desktop the surface is given as it is, and a path stays a file', function () {
    delete process.env[WEB];
    const panel = surface();
    assert.strictEqual(
      asCrossnoteWebviewPanel(panel, Uri.file('/ws/a.md')),
      panel,
    );
    panel.webview.asWebviewUri(Uri.file('/ws/img/p.png'));
    assert.deepStrictEqual(panel.asked, ['file:///ws/img/p.png']);
  });

  test('on the web a path is put on the file system of the note', function () {
    process.env[WEB] = 'true';
    const source = Uri.parse('vscode-vfs://github/owner/repo/notes/a.md');
    const panel = surface();
    asCrossnoteWebviewPanel(panel, source).webview.asWebviewUri(
      Uri.file('/notes/img/p.png'),
    );
    assert.deepStrictEqual(panel.asked, [
      'vscode-vfs://github/notes/img/p.png',
    ]);
  });

  test('on the web the file of a workspace that is on disk stays a file', function () {
    process.env[WEB] = 'true';
    const panel = surface();
    assert.strictEqual(
      asCrossnoteWebviewPanel(panel, Uri.file('/ws/a.md')),
      panel,
    );
    panel.webview.asWebviewUri(Uri.file('/ws/img/p.png'));
    assert.deepStrictEqual(panel.asked, ['file:///ws/img/p.png']);
  });

  test('a URI that is not a path is handed on as it is', function () {
    process.env[WEB] = 'true';
    const source = Uri.parse('vscode-vfs://github/owner/repo/notes/a.md');
    const panel = surface();
    const script = Uri.parse('https://cdn.example.com/crossnote/preview.js');
    asCrossnoteWebviewPanel(panel, source).webview.asWebviewUri(script);
    assert.deepStrictEqual(panel.asked, [script.toString()]);
  });
});
