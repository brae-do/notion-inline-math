const attached = new Set();

async function attachDebugger(tabId) {
  if (attached.has(tabId)) return { ok: true };
  try {
    await chrome.debugger.attach({ tabId }, "1.3");
    attached.add(tabId);
    return { ok: true };
  } catch (e) {
    const msg = String(e && e.message ? e.message : e);
    if (/already attached/i.test(msg)) {
      attached.add(tabId);
      return { ok: true };
    }
    return { ok: false, error: msg };
  }
}

async function detachDebugger(tabId) {
  if (!attached.has(tabId)) return;
  try { await chrome.debugger.detach({ tabId }); } catch {}
  attached.delete(tabId);
}

async function sendModShiftKey(tabId, letter) {
  const target = { tabId };
  const vk = letter.toUpperCase().charCodeAt(0);
  const ev = {
    modifiers: 12,
    windowsVirtualKeyCode: vk,
    nativeVirtualKeyCode: vk,
    code: "Key" + letter.toUpperCase(),
    key: letter.toUpperCase()
  };
  await chrome.debugger.sendCommand(target, "Input.dispatchKeyEvent", { type: "keyDown", ...ev });
  await chrome.debugger.sendCommand(target, "Input.dispatchKeyEvent", { type: "keyUp", ...ev });
}

chrome.debugger.onDetach.addListener(src => {
  if (src.tabId != null) attached.delete(src.tabId);
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const tabId = sender.tab && sender.tab.id;
  if (!tabId) {
    sendResponse({ ok: false, error: "no tab" });
    return;
  }
  (async () => {
    if (msg.t === "DEBUG_ATTACH") sendResponse(await attachDebugger(tabId));
    else if (msg.t === "DEBUG_DETACH") {
      await detachDebugger(tabId);
      sendResponse({ ok: true });
    } else if (msg.t === "HOTKEY") {
      try {
        if (!attached.has(tabId)) {
          const a = await attachDebugger(tabId);
          if (!a.ok) { sendResponse(a); return; }
        }
        await sendModShiftKey(tabId, msg.letter);
        sendResponse({ ok: true });
      } catch (e) {
        sendResponse({ ok: false, error: String(e && e.message ? e.message : e) });
      }
    } else sendResponse({ ok: false });
  })();
  return true;
});

async function run(tabId) {
  if (!tabId) return;
  try {
    await chrome.tabs.sendMessage(tabId, { t: "RUN_ALL" });
  } catch {
    try {
      await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
      await chrome.tabs.sendMessage(tabId, { t: "RUN_ALL" });
    } catch {
      // No receiving end: not a Notion tab, or the page still needs a refresh.
    }
  }
}

chrome.commands.onCommand.addListener(async c => {
  if (c !== "convert_inline_equations") return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;
  run(tab.id);
});

chrome.action.onClicked.addListener(async tab => {
  if (!tab?.id) return;
  run(tab.id);
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "convert_inline_equations",
    title: "Convert all $…$ and ==…== on this page",
    contexts: ["all"],
    documentUrlPatterns: [
      "https://www.notion.so/*",
      "https://*.notion.so/*",
      "https://notion.so/*",
      "https://app.notion.com/*",
      "https://www.notion.com/*",
      "https://*.notion.site/*"
    ]
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== "convert_inline_equations") return;
  if (!tab?.id) return;
  run(tab.id);
});
