/* global suite, test, suiteSetup, suiteTeardown, teardown */

/**
 * The notebook's filesystem (`wrapVSCodeFSAsApi`) is created with the
 * workspace folder's scheme and authority, so the files of a workspace on a
 * remote or virtual filesystem resolve there. A Windows drive path is always
 * local, though: in a workspace opened as `\\wsl.localhost\Ubuntu\...` (the
 * authority `wsl.localhost`), the extension's own styles read for an HTML
 * export live on the local drive (`C:\Users\...\extensions\...`), and
 * overlaying the workspace authority turned them into
 * `file://wsl.localhost/c:/...`, which does not exist, so the export shipped
 * without its theme.
 *
 * Every other path keeps taking the workspace's authority as before.
 *
 * Note: the stub's `Uri.file` splits a backslash UNC path into authority and
 * path on every platform, as the real `vscode.Uri.file` does on Windows.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const { stubPlugin, setFileReader } = require('./vscode-stub');

let bundle;
let tmpFile;

/** The URI `readFile` hands to `vscode.workspace.fs`, as a string. */
async function uriReadFor(fsApi, filePath) {
  let read;
  setFileReader((uri) => {
    read = uri;
    return new Uint8Array();
  });
  await fsApi.readFile(filePath);
  return read.toString();
}

suite('notebook filesystem URIs', function () {
  this.timeout(30000);

  suiteSetup(async function () {
    const result = await esbuild.build({
      stdin: {
        contents: "export { wrapVSCodeFSAsApi } from './src/vscode-fs';",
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
    tmpFile = path.join(__dirname, '.vscode-fs.bundle.cjs');
    fs.writeFileSync(tmpFile, result.outputFiles[0].text);
    bundle = require(tmpFile);
  });

  suiteTeardown(function () {
    if (tmpFile && fs.existsSync(tmpFile)) {
      fs.unlinkSync(tmpFile);
    }
  });

  teardown(function () {
    setFileReader(undefined);
  });

  test('a drive path stays local in a workspace opened over UNC', async function () {
    const fsApi = bundle.wrapVSCodeFSAsApi('file', 'wsl.localhost');
    assert.strictEqual(
      await uriReadFor(
        fsApi,
        'C:\\Users\\me\\.vscode\\extensions\\mpe\\crossnote\\styles\\style-template.css',
      ),
      'file:///c:/Users/me/.vscode/extensions/mpe/crossnote/styles/style-template.css',
    );
  });

  test('a UNC path on the workspace server is unchanged', async function () {
    const fsApi = bundle.wrapVSCodeFSAsApi('file', 'wsl.localhost');
    assert.strictEqual(
      await uriReadFor(fsApi, '\\\\wsl.localhost\\Ubuntu\\home\\me\\a.md'),
      'file://wsl.localhost/Ubuntu/home/me/a.md',
    );
  });

  test('a drive path in a local workspace is unchanged', async function () {
    const fsApi = bundle.wrapVSCodeFSAsApi('file', '');
    assert.strictEqual(
      await uriReadFor(fsApi, 'C:\\notes\\a.md'),
      'file:///c:/notes/a.md',
    );
  });

  test('a path without a host still takes the workspace authority', async function () {
    const fsApi = bundle.wrapVSCodeFSAsApi('file', 'wsl.localhost');
    assert.strictEqual(
      await uriReadFor(fsApi, '/Ubuntu/home/me/a.md'),
      'file://wsl.localhost/Ubuntu/home/me/a.md',
    );
  });

  test('a remote workspace keeps its scheme and authority', async function () {
    const fsApi = bundle.wrapVSCodeFSAsApi('vscode-remote', 'ssh-remote+box');
    assert.strictEqual(
      await uriReadFor(fsApi, '/home/me/a.md'),
      'vscode-remote://ssh-remote+box/home/me/a.md',
    );
  });

  test('a drive path in a remote workspace keeps its scheme and authority', async function () {
    // A Windows machine reached over Remote-SSH: its drive is the remote
    // host's, not the local one, so the drive path is not made local.
    const fsApi = bundle.wrapVSCodeFSAsApi('vscode-remote', 'ssh-remote+box');
    assert.strictEqual(
      await uriReadFor(fsApi, 'C:\\Users\\me\\a.md'),
      'vscode-remote://ssh-remote+box/c:/Users/me/a.md',
    );
  });
});
