const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

// State
let selectedGoal = "";
let selectedHealth = 50;
let siteConfigs = {}; // { siteId: { featureId: true/false } }
let customDomains = [];
let presetSites = [];

function send(msg) {
  return chrome.runtime.sendMessage(msg);
}

// Show a step, hide others
function showStep(id) {
  $$(".step").forEach((s) => s.classList.add("hidden"));
  $(id).classList.remove("hidden");
}

// ---- STEP 1: Goal ----
$$(".goal-chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    $$(".goal-chip").forEach((c) => c.classList.remove("selected"));
    chip.classList.add("selected");
    selectedGoal = chip.dataset.goal;
    $("#customGoal").value = "";
    $("#step1Next").disabled = false;
  });
});

$("#customGoal").addEventListener("input", (e) => {
  const val = e.target.value.trim();
  if (val) {
    $$(".goal-chip").forEach((c) => c.classList.remove("selected"));
    selectedGoal = val;
    $("#step1Next").disabled = false;
  } else if (!selectedGoal) {
    $("#step1Next").disabled = true;
  }
});

$("#step1Next").addEventListener("click", () => showStep("#step2"));

// ---- STEP 2: Intensity ----
$$(".intensity-card").forEach((card) => {
  card.addEventListener("click", () => {
    $$(".intensity-card").forEach((c) => c.classList.remove("selected"));
    card.classList.add("selected");
    selectedHealth = parseInt(card.dataset.health, 10);
  });
});

$("#step2Next").addEventListener("click", () => {
  buildSitesList();
  showStep("#step3");
});

// ---- STEP 3: Sites ----
function buildSitesList() {
  const list = $("#sitesList");
  list.innerHTML = "";

  presetSites.forEach((site) => {
    // Default: block everything
    if (!siteConfigs[site.id]) {
      siteConfigs[site.id] = {};
      site.features.forEach((f) => {
        siteConfigs[site.id][f.id] = true;
      });
    }

    const card = document.createElement("div");
    card.className = "site-card";

    const allBlocked = site.features.every((f) => siteConfigs[site.id][f.id]);
    const someBlocked = site.features.some((f) => siteConfigs[site.id][f.id]);
    const hasMultipleFeatures = site.features.length > 1;

    // Abbreviation for icon
    const abbr = site.name.substring(0, 2).toUpperCase();

    card.innerHTML = `
      <div class="site-main">
        <div class="site-icon ${site.icon}">${abbr}</div>
        <div class="site-name">${site.name}</div>
        ${hasMultipleFeatures ? `<button class="site-expand" data-site="${site.id}">&#9660;</button>` : ""}
        <button class="site-toggle ${someBlocked ? "on" : ""}" data-site="${site.id}"></button>
      </div>
      ${hasMultipleFeatures ? `<div class="site-features" id="features-${site.id}">
        ${site.features.map((f) => `
          <div class="feature-row">
            <span class="feature-name">${f.name}</span>
            <button class="feature-toggle ${siteConfigs[site.id][f.id] ? "on" : ""}" data-site="${site.id}" data-feature="${f.id}"></button>
          </div>
        `).join("")}
      </div>` : ""}
    `;

    list.appendChild(card);
  });

  // Site master toggle
  list.addEventListener("click", (e) => {
    const toggle = e.target.closest(".site-toggle");
    if (toggle) {
      const siteId = toggle.dataset.site;
      const isOn = toggle.classList.contains("on");
      const site = presetSites.find((s) => s.id === siteId);
      site.features.forEach((f) => {
        siteConfigs[siteId][f.id] = !isOn;
      });
      buildSitesList();
      return;
    }

    const featureToggle = e.target.closest(".feature-toggle");
    if (featureToggle) {
      const siteId = featureToggle.dataset.site;
      const featureId = featureToggle.dataset.feature;
      siteConfigs[siteId][featureId] = !siteConfigs[siteId][featureId];
      buildSitesList();
      return;
    }

    const expand = e.target.closest(".site-expand");
    if (expand) {
      const siteId = expand.dataset.site;
      const features = $(`#features-${siteId}`);
      features.classList.toggle("open");
      expand.classList.toggle("open");
    }
  });
}

