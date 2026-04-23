const WINDOW_WIDTH = 420;
const WINDOW_HEIGHT = 640;

async function getCenteredBounds() {
  const fallbackBounds = {
    width: WINDOW_WIDTH,
    height: WINDOW_HEIGHT,
    left: 200,
    top: 120
  };

  try {
    const displayInfo = await chrome.system.display.getInfo();
    const primaryDisplay = displayInfo.find((display) => display.isPrimary) || displayInfo[0];

    if (!primaryDisplay) {
      return fallbackBounds;
    }

    const workArea = primaryDisplay.workArea;

    return {
      width: WINDOW_WIDTH,
      height: WINDOW_HEIGHT,
      left: Math.max(workArea.left, Math.round(workArea.left + (workArea.width - WINDOW_WIDTH) / 2)),
      top: Math.max(workArea.top, Math.round(workArea.top + (workArea.height - WINDOW_HEIGHT) / 2))
    };
  } catch (error) {
    return fallbackBounds;
  }
}

chrome.action.onClicked.addListener(async () => {
  const bounds = await getCenteredBounds();

  await chrome.windows.create({
    url: "popup.html",
    type: "popup",
    focused: true,
    width: bounds.width,
    height: bounds.height,
    left: bounds.left,
    top: bounds.top
  });
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "toggle-overlay") return;

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;

  // Try to toggle; if the content script isn't loaded (e.g. tab was open before install/update), inject it first.
  try {
    await chrome.tabs.sendMessage(tab.id, { type: "AI_VOICE_STUDY_ASSISTANT_TOGGLE_OVERLAY" });
  } catch (err) {
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
      await chrome.scripting.insertCSS({ target: { tabId: tab.id }, files: ["overlay.css"] });
      await chrome.tabs.sendMessage(tab.id, { type: "AI_VOICE_STUDY_ASSISTANT_TOGGLE_OVERLAY" });
    } catch (e) {
      // Tab may be restricted (e.g. chrome://, edge://); cannot inject.
    }
  }
});
