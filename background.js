// Predefined sites with granular feature blocking
const PRESET_SITES = [
  {
    id: "youtube",
    name: "YouTube",
    domain: "youtube.com",
    icon: "yt",
    features: [
      { id: "shorts", name: "Shorts", pathMatch: "/shorts" },
      { id: "videos", name: "Videos", pathMatch: null },
    ],
  },
  {
    id: "instagram",
    name: "Instagram",
    domain: "instagram.com",
    icon: "ig",
    features: [
      { id: "reels", name: "Reels", pathMatch: "/reels" },
      { id: "messages", name: "Messages", pathMatch: "/direct" },
      { id: "feed", name: "Feed", pathMatch: null },
    ],
  },
  {
    id: "x",
    name: "X (Twitter)",
    domain: "x.com",
    aliases: ["twitter.com"],
    icon: "x",
    features: [
      { id: "messages", name: "Messages", pathMatch: "/messages" },
      { id: "feed", name: "Feed", pathMatch: null },
    ],
  },
  {
    id: "tiktok",
    name: "TikTok",
    domain: "tiktok.com",
    icon: "tt",
    features: [
      { id: "messages", name: "Messages", pathMatch: "/messages" },
      { id: "feed", name: "Feed & Videos", pathMatch: null },
    ],
  },
  {
    id: "reddit",
    name: "Reddit",
    domain: "reddit.com",
    icon: "rd",
    features: [
      { id: "feed", name: "Feed", pathMatch: null },
    ],
  },
  {
    id: "netflix",
    name: "Netflix",
    domain: "netflix.com",
    icon: "nf",
    features: [
      { id: "all", name: "Everything", pathMatch: null },
    ],
  },
  {
    id: "twitch",
    name: "Twitch",
    domain: "twitch.tv",
    icon: "tw",
    features: [
      { id: "all", name: "Everything", pathMatch: null },
    ],
  },
  {
    id: "facebook",
    name: "Facebook",
    domain: "facebook.com",
    icon: "fb",
    features: [
      { id: "reels", name: "Reels", pathMatch: "/reel" },
      { id: "messages", name: "Messenger", pathMatch: "/messages" },
      { id: "feed", name: "Feed", pathMatch: null },
    ],
  },
  {
    id: "discord",
    name: "Discord",
    domain: "discord.com",
    icon: "dc",
    features: [
      { id: "all", name: "Everything", pathMatch: null },
    ],
  },
  {
    id: "pinterest",
    name: "Pinterest",
    domain: "pinterest.com",
    icon: "pn",
    features: [
      { id: "all", name: "Everything", pathMatch: null },
    ],
  },
  {
    id: "snapchat",
    name: "Snapchat",
    domain: "snapchat.com",
    icon: "sc",
    features: [
      { id: "all", name: "Everything", pathMatch: null },
    ],
  },
];

const DEFAULT_STATE = {
  onboarded: false,
  sessionActive: false,
  goal: "",
  petHealth: 100,
  maxHealth: 100,
  // blockedSites: { "instagram": { "reels": true, "messages": false, "feed": true }, ... }
  blockedSites: {},
  // Custom domains added by user (simple full-domain blocks)
  customBlockedDomains: [],
  // Break tracking
  breakEnd: null, // timestamp when current break ends
  breakHistory: [], // [{ duration, timestamp }]
};

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get("state");
  if (!existing.state) {
    await chrome.storage.local.set({ state: DEFAULT_STATE });
  }
  // Store preset sites for popup to read
  await chrome.storage.local.set({ presetSites: PRESET_SITES });
  chrome.alarms.create("breakCheck", { periodInMinutes: 0.1 }); // check every 6s
});

chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create("breakCheck", { periodInMinutes: 0.1 });
});