// Custom domains
$("#addCustomDomain").addEventListener("click", () => {
  const input = $("#customDomainInput");
  const domain = input.value.trim().toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/.*$/, "");
  if (domain && !customDomains.includes(domain)) {
    customDomains.push(domain);
    input.value = "";
    renderCustomDomains();
  }
});

$("#customDomainInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") $("#addCustomDomain").click();
});

function renderCustomDomains() {
  const list = $("#customDomainsList");
  list.innerHTML = "";
  customDomains.forEach((domain) => {
    const tag = document.createElement("div");
    tag.className = "custom-domain-tag";
    tag.innerHTML = `<span>${domain}</span><button class="custom-domain-remove" data-domain="${domain}">&times;</button>`;
    list.appendChild(tag);
  });
}

$("#customDomainsList").addEventListener("click", (e) => {
  const btn = e.target.closest(".custom-domain-remove");
  if (btn) {
    customDomains = customDomains.filter((d) => d !== btn.dataset.domain);
    renderCustomDomains();
  }
});

// Start Session
$("#startSession").addEventListener("click", async () => {
  const state = await send({
    type: "START_SESSION",
    goal: selectedGoal,
    health: selectedHealth,
    blockedSites: siteConfigs,
    customDomains: customDomains,
  });
  renderSession(state);
  showStep("#sessionView");
});

// ---- SESSION VIEW ----
function renderSession(state) {
  if (!state) return;

  // Check if pet died
  if (state.petHealth <= 0 && !state.sessionActive) {
    showStep("#diedView");
    return;
  }

  $("#sessionGoal").textContent = state.goal || "Focus Session";

  const pct = (state.petHealth / state.maxHealth) * 100;
  const bar = $("#healthBar");
  bar.style.width = pct + "%";
  bar.classList.remove("warning", "danger");
  if (pct <= 25) bar.classList.add("danger");
  else if (pct <= 50) bar.classList.add("warning");

  $("#healthText").textContent = Math.round(state.petHealth);
  $("#maxHealthText").textContent = state.maxHealth;

  if (pct >= 75) {
    $("#petMood").textContent = "Focused & Happy!";
  } else if (pct >= 50) {
    $("#petMood").textContent = "Hanging in there...";
  } else if (pct >= 25) {
    $("#petMood").textContent = "Getting tired!";
  } else {
    $("#petMood").textContent = "About to faint!";
  }

  const breaks = state.breakHistory || [];
  $("#breaksTaken").textContent = breaks.length;
  $("#breakMinutes").textContent = breaks.reduce((sum, b) => sum + b.duration, 0);
}

$("#endSessionBtn").addEventListener("click", async () => {
  const state = await send({ type: "END_SESSION" });
  showStep("#step1");
});

// ---- DIED VIEW ----
$("#restartBtn").addEventListener("click", async () => {
  await send({ type: "RESET" });
  selectedGoal = "";
  selectedHealth = 50;
  siteConfigs = {};
  customDomains = [];
  $$(".goal-chip").forEach((c) => c.classList.remove("selected"));
  $("#customGoal").value = "";
  $("#step1Next").disabled = true;
  showStep("#step1");
});

// ---- BACK BUTTONS ----
$$(".back-btn").forEach((btn) => {
  btn.addEventListener("click", () => showStep("#step" + btn.dataset.back));
});

// ---- INIT ----
async function init() {
  presetSites = await send({ type: "GET_PRESETS" });
  const state = await send({ type: "GET_STATE" });

  if (state && state.sessionActive) {
    renderSession(state);
    showStep("#sessionView");
    // Poll for updates
    setInterval(async () => {
      const s = await send({ type: "GET_STATE" });
      renderSession(s);
    }, 2000);
  } else if (state && state.petHealth <= 0 && state.onboarded) {
    showStep("#diedView");
  } else {
    showStep("#step1");
  }
}

init();
