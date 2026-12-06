/* global suite, test */

/**
 * Settings a repository must not set. An extension that declares no support
 * for untrusted workspaces is disabled in Restricted Mode, as this one was;
 * with `supported: "limited"` it runs there, and VS Code then applies the
 * `.vscode/settings.json` of the workspace to every setting not listed in
 * `capabilities.untrustedWorkspaces.restrictedConfigurations`. So a
 * repository could choose any of them by shipping its own settings file.
 * Checked on VS Code 1.138.0 with the extension installed and a probe
 * extension that reports what the configuration API returns: with no
 * declaration the extension was absent from a Restricted Mode window; with
 * the declaration it is active, and a repository setting
 * `enableScriptExecution: true` is returned as the default.
 *
 * Which settings those are is said by their names (`NAMES_A_REPOSITORY_MUST_NOT_SET`
 * below), and the list in `package.json` is kept equal to the settings whose
 * names say so. So a new setting that names a program, a place something is
 * sent to or loaded from, or a location cannot be forgotten, and nothing is
 * restricted without its name saying why.
 *
 * A setting of `machine` or `application` scope needs no entry: a workspace
 * cannot set those at all.
 *
 * This is about the settings of VS Code only. The same keys written in a
 * repository's `.crossnote/config.js` are taken out by crossnote itself
 * (`SECURITY_SENSITIVE_CONFIG_KEYS` in its `src/notebook/config-helper.ts`),
 * and in a workspace that is not trusted none of that directory is read at
 * all (`test/workspace-trust.test.js`). That list is not exported by
 * crossnote: the two are compared by hand when either changes.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const manifest = JSON.parse(
  fs.readFileSync(path.join(root, 'package.json'), 'utf8'),
);
const nls = JSON.parse(
  fs.readFileSync(path.join(root, 'package.nls.json'), 'utf8'),
);
const configuration = Array.isArray(manifest.contributes.configuration)
  ? manifest.contributes.configuration
  : [manifest.contributes.configuration];
const settings = Object.assign(
  {},
  ...configuration.map((entry) => entry.properties),
);

const PREFIX = 'markdown-preview-enhanced.';

/**
 * How the settings a repository must not set are named, by what they decide:
 *
 * - which program runs, or with what: `ScriptExecution`, `Parser`, `Engine`,
 *   `Flavor`, `Arguments`, `Args` (`pandocMarkdownFlavor` is pandoc's `--from`,
 *   which takes the name of a Lua reader file);
 * - where something of a note is sent to, and the key sent along: `Server`,
 *   `OnlineService`, `Provider`, `Model`, `ApiKey`, `SecretKey`, `AccessKey`;
 * - from where the page loads its scripts: `ScriptSrc`, `Host`;
 * - where a file is read from or written to: `Path`, `Bucket`, `Domain`;
 * - where an image goes: `Uploader`;
 * - which addresses are left as they are written: `WhiteList`.
 */
const NAMES_A_REPOSITORY_MUST_NOT_SET =
  /(ScriptExecution|Parser|Engine|Flavor|Arguments|Args|Path|Server|OnlineService|Provider|Model|ApiKey|SecretKey|AccessKey|ScriptSrc|Host|Uploader|Bucket|Domain|WhiteList)$/;

suite(
  'settings a repository must not set in a workspace that is not trusted',
  () => {
    const trust = (manifest.capabilities || {}).untrustedWorkspaces;

    test('the extension is enabled in Restricted Mode, with a description of its own', () => {
      assert.strictEqual(trust && trust.supported, 'limited');
      assert.ok(
        typeof trust.description === 'string' && trust.description.length > 0,
        'untrustedWorkspaces.description is missing',
      );
      const key = trust.description.replace(/^%|%$/g, '');
      assert.ok(
        nls[key],
        `${trust.description} has no string in package.nls.json`,
      );
    });

    test('exactly the settings whose names say so are restricted', () => {
      assert.ok(Array.isArray(trust.restrictedConfigurations));
      const byName = Object.keys(settings).filter((full) => {
        const setting = settings[full];
        return (
          NAMES_A_REPOSITORY_MUST_NOT_SET.test(full.slice(PREFIX.length)) &&
          (setting.scope || 'window') === 'window'
        );
      });
      assert.deepStrictEqual(
        byName.sort(),
        [...trust.restrictedConfigurations].sort(),
        'the list in package.json and the settings whose names say so differ',
      );
    });

    test('every language is told what is restricted', () => {
      const key = trust.description.replace(/^%|%$/g, '');
      const bundles = fs
        .readdirSync(root)
        .filter((file) => /^package\.nls\.[a-z-]+\.json$/.test(file));
      assert.ok(bundles.length > 0, 'no translated package.nls files found');
      for (const file of bundles) {
        const strings = JSON.parse(
          fs.readFileSync(path.join(root, file), 'utf8'),
        );
        assert.ok(strings[key], `${file} has no ${key}`);
      }
    });
  },
);
