/* global suite, test, suiteSetup, suiteTeardown, setup, teardown */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const esbuild = require('esbuild');
const {
  recorder,
  stubPlugin,
  setConfiguration,
  setWorkspaceFolderResolver,
  setWorkspaceFs,
  diskFileSystem,
} = require('./vscode-stub');

let bundle;
let tmpFile;
let tempDirs;

suite('image helper', function () {
  this.timeout(30000);

  suiteSetup(async function () {
    const result = await esbuild.build({
      stdin: {
        contents: [
          "import * as vscode from 'vscode';",
          "export { pasteImageFile, stripImageExtension } from './src/image-helper';",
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
    tmpFile = path.join(__dirname, '.image-helper.bundle.cjs');
    fs.writeFileSync(tmpFile, result.outputFiles[0].text);
    bundle = require(tmpFile);
  });

  suiteTeardown(function () {
    if (tmpFile && fs.existsSync(tmpFile)) {
      fs.unlinkSync(tmpFile);
    }
    // The stub is shared by every test file of a run: the file system of the
    // workspace goes back to the default one.
    setWorkspaceFs(null);
  });

  setup(function () {
    tempDirs = [];
    setConfiguration({});
    setWorkspaceFolderResolver(() => undefined);
    setWorkspaceFs(null);
    bundle.vscode.window.visibleTextEditors.length = 0;
    recorder.warnings.length = 0;
  });

  teardown(function () {
    bundle.vscode.window.visibleTextEditors.length = 0;
    // The recorder is shared by every test file of a mocha run.
    recorder.errors.length = 0;
    for (const dir of tempDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('stripImageExtension preserves extensionless names and dotfiles', function () {
    assert.strictEqual(bundle.stripImageExtension('photo.png'), 'photo');
    assert.strictEqual(bundle.stripImageExtension('my.photo.webp'), 'my.photo');
    assert.strictEqual(bundle.stripImageExtension('diagram'), 'diagram');
    assert.strictEqual(bundle.stripImageExtension('.hidden'), '.hidden');
  });

  const bytesOf = (text) => {
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
    return bytes.buffer;
  };

  /** A note `note.md` of a folder, shown in one editor that records what is inserted into it.
   * `asVsCode` makes its `edit` behave as VS Code does: an edit is applied a
   * round trip after it was made, and only if the document is still at the
   * version it was made against (`MainThreadTextEditor.applyEdits`). */
  function openNote(root, settings = {}, { asVsCode = false } = {}) {
    const mdPath = path.join(root, 'note.md');
    fs.writeFileSync(mdPath, '# Note\n');
    setConfiguration(settings);
    setWorkspaceFolderResolver(() => ({ uri: bundle.vscode.Uri.file(root) }));
    const inserted = [];
    const mdUri = bundle.vscode.Uri.file(mdPath);
    let version = 0;
    bundle.vscode.window.visibleTextEditors.push({
      document: { uri: mdUri, fileName: mdPath, languageId: 'markdown' },
      selection: { active: { line: 0, character: 0 } },
      edit(cb) {
        let insertion = '';
        cb({
          insert(_pos, text) {
            insertion = text;
          },
        });
        if (!asVsCode) {
          inserted.push(insertion);
          return Promise.resolve(true);
        }
        const versionOfEdit = version;
        return new Promise((resolve) =>
          setTimeout(() => {
            if (version !== versionOfEdit) {
              return resolve(false);
            }
            version += 1;
            inserted.push(insertion);
            resolve(true);
          }, 5),
        );
      },
    });
    return { mdUri, inserted };
  }

  test('pasteImageFile writes the image into the folder of the setting and links it', async function () {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mpe-img-'));
    tempDirs.push(root);
    setWorkspaceFs(diskFileSystem());
    const { mdUri, inserted } = openNote(root, {
      imageFolderPath: 'assets/nested',
    });

    await bundle.pasteImageFile(mdUri.toString(), {
      name: 'diagram',
      data: bytesOf('png-bytes'),
    });

    const copiedPath = path.join(root, 'assets', 'nested', 'diagram');
    assert.ok(fs.existsSync(copiedPath));
    assert.strictEqual(fs.readFileSync(copiedPath, 'utf8'), 'png-bytes');
    assert.deepStrictEqual(inserted, ['![diagram](assets/nested/diagram)']);
    assert.deepStrictEqual(recorder.warnings, []);
  });

  test('two images handed over together are both written and linked', async function () {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mpe-img-'));
    tempDirs.push(root);
    setWorkspaceFs(diskFileSystem());
    const { mdUri, inserted } = openNote(
      root,
      { imageFolderPath: 'assets' },
      { asVsCode: true },
    );

    await Promise.all([
      bundle.pasteImageFile(mdUri.toString(), {
        name: 'a.png',
        data: bytesOf('a'),
      }),
      bundle.pasteImageFile(mdUri.toString(), {
        name: 'b.png',
        data: bytesOf('b'),
      }),
    ]);

    assert.strictEqual(
      fs.readFileSync(path.join(root, 'assets', 'a.png'), 'utf8'),
      'a',
    );
    assert.strictEqual(
      fs.readFileSync(path.join(root, 'assets', 'b.png'), 'utf8'),
      'b',
    );
    assert.deepStrictEqual(inserted, [
      '![a](assets/a.png)',
      '![b](assets/b.png)',
    ]);
  });

  test('a paste that fails does not hold back the one after it', async function () {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mpe-img-'));
    tempDirs.push(root);
    setWorkspaceFs(diskFileSystem());
    const { mdUri } = openNote(root, { imageFolderPath: 'assets' });
    // The first paste fails before it writes anything.
    let refused = true;
    setWorkspaceFolderResolver(() => {
      if (refused) {
        refused = false;
        throw new Error('no workspace folder');
      }
      return { uri: bundle.vscode.Uri.file(root) };
    });

    const outcomes = await Promise.allSettled([
      bundle.pasteImageFile(mdUri.toString(), {
        name: 'a.png',
        data: bytesOf('a'),
      }),
      bundle.pasteImageFile(mdUri.toString(), {
        name: 'b.png',
        data: bytesOf('b'),
      }),
    ]);

    assert.strictEqual(outcomes[0].status, 'rejected');
    assert.strictEqual(outcomes[1].status, 'fulfilled');
    assert.ok(!fs.existsSync(path.join(root, 'assets', 'a.png')));
    assert.strictEqual(
      fs.readFileSync(path.join(root, 'assets', 'b.png'), 'utf8'),
      'b',
    );
  });

  test('a name that carries a path is the name of the file alone', async function () {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mpe-img-'));
    tempDirs.push(root);
    setWorkspaceFs(diskFileSystem());
    const { mdUri, inserted } = openNote(root, { imageFolderPath: 'assets' });

    for (const name of [
      '../up.png',
      '..\\..\\back.png',
      '/etc/passwd',
      '..',
      '.',
    ]) {
      await bundle.pasteImageFile(mdUri.toString(), {
        name,
        data: bytesOf('bytes'),
      });
    }

    const files = fs.readdirSync(path.join(root, 'assets')).sort();
    assert.ok(
      files.includes('up.png') &&
        files.includes('back.png') &&
        files.includes('passwd'),
      files,
    );
    assert.ok(
      files.every((name) => !/[/\\]/.test(name)),
      files,
    );
    assert.deepStrictEqual(fs.readdirSync(root).sort(), ['assets', 'note.md']);
    assert.ok(
      inserted.every((link) => /^!\[[^\]]*\]\(assets\/[^/\\]+\)$/.test(link)),
      inserted,
    );
  });

  test('a file of that name already in the folder is kept, and the image gets a name of its own', async function () {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mpe-img-'));
    tempDirs.push(root);
    fs.mkdirSync(path.join(root, 'assets'));
    fs.writeFileSync(path.join(root, 'assets', 'photo.png'), 'the first');
    setWorkspaceFs(diskFileSystem());
    const { mdUri, inserted } = openNote(root, { imageFolderPath: 'assets' });

    await bundle.pasteImageFile(mdUri.toString(), {
      name: 'photo.png',
      data: bytesOf('the second'),
    });

    assert.strictEqual(
      fs.readFileSync(path.join(root, 'assets', 'photo.png'), 'utf8'),
      'the first',
    );
    const files = fs.readdirSync(path.join(root, 'assets'));
    assert.strictEqual(files.length, 2);
    const added = files.find((name) => name !== 'photo.png');
    assert.match(added, /^photo_[a-z0-9]{9}\.png$/);
    assert.strictEqual(
      fs.readFileSync(path.join(root, 'assets', added), 'utf8'),
      'the second',
    );
    assert.deepStrictEqual(inserted, [`![photo](assets/${added})`]);
  });

  test('a write that fails is reported, and no link is inserted', async function () {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mpe-img-'));
    tempDirs.push(root);
    const denied = Object.assign(new Error('EACCES: permission denied'), {
      code: 'EACCES',
    });
    setWorkspaceFs({
      ...diskFileSystem(),
      writeFile: async () => {
        throw denied;
      },
    });
    const { mdUri, inserted } = openNote(root, { imageFolderPath: 'assets' });
    recorder.errors.length = 0;

    await bundle.pasteImageFile(mdUri.toString(), {
      name: 'photo.png',
      data: bytesOf('bytes'),
    });

    assert.strictEqual(recorder.errors.length, 1);
    assert.match(recorder.errors[0], /EACCES/);
    assert.deepStrictEqual(inserted, []);
  });

  test('a folder that cannot be made is reported, and no link is inserted', async function () {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mpe-img-'));
    tempDirs.push(root);
    // A file where the folder of the images would be made.
    fs.writeFileSync(path.join(root, 'assets'), 'not a folder');
    setWorkspaceFs(diskFileSystem());
    const { mdUri, inserted } = openNote(root, {
      imageFolderPath: 'assets/images',
    });
    recorder.errors.length = 0;

    await bundle.pasteImageFile(mdUri.toString(), {
      name: 'photo.png',
      data: bytesOf('bytes'),
    });

    assert.strictEqual(recorder.errors.length, 1);
    assert.deepStrictEqual(inserted, []);
  });

  test('nothing is written while no editor of the note is shown', async function () {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mpe-img-'));
    tempDirs.push(root);
    setWorkspaceFs(diskFileSystem());
    setConfiguration({ imageFolderPath: 'assets' });
    setWorkspaceFolderResolver(() => ({ uri: bundle.vscode.Uri.file(root) }));
    const mdUri = bundle.vscode.Uri.file(path.join(root, 'note.md'));

    await bundle.pasteImageFile(mdUri.toString(), {
      name: 'photo.png',
      data: bytesOf('bytes'),
    });

    assert.ok(!fs.existsSync(path.join(root, 'assets')));
  });
});
