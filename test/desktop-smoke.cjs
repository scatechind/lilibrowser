const assert = require('node:assert/strict');
const {createServer} = require('node:http');
const {once} = require('node:events');
const {writeFile} = require('node:fs/promises');
const {setTimeout: delay} = require('node:timers/promises');
const {app, clipboard} = require('electron');
const {ready} = require('../src/main.cjs');

const server = createServer((request, response) => {
  if (request.url === '/redirect') {
    response.writeHead(302, {Location: 'http://example.invalid/'});
    response.end();
    return;
  }
  if (request.url === '/') response.setHeader('Set-Cookie', 'sample=private; Path=/');
  response.setHeader('Content-Type', 'text/html; charset=utf-8');
  response.end('<!doctype html><title>Fixture</title><a href="/next">Next</a>');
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
  if (process.env.LILI_SCREENSHOT) {
    const image = await window.webContents.capturePage();
    assert.ok(!image.isEmpty(), 'Expected a rendered start page');
    await writeFile(process.env.LILI_SCREENSHOT, image.toPNG());
  }
  await visit(origin);
  await waitFor(async () => await pageTitle() === 'Fixture', 'page title from local server');
  const page = currentPage();
  assert.equal(page.getURL(), origin + '/');
  assert.equal(await ui('getComputedStyle(document.querySelector("#address-form")).position'), 'static');
  assert.equal(await ui('document.querySelector("#address").value'), origin + '/');
  const dockTop = await ui('document.querySelector(".dock").getBoundingClientRect().top');
  const pageBounds = window.contentView.children.at(-1).getBounds();
  assert.deepEqual(pageBounds, {x: 0, y: 0, width: window.getContentSize()[0], height: dockTop});
  assert.equal(page.session.isPersistent(), false);
  assert.equal(await page.executeJavaScript('typeof require + " " + typeof window.browser'), 'undefined undefined');
  assert.equal(await page.executeJavaScript('Notification.permission'), 'denied');
  await ui('document.querySelector("#devtools").click()');
  await waitFor(() => page.isDevToolsOpened(), 'Chromium DevTools');
  page.closeDevTools();

  await ui('document.querySelector("#reset").click()');
  assert.equal(await ui('document.querySelector("#reset-view").hidden'), false);
  assert.ok(await ui('document.querySelector("#confirm-reset").getBoundingClientRect().top') > dockTop);
  await ui('document.querySelector("#cancel-reset").click()');
  assert.equal(await ui('document.querySelector("#reset-view").hidden'), true);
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
  await command('copy');
  assert.equal(await clipboard.readText(), origin + '/next');

  await ui('document.querySelector("#new-tab").click()');
  await waitFor(async () => (await state()).tabs.length === 2, 'new tab');
  const originalTab = (await state()).tabs[0].id;
  await ui('document.querySelectorAll(".tab-select")[0].click()');
  await waitFor(async () => (await state()).active === originalTab, 'tab switching');
  await ui('document.querySelectorAll(".tab-close")[1].click()');
  await waitFor(async () => (await state()).tabs.length === 1, 'close tab');

  await visit(origin + '/redirect');
  await waitFor(async () => (await state()).tabs[0].error.includes('Navigation blocked'), 'HTTP redirect blocked');
  assert.equal(page.getURL(), origin + '/next');
  await ui('document.querySelector("#reset").click(); document.querySelector("#confirm-reset").click()');
  await waitFor(async () => {
    const fresh = await state();
    return !fresh.resetting && fresh.active !== originalTab && fresh.tabs.length === 1;
  }, 'fresh session');
  assert.deepEqual(await oldSession.cookies.get({url: origin}), []);
  await visit(origin + '/next');
  await waitFor(async () => await pageTitle() === 'Fixture', 'page in new session');
  assert.notEqual(currentPage().session, oldSession);
  assert.deepEqual(await currentPage().session.cookies.get({url: origin}), []);
  console.log('Desktop smoke passed: local page, bridge isolation, permissions, DevTools, history, copy, tabs, redirect policy, session reset');
}

smoke().then(
  () => app.exit(0),
  error => { console.error(error); app.exit(1); }
);
