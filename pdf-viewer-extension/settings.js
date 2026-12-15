// SPDX-License-Identifier: MIT
// Author: JoyRC
import {checkForUpdate,compareVersions} from './update-source.js';
import {chooseFolder,ensureFolderAccess,installUpdate,pendingInstallation,
  recoverInstallation, selectedFolder} from './update-folder.js';

const get = id => document.getElementById(id);
const version = chrome.runtime.getManifest().version;
const intervals = {weekly:7, monthly:30, quarterly:90};
const schedule = get('schedule');
const status = get('status');
const updateButtons = [...document.querySelectorAll('#updates-heading ~ button, #available button, #consent button, #installed button, #interrupted button, #choose-folder')];
let folder;
let update;
let busy = false;

const selection = get('selection-preset');
const {selectionPreset = 'black'} = await chrome.storage.local.get('selectionPreset');
selection.value = selectionPreset;
selection.addEventListener('change', () => {
  chrome.storage.local.set({selectionPreset:selection.value}).catch(error => {
    status.textContent = error.message;
  });
});
get('auto-check').addEventListener('click', () => run(async () => {
  const enabled = get('auto-check').getAttribute('aria-pressed') !== 'true';
  await reschedule({updateAutoCheck:enabled});
  if (enabled) get('consent').hidden = true;
}));

get('current-version').textContent = `Version ${version}`;

async function render() {
  const {updateSchedule,updateNextAt,updateLastCheck,updateCandidate,updateDue,updateAutoCheck} =
    await chrome.storage.local.get(['updateSchedule','updateNextAt','updateLastCheck','updateCandidate','updateDue','updateAutoCheck']);
  schedule.value = Object.hasOwn(intervals,updateSchedule) ? updateSchedule : 'never';
  const automatic = updateAutoCheck === true;
  get('auto-check').setAttribute('aria-pressed', String(automatic));
  get('auto-check').textContent = automatic ? 'On' : 'Off';
  schedule.disabled = automatic;
  get('next-reminder').textContent = automatic ? 'Automatic checks run weekly.' : updateDue ? 'An update check is due.' :
    updateNextAt && schedule.value !== 'never' ? `Next reminder on ${new Date(updateNextAt).toLocaleDateString()}` : '';
  get('last-check').textContent = updateLastCheck ? `Last checked on ${new Date(updateLastCheck).toLocaleDateString()}` : '';
  get('folder-label').textContent = folder ? `Selected folder · ${folder.name}` : 'No update folder selected';
  update = updateCandidate && compareVersions(updateCandidate.version,version) > 0 ? updateCandidate : null;
  const journal = await pendingInstallation();
  const ready = journal?.status === 'ready' && compareVersions(journal.version,version) > 0;
  const interrupted = journal?.status === 'writing';
  get('installed').hidden = !ready;
  get('interrupted').hidden = !interrupted;
  get('available').hidden = !update || ready || interrupted;
  get('choose-folder').disabled = busy || interrupted;
  get('install').disabled = busy || !folder;
  get('restore').disabled = busy || !folder;
  if (update) {
    get('available-version').textContent = `Version ${update.version} is available.`;
    if (/^[0-9a-f]{40}$/.test(update.commit)) {
      get('manual-download').href = `https://github.com/jrc1203/paperTouch/archive/${update.commit}.zip`;
    }
  }
  if (ready) get('installed-version').textContent = `Version ${journal.version} is ready to load.`;
  return !automatic && updateDue && !ready && !interrupted;
}

function reschedule(extra = {}) {
  const days = intervals[schedule.value];
  return chrome.storage.local.set({updateSchedule:schedule.value, updateDue:false,
    updateNextAt:days ? Date.now() + days * 86_400_000 : null, ...extra});
}

async function run(action) {
  if (busy) return;
  busy = true;
  updateButtons.forEach(button => { button.disabled = true; });
  schedule.disabled = true;
  status.textContent = '';
  try {
    await action();
  } catch (error) {
    status.textContent = error.name === 'AbortError' ? 'No change was made.' : error.message;
  } finally {
    busy = false;
    updateButtons.forEach(button => { button.disabled = false; });
    schedule.disabled = false;
    await render().catch(error => { status.textContent = error.message; });
  }
}

