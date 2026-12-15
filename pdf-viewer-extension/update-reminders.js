// SPDX-License-Identifier: MIT
// Author: JoyRC
import {checkForUpdate, compareVersions} from './update-source.js';

const automaticAlarm = 'paperTouch-weekly-update-check';
const availableNotice = 'paperTouch-update-available';
const version = chrome.runtime.getManifest().version;
const reminder = 'paperTouch-update-reminder';
const day = 86_400_000;
const intervals = {weekly:7, monthly:30, quarterly:90};

function report(error) {
  console.warn('Update reminder could not be scheduled.',error);
}

async function syncReminder() {
  const {updateSchedule, updateNextAt, updateDue, updateAutoCheck, updateCandidate} =
    await chrome.storage.local.get(['updateSchedule','updateNextAt','updateDue','updateAutoCheck','updateCandidate']);
  const available = updateCandidate && compareVersions(updateCandidate.version, version) > 0;
  await chrome.action.setBadgeText({text:available || (!updateAutoCheck && updateDue && intervals[updateSchedule]) ? '↑' : ''});
  await chrome.action.setTitle({title:available ? 'ρaperτouch · Update available' : 'ρaperτouch reading controls'});
  if (!available) await chrome.notifications.clear(availableNotice);
  if (updateAutoCheck) {
    if (!await chrome.alarms.get(automaticAlarm)) {
      await chrome.alarms.create(automaticAlarm,{periodInMinutes:7 * 24 * 60});
    }
  } else {
    await chrome.alarms.clear(automaticAlarm);
  }
  if (!updateDue || updateAutoCheck) await chrome.notifications.clear(reminder);
  if (updateAutoCheck || !intervals[updateSchedule] || updateDue) {
    await chrome.alarms.clear(reminder);
    return;
  }
  const when = updateNextAt ?? Date.now() + intervals[updateSchedule] * day;
  await chrome.alarms.create(reminder,{when:Math.max(Date.now() + 1000,when)});
}

async function automaticCheck() {
  const {updateAutoCheck, updateLastCheck} =
    await chrome.storage.local.get(['updateAutoCheck','updateLastCheck']);
  if (!updateAutoCheck || Date.now() - (updateLastCheck ?? 0) < day) return;
  const candidate = await checkForUpdate(version);
  const current = await chrome.storage.local.get(['updateAutoCheck','updateCandidate','updateLastCheck']);
  if (!current.updateAutoCheck || current.updateLastCheck !== updateLastCheck) return;
  await chrome.storage.local.set({updateCandidate:candidate, updateLastCheck:Date.now()});
  if (candidate && candidate.version !== current.updateCandidate?.version) {
    await chrome.notifications.create(availableNotice,{
      type:'basic', iconUrl:chrome.runtime.getURL('icons/rho-tau-128.png'),
      title:'ρaperτouch · Update available',
      message:`Version ${candidate.version} is ready to install from Settings.`,
    });
  }
}

chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === automaticAlarm) {
    automaticCheck().catch(report);
    return;
  }
  if (alarm.name !== reminder) return;
  (async () => {
    const {updateSchedule,updateNextAt,updateAutoCheck} =
      await chrome.storage.local.get(['updateSchedule','updateNextAt','updateAutoCheck']);
    if (updateAutoCheck || !intervals[updateSchedule] || (updateNextAt && Date.now() + 1000 < updateNextAt)) return;
    await chrome.storage.local.set({updateDue:true});
    await chrome.notifications.create(reminder,{
      type:'basic', iconUrl:chrome.runtime.getURL('icons/rho-tau-128.png'),
      title:'ρaperτouch · Update check due',
      message:'Open Settings to decide whether to connect to GitHub.',
    });
  })().catch(report);
});
chrome.notifications.onClicked.addListener(id => {
  if (id === reminder || id === availableNotice) chrome.runtime.openOptionsPage().catch(report);
});
chrome.storage.onChanged.addListener((changes,area) => {
  if (area === 'local' && ['updateSchedule','updateNextAt','updateDue','updateAutoCheck','updateCandidate'].some(key => key in changes)) {
    syncReminder().catch(report);
  }
});
chrome.runtime.onStartup.addListener(() => syncReminder().catch(report));
chrome.runtime.onInstalled.addListener(() => syncReminder().catch(report));

// Unpacked installs may only report startup after their files are replaced.
function announceVersion(previousVersion, firstInstall = false) {
  return navigator.locks.request('paperTouch-release-notes', async () => {
    const {announcedVersion, readingMode, webThemeMode, updateLastCheck, selectionPreset} =
      await chrome.storage.local.get([
        'announcedVersion','readingMode','webThemeMode','updateLastCheck','selectionPreset',
      ]);
    const hasPreviousUse = readingMode || webThemeMode || updateLastCheck || selectionPreset;
    if (firstInstall && !announcedVersion && !hasPreviousUse) {
      await chrome.storage.local.set({announcedVersion:version});
      await chrome.tabs.create({url:chrome.runtime.getURL('settings.html?tour=1')});
      return;
    }
    if (announcedVersion === version || (!announcedVersion && !previousVersion && !hasPreviousUse)) return;
    // 0.1.44 is the last release before the changes in this announcement.
    const previous = announcedVersion || previousVersion || '0.1.44';
    if (compareVersions(version, previous) <= 0) return;
    const page = chrome.runtime.getURL('whats-new.html');
    await chrome.tabs.create({url:page + '?from=' + encodeURIComponent(previous)});
    await chrome.storage.local.set({announcedVersion:version});
  });
}

chrome.runtime.onInstalled.addListener(({reason, previousVersion}) => {
  if (reason === 'install' || reason === 'update') {
    announceVersion(previousVersion, reason === 'install').catch(report);
  }
});
chrome.runtime.onStartup.addListener(() => announceVersion().catch(report));
