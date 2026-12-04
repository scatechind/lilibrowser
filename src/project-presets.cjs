const {app} = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {canNavigate} = require('./navigation.cjs');

const maximumPresets = 20;

function validatePreset(value) {
  const name = typeof value?.name === 'string' ? value.name.trim() : '';
  if (!name || name.length > 40 || /[\u0000-\u001f\u007f]/.test(name)) {
    throw new Error('Enter a name of 1–40 characters.');
  }
  if (!Array.isArray(value.urls) || value.urls.length < 1 || value.urls.length > 12) {
    throw new Error('Enter 1–12 URLs, one per line.');
  }
  const urls = value.urls.map(url => {
    if (typeof url !== 'string' || url.length > 2048 || /[\u0000-\u001f\u007f]/.test(url) ||
        !/^https?:\/\//i.test(url) || !canNavigate(url)) {
      throw new Error('Use complete HTTP or HTTPS URLs without embedded credentials.');
    }
    return new URL(url).href;
  });
  if (urls.some(url => url.length > 2048)) throw new Error('URLs must be at most 2048 characters.');
  if (value.split && urls.length < 2) throw new Error('Split View requires at least two URLs.');
  return {name, urls, split: Boolean(value.split)};
}

function presetFile() {
  return path.join(app.getPath('userData'), 'project-presets.json');
}

function listPresets() {
  let source;
  try {
    const file = presetFile();
    if (fs.statSync(file).size > 1024 * 1024) throw new Error();
    source = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw new Error('Project presets could not be read.');
  }
  try {
    const vault = JSON.parse(source);
    if (vault.version !== 1 || !Array.isArray(vault.presets) || vault.presets.length > maximumPresets) throw new Error();
    const ids = new Set();
    return vault.presets.map(preset => {
      if (typeof preset.id !== 'string' || ids.has(preset.id)) throw new Error();
      ids.add(preset.id);
      return {id: preset.id, ...validatePreset(preset)};
    });
  } catch {
    throw new Error('Project presets could not be read.');
  }
}

function writePresets(presets) {
  const file = presetFile();
  const temporary = file + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temporary, JSON.stringify({version: 1, presets}), {mode: 0o600, flag: 'wx', flush: true});
    fs.renameSync(temporary, file);
  } catch {
    throw new Error('Project presets could not be saved.');
  } finally {
    fs.rmSync(temporary, {force: true});
  }
}

function savePreset(value) {
  const preset = validatePreset(value);
  const presets = listPresets();
  const index = value.id ? presets.findIndex(item => item.id === value.id) : -1;
  if (value.id && index < 0) throw new Error('Project preset not found.');
  if (presets.some((item, i) => i !== index && item.name.toLowerCase() === preset.name.toLowerCase())) {
    throw new Error('That preset name is already in use.');
  }
  if (index < 0 && presets.length >= maximumPresets) throw new Error('You can save up to 20 project presets.');
  const record = {id: value.id || randomUUID(), ...preset};
  if (index < 0) presets.push(record);
  else presets[index] = record;
  writePresets(presets);
}

function deletePreset(id) {
  const presets = listPresets();
  if (!presets.some(item => item.id === id)) throw new Error('Project preset not found.');
  writePresets(presets.filter(item => item.id !== id));
}

module.exports = {listPresets, savePreset, deletePreset};