schedule.addEventListener('change', () => run(() => reschedule()));
get('choose-folder').addEventListener('click', () => run(async () => {
  folder = await chooseFolder();
  status.textContent = 'Update folder saved.';
}));
get('check-now').addEventListener('click', () => {
  status.textContent = '';
  get('consent').hidden = false;
  get('connect').focus();
});
get('skip').addEventListener('click', () => run(async () => {
  get('consent').hidden = true;
  await reschedule();
  status.textContent = 'The check was skipped.';
}));
get('connect').addEventListener('click', () => run(async () => {
  get('consent').hidden = true;
  status.textContent = 'Checking GitHub…';
  const candidate = await checkForUpdate(version);
  await reschedule({updateLastCheck:Date.now(),updateCandidate:candidate});
  status.textContent = candidate ? '' : 'No newer tagged version is available.';
}));
get('install').addEventListener('click', () => run(async () => {
  if (!folder || !update) return;
  await ensureFolderAccess(folder);
  await navigator.locks.request('paperTouch-install', async () => {
    await installUpdate(folder,update,message => { status.textContent = message; });
  });
  status.textContent = 'Files installed. Reload when you are ready.';
}));
get('restore').addEventListener('click', () => run(async () => {
  if (!folder) return;
  await ensureFolderAccess(folder);
  await navigator.locks.request('paperTouch-install', () => recoverInstallation(folder));
  status.textContent = 'The previous files were restored.';
}));
get('open-extensions').addEventListener('click', () => chrome.tabs.create({url:'chrome://extensions/'}));

const appearance = [...document.querySelectorAll('[data-dark-setting]')];
const themeControls = get('theme-controls');
function strokeText() {
  get('stroke-value').value = `${document.querySelector('[data-dark-setting="textStroke"]').value} px`;
}
function appearanceMessage(error) { get('appearance-status').textContent = error.message; }
async function saveAppearance(values) {
  const {webDarkGlobal} = await chrome.storage.local.get('webDarkGlobal');
  await chrome.storage.local.set({webDarkGlobal:{...webDarkGlobal,...values}});
  get('appearance-status').textContent = '';
}
for (const input of appearance) {
  input.addEventListener('change', () => {
    const key = input.dataset.darkSetting;
    const value = input.type === 'range' ? input.valueAsNumber : input.value.trim().toLowerCase();
    if (input.type === 'text' && !/^(auto|#[0-9a-f]{6})$/.test(value)) {
      appearanceMessage(new Error('Enter auto or a six-digit hex color such as #445566.'));
      return;
    }
    const settings = key === 'fontFamily' ?
      {fontFamily:input.value || 'system-ui',useFont:Boolean(input.value)} : {[key]:value};
    saveAppearance(settings).catch(appearanceMessage);
  });
  if (input.type === 'range') input.addEventListener('input',strokeText);
}
themeControls.addEventListener('click',async () => {
  const value = themeControls.getAttribute('aria-pressed') !== 'true';
  try {
    await saveAppearance({styleSystemControls:value});
    themeControls.setAttribute('aria-pressed',String(value));
  } catch (error) { appearanceMessage(error); }
});

try {
  folder = await selectedFolder();
  const {webDarkGlobal:dark = {}} = await chrome.storage.local.get('webDarkGlobal');
  for (const input of appearance) {
    const key = input.dataset.darkSetting;
    if (dark[key] !== undefined) input.value = key === 'fontFamily' && !dark.useFont ? '' : dark[key];
  }
  themeControls.setAttribute('aria-pressed',String(dark.styleSystemControls !== false));
  strokeText();
  if (await render()) get('consent').hidden = false;
} catch (error) {
  status.textContent = error.message;
}

chrome.storage.onChanged.addListener((changes,area) => {
  if (area === 'local' && (changes.updateDue || changes.updateCandidate || changes.updateLastCheck || changes.updateAutoCheck) && !busy) {
    render().then(due => {
      if (due) get('consent').hidden = false;
    }).catch(error => { status.textContent = error.message; });
  }
});
