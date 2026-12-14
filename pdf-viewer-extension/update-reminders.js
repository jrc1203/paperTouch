// SPDX-License-Identifier: MIT
// Author: JoyRC
const reminder = 'paperTouch-update-reminder';
const day = 86_400_000;
const intervals = {weekly:7, monthly:30, quarterly:90};

function report(error) {
  console.warn('Update reminder could not be scheduled.',error);
}

async function syncReminder() {
  const {updateSchedule, updateNextAt, updateDue} =
    await chrome.storage.local.get(['updateSchedule','updateNextAt','updateDue']);
  await chrome.action.setBadgeText({text:updateDue && intervals[updateSchedule] ? '↑' : ''});
  if (!updateDue) await chrome.notifications.clear(reminder);
  if (!intervals[updateSchedule] || updateDue) {
    await chrome.alarms.clear(reminder);
    return;
  }
  const when = updateNextAt ?? Date.now() + intervals[updateSchedule] * day;
  await chrome.alarms.create(reminder,{when:Math.max(Date.now() + 1000,when)});
}

chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name !== reminder) return;
  (async () => {
    const {updateSchedule,updateNextAt} = await chrome.storage.local.get(['updateSchedule','updateNextAt']);
    if (!intervals[updateSchedule] || (updateNextAt && Date.now() + 1000 < updateNextAt)) return;
    await chrome.storage.local.set({updateDue:true});
    await chrome.notifications.create(reminder,{
      type:'basic', iconUrl:chrome.runtime.getURL('icons/rho-tau-128.png'),
      title:'ρaperτouch · Update check due',
      message:'Open Settings to decide whether to connect to GitHub.',
    });
  })().catch(report);
});
chrome.notifications.onClicked.addListener(id => {
  if (id === reminder) chrome.runtime.openOptionsPage().catch(report);
});
chrome.storage.onChanged.addListener((changes,area) => {
  if (area === 'local' && ['updateSchedule','updateNextAt','updateDue'].some(key => key in changes)) {
    syncReminder().catch(report);
  }
});
chrome.runtime.onStartup.addListener(() => syncReminder().catch(report));
chrome.runtime.onInstalled.addListener(() => syncReminder().catch(report));

chrome.runtime.onInstalled.addListener(({reason}) => {
  if (reason !== 'install') return;
  chrome.tabs.create({url:chrome.runtime.getURL('settings.html?tour=1')}).catch(report);
});
