const assert = require('node:assert/strict');
const {createServer} = require('node:http');
const {once} = require('node:events');
const {writeFile, readFile} = require('node:fs/promises');
const {mkdtempSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const path = require('node:path');
const {setTimeout: delay} = require('node:timers/promises');
const {app, BrowserWindow, clipboard, Menu, safeStorage, dialog} = require('electron');
const testProfile = mkdtempSync(path.join(tmpdir(), 'lilibrowser-smoke-'));
app.setPath('userData', testProfile);
process.on('exit', () => rmSync(testProfile, {recursive: true, force: true}));
app.commandLine.appendSwitch('use-fake-device-for-media-stream');
app.commandLine.appendSwitch('host-resolver-rules', 'MAP lilibrowser-fixture.test 127.0.0.1');
const {ready} = require('../src/main.cjs');

let blockLongPage = false;
const nextRequests = [];
let slowRequests = 0;
let homeRequests = 0;
const server = createServer((request, response) => {
  if (request.url === '/slow-download') {
    response.writeHead(200, {'Content-Type': 'application/octet-stream',
      'Content-Disposition': 'attachment; filename="slow.bin"', 'Content-Length': '1048576'});
    response.write(Buffer.alloc(4096));
    return;
  }
  if (request.url === '/download') {
    response.writeHead(200, {'Content-Type': 'text/plain', 'Content-Disposition': 'attachment; filename="fixture.txt"'});
    response.end('Lilibrowser download fixture\n');
    return;
  }
  if (request.url === '/slow' && ++slowRequests === 1) return;
  if (request.url === '/') homeRequests++;
  if (request.url === '/next') nextRequests.push(request.headers);
  if (request.url === '/redirect' || (blockLongPage && request.url.startsWith('/next?q='))) {
    response.writeHead(302, {Location: 'http://user:password@lilibrowser-fixture.test/'});
    response.end();
    return;
  }
  if (request.url === '/redirect-http') {
    response.writeHead(302, {Location: 'http://lilibrowser-fixture.test:' + server.address().port + '/next'});
    response.end();
    return;
  }
  if (request.url === '/') response.setHeader('Set-Cookie', 'sample=private; Path=/');
  response.setHeader('Content-Type', 'text/html; charset=utf-8');
  response.end('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><title>Fixture</title><a href="/next">Next</a> <a id="download-fixture" href="/download">Download</a><p>Amber</p><p>Amber</p>');
});

async function waitFor(check, label) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await check()) return;
    await delay(50);
  }
  assert.fail('Timed out waiting for ' + label);
}

