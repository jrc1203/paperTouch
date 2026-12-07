const DEFAULTS = {
  color: "#E8D7B2",
  tint: 0.92,
  grain: 0.16,
  aging: 0.38,
  edgeWear: 0.28
};

const fields = {
  color: document.getElementById("color"),
  tint: document.getElementById("tint"),
  grain: document.getElementById("grain"),
  aging: document.getElementById("aging"),
  edgeWear: document.getElementById("edgeWear")
};
const savedLabel = document.getElementById("saved");
let settings = { ...DEFAULTS };
let saveTimer;

function displayValues() {
  document.getElementById("tint-value").textContent = `${Math.round(settings.tint * 100)}%`;
  document.getElementById("grain-value").textContent = `${Math.round(settings.grain * 100)}%`;
  document.getElementById("aging-value").textContent = `${Math.round(settings.aging * 100)}%`;
  document.getElementById("edgeWear-value").textContent = `${Math.round(settings.edgeWear * 100)}%`;
}

function showSettings() {
  fields.color.value = settings.color;
  fields.tint.value = Math.round(settings.tint * 100);
  fields.grain.value = Math.round(settings.grain * 100);
  fields.aging.value = Math.round(settings.aging * 100);
  fields.edgeWear.value = Math.round(settings.edgeWear * 100);
  displayValues();
}

function readControls() {
  settings = {
    color: fields.color.value,
    tint: Number(fields.tint.value) / 100,
    grain: Number(fields.grain.value) / 100,
    aging: Number(fields.aging.value) / 100,
    edgeWear: Number(fields.edgeWear.value) / 100
  };
  displayValues();
  savedLabel.textContent = "Saving…";
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    await chrome.storage.local.set({ paperSettings: settings });
    savedLabel.textContent = "Saved automatically";
  }, 100);
}

for (const field of Object.values(fields)) {
  field.addEventListener("input", readControls);
  field.addEventListener("change", readControls);
}

document.getElementById("reset").addEventListener("click", async () => {
  settings = { ...DEFAULTS };
  showSettings();
  await chrome.storage.local.set({ paperSettings: settings });
  savedLabel.textContent = "Defaults restored";
});

chrome.storage.local.get(["paperSettings", "readingMode"], (data) => {
  settings = { ...DEFAULTS, ...(data.paperSettings || {}) };
  showSettings();
  const names = { normal: "Normal", paper: "Paper", dark: "Dark" };
  document.getElementById("mode").textContent = `Current mode: ${names[data.readingMode] || "Normal"}`;
});
