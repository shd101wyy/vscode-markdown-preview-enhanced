/* global suite, test */

/**
 * Settings a repository must not set. An extension that declares no support
 * for untrusted workspaces is disabled in Restricted Mode, as this one was;
 * with `supported: "limited"` it runs there, and VS Code then applies the
 * `.vscode/settings.json` of the workspace to every setting not listed in
 * `capabilities.untrustedWorkspaces.restrictedConfigurations` — so a
 * repository could set `enableScriptExecution`, `pandocArguments`,
 * `plantumlJarPath`, `configPath` and the rest by shipping its own settings.
 * Checked on VS Code 1.138.0 with the extension installed and a probe
 * extension that reports what the configuration API returns: with no
 * declaration the extension was absent from a Restricted Mode window; with
 * the declaration it is active, and a repository setting
 * `enableScriptExecution: true` is returned as the default.
 *
 * This is about the settings of VS Code only. The same keys written in a
 * repository's `.crossnote/config.js` are taken out by crossnote itself
 * (`SECURITY_SENSITIVE_CONFIG_KEYS` in its `src/notebook/config-helper.ts`);
 * the two lists are kept alike by hand.
 *
 * A setting of `machine` or `application` scope needs no entry: a workspace
 * cannot set those at all.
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
const SETTINGS_A_REPOSITORY_MUST_NOT_SET = [
  // where the user's own configuration lives: the extension makes that
  // directory and fills it with its files when missing, and reads the
  // `config.js` in it for every preview
  'configPath',
  // the settings that name a program, the arguments of one, or the source of
  // a script
  'enableScriptExecution',
  'pandocPath',
  'chromePath',
  'imageMagickPath',
  'markdownYoBinaryPath',
  'pandocArguments',
  'latexEngine',
  'd2Path',
  'plantumlJarPath',
  'puppeteerArgs',
  'mathjaxScriptSrc',
  'jsdelivrCdnHost',
];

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

    test('each of them is restricted there, or is of a scope a workspace cannot set', () => {
      assert.ok(Array.isArray(trust.restrictedConfigurations));
      for (const key of SETTINGS_A_REPOSITORY_MUST_NOT_SET) {
        const setting = settings[PREFIX + key];
        assert.ok(setting, `${PREFIX + key} is not contributed`);
        const scope = setting.scope || 'window';
        assert.ok(
          trust.restrictedConfigurations.includes(PREFIX + key) ||
            scope === 'machine' ||
            scope === 'application',
          `${PREFIX + key} is ${scope}: add it to restrictedConfigurations`,
        );
      }
    });

    test('nothing is restricted that is not a setting a workspace can set', () => {
      for (const full of trust.restrictedConfigurations) {
        const setting = settings[full];
        assert.ok(setting, `${full} is restricted but not contributed`);
        const scope = setting.scope || 'window';
        assert.ok(
          scope !== 'machine' && scope !== 'application',
          `${full} is ${scope}: VS Code already keeps it from a workspace`,
        );
      }
    });
  },
);
