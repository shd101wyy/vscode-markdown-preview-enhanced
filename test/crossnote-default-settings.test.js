/* global suite, test, suiteSetup */

/**
 * A setting that is an option of crossnote one to one has, in Settings, the
 * default crossnote gives it — the extension reads it that way
 * (`MarkdownPreviewEnhancedConfig`). Where the two differ, a preview of the
 * extension and the same note served by crossnote alone render differently,
 * and nothing said so when the math delimiters and the size of the HTML5
 * players drifted. The crossnote compared with is the one the extension pins,
 * not the stand-in the other tests run against.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const prefix = 'markdown-preview-enhanced.';

const properties = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'),
).contributes.configuration.properties;

/**
 * The settings of the extension alone: no option of crossnote is named like
 * them. Every other setting that names no option fails the test — an option
 * crossnote renamed would leave its setting behind without a word, and the
 * default of that setting would drift as before.
 */
const hostOnly = [
  'additionalLinkSchemes',
  'aiTranslationAutoUpdate',
  'aiTranslationModel',
  'aiTranslationProvider',
  'automaticallyShowPreviewInSidePanel',
  'automaticallyShowPreviewOfMarkdownBeingEdited',
  'clickPreviewToRevealSource',
  'configPath',
  'crossnoteServePort',
  'disableAutoPreviewForFilePatterns',
  'disableAutoPreviewForUriSchemes',
  'enableDiffPreview',
  'enableImageLightbox',
  'enablePreviewScripts',
  'hideDefaultVSCodeMarkdownPreviewButtons',
  'highlightEditorSelectionInPreview',
  'imageUploader',
  'liveUpdate',
  'liveUpdateDebounceMs',
  'mathjaxV3ScriptSrc',
  'previewColorScheme',
  'previewMode',
  'qiniuAccessKey',
  'qiniuBucket',
  'qiniuDomain',
  'qiniuSecretKey',
  'scrollSync',
  'showPreviewTabTitlePrefix',
];

suite(
  "settings that are an option of crossnote keep crossnote's default",
  function () {
    this.timeout(120000);
    let defaults;
    let compared;
    let skipped;

    suiteSetup(function () {
      const crossnote = require('crossnote');
      defaults = crossnote.getDefaultNotebookConfig();
      const names = Object.keys(properties)
        .filter((key) => key.startsWith(prefix))
        .map((key) => key.slice(prefix.length));
      compared = names.filter((name) => name in defaults);
      skipped = names.filter((name) => !(name in defaults));
    });

    test('the settings compared are those of the configuration of crossnote', function () {
      assert.ok(compared.length > 50, `${compared.length} settings compared`);
    });

    test('a setting that names no option of crossnote is one of the extension alone', function () {
      assert.deepStrictEqual(
        skipped.filter((name) => !hostOnly.includes(name)),
        [],
        'no option of crossnote is named like this setting: an option crossnote renamed, or a setting of the extension alone that is not on the list',
      );
      assert.deepStrictEqual(
        hostOnly.filter((name) => !skipped.includes(name)),
        [],
        'on the list of the extension alone, yet an option of crossnote: compare it, and take it off the list',
      );
    });

    for (const key of Object.keys(properties)) {
      if (!key.startsWith(prefix)) continue;
      const name = key.slice(prefix.length);
      test(`${name}`, function () {
        if (!(name in defaults)) {
          this.skip();
        }
        assert.deepStrictEqual(properties[key].default, defaults[name]);
      });
    }
  },
);
