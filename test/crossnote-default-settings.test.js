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

suite(
  "settings that are an option of crossnote keep crossnote's default",
  function () {
    this.timeout(120000);
    let defaults;
    let compared;

    suiteSetup(function () {
      const crossnote = require('crossnote');
      defaults = crossnote.getDefaultNotebookConfig();
      compared = Object.keys(properties).filter(
        (key) => key.startsWith(prefix) && key.slice(prefix.length) in defaults,
      );
    });

    test('the settings compared are those of the configuration of crossnote', function () {
      assert.ok(compared.length > 50, `${compared.length} settings compared`);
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
