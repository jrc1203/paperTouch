// The worker forwards the Alt+P command to the active PDF tab.
const MODES = ["normal", "paper", "dark"];

async function cycleActiveTab(source = "toolbar") {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab?.id) return;

  try {
    await chrome.tabs.sendMessage(tab.id, { type: "CYCLE_READING_MODE", source });
  } catch {
    // Tabs where the content script cannot run (for example chrome:// pages) are ignored.
  }
}

chrome.commands.onCommand.addListener((command) => {
  if (command === "cycle-reading-mode") cycleActiveTab("command");
});

// Keep an absent value predictable on a fresh install.
chrome.runtime.onInstalled.addListener(async () => {
  const saved = await chrome.storage.local.get("readingMode");
  if (!MODES.includes(saved.readingMode)) {
    await chrome.storage.local.set({ readingMode: "normal" });
  }
});
