/* global require, process, __dirname */
'use strict';

/**
 * Runs the web extension in VS Code for the Web and checks what the preview
 * does there (`checks.js`).
 *
 * `pnpm test:web` builds the web bundle in its dev mode first: crossnote's
 * files are then loaded from this checkout, served by the little server this
 * starts — the shipped extension loads them from a CDN.
 *
 * `@vscode/test-web` and Playwright need Node 20 or later.
 *
 * usage: node test/web/run.cjs
 *   exit code 1 when a check fails, 2 when the run could not go on
 *   PLAYWRIGHT_CHROMIUM_EXECUTABLE  a Chromium or Chrome of your own, instead
 *                                   of the one Playwright downloads
 *                                   (`pnpm exec playwright-core install chromium`)
 *   WEB_TEST_OUTPUT                where the screenshots and the report go
 *                                   (default: test/web/output)
 */

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright-core');
const runChecks = require('./checks');

const root = path.resolve(__dirname, '../..');
const PORT = { workbench: 3000, crossnote: 6789 };
const output = process.env.WEB_TEST_OUTPUT || path.join(__dirname, 'output');
fs.mkdirSync(output, { recursive: true });

const report = {
  started: new Date().toISOString(),
  checks: [],
  notes: [],
  console: [],
};
const log = (line) => {
  console.log(line);
};

function check(name, ok, detail) {
  report.checks.push({ name, ok: !!ok, detail });
  log(
    `${ok ? 'PASS' : 'FAIL'}  ${name}${detail === undefined ? '' : ' — ' + JSON.stringify(detail)}`,
  );
  return !!ok;
}

function note(name, value) {
  report.notes.push({ name, value });
  log(`  note  ${name} ${JSON.stringify(value)}`);
}

const MIME = {
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.map': 'application/json',
  '.html': 'text/html',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain',
};

/**
 * Serves the files of a directory over CORS, as `http-server ./crossnote -p
 * 6789 --cors` does for `pnpm run-in-browser`.
 */
function serve(directory) {
  const server = http.createServer((request, response) => {
    const { pathname } = new URL(request.url, 'http://localhost');
    const file = path.join(directory, decodeURIComponent(pathname));
    if (!file.startsWith(directory + path.sep)) {
      response.writeHead(403).end();
      return;
    }
    response.setHeader('Access-Control-Allow-Origin', '*');
    response.setHeader('Cache-Control', 'no-store');
    fs.readFile(file, (error, data) => {
      if (error) {
        response.writeHead(404).end('not found');
        return;
      }
      response.writeHead(200, {
        'Content-Type':
          MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      });
      response.end(data);
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORT.crossnote, 'localhost', () => resolve(server));
  });
}

/** Starts VS Code for the Web on the folder, with the extension under development. */
function startWorkbench(folder) {
  const script = require.resolve('@vscode/test-web/out/server/index.js');
  const child = spawn(
    process.execPath,
    [
      script,
      '--browser',
      'none',
      '--quality',
      'stable',
      '--extensionDevelopmentPath',
      root,
      '--port',
      String(PORT.workbench),
      // `localhost`, not `127.0.0.1`: the workbench derives the origin of
      // the extension host from the host it is served on.
      '--host',
      'localhost',
      folder,
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let said = '';
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (data) => {
      said += String(data);
      if (said.length > 20000) said = said.slice(-20000);
    });
  }
  return { child, said: () => said };
}

async function main() {
  let browser = null;
  let page = null;
  let child = null;
  let server = null;
  let code = 0;
  // The folder of the run: a copy, as the workbench writes into what it opens.
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mpe-web-test-'));
  fs.cpSync(path.join(__dirname, 'fixtures'), folder, { recursive: true });
  try {
    // The page of the preview loads crossnote's files from another origin.
    server = await serve(path.join(root, 'crossnote'));
    const workbench = startWorkbench(folder);
    child = workbench.child;
    let stopped = '';
    child.once('exit', (exitCode, signal) => {
      stopped = signal || `code ${exitCode}`;
    });

    // The first run downloads VS Code.
    let ready = false;
    for (let i = 0; i < 300 && !ready && !stopped; i++) {
      try {
        ready = (await fetch(`http://localhost:${PORT.workbench}/`)).ok;
      } catch {}
      if (!ready && !stopped) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }
    if (!ready) {
      throw new Error(
        `VS Code for the Web did not start${stopped ? ` (${stopped})` : ''}:\n${workbench.said().slice(-2000)}`,
      );
    }

    const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
    browser = await chromium.launch({
      headless: true,
      ...(executablePath ? { executablePath } : {}),
    });
    const context = await browser.newContext({
      viewport: { width: 1700, height: 1000 },
    });
    page = await context.newPage();
    // What the browser says about the extension, for a run that fails.
    page.on('console', (message) => {
      const text = message.text();
      if (/Activating extension|Extension Host|Refused|Content Security Policy/i.test(text)) {
        report.console.push(`${message.type()}: ${text.slice(0, 400)}`);
      }
    });
    await page.goto(`http://localhost:${PORT.workbench}/`);

    /** A screenshot of the window, when one can be taken. */
    const shot = async (name) => {
      await page.screenshot({ path: path.join(output, `${name}.png`) }).catch(() => {});
    };

    await runChecks(page, { check, note, shot });
  } catch (error) {
    report.error = String(error && error.stack ? error.stack : error).slice(0, 2000);
    log(`ERROR ${report.error.slice(0, 600)}`);
    code = 2;
    if (page) {
      await page
        .screenshot({ path: path.join(output, 'failure.png') })
        .catch(() => {});
    }
  } finally {
    const failed = report.checks.filter((c) => !c.ok).length;
    log(`\n${report.checks.length - failed} passed, ${failed} failed`);
    if (failed && !code) code = 1;
    // What the browser said, after the checks: it explains a run that failed.
    if (code && report.console.length) {
      log(report.console.slice(-20).join('\n'));
    }
    report.finished = new Date().toISOString();
    fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
    if (browser) await browser.close().catch(() => {});
    if (child) child.kill('SIGKILL');
    if (server) server.close();
    fs.rmSync(folder, { recursive: true, force: true });
  }
  return code;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(error);
    process.exit(2);
  },
);