// Check if a URL should be blocked based on granular rules
function shouldBlock(url, state) {
  if (!state.sessionActive) return false;

  // If on a break, don't block
  if (state.breakEnd && Date.now() < state.breakEnd) return false;

  try {
    const parsed = new URL(url);
    const hostname = parsed.hostname.replace(/^www\./, "");
    const path = parsed.pathname;

    // Check custom domains first (simple full block)
    for (const domain of state.customBlockedDomains) {
      if (hostname === domain || hostname.endsWith("." + domain)) {
        return true;
      }
    }

    // Check preset sites with granular features
    for (const site of PRESET_SITES) {
      const domains = [site.domain, ...(site.aliases || [])];
      const matchesDomain = domains.some(
        (d) => hostname === d || hostname.endsWith("." + d)
      );
      if (!matchesDomain) continue;

      const siteConfig = state.blockedSites[site.id];
      if (!siteConfig) continue;

      // Find the most specific matching feature
      let matchedFeature = null;
      for (const feature of site.features) {
        if (feature.pathMatch && path.startsWith(feature.pathMatch)) {
          matchedFeature = feature;
          break;
        }
      }

      // If no specific path matched, use the catch-all (pathMatch: null)
      if (!matchedFeature) {
        matchedFeature = site.features.find((f) => f.pathMatch === null);
      }

      if (matchedFeature && siteConfig[matchedFeature.id]) {
        return true;
      }
    }
  } catch {
    return false;
  }

  return false;
}

// Clear break when it expires
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== "breakCheck") return;
  const { state } = await chrome.storage.local.get("state");
  if (!state) return;

  if (state.breakEnd && Date.now() >= state.breakEnd) {
    state.breakEnd = null;
    await chrome.storage.local.set({ state });
  }
});

// Block sites during active session
async function checkAndBlock(tabId, url) {
  if (!url || url.startsWith("chrome") || url.startsWith("about")) return;

  const blockedPage = chrome.runtime.getURL("blocked.html");
  if (url.startsWith(blockedPage)) return;

  const { state } = await chrome.storage.local.get("state");
  if (!state) return;

  if (shouldBlock(url, state)) {
    chrome.tabs.update(tabId, { url: blockedPage });
  }
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url) {
    checkAndBlock(tabId, changeInfo.url);
  }
  if (changeInfo.status === "complete" && tab.url) {
    checkAndBlock(tabId, tab.url);
  }
});

chrome.tabs.onActivated.addListener(async (activeInfo) => {
  try {
    const tab = await chrome.tabs.get(activeInfo.tabId);
    if (tab.url) checkAndBlock(activeInfo.tabId, tab.url);
  } catch {}
});

// Message handler
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  handleMessage(msg).then(sendResponse);
  return true;
});

async function handleMessage(msg) {
  const { state } = await chrome.storage.local.get("state");

  switch (msg.type) {
    case "GET_STATE":
      return state;

    case "GET_PRESETS":
      return PRESET_SITES;

    case "START_SESSION": {
      state.onboarded = true;
      state.sessionActive = true;
      state.goal = msg.goal || "";
      state.petHealth = msg.health || 100;
      state.maxHealth = msg.health || 100;
      state.blockedSites = msg.blockedSites || {};
      state.customBlockedDomains = msg.customDomains || [];
      state.breakEnd = null;
      state.breakHistory = [];
      await chrome.storage.local.set({ state });
      return state;
    }

    case "TAKE_BREAK": {
      const minutes = msg.minutes || 5;
      const cost = minutes; // 1 HP per minute
      state.petHealth = Math.max(0, state.petHealth - cost);
      state.breakEnd = Date.now() + minutes * 60 * 1000;
      state.breakHistory.push({ duration: minutes, timestamp: Date.now() });
      if (state.petHealth <= 0) {
        state.sessionActive = false;
      }
      await chrome.storage.local.set({ state });
      return state;
    }

    case "END_SESSION":
      state.sessionActive = false;
      state.breakEnd = null;
      await chrome.storage.local.set({ state });
      return state;

    case "RESET":
      await chrome.storage.local.set({ state: DEFAULT_STATE });
      return DEFAULT_STATE;

    case "ADD_CUSTOM_DOMAIN": {
      const domain = msg.domain;
      if (domain && !state.customBlockedDomains.includes(domain)) {
        state.customBlockedDomains.push(domain);
        await chrome.storage.local.set({ state });
      }
      return state;
    }

    case "REMOVE_CUSTOM_DOMAIN":
      state.customBlockedDomains = state.customBlockedDomains.filter(
        (d) => d !== msg.domain
      );
      await chrome.storage.local.set({ state });
      return state;

    default:
      return state;
  }
}
