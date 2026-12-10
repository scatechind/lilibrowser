const {app, WebContentsView, ipcMain, clipboard, safeStorage, session} = require('electron');
const {randomUUID} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {parseAccount, currentCode} = require('./totp.cjs');

const pagePath = path.join(__dirname, 'authenticator.html');
const pageURL = pathToFileURL(pagePath).href;
const maxAccounts = 100;
let panel;
let accounts;

function storageAvailable() {
  return safeStorage.isEncryptionAvailable() &&
    (process.platform !== 'linux' || ['gnome_libsecret', 'kwallet', 'kwallet5', 'kwallet6']
      .includes(safeStorage.getSelectedStorageBackend()));
}

function vaultPath() {
  return path.join(app.getPath('userData'), 'authenticator.vault');
}

function isStoredAccount(account) {
  return typeof account?.id === 'string' && typeof account.label === 'string' &&
    account.label.length > 0 && account.label.length <= 80 &&
    typeof account.secret === 'string' && /^(?:[a-f0-9]{2}){10,160}$/.test(account.secret) &&
    ['SHA1', 'SHA256', 'SHA512'].includes(account.algorithm) && [6, 8].includes(account.digits) &&
    Number.isInteger(account.period) && account.period >= 1 && account.period <= 300;
}

function readAccounts() {
  if (accounts) return accounts;
  let ciphertext;
  try {
    const file = vaultPath();
    if (fs.statSync(file).size > 128 * 1024) throw new Error('Unexpected vault size.');
    ciphertext = fs.readFileSync(file);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    accounts = [];
    return accounts;
  }
  const vault = JSON.parse(safeStorage.decryptString(ciphertext));
  if (vault?.version !== 1 || !Array.isArray(vault.accounts) || vault.accounts.length > maxAccounts ||
      !vault.accounts.every(isStoredAccount) || new Set(vault.accounts.map(item => item.id)).size !== vault.accounts.length) {
    throw new Error('Invalid vault.');
  }
  accounts = vault.accounts;
  return accounts;
}

function saveAccounts(next) {
  const file = vaultPath();
  const temporary = file + '.' + randomUUID() + '.tmp';
  const ciphertext = safeStorage.encryptString(JSON.stringify({version: 1, accounts: next}));
  try {
    fs.writeFileSync(temporary, ciphertext, {mode: 0o600, flag: 'wx', flush: true});
    fs.renameSync(temporary, file);
  } finally {
    fs.rmSync(temporary, {force: true});
  }
  accounts = next;
}

ipcMain.handle('authenticator:action', async (event, action, value) => {
  if (!panel || event.sender !== panel.webContents || event.senderFrame !== panel.webContents.mainFrame ||
      event.senderFrame.url !== pageURL) throw new Error('Untrusted authenticator command.');

  const unavailable = {ok: false, message: 'Secure OS storage is unavailable. Unlock or set up your system keyring to use the authenticator.'};
  let saved;
  try {
    if (!storageAvailable()) return unavailable;
    saved = readAccounts();
  } catch {
    return {ok: false, message: 'The encrypted vault could not be opened.'};
  }

  if (action === 'add') {
    if (saved.length >= maxAccounts) return {ok: false, message: 'You can store up to 100 accounts.'};
    let account;
    try {
      account = parseAccount(value);
    } catch (error) {
      return {ok: false, message: error.message};
    }
    try {
      saveAccounts([...saved, {id: randomUUID(), ...account}]);
      return {ok: true};
    } catch {
      return {ok: false, message: 'The encrypted account could not be saved.'};
    }
  }

  try {
    if (action === 'list') {
      const now = Date.now();
      return {ok: true, accounts: saved.map(({id, label, ...settings}) => ({
        id, label, period: settings.period, ...currentCode(settings, now)
      }))};
    }
    const account = saved.find(item => item.id === value);
    if (!account) return {ok: false, message: 'Account not found.'};
    if (action === 'remove') {
      saveAccounts(saved.filter(item => item !== account));
      return {ok: true};
    }
    if (action === 'copy') {
      await clipboard.writeText(currentCode(account).code);
      return {ok: true};
    }
  } catch {
    return {ok: false, message: 'The authenticator could not complete that action.'};
  }
  return {ok: false, message: 'Unknown authenticator action.'};
});

function createAuthenticatorView(onFailure) {
  const view = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, 'authenticator-preload.cjs'),
      session: session.fromPartition('lili-local-authenticator', {cache: false}),
      sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: false,
      spellcheck: false, navigateOnDragDrop: false
    }
  });
  panel = view;
  const contents = view.webContents;
  view.setBackgroundColor('#f7f6f2');
  contents.setWindowOpenHandler(() => ({action: 'deny'}));
  contents.on('will-navigate', event => event.preventDefault());
  contents.once('destroyed', () => {
    if (panel === view) {
      panel = undefined;
      accounts = undefined;
    }
  });
  contents.once('render-process-gone', () => onFailure(view));
  contents.loadFile(pagePath).catch(() => onFailure(view));
  return view;
}

module.exports = {createAuthenticatorView};
