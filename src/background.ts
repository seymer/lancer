const STATE_KEY = 'sidePanelOpen'
let sidePanelOpen = false

// Restore state on SW wake
chrome.storage.session.get(STATE_KEY).then(r => { sidePanelOpen = !!r[STATE_KEY] })

function persist(open: boolean) {
  sidePanelOpen = open
  chrome.storage.session.set({ [STATE_KEY]: open })
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'toggle-side-panel' && sender.tab?.windowId) {
    const windowId = sender.tab.windowId
    if (sidePanelOpen) {
      chrome.sidePanel.close({ windowId })
      persist(false)
    } else {
      chrome.sidePanel.open({ windowId })
      persist(true)
    }
    sendResponse({ open: sidePanelOpen })
    chrome.runtime.sendMessage({ type: sidePanelOpen ? 'sidepanel-opened' : 'sidepanel-closed' }).catch(() => {})
    return false
  }
  if (message.type === 'get-sidepanel-state') {
    sendResponse({ open: sidePanelOpen })
    return false
  }
  return false
})

chrome.runtime.onConnect.addListener((port) => {
  if (port.name === 'sidepanel') {
    persist(true)
    chrome.runtime.sendMessage({ type: 'sidepanel-opened' }).catch(() => {})
    port.onDisconnect.addListener(() => {
      persist(false)
      chrome.runtime.sendMessage({ type: 'sidepanel-closed' }).catch(() => {})
    })
  }
})
