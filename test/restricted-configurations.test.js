/* global suite, test */

/**
 * Settings that decide what runs, in a workspace that is not trusted. The
 * extension stays enabled in Restricted Mode, and VS Code applies the
 * `.vscode/settings.json` of the workspace to every setting an extension does
 * not list in `capabilities.untrustedWorkspaces.restrictedConfigurations` — so
 * a repository could set `enableScriptExecution`, `pandocArguments`,
 * `plantumlJarPath` and the rest by shipping its own settings. Checked on VS
 * Code 1.138.0 with an extension that reports what the configuration API
 * returns: in a workspace that was not trusted, a repository setting
 * `enableScriptExecution: true` was returned as `true` until the list was
 * declared, and as the default after.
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
// What crossnote keeps out of a workspace's `.crossnote/config.js`
// (`SECURITY_SENSITIVE_CONFIG_KEYS`): the settings that name a program, the
// arguments of one, or the source of a script.
const SETTINGS_THAT_DECIDE_WHAT_RUNS = [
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

suite('settings that decide what runs in an untrusted workspace', () => {
  const trust = (manifest.capabilities || {}).untrustedWorkspaces;

  test('the extension stays enabled in Restricted Mode, with a description of its own', () => {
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
    for (const key of SETTINGS_THAT_DECIDE_WHAT_RUNS) {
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
});