async function smoke() {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const window = await ready;
  const ui = script => window.webContents.executeJavaScript(script);
  const command = (action, value) => ui('window.browser.action(' +
    JSON.stringify(action) + ', ' + (JSON.stringify(value) ?? 'undefined') + ')');
  const state = () => command('state');
  async function chooseCommand(name, value) {
    await ui('document.querySelector("#open-palette").click()');
    const getPalette = () => BrowserWindow.getAllWindows().find(item =>
      item !== window && item.webContents.getURL().endsWith('/palette.html'));
    await waitFor(() => getPalette(), 'command palette opened');
    const picker = getPalette();
    const query = value ?? (name === 'reset-media' ? 'camera' : name);
    await picker.webContents.executeJavaScript(`{
      const field = document.querySelector('#command-search');
      field.value = ${JSON.stringify(query)};
      field.dispatchEvent(new Event('input'));
    }`);
    const selector = '[data-action="' + name + '"]' + (value ? '[data-value="' + value + '"]' : '');
    await waitFor(() => picker.webContents.executeJavaScript('Boolean(document.querySelector(' +
      JSON.stringify(selector) + '))'), 'command available: ' + name);
    await picker.webContents.executeJavaScript('setTimeout(() => document.querySelector(' + JSON.stringify(selector) + ').click(), 20)');
    await waitFor(() => picker.isDestroyed(), 'command palette closed after ' + name);
    if (name === 'private') await waitFor(() => ui('!document.querySelector("#reset-view").hidden'), 'private workspace controls opened');
  }

  const currentPage = () => window.contentView.children.at(-1)?.webContents;
  const pageTitle = () => ui('document.querySelector(".selected .tab-select span:last-child")?.textContent');
  const visit = async url => {
    await ui('document.querySelector("#address").value = ' + JSON.stringify(url) +
      '; document.querySelector("#address-form").requestSubmit()');
  };

  assert.equal(await ui('document.querySelector("#content #start").hidden'), false);
  assert.equal(await ui('getComputedStyle(document.querySelector("#address-form")).position'), 'fixed');
  assert.equal((await state()).tabs.length, 1);
  await waitFor(async () => await pageTitle() === 'New tab', 'initial tab rendered');
  assert.equal(currentPage(), undefined, 'Blank tabs should not allocate a web page');
  assert.deepEqual(await ui('[...document.querySelectorAll(".tools > button")].map(button => button.id)'),
    ['active-workspace', 'open-palette']);
  if (process.env.LILI_SCREENSHOT) {
    const image = await window.webContents.capturePage();
    assert.ok(!image.isEmpty(), 'Expected a rendered start page');
    await writeFile(process.env.LILI_SCREENSHOT, image.toPNG());
  }
  const getAuthenticator = () => window.contentView.children.find(view =>
    view.webContents.getURL().endsWith('/authenticator.html'));
  const openAuthenticator = async () => {
    await chooseCommand('authenticator');
    await waitFor(getAuthenticator, 'authenticator panel loaded');
    assert.equal(BrowserWindow.getAllWindows().length, 1);
    await waitFor(async () => (await state()).utilityPanel === 'authenticator', 'authenticator panel active');
    assert.equal(await ui('document.querySelector("#side-panel-title").textContent'), 'Authenticator');
    return getAuthenticator();
  };
  let vaultView = await openAuthenticator();
  const vaultUI = script => vaultView.webContents.executeJavaScript(script);
  const closeAuthenticator = async () => {
    const contents = vaultView.webContents;
    await ui('document.querySelector("#close-side-panel").click()');
    await waitFor(() => contents.isDestroyed(), 'authenticator panel destroyed');
    assert.equal((await state()).utilityPanel, null);
  };
  const vaultAction = (name, value) => vaultUI('window.authenticator.action(' +
    JSON.stringify(name) + ', ' + (JSON.stringify(value) ?? 'undefined') + ')');
  const vaultState = await vaultAction('list');
  const secureBackend = safeStorage.isEncryptionAvailable() &&
    (process.platform !== 'linux' || ['gnome_libsecret', 'kwallet', 'kwallet5', 'kwallet6']
      .includes(safeStorage.getSelectedStorageBackend()));
  assert.equal(vaultState.ok, secureBackend);
  if (secureBackend) {
    await waitFor(() => vaultUI('!document.querySelector("#add-account").hidden'), 'add account available');
    await vaultUI('document.querySelector("#add-account").click();' +
      'document.querySelector("#label").value = "Smoke fixture: Personal";' +
      'document.querySelector("#setup-key").value = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";' +
      'document.querySelector("#setup").requestSubmit();');
    await waitFor(() => vaultUI('document.querySelector(".code") !== null'), 'saved code rendered');
    const account = (await vaultAction('list')).accounts.find(item => item.label === 'Smoke fixture: Personal');
    assert.match(account.code, /^\d{6}$/);
    assert.equal('secret' in account, false);
    assert.equal(await vaultUI('document.querySelector(".account-detail").textContent'), 'Personal');
    assert.match(await vaultUI('document.querySelector(".code").textContent'), /^\d{3} \d{3}$/);
    assert.equal(await vaultUI('document.querySelector("progress").max'), 30);
    const encrypted = await readFile(path.join(testProfile, 'authenticator.vault'));
    assert.equal(encrypted.includes(Buffer.from('Smoke fixture')), false);
    await closeAuthenticator();
    vaultView = await openAuthenticator();
    assert.ok((await vaultAction('list')).accounts.some(item => item.id === account.id));
    await waitFor(() => vaultUI('document.querySelector(".account-options summary") !== null'), 'saved account options shown');
    await vaultUI('document.querySelector(".account-options summary").click();' +
      'document.querySelector(".option-menu button").click();' +
      'document.querySelector(".option-menu button:nth-child(2)").click();');
    await waitFor(async () => !(await vaultAction('list')).accounts.some(item => item.id === account.id), 'account removed from menu');
    console.log('Authenticator vault save, reopen and delete passed with the available encryption backend.');
  } else {
    assert.match(vaultState.message, /Secure OS storage is unavailable/);
    const blocked = await vaultAction('add', {label: 'Smoke fixture', setup: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'});
    assert.equal(blocked.ok, false);
    await assert.rejects(readFile(path.join(testProfile, 'authenticator.vault')), {code: 'ENOENT'});
    console.log('Authenticator refused to save without secure OS storage.');
  }
  await closeAuthenticator();
  await chooseCommand('tools');
  await waitFor(async () => (await state()).toolsOpen, 'developer tools panel opened');
  const toolsView = window.contentView.children.at(-1);
  const toolsUI = script => toolsView.webContents.executeJavaScript(`{
    const chooseTool = name => {
      const picker = document.querySelector('#tool-picker');
      picker.value = name;
      picker.dispatchEvent(new Event('change'));
    };
    ${script}
  }`);
  assert.equal(BrowserWindow.getAllWindows().length, 1);
  await waitFor(() => toolsView.webContents.getURL().endsWith('/tools.html'), 'developer tools UI loaded');
  await toolsUI('document.querySelector("#json-input").value = ' +
    JSON.stringify('{"big":9007199254740993123}') + '; document.querySelector("#format-json").click()');
  assert.equal(await toolsUI('document.querySelector("#json-output").value'), '{\n  "big": 9007199254740993123\n}');
  await toolsUI(`document.querySelector('[data-copy="json-output"]').click()`);
  await waitFor(async () => (await clipboard.readText()).includes('9007199254740993123'), 'formatted result copied');
  await toolsUI(`chooseTool("password"); document.querySelector("#password-form").requestSubmit()`);
  assert.equal(await toolsUI('document.querySelector("#password-output").value.length'), 24);
  await toolsUI(`chooseTool("url");
    document.querySelector("#url-input").value = "a b&c";
    document.querySelector("#encode-url").click()`);
  assert.equal(await toolsUI('document.querySelector("#url-output").value'), 'a%20b%26c');
  await toolsUI('document.querySelector("#url-input").value = "%ZZ"; document.querySelector("#decode-url").click()');
  assert.equal(await toolsUI('document.querySelector("#status").textContent'), 'The input contains an invalid percent escape.');
  await toolsUI(`chooseTool("timestamp");
    document.querySelector("#timestamp-input").value = "0";
    document.querySelector("#timestamp-form").requestSubmit()`);
  assert.match(await toolsUI('document.querySelector("#timestamp-output").value'), /1970-01-01T00:00:00.000Z/);
  const liveMillis = () => toolsUI('Number(document.querySelector("#now-milliseconds").value)');
  const sampledMillis = await liveMillis();
  assert.ok(Math.abs(sampledMillis - Date.now()) < 3000);
  await waitFor(async () => await liveMillis() > sampledMillis, 'live timestamp ticks');
  await toolsUI(`const format = document.querySelector('#timestamp-format');
    format.value = 'local'; format.dispatchEvent(new Event('change'));
    document.querySelector('#timestamp-input').value = '2026-12-03T09:15';
    document.querySelector('#timestamp-form').requestSubmit()`);
  assert.ok((await toolsUI('document.querySelector("#timestamp-output").value'))
    .includes('Unix milliseconds: ' + +new Date(2026, 11, 3, 9, 15)));
  await toolsUI(`chooseTool("diff");
    document.querySelector("#diff-before").value = '{"a":1,"b":2}';
    document.querySelector("#diff-after").value = '{"b":2,"a":1.0}';
    document.querySelector("#diff-mode").value = "json";
    document.querySelector("#compare-diff").click()`);
  assert.equal(await toolsUI('document.querySelector("#status").textContent'), 'No differences.');
  const sampleJwt = Buffer.from('{"alg":"none"}').toString('base64url') + '.' +
    Buffer.from('{"exp":0}').toString('base64url') + '.';
  await toolsUI('chooseTool("jwt");' +
    'document.querySelector("#jwt-input").value = ' + JSON.stringify(sampleJwt) +
    '; document.querySelector("#inspect-jwt").click()');
  const decodedJwt = await toolsUI('document.querySelector("#jwt-output").value');
  assert.match(decodedJwt, /Signature not verified/);
  assert.match(decodedJwt, /exp: 1970-01-01T00:00:00.000Z/);
  await toolsUI(`chooseTool("base64");
    document.querySelector("#base64-input").value = "hello";
    document.querySelector("#base64-alphabet").value = "url";
    document.querySelector("#encode-base64").click()`);
  assert.equal(await toolsUI('document.querySelector("#base64-output").value'), 'aGVsbG8');
  await visit(origin);
  await waitFor(async () => await pageTitle() === 'Fixture', 'page title from local server');
  const pageView = window.contentView.children.find(view => view !== toolsView);
  const page = pageView.webContents;
  assert.ok(pageView.getVisible() && toolsView.getVisible());
  assert.equal(toolsView.getBounds().x, pageView.getBounds().width + 10);
  assert.equal(toolsView.getBounds().height + 32, pageView.getBounds().height);
  assert.equal(await ui('document.querySelector("#side-panel-title").textContent'), 'Tools');
  const originalBounds = window.getBounds();
  window.setSize(880, originalBounds.height);
  await waitFor(async () => await toolsUI('innerWidth <= 450'), 'Tools switched to a narrow panel');
  assert.ok(await toolsUI(`{
    const picker = document.querySelector('#tool-picker');
    picker.focus();
    document.activeElement === picker && picker.getBoundingClientRect().right <= innerWidth &&
      !document.querySelector('#base64').hidden &&
      getComputedStyle(document.querySelector('main')).animationName ===
        (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'none' : 'tool-appear');
  }`));
  window.setBounds(originalBounds);
  const toolsDivider = (await state()).divider;
  await ui('document.querySelector("#side-panel-divider").dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowLeft"}))');
  await waitFor(async () => (await state()).divider === toolsDivider - 20, 'Tools panel resized');
  const beforeRefresh = homeRequests;
  await ui('document.querySelector("#reload").click()');
  await waitFor(() => homeRequests > beforeRefresh && !page.isLoading(), 'Refresh reloads the active page with Tools open');
  await visit(origin + '/slow');
  await waitFor(() => slowRequests === 1, 'first slow navigation started');
  assert.equal(page.getURL(), origin + '/');
  await ui('document.querySelector("#reload").click()');
  await waitFor(() => slowRequests === 2 && page.getURL() === origin + '/slow', 'Refresh retries the pending address');
  await visit(origin);
  await waitFor(() => page.getURL() === origin + '/' && !page.isLoading(), 'fixture restored after refresh');
  await ui('document.querySelector("#close-side-panel").click()');
  await waitFor(async () => !(await state()).toolsOpen, 'developer tools panel closed by its close button');
  assert.equal(pageView.getBounds().width, window.getContentSize()[0]);
  assert.equal(page.getURL(), origin + '/');
  assert.equal(await ui('getComputedStyle(document.querySelector("#address-form")).position'), 'static');
  assert.equal(await ui('document.querySelector("#address").value'), origin + '/');
  const dockTop = await ui('document.querySelector(".dock").getBoundingClientRect().top');
  const titleBarHeight = await ui('document.querySelector(".title-bar").getBoundingClientRect().height');
  assert.equal(titleBarHeight, 36);
  const pageBounds = window.contentView.children.at(-1).getBounds();
  assert.deepEqual(pageBounds, {x: 0, y: titleBarHeight, width: window.getContentSize()[0], height: dockTop - titleBarHeight});
  assert.equal(page.session.isPersistent(), false);
  assert.equal(await page.executeJavaScript('[typeof require, typeof window.browser, typeof window.authenticator, typeof window.toolsClipboard].join(" ")'),
    'undefined undefined undefined undefined');
  assert.equal(await page.executeJavaScript('Notification.permission'), 'denied');
  vaultView = await openAuthenticator();
  assert.equal(page.getURL(), origin + '/');
  assert.ok(pageView.getVisible() && vaultView.getVisible());
  assert.equal(vaultView.getBounds().x, pageView.getBounds().width + 10);
  const authDivider = (await state()).divider;
  await ui('document.querySelector("#side-panel-divider").dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowLeft"}))');
  await waitFor(async () => (await state()).divider === authDivider - 20, 'authenticator panel resized');
  await closeAuthenticator();
  assert.equal(pageView.getBounds().width, window.getContentSize()[0]);

  if (process.platform === 'linux') {
    const nativeDialog = dialog.showMessageBox;
    const prompts = [];
    let response = 1;
    try {
      dialog.showMessageBox = async (_window, options) => {
        prompts.push(options);
        return {response, checkboxChecked: false};
      };
      const requestMedia = constraints => page.executeJavaScript(`(async () => {
        try {
          const stream = await navigator.mediaDevices.getUserMedia(${JSON.stringify(constraints)});
          const kinds = stream.getTracks().map(track => track.kind);
          stream.getTracks().forEach(track => track.stop());
          return kinds;
        } catch (error) { return error.name; }
      })()`, true);
      assert.deepEqual(await requestMedia({video: true}), ['video']);
      assert.match(prompts[0].detail, /127\.0\.0\.1/);
      assert.match(prompts[0].message, /camera/);
      assert.deepEqual(await requestMedia({video: true}), ['video']);
      assert.equal(prompts.length, 1, 'camera approval reused within workspace');
      response = 0;
      assert.equal(await requestMedia({audio: true}), 'NotAllowedError');
      assert.match(prompts[1].message, /microphone/);
      assert.equal(await requestMedia({audio: true}), 'NotAllowedError');
      assert.equal(prompts.length, 2, 'microphone denial reused within workspace');
    } finally {
      dialog.showMessageBox = nativeDialog;
    }
  }
  function captureDownload(name) {
    return new Promise((resolve, reject) => {
      page.session.once('will-download', (event, item) => {
        try {
          assert.equal(event.defaultPrevented, false);
          const options = item.getSaveDialogOptions();
          assert.match(options.title, /Save download from 127\.0\.0\.1/);
          assert.equal(path.basename(options.defaultPath), 'fixture.txt');
          const destination = path.join(testProfile, name);
          // Supply the path the native save dialog would have returned.
          item.setSavePath(destination);
          item.once('done', async (_event, status) => {
            try {
              assert.equal(status, 'completed');
              assert.equal(await readFile(destination, 'utf8'), 'Lilibrowser download fixture\n');
              resolve();
            } catch (error) {
              reject(error);
            }
          });
        } catch (error) {
          reject(error);
        }
      });
    });
  }
  const linkedDownload = captureDownload('from-link.txt');
  await page.executeJavaScript('document.querySelector("#download-fixture").click()', true);
  await linkedDownload;
  const typedDownload = captureDownload('from-address.txt');
  await visit(origin + '/download');
  await typedDownload;
  await waitFor(async () => (await state()).tabs[0].url === origin + '/' && !((await state()).tabs[0].pending),
    'typed download restores the previous page');
  assert.equal(page.getURL(), origin + '/');
  assert.ok(window.contentView.children.find(view => view.webContents === page).getVisible());
  await chooseCommand('tool', 'downloads');
  const downloadsView = window.contentView.children.at(-1);
  const downloadsUI = script => downloadsView.webContents.executeJavaScript(script);
  await waitFor(async () => downloadsView.webContents.getURL().endsWith('/tools.html') &&
    await downloadsUI('document.querySelectorAll("#download-list li").length === 2'), 'completed downloads listed');
  assert.equal(await downloadsUI('document.querySelectorAll("#download-list button[data-action=reveal]:not([hidden])").length'), 2);
  const slowDownload = new Promise(resolve => {
    page.session.once('will-download', (_event, item) => {
      item.setSavePath(path.join(testProfile, 'slow.bin'));
      item.once('done', (_event, status) => resolve(status));
    });
  });
  page.downloadURL(origin + '/slow-download');
  await waitFor(() => downloadsUI('Boolean(document.querySelector("#download-list button[data-action=cancel]:not([hidden])"))'),
    'in-progress download listed');
  await downloadsUI('document.querySelector("#download-list button[data-action=cancel]:not([hidden])").click()');
  assert.equal(await slowDownload, 'cancelled');
  await waitFor(() => downloadsUI('document.querySelector("#download-list li").textContent.includes("Cancelled")'),
    'cancel state visible');

  await chooseCommand('tool', 'clock');
  await waitFor(() => downloadsUI('!document.querySelector("#clock").hidden && !!document.querySelector("#clock-time").dateTime'),
    'local clock opened from palette');
  const firstTick = await downloadsUI('document.querySelector("#clock-time").textContent');
  assert.match(firstTick, /^\d{2}:\d{2}:\d{2}$/);
  await waitFor(async () => (await downloadsUI('document.querySelector("#clock-time").textContent')) !== firstTick,
    'local clock seconds advance');
  await ui('document.querySelector("#close-side-panel").click()');
  await waitFor(async () => !(await state()).toolsOpen, 'clock panel closed');

  const sourceTab = (await state()).active;
  const checkBackgroundTab = async label => {
    await waitFor(async () => (await state()).tabs.some(tab => tab.id !== sourceTab && tab.url === origin + '/next' && !tab.pending), label);
    assert.equal((await state()).active, sourceTab);
    const linked = (await state()).tabs.find(tab => tab.id !== sourceTab);
    assert.equal(await window.contentView.children.find(view => view.webContents.getURL() === origin + '/next')
      .webContents.executeJavaScript('window.opener === null'), true);
    await command('close', linked.id);
  };
  const linkPopup = Menu.prototype.popup;
  try {
    Menu.prototype.popup = function () {
      this.items.find(item => item.label === 'Open Link in New Tab').click();
    };
    page.emit('context-menu', {}, {x: 10, y: 10, linkURL: origin + '/next'});
  } finally {
    Menu.prototype.popup = linkPopup;
  }
  await checkBackgroundTab('context menu opens a new tab');
  const [linkX, linkY] = await page.executeJavaScript(`(() => {
    const rect = document.querySelector('a').getBoundingClientRect();
    return [Math.floor(rect.x + rect.width / 2), Math.floor(rect.y + rect.height / 2)];
  })()`);
  function clickLink(button, modifiers = []) {
    page.focus();
    const input = {button, modifiers, x: linkX, y: linkY, clickCount: 1};
    page.sendInputEvent({type: 'mouseDown', ...input});
    page.sendInputEvent({type: 'mouseUp', ...input});
  }
  clickLink('middle');
  await checkBackgroundTab('middle click opens a new tab');
  clickLink('left', [process.platform === 'darwin' ? 'meta' : 'control']);
  await checkBackgroundTab('modified click opens a new tab');
  await chooseCommand('find');
  await waitFor(() => ui('document.activeElement.id === "find-input"'), 'find field focused');
  const typeFind = query => ui('document.querySelector("#find-input").value = ' +
    JSON.stringify(query) + '; document.querySelector("#find-input").dispatchEvent(new Event("input"))');
  const count = () => ui('document.querySelector("#find-count").textContent');
  await typeFind('amber');
  await waitFor(async () => await count() === '1 / 2', 'first matching result');
  await ui('document.querySelector("#find-bar").requestSubmit()');
  await waitFor(async () => await count() === '2 / 2', 'next matching result');
  await ui('document.querySelector("#find-input").dispatchEvent(new KeyboardEvent("keydown", {key: "Enter", shiftKey: true, bubbles: true}))');
  await waitFor(async () => await count() === '1 / 2', 'previous matching result');
  await typeFind('missing');
  await waitFor(async () => await count() === 'No matches', 'no matching results');
  await ui('document.querySelector("#find-input").dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", bubbles: true}))');
  await waitFor(() => ui('document.querySelector("#find-bar").hidden'), 'find bar closed');
  await chooseCommand('devtools');
  await waitFor(() => window.contentView.children.length === 2, 'Chromium DevTools panel');
  const inspector = window.contentView.children.at(-1);
  assert.equal(BrowserWindow.getAllWindows().length, 1);
  assert.equal(inspector.getBounds().height + 32 + titleBarHeight, dockTop);
  assert.equal(inspector.getBounds().x, window.contentView.children[0].getBounds().width + 10);
  await waitFor(() => inspector.webContents.getURL().startsWith('devtools://'), 'DevTools frontend loaded');
  const inspectorTarget = `(async () => {
    const {TargetManager} = await import('./core/sdk/sdk.js');
    const target = TargetManager.TargetManager.instance().primaryPageTarget();
    if (!target) return null;
    const response = await target.runtimeAgent().invoke_evaluate({expression: 'document.title', returnByValue: true});
    return response.result?.value;
  })()`;
  await waitFor(async () => (await inspector.webContents.executeJavaScript(inspectorTarget)) === 'Fixture',
    'docked DevTools attached to active local page');
  const viewport = () => page.executeJavaScript('[innerWidth, innerHeight]');
  const matches = async (width, height) => (await viewport()).join('x') === width + 'x' + height;
  await chooseCommand('responsive');
  await waitFor(() => matches(360, 800), 'mobile CSS viewport');
  assert.equal(await page.executeJavaScript('matchMedia("(max-width: 400px)").matches'), true);
  const dividerBefore = (await state()).divider;
  await ui('document.querySelector("#side-panel-divider").dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowLeft"}))');
  await waitFor(async () => (await state()).divider === dividerBefore - 20, 'divider moved by keyboard');
  assert.deepEqual(await viewport(), [360, 800]);
  await ui('document.querySelector("#rotate-viewport").click()');
  await waitFor(() => matches(800, 360), 'landscape CSS viewport');
  await ui('document.querySelector("#viewport-width").value = 420;' +
    'document.querySelector("#viewport-height").value = 720;' +
    'document.querySelector("#responsive-bar").requestSubmit()');
  await waitFor(() => matches(420, 720), 'custom CSS viewport');
  await chooseCommand('responsive');
  await waitFor(async () => !(await state()).viewport, 'responsive mode disabled');
  await ui('document.querySelector("#close-side-panel").click()');
  await waitFor(() => window.contentView.children.length === 1, 'DevTools dock closed');
  assert.equal(window.contentView.children[0].getBounds().width, window.getContentSize()[0]);
  const [x, y] = await page.executeJavaScript(`(() => {
    const bounds = document.querySelector('a').getBoundingClientRect();
    return [Math.floor(bounds.left + bounds.width / 2), Math.floor(bounds.top + bounds.height / 2)];
  })()`);
  const nativePopup = Menu.prototype.popup;
  try {
    // A headless run cannot choose a native menu entry with the desktop pointer.
    Menu.prototype.popup = function () {
      this.items.find(item => item.label === 'Inspect element').click();
    };
    page.emit('context-menu', {}, {x, y});
  } finally {
    Menu.prototype.popup = nativePopup;
  }
  await waitFor(() => window.contentView.children.length === 2 &&
    window.contentView.children.at(-1).webContents.getURL().startsWith('devtools://'), 'Inspect element reopened the dock');
  const inspectView = window.contentView.children.at(-1);
  const selectedElement = `(async () => {
    const [{Context}, {DOMModel}] = await Promise.all([
      import('./ui/legacy/legacy.js'), import('./core/sdk/sdk.js')
    ]);
    return Context.Context.instance().flavor(DOMModel.DOMNode)?.localName();
  })()`;
  await waitFor(async () => (await inspectView.webContents.executeJavaScript(selectedElement)) === 'a',
    'Inspect element selected the local link');
  assert.equal(BrowserWindow.getAllWindows().length, 1);

  await chooseCommand('private');
  assert.equal(await ui('document.querySelector("#reset-view").hidden'), false);
  assert.ok(await ui('document.querySelector("#end-workspace").getBoundingClientRect().bottom') < dockTop);
  await ui('document.querySelector("#close-side-panel").click()');
  await waitFor(() => ui('document.querySelector("#reset-view").hidden'), 'Workspace Settings closed');
  assert.equal(page.getURL(), origin + '/');

  const oldSession = page.session;
  assert.equal((await oldSession.cookies.get({url: origin}))[0].value, 'private');

  await page.executeJavaScript('document.querySelector("a").click()', true);
  await waitFor(() => page.getURL() === origin + '/next', 'link navigation');
  await waitFor(async () => (await state()).tabs[0].back, 'back history');
  await ui('document.querySelector("#back").click()');
  await waitFor(() => page.getURL() === origin + '/', 'back button');
  await waitFor(async () => (await state()).tabs[0].forward, 'forward history');
  await ui('document.querySelector("#forward").click()');
  await waitFor(() => page.getURL() === origin + '/next', 'forward button');
  const press = (keyCode, modifiers = []) => {
    window.webContents.focus();
    window.webContents.sendInputEvent({type: 'keyDown', keyCode, modifiers});
    window.webContents.sendInputEvent({type: 'keyUp', keyCode, modifiers});
  };
  const primary = process.platform === 'darwin' ? 'meta' : 'control';
  const beforeReload = nextRequests.length;
  press('R', [primary]);
  await waitFor(() => nextRequests.length > beforeReload && !page.isLoading(), 'reload shortcut');
  const beforeHardReload = nextRequests.length;
  press('R', [primary, 'shift']);
  await waitFor(() => nextRequests.length > beforeHardReload && !page.isLoading(), 'hard reload shortcut');
  assert.equal(nextRequests.at(-1)['cache-control'], 'no-cache');
  press('Left', ['alt']);
  await waitFor(() => page.getURL() === origin + '/', 'back shortcut');
  press('Right', ['alt']);
  await waitFor(() => page.getURL() === origin + '/next', 'forward shortcut');
  await command('copy');
  assert.equal(await clipboard.readText(), origin + '/next');

  await ui('document.querySelector("#new-tab").click()');
  await waitFor(async () => (await state()).tabs.length === 2, 'new tab');
  const originalTab = (await state()).tabs[0].id;
  assert.equal(window.contentView.children.length, 1, 'Switching tabs closes the previous tab inspector');
  const secondTab = (await state()).active;
  press('Tab', ['control']);
  await waitFor(async () => (await state()).active === originalTab, 'next tab wraps to the first');
  press('Tab', ['control', 'shift']);
  await waitFor(async () => (await state()).active === secondTab, 'previous tab wraps to the last');
  press('1', [primary]);
  await waitFor(async () => (await state()).active === originalTab, 'jump to first tab');
  press('9', [primary]);
  await waitFor(async () => (await state()).active === secondTab, 'jump to last tab');
  const devOrigin = origin.replace('127.0.0.1', 'lilibrowser-fixture.test');
  await visit(devOrigin);
  await waitFor(async () => (await state()).site?.origin === devOrigin, 'explicit HTTP on non-loopback hostname');
  await visit(origin + '/redirect-http');
  await waitFor(async () => (await state()).site?.origin === devOrigin &&
    currentPage().getURL() === devOrigin + '/next', 'redirect to HTTP on non-loopback hostname');
  await ui('document.querySelectorAll(".tab-select")[0].click()');
  await waitFor(async () => (await state()).active === originalTab, 'tab switching');
  await ui('document.querySelectorAll(".tab-close")[1].click()');
  await waitFor(async () => (await state()).tabs.length === 1, 'close tab');

  await visit(origin + '/redirect');
  await waitFor(async () => (await state()).tabs[0].error.includes('Navigation blocked'), 'redirect with embedded credentials blocked');
  assert.equal(page.getURL(), origin + '/next');
  await chooseCommand('private');
  await ui('document.querySelector("#end-workspace").click(); document.querySelector("#confirm-reset").click()');
  await waitFor(async () => {
    const fresh = await state();
    return !fresh.resetting && fresh.active !== originalTab && fresh.tabs.length === 1;
  }, 'fresh session');
  assert.deepEqual(await oldSession.cookies.get({url: origin}), []);
  await visit(origin + '/next');
  await waitFor(async () => await pageTitle() === 'Fixture', 'page in new session');
  assert.notEqual(currentPage().session, oldSession);
  assert.deepEqual(await currentPage().session.cookies.get({url: origin}), []);
  if (process.platform === 'linux') {
    const nativeDialog = dialog.showMessageBox;
    let promptCount = 0;
    try {
      dialog.showMessageBox = async (_window, options) => {
        if (options.title === 'Site permissions') promptCount++;
        return {response: 1, checkboxChecked: false};
      };
      const capture = `(async () => {
        window.fixtureStream = await navigator.mediaDevices.getUserMedia({video: true, audio: true});
        return window.fixtureStream.getTracks().map(track => track.kind).sort();
      })()`;
      const freshPage = currentPage();
      assert.deepEqual(await freshPage.executeJavaScript(capture, true), ['audio', 'video']);
      assert.equal(promptCount, 1, 'the new workspace requests its own permission');
      await chooseCommand('reset-media');
      await waitFor(() => freshPage.isDestroyed(), 'reset stops capture by closing the old renderer');
      await waitFor(async () => (await state()).site?.origin === origin, 'site reloaded after media reset');
      assert.deepEqual(await currentPage().executeJavaScript(capture, true), ['audio', 'video']);
      assert.equal(promptCount, 2, 'capture after reset requires a new permission');
      await currentPage().executeJavaScript('window.fixtureStream.getTracks().forEach(track => track.stop())');
    } finally {
      dialog.showMessageBox = nativeDialog;
    }
  }
  const adminPage = currentPage();
  const adminState = await state();
  const adminWorkspace = adminState.workspaceId;
  await ui('document.querySelector("#active-workspace").click()');
  await waitFor(async () => (await state()).utilityPanel === 'workspace', 'workspace label opened settings');
  const adminView = window.contentView.children.find(view => view.webContents === adminPage);
  assert.ok(adminView.getVisible());
  assert.equal(adminView.getBounds().width, (await state()).divider);
  assert.ok(await ui(`{
    const panel = document.querySelector('#reset-view');
    const dock = document.querySelector('.dock');
    !panel.hidden && panel.getBoundingClientRect().bottom <= dock.getBoundingClientRect().top &&
      document.querySelector('#active-workspace').getAttribute('aria-expanded') === 'true';
  }`));
  await ui('document.querySelector("#active-workspace").click()');
  await waitFor(async () => (await state()).utilityPanel === null, 'workspace label closed settings');
  assert.equal(adminView.getBounds().width, window.getContentSize()[0]);
  const chooseWorkspaceColor = color => ui(`{
    const picker = document.querySelector('#workspace-color');
    picker.value = ${JSON.stringify(color)};
    picker.dispatchEvent(new Event('change'));
  }`);
  const dockColor = () => ui('getComputedStyle(document.querySelector(".dock")).backgroundColor');
  await chooseCommand('private');
  await chooseWorkspaceColor('sage');
  await waitFor(async () => await dockColor() === 'rgb(226, 236, 223)', 'active workspace color applied');
  assert.equal(await ui('getComputedStyle(document.documentElement).backgroundColor'), 'rgb(237, 244, 235)');
  assert.equal((await command('set-workspace-color', {id: adminWorkspace, color: 'invalid'})).ok, false);
  await ui('document.querySelector("#close-side-panel").click()');
  const dockWorkspace = () => ui('document.querySelector("#active-workspace-name").textContent');
  assert.equal(await dockWorkspace(), adminState.workspaces.find(item => item.id === adminWorkspace).name);
  const openRename = async () => {
    await chooseCommand('private');
    await ui('document.querySelector("#rename-workspace").click()');
  };
  const submitName = name => ui('document.querySelector("#workspace-name").value = ' +
    JSON.stringify(name) + '; document.querySelector("#rename-form").requestSubmit()');
  await openRename();
  await submitName('  Admin  ');
  await waitFor(async () => (await state()).workspaces.find(item => item.id === adminWorkspace)?.name === 'Admin',
    'workspace renamed from the privacy menu');
  await waitFor(() => ui('document.querySelector("#reset-view").hidden'), 'rename menu closed');
  assert.equal((await state()).active, adminState.active);
  await waitFor(async () => await dockWorkspace() === 'Admin', 'dock shows the active workspace name');
  assert.equal(await ui('document.querySelector("#title-bar-workspaces [aria-current=true] span:last-child").textContent'), 'Admin');
  assert.equal(window.getTitle(), 'Lilibrowser · Admin');
  assert.equal(currentPage(), adminPage);
  await adminPage.executeJavaScript('localStorage.setItem("role", "admin")');
  await adminPage.session.cookies.set({url: origin, name: 'role', value: 'admin'});

  await chooseCommand('private');
  await ui('document.querySelector("#new-workspace").click()');
  await waitFor(async () => (await state()).workspaces.length === 2, 'second workspace created');
  const userWorkspace = (await state()).workspaceId;
  await waitFor(async () => await dockColor() === 'rgb(240, 239, 233)', 'new workspace starts with the default color');
  assert.equal((await command('set-workspace-color', {id: adminWorkspace, color: 'sky'})).ok, false);
  await chooseCommand('private');
  await chooseWorkspaceColor('sky');
  await waitFor(async () => await dockColor() === 'rgb(226, 237, 247)', 'second workspace has its own color');
  await ui('document.querySelector("#close-side-panel").click()');
  await openRename();
  await submitName('admin');
  await waitFor(() => ui('document.querySelector("#rename-error").textContent.includes("already in use")'), 'duplicate name rejected');
  await submitName('Guest');
  await waitFor(() => ui('document.querySelector("#reset-view").hidden'), 'guest rename saved');
  assert.equal((await state()).workspaces.find(item => item.id === userWorkspace).name, 'Guest');
  await waitFor(async () => await dockWorkspace() === 'Guest', 'dock shows the active workspace name');
  await visit(origin + '/next');
  await waitFor(async () => (await state()).site?.origin === origin, 'same origin in second workspace');
  const userPage = currentPage();
  const userSession = userPage.session;
  const longPath = '/next?q=' + 'a'.repeat(8200);
  await userPage.executeJavaScript('const link = document.querySelector("a"); link.href = ' +
    JSON.stringify(longPath) + '; link.click();', true);
  await waitFor(() => userPage.getURL() === origin + longPath, 'long URL followed from page');
  assert.notEqual(userSession, adminPage.session);
  assert.deepEqual(await userSession.cookies.get({url: origin}), []);
  assert.equal(await userPage.executeJavaScript('localStorage.getItem("role")'), null);
  await userSession.cookies.set({url: origin, name: 'role', value: 'user'});
  await userPage.executeJavaScript('localStorage.setItem("role", "user"); sessionStorage.setItem("role", "user")');

  const userTab = (await state()).active;
  const otherOrigin = origin.replace('127.0.0.1', 'localhost');
  await ui('document.querySelector("#new-tab").click()');
  await waitFor(async () => (await state()).active !== userTab, 'other tab created');
  const otherTab = (await state()).active;
  await visit(otherOrigin + '/next');
  await waitFor(async () => (await state()).site?.origin === otherOrigin, 'other origin in same workspace');
  const otherPage = currentPage();
  await otherPage.executeJavaScript('localStorage.setItem("keep", "yes")');
  const addFrame = '(() => { const frame = document.createElement("iframe"); frame.src = ' +
    JSON.stringify(origin + '/next') + '; document.body.append(frame); })()';
  await otherPage.executeJavaScript(addFrame);
  const frameURL = origin + '/next';
  const frame = () => otherPage.mainFrame.frames.find(item => item.url === frameURL);
  await waitFor(() => frame(), 'cross-origin iframe loaded');
  await frame().executeJavaScript('sessionStorage.setItem("role", "embedded")');
  await otherPage.executeJavaScript('document.querySelector("iframe").remove()');
  await otherPage.executeJavaScript(addFrame);
  await waitFor(() => frame(), 'iframe reinserted before reset');
  assert.equal(await frame().executeJavaScript('sessionStorage.getItem("role")'), 'embedded');
  await otherPage.executeJavaScript('document.querySelector("iframe").remove()');
  await command('select', userTab);
  await waitFor(async () => (await state()).site?.tabId === userTab, 'return to site under test');

  const invalid = await command('reset-site', {origin, tabId: originalTab});
  assert.equal(invalid.ok, false);
  assert.equal((await userSession.cookies.get({url: origin}))[0].value, 'user');
  await chooseCommand('private');
  await ui('document.querySelector("#reset-site").click()');
  const prompt = await ui('document.querySelector("#privacy-confirmation").textContent');
  assert.ok(prompt.includes(origin));
  await ui('document.querySelector("#confirm-site").click()');
  await waitFor(async () => !((await state()).resetting) && userPage.isDestroyed() && currentPage() !== otherPage &&
    (await state()).site?.origin === origin, 'site data cleared and same tab reloaded');
  assert.equal((await state()).active, userTab);
  assert.deepEqual(await userSession.cookies.get({url: origin}), []);
  assert.equal(currentPage().getURL(), origin + longPath);
  assert.deepEqual(await currentPage().executeJavaScript('[localStorage.getItem("role"), sessionStorage.getItem("role")]'), [null, null]);
  assert.ok(otherPage.isDestroyed(), 'Tab that previously embedded the site gets a fresh sessionStorage namespace');
  await command('select', otherTab);
  await waitFor(async () => (await state()).site?.origin === otherOrigin, 'embedding tab reopened');
  const reopened = currentPage();
  assert.equal(await reopened.executeJavaScript('localStorage.getItem("keep")'), 'yes');
  await reopened.executeJavaScript(addFrame);
  const reopenedFrame = () => reopened.mainFrame.frames.find(item => item.url === frameURL);
  await waitFor(() => reopenedFrame(), 'iframe reopened');
  assert.equal(await reopenedFrame().executeJavaScript('sessionStorage.getItem("role")'), null);

  await command('select', userTab);
  blockLongPage = true;
  const failedReload = await command('reset-site', (await state()).site);
  assert.equal(failedReload.ok, false);
  assert.match(failedReload.message, /could not be reloaded/);
  assert.match((await state()).tabs.find(tab => tab.id === userTab).error, /Navigation blocked/);
  blockLongPage = false;
  assert.equal((await command('reload')).ok, true);
  assert.equal((await state()).tabs.find(tab => tab.id === userTab).url, origin + longPath);

  await chooseCommand('private');
  await ui('const picker = document.querySelector("#workspace-select"); picker.value = ' + JSON.stringify(adminWorkspace) +
    '; picker.dispatchEvent(new Event("change"));');
  await waitFor(async () => (await state()).workspaceId === adminWorkspace, 'return to admin workspace');
  await waitFor(async () => await dockColor() === 'rgb(226, 236, 223)', 'previous workspace color restored');
  await waitFor(async () => await dockWorkspace() === 'Admin', 'dock shows the active workspace name');
  assert.equal((await adminPage.session.cookies.get({url: origin, name: 'role'}))[0].value, 'admin');
  assert.equal(await adminPage.executeJavaScript('localStorage.getItem("role")'), 'admin');
  assert.notEqual(adminWorkspace, userWorkspace);
  await chooseCommand('split');
  await waitFor(async () => (await state()).split?.length === 2, 'split opened with a new tab');
  const [leftId, rightId] = (await state()).split;
  assert.equal(leftId, adminState.active);
  assert.equal((await state()).active, rightId);
  await waitFor(() => ui('document.activeElement.id === "address"'), 'address focused for blank pane');
  await visit(devOrigin + '/next');
  await waitFor(async () => (await state()).site?.origin === devOrigin, 'right pane showing second URL');
  const leftView = window.contentView.children.find(view => view.webContents === adminPage);
  const rightView = window.contentView.children.find(view => view.webContents.getURL() === devOrigin + '/next');
  assert.ok(leftView.getVisible() && rightView.getVisible());
  const leftBounds = leftView.getBounds();
  const rightBounds = rightView.getBounds();
  assert.equal(leftBounds.x, 0);
  assert.equal(rightBounds.x, leftBounds.width + 4);
  assert.equal(rightBounds.x + rightBounds.width, window.getContentSize()[0]);
  assert.equal(leftBounds.y, titleBarHeight + 34);
  assert.equal(rightBounds.y, leftBounds.y);
  assert.equal(rightView.webContents.session, adminPage.session);

  leftView.webContents.sendInputEvent({type: 'mouseDown', x: 100, y: 100, button: 'left', clickCount: 1});
  leftView.webContents.sendInputEvent({type: 'mouseUp', x: 100, y: 100, button: 'left', clickCount: 1});
  await waitFor(async () => (await state()).active === leftId, 'clicking the left page activates its pane');
  await ui('document.querySelector("#split-right").click()');
  await waitFor(async () => (await state()).active === rightId, 'right heading activates right pane');
  await ui('document.querySelector("#split-left").click()');
  await waitFor(async () => (await state()).active === leftId, 'left heading activates left pane');
  assert.equal(await ui('document.querySelector("#address").value'), origin + '/next');
  await chooseCommand('devtools');
  await waitFor(async () => (await state()).inspecting, 'DevTools opened for the active split pane');
  assert.ok(leftView.getVisible() && rightView.getVisible());
  await chooseCommand('tools');
  await waitFor(async () => (await state()).toolsOpen && !(await state()).inspecting, 'Tools takes over right panel');
  assert.ok(leftView.getVisible() && rightView.getVisible());
  await command('switch-workspace', userWorkspace);
  assert.ok(!leftView.getVisible() && !rightView.getVisible());
  assert.equal((await state()).toolsOpen, false);
  assert.equal((await state()).split, null);
  await command('switch-workspace', adminWorkspace);
  assert.deepEqual((await state()).split, [leftId, rightId]);
  assert.ok(leftView.getVisible() && rightView.getVisible());

  await chooseCommand('split');
  await waitFor(async () => (await state()).split === null, 'split exited');
  assert.equal((await state()).tabs.length, 2);
  assert.ok(leftView.getVisible() && !rightView.getVisible());
  await command('toggle-split');
  await command('close', leftId);
  assert.equal((await state()).split, null);
  assert.equal((await state()).active, rightId);
  assert.equal(rightView.getBounds().width, window.getContentSize()[0]);
  const previousProjectSession = rightView.webContents.session;
  await previousProjectSession.cookies.set({url: devOrigin, name: 'project-fixture', value: 'previous'});
  press('K', [primary]);
  await waitFor(() => BrowserWindow.getAllWindows().length === 2, 'command palette shortcut opened');
  const commandWindow = () => BrowserWindow.getAllWindows().find(item => item !== window);
  const paletteUI = script => commandWindow().webContents.executeJavaScript(script);
  const searchCommand = query => paletteUI('(() => { const field = document.querySelector("#command-search"); field.value = ' +
    JSON.stringify(query) + '; field.dispatchEvent(new Event("input")); })()');
  await waitFor(() => paletteUI('document.querySelectorAll("#command-results button").length > 0'), 'palette commands loaded');
  assert.equal(await paletteUI('document.querySelector("#command-results [data-action=private]").textContent'), 'Workspace Settings');
  await searchCommand('rename workspace');
  assert.equal(await paletteUI('document.querySelector("[role=group]").getAttribute("aria-label")'), 'Workspaces');
  assert.equal(await paletteUI('document.querySelector("#command-results [aria-selected=true]").dataset.action'), 'private');
  if (app.commandLine.hasSwitch('force-prefers-reduced-motion')) {
    assert.equal(await paletteUI("matchMedia('(prefers-reduced-motion: reduce)').matches"), true);
  }
  assert.ok(await paletteUI(`getComputedStyle(document.querySelector('main')).animationName ===
    (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'none' : 'palette-appear')`));
  await searchCommand('json');
  assert.equal(await paletteUI('document.querySelector("#command-results [role=group]").getAttribute("aria-label")'), 'Tools');
  await paletteUI(`document.querySelector('#command-search').dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowDown'}))`);
  assert.match(await paletteUI('document.querySelector("#command-results [aria-selected=true]").textContent'), /Diff/);
  await searchCommand('new project');
  await paletteUI('document.querySelector("#command-results button").click()');
  const urls = [devOrigin + '/next', origin + '/next', origin + '/lazy'];
  await paletteUI('document.querySelector("#project-name").value = "Smoke project";' +
    'document.querySelector("#project-urls").value = ' + JSON.stringify(urls.join('\n')) + ';' +
    'document.querySelector("#project-split").checked = true;' +
    'document.querySelector("#project-form").requestSubmit()');
  await waitFor(() => paletteUI('document.querySelector("#project-form").hidden'), 'preset saved');
  const rejectedPreset = await paletteUI('window.palette.action("save-preset", ' +
    JSON.stringify({name: 'Invalid preset', urls: ['https://fixture:fake@dev.test/'], split: false}) + ')');
  assert.equal(rejectedPreset.ok, false);
  const persisted = JSON.parse(await readFile(path.join(testProfile, 'project-presets.json'), 'utf8'));
  assert.deepEqual(persisted.presets[0].urls, urls);
  assert.deepEqual(Object.keys(persisted.presets[0]).sort(), ['id', 'name', 'split', 'urls']);
  await searchCommand('smoke project');
  await paletteUI('setTimeout(() => document.querySelector("#command-search").dispatchEvent(new KeyboardEvent("keydown", {key: "Enter", bubbles: true})), 20)');
  await waitFor(() => BrowserWindow.getAllWindows().length === 1, 'project launched from palette');
  await waitFor(async () => (await state()).tabs.filter(tab => tab.hasPage && !tab.pending).length === 2, 'project split pages loaded');
  const project = await state();
  assert.equal(project.tabs.length, 3);
  assert.deepEqual(project.split, project.tabs.slice(0, 2).map(tab => tab.id));
  assert.equal(project.tabs[2].hasPage, false);
  const projectView = window.contentView.children.find(view => view.getVisible() && view.webContents.getURL() === urls[0]);
  assert.notEqual(projectView.webContents.session, previousProjectSession);
  assert.equal((await projectView.webContents.session.cookies.get({url: devOrigin, name: 'project-fixture'})).length, 0);

  await ui('document.querySelector("#open-palette").click()');
  await waitFor(() => commandWindow()?.webContents.getURL().endsWith('/palette.html'), 'palette reopened');
  await waitFor(() => paletteUI('document.querySelectorAll("#command-results button").length > 0'), 'saved preset reloaded');
  await searchCommand('edit smoke project');
  await paletteUI('document.querySelector("#command-results button").click(); document.querySelector("#project-name").value = "Renamed project";' +
    'document.querySelector("#project-form").requestSubmit()');
  await waitFor(() => paletteUI('document.querySelector("#project-form").hidden'), 'preset edit saved');
  const edited = JSON.parse(await readFile(path.join(testProfile, 'project-presets.json'), 'utf8'));
  assert.equal(edited.presets[0].name, 'Renamed project');
  assert.deepEqual(edited.presets[0].urls, urls);
  await searchCommand('timestamp');
  await paletteUI('setTimeout(() => document.querySelector("#command-results button").click(), 20)');
  await waitFor(async () => (await state()).toolsOpen && BrowserWindow.getAllWindows().length === 1, 'tool opened from palette');
  const timestampView = window.contentView.children.at(-1);
  await waitFor(async () => timestampView.webContents.getURL().endsWith('/tools.html') &&
    await timestampView.webContents.executeJavaScript('!document.querySelector("#timestamp").hidden'), 'timestamp tool selected');
  await command('open-tools');
  for (let count = (await state()).workspaces.length; count < 10; count++) {
    assert.equal((await command('new-workspace')).ok, true);
  }
  const fullList = (await state()).workspaces;
  assert.equal(fullList.length, 10);
  assert.equal((await command('new-workspace')).ok, false);
  await waitFor(() => ui('document.querySelectorAll("#title-bar-workspaces button").length === 10'), 'all workspaces shown');
  await ui('document.querySelector("#title-bar-workspaces button:nth-child(2)").click()');
  await waitFor(async () => (await state()).workspaceId === fullList[1].id, 'title bar click switched workspace');
  press('0', [primary, 'shift']);
  await waitFor(async () => (await state()).workspaceId === fullList[9].id, 'shortcut switched to the tenth workspace');
  await waitFor(() => ui('document.querySelector("#title-bar-workspaces button:nth-child(10)").getAttribute("aria-current") === "true"'),
    'tenth workspace highlighted');
  console.log('Desktop smoke passed: local page, bridge isolation, camera and microphone permissions, DevTools, responsive viewport, authenticator, developer tools, project presets, command palette, find in page, history, refresh, downloads, live local clock, link tabs, shortcuts, copy, tabs and Split View, redirect policy, workspace isolation and site reset');
}

smoke().then(
  () => app.exit(0),
  error => { console.error(error); app.exit(1); }
);
