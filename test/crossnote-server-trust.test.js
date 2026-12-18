/* global suite, test, suiteSetup, suiteTeardown, setup */

/**
 * The crossnote server is a program of its own: it reads the `.crossnote`
 * directory of the workspace as it would for one the user vouches for, and
 * serves the folder over HTTP. In a workspace that is not trusted it is
 * therefore not started, and one that runs is stopped when trust is taken
 * back. The child it starts is a stand-in (`recorder.spawns`): nothing is
 * spawned.
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const esbuild = require('esbuild');
const {
  recorder,
  setConfigurationScopes,
  setWorkspaceFolders,
  setWorkspaceTrusted,
  stubPlugin,
} = require('./vscode-stub');

let bundle;
let tmpFile;
let extensionDir;
let children;

function makeUri(fsPath) {
  return {
    scheme: 'file',
    authority: '',
    path: fsPath,
    query: '',
    fragment: '',
    fsPath,
    with() {
      return this;
    },
    toString() {
      return `file://${fsPath}`;
    },
  };
}

// The server is started from the CLI bundle the extension was built with.
function makeExtensionContext() {
  return { subscriptions: [], extensionPath: extensionDir };
}

suite('the crossnote server in a workspace that is not trusted', function () {
  this.timeout(30000);

  suiteSetup(async function () {
    const result = await esbuild.build({
      stdin: {
        contents:
          "export {\n            startCrossnoteServer,\n            syncCrossnoteServerTrust,\n            isCrossnoteServerRunning,\n            disposeCrossnoteServer,\n          } from './src/crossnote-server';\n",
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
    extensionDir = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mpe-crossnote-server-trust-'),
    );
    fs.mkdirSync(path.join(extensionDir, 'out', 'native'), { recursive: true });
    fs.writeFileSync(
      path.join(extensionDir, 'out', 'native', 'crossnote-serve.js'),
      '',
    );
    tmpFile = path.join(__dirname, '.crossnote-server-trust.bundle.cjs');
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

  // The server's state is the bundle's, so each test starts with none running.
  setup(function () {
    bundle.disposeCrossnoteServer();
    recorder.warnings.length = 0;
    children = recorder.spawns;
    children.length = 0;
    setConfigurationScopes({ global: { crossnoteServePort: 3456 } });
    setWorkspaceFolders([{ uri: makeUri('/ws'), name: 'ws', index: 0 }]);
    setWorkspaceTrusted(true);
  });

  test('is not started, and the user is told why', async function () {
    setWorkspaceTrusted(false);
    await bundle.startCrossnoteServer(makeExtensionContext());
    assert.strictEqual(children.length, 0);
    assert.strictEqual(recorder.warnings.length, 1);
    assert.ok(
      /not started in a workspace that is not trusted/.test(
        recorder.warnings[0],
      ),
      recorder.warnings[0],
    );
  });

  test('is started for the folders of a workspace the user trusts', async function () {
    await bundle.startCrossnoteServer(makeExtensionContext());
    assert.strictEqual(children.length, 1);
    const argv = children[0].args[1];
    assert.deepStrictEqual(argv.slice(0, 2), [
      path.join(extensionDir, 'out', 'native', 'crossnote-serve.js'),
      'serve',
    ]);
    for (const argument of ['/ws', '--vscode', '--json', '--port', '3456']) {
      assert.ok(argv.includes(argument), argv.join(' '));
    }
    assert.strictEqual(children[0].args[2].env.ELECTRON_RUN_AS_NODE, '1');
    assert.strictEqual(recorder.warnings.length, 0);
  });

  test('is stopped when trust is taken back, and kept while it stands', async function () {
    await bundle.startCrossnoteServer(makeExtensionContext());
    assert.strictEqual(bundle.isCrossnoteServerRunning(), true);
    bundle.syncCrossnoteServerTrust();
    assert.strictEqual(children[0].killed, false);

    setWorkspaceTrusted(false);
    bundle.syncCrossnoteServerTrust();
    assert.strictEqual(children[0].killed, true);
    assert.strictEqual(bundle.isCrossnoteServerRunning(), false);
  });
});
