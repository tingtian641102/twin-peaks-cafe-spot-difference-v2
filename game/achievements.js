"use strict";
/* Twin Peaks Café — achievements & daily challenge panel.
   Self-contained: reads the game's own localStorage progress,
   adds a trophy button and an "A" keyboard shortcut. */
(function () {
  var STORE_KEY = "twin-peaks-cafe-achievements-v1";
  var LEVELS_TOTAL = 18;
  var DIFFS_PER_LEVEL = 7;

  var BADGES = [
    { id: "first-find", icon: "🔍", name: "First Find",
      hint: "Find your first difference",
      test: function (s) { return s.totalFound >= 1; } },
    { id: "sharp-eye", icon: "👁️", name: "Sharp Eye",
      hint: "Find 25 differences in total",
      test: function (s) { return s.totalFound >= 25; } },
    { id: "eagle-eye", icon: "🦅", name: "Eagle Eye",
      hint: "Find 75 differences in total",
      test: function (s) { return s.totalFound >= 75; } },
    { id: "all-105", icon: "🏆", name: "Morning Master",
      hint: "Find all 126 differences",
      test: function (s) { return s.totalFound >= LEVELS_TOTAL * DIFFS_PER_LEVEL; } },
    { id: "cafe-regular", icon: "☕", name: "Café Regular",
      hint: "Clear 5 levels",
      test: function (s) { return s.cleared >= 5; } },
    { id: "globetrotter", icon: "🌍", name: "Globetrotter",
      hint: "Clear 10 levels",
      test: function (s) { return s.cleared >= 10; } },
    { id: "grand-tour", icon: "✈️", name: "Grand Tour",
      hint: "Clear all 18 levels",
      test: function (s) { return s.cleared >= LEVELS_TOTAL; } },
    { id: "star-collector", icon: "⭐", name: "Star Collector",
      hint: "Earn 20 stars",
      test: function (s) { return s.stars >= 20; } },
    { id: "constellation", icon: "🌟", name: "Constellation",
      hint: "Earn 40 stars",
      test: function (s) { return s.stars >= 40; } },
    { id: "daily-visitor", icon: "📅", name: "Daily Visitor",
      hint: "Play the daily challenge",
      test: function (s) { return s.dailyPlayed >= 1; } }
  ];

  function loadState() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* storage unavailable: fall through */ }
    return { unlocked: {}, dailyPlayed: 0, lastDaily: "" };
  }

  function saveState(state) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
    catch (e) { /* private mode: achievements just won't persist */ }
  }

  function readProgress() {
    var cleared = 0, stars = 0, totalFound = 0;
    try {
      var starArr = JSON.parse(localStorage.getItem("tpc-stars") || "[]");
      if (Array.isArray(starArr)) {
        stars = starArr.reduce(function (sum, n) { return sum + (Number(n) || 0); }, 0);
        cleared = starArr.filter(function (n) { return Number(n) > 0; }).length;
        totalFound = cleared * DIFFS_PER_LEVEL;
      }
      var unlocked = Number(localStorage.getItem("tpc-unlocked")) || 0;
      if (unlocked > cleared) cleared = Math.min(unlocked, LEVELS_TOTAL);
    } catch (e) { /* ignore */ }
    if (stars > LEVELS_TOTAL * 3) stars = LEVELS_TOTAL * 3;
    if (totalFound > LEVELS_TOTAL * DIFFS_PER_LEVEL) {
      totalFound = LEVELS_TOTAL * DIFFS_PER_LEVEL;
    }
    return { cleared: cleared, stars: stars, totalFound: totalFound };
  }

  function dailyLevelIndex() {
    var now = new Date();
    var seed = now.getFullYear() * 372 + (now.getMonth() + 1) * 31 + now.getDate();
    var hash = seed;
    hash = (hash ^ (hash << 13)) >>> 0;
    hash = (hash ^ (hash >> 17)) >>> 0;
    hash = (hash ^ (hash << 5)) >>> 0;
    return hash % LEVELS_TOTAL;
  }

  function todayStamp() {
    var now = new Date();
    return now.getFullYear() + "-" + (now.getMonth() + 1) + "-" + now.getDate();
  }

  function refreshUnlocks(state, progress) {
    var newly = [];
    var stats = {
      cleared: progress.cleared,
      stars: progress.stars,
      totalFound: progress.totalFound,
      dailyPlayed: state.dailyPlayed
    };
    BADGES.forEach(function (badge) {
      if (!state.unlocked[badge.id] && badge.test(stats)) {
        state.unlocked[badge.id] = todayStamp();
        newly.push(badge);
      }
    });
    if (newly.length) saveState(state);
    return newly;
  }

  function toast(badge) {
    var el = document.createElement("div");
    el.textContent = badge.icon + " Achievement unlocked: " + badge.name;
    el.setAttribute("role", "status");
    el.style.cssText = [
      "position:fixed", "left:50%", "bottom:24px",
      "transform:translateX(-50%) translateY(16px)",
      "background:#2b2118", "color:#ffe9c9",
      "padding:10px 18px", "border-radius:999px",
      "font:600 14px/1.4 system-ui,sans-serif",
      "box-shadow:0 8px 24px rgba(0,0,0,.35)",
      "opacity:0", "transition:all .35s ease", "z-index:9999",
      "pointer-events:none"
    ].join(";");
    document.body.appendChild(el);
    requestAnimationFrame(function () {
      el.style.opacity = "1";
      el.style.transform = "translateX(-50%) translateY(0)";
    });
    setTimeout(function () {
      el.style.opacity = "0";
      setTimeout(function () { el.remove(); }, 400);
    }, 3200);
  }

  function buildPanel(state, progress) {
    var overlay = document.createElement("div");
    overlay.id = "achievements-overlay";
    overlay.style.cssText = [
      "position:fixed", "inset:0", "background:rgba(24,16,10,.62)",
      "display:flex", "align-items:center", "justify-content:center",
      "z-index:9998", "padding:16px"
    ].join(";");

    var card = document.createElement("div");
    card.style.cssText = [
      "background:#fff8ec", "color:#2b2118", "border-radius:18px",
      "max-width:520px", "width:100%", "max-height:86vh",
      "overflow:auto", "padding:22px 24px",
      "font:14px/1.55 system-ui,sans-serif",
      "box-shadow:0 18px 50px rgba(0,0,0,.4)"
    ].join(";");

    var unlockedCount = BADGES.filter(function (b) {
      return state.unlocked[b.id];
    }).length;

    var html = "<h2 style='margin:0 0 4px;font-size:22px'>🏆 Achievements</h2>";
    html += "<p style='margin:0 0 14px;opacity:.75'>" +
      unlockedCount + " of " + BADGES.length + " unlocked · " +
      progress.cleared + "/" + LEVELS_TOTAL + " levels cleared · " +
      progress.stars + " stars</p>";
    html += "<div style='display:grid;grid-template-columns:1fr 1fr;gap:10px'>";
    BADGES.forEach(function (badge) {
      var got = state.unlocked[badge.id];
      html += "<div style='border:1px solid #ead9bd;border-radius:12px;" +
        "padding:10px 12px;" + (got ? "" : "opacity:.45;filter:grayscale(1)") + "'>" +
        "<div style='font-size:20px'>" + badge.icon + "</div>" +
        "<div style='font-weight:700'>" + badge.name + "</div>" +
        "<div style='font-size:12px;opacity:.75'>" + badge.hint + "</div>" +
        (got ? "<div style='font-size:11px;margin-top:4px'>Unlocked " + got + "</div>" : "") +
        "</div>";
    });
    html += "</div>";

    var daily = dailyLevelIndex();
    html += "<p style='margin:16px 0 10px'>📅 <b>Daily challenge:</b> " +
      "today's level is <b>#" + (daily + 1) + "</b> of " + LEVELS_TOTAL +
      ". Same level for everyone, all day.</p>";
    html += "<div style='display:flex;gap:10px;flex-wrap:wrap'>" +
      "<button id='ach-daily' style='background:#b3541e;color:#fff;border:0;" +
      "border-radius:999px;padding:10px 18px;font-weight:700;cursor:pointer'>" +
      "Play daily level #" + (daily + 1) + "</button>" +
      "<button id='ach-close' style='background:transparent;color:#2b2118;" +
      "border:1px solid #c9b18c;border-radius:999px;padding:10px 18px;" +
      "font-weight:600;cursor:pointer'>Close (A)</button></div>";

    card.innerHTML = html;
    overlay.appendChild(card);
    overlay.addEventListener("click", function (event) {
      if (event.target === overlay) overlay.remove();
    });
    card.querySelector("#ach-close").addEventListener("click", function () {
      overlay.remove();
    });
    card.querySelector("#ach-daily").addEventListener("click", function () {
      var stateNow = loadState();
      if (stateNow.lastDaily !== todayStamp()) {
        stateNow.dailyPlayed += 1;
        stateNow.lastDaily = todayStamp();
        saveState(stateNow);
      }
      var url = new URL(window.location.href);
      url.searchParams.set("level", String(daily));
      url.searchParams.delete("found");
      window.location.href = url.toString();
    });
    return overlay;
  }

  function togglePanel() {
    var existing = document.getElementById("achievements-overlay");
    if (existing) { existing.remove(); return; }
    var state = loadState();
    var progress = readProgress();
    refreshUnlocks(state, progress).forEach(toast);
    document.body.appendChild(buildPanel(state, progress));
  }

  function addButton() {
    var button = document.createElement("button");
    button.textContent = "🏆";
    button.title = "Achievements & daily challenge (A)";
    button.setAttribute("aria-label", "Achievements and daily challenge");
    button.style.cssText = [
      "position:fixed", "right:14px", "bottom:14px",
      "width:44px", "height:44px", "border-radius:50%",
      "border:1px solid rgba(0,0,0,.15)", "background:#fff8ec",
      "font-size:20px", "cursor:pointer", "z-index:9997",
      "box-shadow:0 6px 18px rgba(0,0,0,.25)"
    ].join(";");
    button.addEventListener("click", togglePanel);
    document.body.appendChild(button);
  }

  function init() {
    if (document.getElementById("achievements-overlay")) return;
    addButton();
    var state = loadState();
    refreshUnlocks(state, readProgress()).forEach(toast);
    document.addEventListener("keydown", function (event) {
      if (event.key === "a" || event.key === "A") togglePanel();
      if (event.key === "Escape") {
        var overlay = document.getElementById("achievements-overlay");
        if (overlay) overlay.remove();
      }
    });
  }

  function progressSummary() {
    var state = loadState();
    var progress = readProgress();
    var unlocked = BADGES.filter(function (badge) {
      return Boolean(state.unlocked[badge.id]);
    }).length;
    return {
      unlocked: unlocked,
      totalBadges: BADGES.length,
      cleared: progress.cleared,
      stars: progress.stars,
      totalFound: progress.totalFound,
      dailyLevel: dailyLevelIndex() + 1,
      dailyPlayed: state.dailyPlayed
    };
  }

  function shareText() {
    var s = progressSummary();
    return "Twin Peaks Café — Spot the Difference: " +
      s.cleared + "/" + LEVELS_TOTAL + " levels cleared, " +
      s.stars + " stars, " + s.unlocked + "/" + s.totalBadges +
      " achievements. Today's daily level is #" + s.dailyLevel + ".";
  }

  window.TwinPeaksAchievements = {
    summary: progressSummary,
    shareText: shareText,
    toggle: togglePanel,
    dailyLevel: function () { return dailyLevelIndex() + 1; }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
