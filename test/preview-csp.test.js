/* global suite, test, suiteSetup, suiteTeardown */

/**
 * Unit tests for the Content-Security-Policy of the preview webview
 * (`buildPreviewCSP` in src/preview-provider.ts).
 *
 * The web extension in dev mode (`node build.js --web-dev`) loads crossnote's
 * files from the local server that `run-in-browser` starts, over plain HTTP;
 * the shipped extension loads them over HTTPS. Compiled on the fly with
 * esbuild like the other tests.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const { stubPlugin } = require('./vscode-stub');

const DEV_MODE = 'IS_VSCODE_WEB_EXTENSION_DEV_MODE';

let buildPreviewCSP;
let tmpFile;

const surface = () => ({
  webview: { cspSource: 'https://file+.vscode-resource.vscode-cdn.net/' },
});

/** The policy of a preview of a note of the given URI scheme. */
const policy = (sourceScheme) => buildPreviewCSP(surface(), sourceScheme);

/** The sources a directive of a policy allows: `script-src A B` → `['A', 'B']`. */
const sources = (csp, name) => {
  const directive = csp.split('; ').find((part) => part.startsWith(`${name} `));
  assert.ok(directive, `${name} is in the policy`);
  return directive.slice(name.length + 1).split(' ');
};

suite('the Content-Security-Policy of the preview webview', function () {
  this.timeout(30000);

  suiteSetup(async function () {
    const result = await esbuild.build({
      stdin: {
        contents: "export { buildPreviewCSP } from './src/preview-provider';",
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
    tmpFile = path.join(__dirname, '.preview-csp.bundle.cjs');
    fs.writeFileSync(tmpFile, result.outputFiles[0].text);
    buildPreviewCSP = require(tmpFile).buildPreviewCSP;
  });

  suiteTeardown(function () {
    delete process.env[DEV_MODE];
    if (tmpFile && fs.existsSync(tmpFile)) {
      fs.unlinkSync(tmpFile);
    }
  });

  test('the shipped extension loads scripts and styles from the webview and over HTTPS only', function () {
    delete process.env[DEV_MODE];
    const csp = policy('file');
    assert.ok(!csp.includes('http:'), csp);
    assert.deepStrictEqual(sources(csp, 'script-src'), [
      surface().webview.cspSource,
      'https:',
      "'unsafe-inline'",
    ]);
    assert.deepStrictEqual(sources(csp, 'style-src'), [
      surface().webview.cspSource,
      'https:',
      'data:',
      "'unsafe-inline'",
    ]);
    assert.deepStrictEqual(sources(csp, 'object-src'), ["'none'"]);
    assert.deepStrictEqual(sources(csp, 'form-action'), ["'none'"]);
  });

  test('the note itself is allowed as the base URI, by the scheme of the file system it is on', function () {
    delete process.env[DEV_MODE];
    // On the web the workspace's files are on a file system of its own: without
    // its scheme, the `<base>` of the page is refused and relative links and
    // images do not resolve against the note.
    assert.deepStrictEqual(sources(policy('vscode-vfs'), 'base-uri'), [
      surface().webview.cspSource,
      'https:',
      'file:',
      'vscode-vfs:',
    ]);
    assert.ok(!policy('vscode-remote').includes('http:'));
  });

  test('in the dev mode of the web extension the local server of crossnote is allowed, and nothing else changes', function () {
    process.env[DEV_MODE] = 'true';
    const csp = policy('file');
    const devServer = 'http://localhost:6789';
    for (const name of [
      'script-src',
      'style-src',
      'font-src',
      'connect-src',
      'worker-src',
      'base-uri',
    ]) {
      assert.ok(
        sources(csp, name).includes(devServer),
        `${name} allows ${devServer}: ${csp}`,
      );
    }
    assert.deepStrictEqual(sources(csp, 'script-src'), [
      surface().webview.cspSource,
      'https:',
      devServer,
      "'unsafe-inline'",
    ]);
    assert.deepStrictEqual(sources(csp, 'frame-src'), [
      'https:',
      'file:',
      'data:',
      'blob:',
    ]);
    assert.deepStrictEqual(sources(csp, 'object-src'), ["'none'"]);
    assert.deepStrictEqual(sources(csp, 'form-action'), ["'none'"]);
  });
});
