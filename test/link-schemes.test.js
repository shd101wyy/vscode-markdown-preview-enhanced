/* global suite, test, suiteSetup, suiteTeardown */

/**
 * Unit tests for src/link-schemes.ts.
 *
 * Pure helper, no vscode runtime needed — runs under plain mocha.  Same
 * esbuild-on-the-fly approach as line-fragment.test.js.  The last suite reads
 * crossnote itself: what the notebooks manager catches when a scheme is
 * refused is a TypeError, and this pins that it is one.
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const esbuild = require('esbuild');

let additionalLinkSchemes;
let linkScheme;
let tmpFile;

suite('link schemes', function () {
  this.timeout(15000);

  suiteSetup(async function () {
    const result = await esbuild.build({
      entryPoints: [path.join(__dirname, '..', 'src', 'link-schemes.ts')],
      bundle: true,
      platform: 'node',
      format: 'cjs',
      target: 'node18',
      write: false,
      logLevel: 'silent',
    });
    tmpFile = path.join(__dirname, '.link-schemes.bundle.cjs');
    fs.writeFileSync(tmpFile, result.outputFiles[0].text);
    ({ additionalLinkSchemes, linkScheme } = require(tmpFile));
  });

  suiteTeardown(function () {
    if (tmpFile && fs.existsSync(tmpFile)) {
      fs.unlinkSync(tmpFile);
    }
  });

  suite('additionalLinkSchemes', () => {
    test('takes nothing from a value that is not a list', () => {
      assert.deepStrictEqual(additionalLinkSchemes(undefined, 'vscode'), []);
      assert.deepStrictEqual(additionalLinkSchemes('zotero', 'vscode'), []);
    });

    test('leaves out what is not a string, and the scheme of the product, whatever its case', () => {
      assert.deepStrictEqual(
        additionalLinkSchemes(
          ['Zotero', 'obsidian', 'VSCode', 'vscode-insiders', 3, null],
          'vscode',
        ),
        ['Zotero', 'obsidian', 'vscode-insiders'],
      );
      assert.deepStrictEqual(additionalLinkSchemes(['vscode'], 'VSCodium'), [
        'vscode',
      ]);
      assert.deepStrictEqual(
        additionalLinkSchemes(['VSCodium'], 'vscodium'),
        [],
      );
    });

    test('keeps the other names as written: crossnote judges them', () => {
      assert.deepStrictEqual(
        additionalLinkSchemes(['zotero://', 'file', 'javascript'], 'vscode'),
        ['zotero://', 'file', 'javascript'],
      );
    });
  });

  suite('linkScheme', () => {
    test('is the scheme of an address, in lower case', () => {
      assert.strictEqual(linkScheme('zotero://select/items/ABC'), 'zotero');
      assert.strictEqual(linkScheme('HTTPS://example.com/a'), 'https');
      assert.strictEqual(linkScheme('mailto:a@b.example'), 'mailto');
    });

    test('is none for a relative address, a fragment, or a scheme written after a space or a line break', () => {
      assert.strictEqual(linkScheme('notes/a.md'), undefined);
      assert.strictEqual(linkScheme('#heading'), undefined);
      assert.strictEqual(linkScheme('notes/a b.md'), undefined);
      assert.strictEqual(linkScheme(' zotero://select'), undefined);
      assert.strictEqual(linkScheme('zotero\r\n://select'), undefined);
    });
  });

  suite('crossnote', () => {
    test('refuses a reserved scheme with a TypeError, which the notebooks manager catches', async () => {
      const { Notebook } = require('crossnote');
      const notebookPath = fs.mkdtempSync(
        path.join(os.tmpdir(), 'mpe-link-schemes-'),
      );
      try {
        await assert.rejects(
          Notebook.init({
            notebookPath,
            config: {},
            securityPolicy: { additionalLinkSchemes: ['zotero', 'file'] },
          }),
          TypeError,
        );
      } finally {
        fs.rmSync(notebookPath, { recursive: true, force: true });
      }
    });
  });
});
