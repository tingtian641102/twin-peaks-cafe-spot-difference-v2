"use strict";

/*
 * Twin Peaks Café — trophy cabinet and daily level.
 *
 * This module is deliberately independent from the main game script.
 * The game already persists two things we can build on:
 *   tpc-stars    — an array with one 0..3 entry per level
 *   tpc-unlocked — the highest level index the player may open
 * Everything else (which badges have fired, how often the daily level
 * was played) lives under our own key so clearing one feature's data
 * never corrupts the other's.
 *
 * Public surface (window.TwinPeaksAchievements):
 *   summary()    — plain object snapshot for other widgets / tests
 *   shareText()  — one-line bragging text built from that snapshot
 *   toggle()     — open or close the panel (also the trophy button / "A")
 *   dailyLevel() — 1-based index of today's shared level
 */

(() => {
  const STORAGE_KEY = "twin-peaks-cafe-achievements-v1";
  const LEVEL_COUNT = 18;
  const DIFFS_PER_LEVEL = 7;
  const TOTAL_DIFFS = LEVEL_COUNT * DIFFS_PER_LEVEL; // 126
  const MAX_STARS = LEVEL_COUNT * 3; // 54

  /*
   * Badge definitions. Each test receives a flat stats object:
   *   { cleared, stars, totalFound, dailyPlayed }
   * so adding a badge is a one-entry change with no plumbing.
   * Order here is the order shown in the panel: finding things first,
   * then finishing levels, then stars, then the daily habit.
   */
  const BADGES = [
    {
      id: "first-find",
      icon: "🔍",
      name: "First Find",
      hint: "Find your first difference",
      earned: (s) => s.totalFound >= 1,
    },
    {
      id: "sharp-eye",
      icon: "👁️",
      name: "Sharp Eye",
      hint: "Find 25 differences in total",
      earned: (s) => s.totalFound >= 25,
    },
    {
      id: "eagle-eye",
      icon: "🦅",
      name: "Eagle Eye",
      hint: "Find 75 differences in total",
      earned: (s) => s.totalFound >= 75,
    },
    {
      id: "all-126",
      icon: "🏆",
      name: "Morning Master",
      hint: `Find all ${TOTAL_DIFFS} differences`,
      earned: (s) => s.totalFound >= TOTAL_DIFFS,
    },
    {
      id: "cafe-regular",
      icon: "☕",
      name: "Café Regular",
      hint: "Clear 5 levels",
      earned: (s) => s.cleared >= 5,
    },
    {
      id: "globetrotter",
      icon: "🌍",
      name: "Globetrotter",
      hint: "Clear 10 levels",
      earned: (s) => s.cleared >= 10,
    },
    {
      id: "grand-tour",
      icon: "✈️",
      name: "Grand Tour",
      hint: `Clear all ${LEVEL_COUNT} levels`,
      earned: (s) => s.cleared >= LEVEL_COUNT,
    },
    {
      id: "star-collector",
      icon: "⭐",
      name: "Star Collector",
      hint: "Earn 20 stars",
      earned: (s) => s.stars >= 20,
    },
    {
      id: "constellation",
      icon: "🌟",
      name: "Constellation",
      hint: "Earn 40 stars",
      earned: (s) => s.stars >= 40,
    },
    {
      id: "daily-visitor",
      icon: "📅",
      name: "Daily Visitor",
      hint: "Play the daily challenge",
      earned: (s) => s.dailyPlayed >= 1,
    },
  ];

  /* ---------- our own persisted state ---------- */

  const blankState = () => ({ unlocked: {}, dailyPlayed: 0, lastDaily: "" });

  function loadState() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (parsed && typeof parsed === "object") {
        return {
          unlocked:
            parsed.unlocked && typeof parsed.unlocked === "object"
              ? parsed.unlocked
              : {},
          dailyPlayed: Number(parsed.dailyPlayed) || 0,
          lastDaily: typeof parsed.lastDaily === "string" ? parsed.lastDaily : "",
        };
      }
    } catch (err) {
      /* private mode or corrupt JSON: start fresh, never throw */
    }
    return blankState();
  }

  function saveState(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      /* storage full/blocked — badges simply will not persist */
    }
  }

  /* ---------- progress borrowed from the main game ---------- */

  function readProgress() {
    let cleared = 0;
    let stars = 0;

    try {
      const starList = JSON.parse(localStorage.getItem("tpc-stars") || "[]");
      if (Array.isArray(starList)) {
        for (const entry of starList) {
          const value = Math.max(0, Math.min(3, Number(entry) || 0));
          stars += value;
          if (value > 0) cleared += 1;
        }
      }
      // A player who unlocked level N has, by definition, cleared the
      // levels before it even if an old save lost the star array.
      const unlocked = Number(localStorage.getItem("tpc-unlocked")) || 0;
      cleared = Math.max(cleared, Math.min(unlocked, LEVEL_COUNT));
    } catch (err) {
      /* unreadable progress reads as a brand-new player */
    }

    cleared = Math.min(cleared, LEVEL_COUNT);
    stars = Math.min(stars, MAX_STARS);
    // The game only records finished levels, so "found" is derived:
    // every cleared level contributed exactly DIFFS_PER_LEVEL finds.
    const totalFound = Math.min(cleared * DIFFS_PER_LEVEL, TOTAL_DIFFS);
    return { cleared, stars, totalFound };
  }

  /* ---------- daily level: same for everyone, all day ---------- */

  function todayStamp(date = new Date()) {
    return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  }

  function dailyLevelIndex(date = new Date()) {
    // Mix the calendar date with a xorshift so consecutive days do not
    // walk through the level list in an obvious +1, +2, +3 pattern.
    let hash =
      date.getFullYear() * 372 + (date.getMonth() + 1) * 31 + date.getDate();
    hash = (hash ^ (hash << 13)) >>> 0;
    hash = (hash ^ (hash >> 17)) >>> 0;
    hash = (hash ^ (hash << 5)) >>> 0;
    return hash % LEVEL_COUNT;
  }

  /* ---------- unlocking ---------- */

  // Compare every badge against current stats; stamp and return the
  // ones that flipped from locked to earned since last time.
  function refreshUnlocks(state, progress) {
    const stats = { ...progress, dailyPlayed: state.dailyPlayed };
    const newlyEarned = [];
    for (const badge of BADGES) {
      if (!state.unlocked[badge.id] && badge.earned(stats)) {
        state.unlocked[badge.id] = todayStamp();
        newlyEarned.push(badge);
      }
    }
    if (newlyEarned.length > 0) saveState(state);
    return newlyEarned;
  }

  function countUnlocked(state) {
    return BADGES.reduce(
      (count, badge) => count + (state.unlocked[badge.id] ? 1 : 0),
      0
    );
  }

  /* ---------- toast ---------- */

  // Small self-dismissing pill at the bottom of the screen. Styles are
  // inline so the module needs no stylesheet cooperation from the page.
  function toast(badge) {
    const el = document.createElement("div");
    el.setAttribute("role", "status");
    el.textContent = `${badge.icon} Achievement unlocked: ${badge.name}`;
    Object.assign(el.style, {
      position: "fixed",
      left: "50%",
      bottom: "24px",
      transform: "translateX(-50%) translateY(16px)",
      background: "#2b2118",
      color: "#ffe9c9",
      padding: "10px 18px",
      borderRadius: "999px",
      font: "600 14px/1.4 system-ui, sans-serif",
      boxShadow: "0 8px 24px rgba(0,0,0,.35)",
      opacity: "0",
      transition: "opacity .35s ease, transform .35s ease",
      zIndex: "9999",
      pointerEvents: "none",
      maxWidth: "92vw",
      textAlign: "center",
    });
    document.body.appendChild(el);

    // Two frames: one to mount at the offset position, one to animate in.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        el.style.opacity = "1";
        el.style.transform = "translateX(-50%) translateY(0)";
      })
    );

    window.setTimeout(() => {
      el.style.opacity = "0";
      el.style.transform = "translateX(-50%) translateY(10px)";
      window.setTimeout(() => el.remove(), 400);
    }, 3200);
  }

  function announceNewBadges(state, progress) {
    // Stagger simultaneous unlocks so they do not stack invisibly.
    refreshUnlocks(state, progress).forEach((badge, i) => {
      window.setTimeout(() => toast(badge), i * 900);
    });
  }

  /* ---------- panel ---------- */

  const PANEL_ID = "achievements-overlay";

  function badgeCard(badge, unlockedOn) {
    const dimmed = unlockedOn
      ? ""
      : "opacity:.45;filter:grayscale(1);";
    const stamp = unlockedOn
      ? `<div style="font-size:11px;margin-top:4px">Unlocked ${unlockedOn}</div>`
      : "";
    return (
      `<div style="border:1px solid #ead9bd;border-radius:12px;` +
      `padding:10px 12px;${dimmed}">` +
      `<div style="font-size:20px">${badge.icon}</div>` +
      `<div style="font-weight:700">${badge.name}</div>` +
      `<div style="font-size:12px;opacity:.75">${badge.hint}</div>` +
      stamp +
      `</div>`
    );
  }

  function buildPanel(state, progress) {
    const overlay = document.createElement("div");
    overlay.id = PANEL_ID;
    Object.assign(overlay.style, {
      position: "fixed",
      inset: "0",
      background: "rgba(24,16,10,.62)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      zIndex: "9998",
      padding: "16px",
    });

    const card = document.createElement("div");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-label", "Achievements and daily challenge");
    Object.assign(card.style, {
      background: "#fff8ec",
      color: "#2b2118",
      borderRadius: "18px",
      maxWidth: "520px",
      width: "100%",
      maxHeight: "86vh",
      overflow: "auto",
      padding: "22px 24px",
      font: "14px/1.55 system-ui, sans-serif",
      boxShadow: "0 18px 50px rgba(0,0,0,.4)",
    });

    const daily = dailyLevelIndex();
    const summaryLine =
      `${countUnlocked(state)} of ${BADGES.length} unlocked · ` +
      `${progress.cleared}/${LEVEL_COUNT} levels cleared · ` +
      `${progress.stars} stars`;

    card.innerHTML =
      `<h2 style="margin:0 0 4px;font-size:22px">🏆 Achievements</h2>` +
      `<p style="margin:0 0 14px;opacity:.75">${summaryLine}</p>` +
      `<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">` +
      BADGES.map((badge) => badgeCard(badge, state.unlocked[badge.id])).join("") +
      `</div>` +
      `<p style="margin:16px 0 10px">📅 <b>Daily challenge:</b> ` +
      `today's level is <b>#${daily + 1}</b> of ${LEVEL_COUNT}. ` +
      `Same level for everyone, all day.</p>` +
      `<div style="display:flex;gap:10px;flex-wrap:wrap">` +
      `<button id="ach-daily" style="background:#b3541e;color:#fff;border:0;` +
      `border-radius:999px;padding:10px 18px;font-weight:700;cursor:pointer">` +
      `Play daily level #${daily + 1}</button>` +
      `<button id="ach-close" style="background:transparent;color:#2b2118;` +
      `border:1px solid #c9b18c;border-radius:999px;padding:10px 18px;` +
      `font-weight:600;cursor:pointer">Close (A)</button></div>`;

    const close = () => overlay.remove();
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) close(); // backdrop click only
    });
    card.querySelector("#ach-close").addEventListener("click", close);
    card.querySelector("#ach-daily").addEventListener("click", () => {
      // Count each calendar day once, however often the button is hit.
      const fresh = loadState();
      if (fresh.lastDaily !== todayStamp()) {
        fresh.dailyPlayed += 1;
        fresh.lastDaily = todayStamp();
        saveState(fresh);
      }
      // Reuse the game's screenshot-staging parameter to jump levels;
      // drop any staged "found" marks so the daily starts clean.
      const url = new URL(window.location.href);
      url.searchParams.set("level", String(daily));
      url.searchParams.delete("found");
      window.location.href = url.toString();
    });

    overlay.appendChild(card);
    return overlay;
  }

  function togglePanel() {
    const existing = document.getElementById(PANEL_ID);
    if (existing) {
      existing.remove();
      return;
    }
    const state = loadState();
    const progress = readProgress();
    announceNewBadges(state, progress);
    const panel = buildPanel(state, progress);
    document.body.appendChild(panel);
    // Land keyboard focus inside the dialog so Escape/Enter work at once.
    panel.querySelector("#ach-close")?.focus();
  }

  /* ---------- entry points: floating button + keyboard ---------- */

  function addTrophyButton() {
    if (document.getElementById("achievements-button")) return;
    const button = document.createElement("button");
    button.id = "achievements-button";
    button.type = "button";
    button.textContent = "🏆";
    button.title = "Achievements & daily challenge (A)";
    button.setAttribute("aria-label", "Achievements and daily challenge");
    Object.assign(button.style, {
      position: "fixed",
      right: "14px",
      bottom: "14px",
      width: "44px",
      height: "44px",
      borderRadius: "50%",
      border: "1px solid rgba(0,0,0,.15)",
      background: "#fff8ec",
      fontSize: "20px",
      cursor: "pointer",
      zIndex: "9997",
      boxShadow: "0 6px 18px rgba(0,0,0,.25)",
      lineHeight: "1",
    });
    button.addEventListener("click", togglePanel);
    document.body.appendChild(button);
  }

  function onKeydown(event) {
    // Never steal keys while the player is typing somewhere.
    const target = event.target;
    if (
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable)
    ) {
      return;
    }
    if (event.key === "a" || event.key === "A") {
      togglePanel();
    } else if (event.key === "Escape") {
      document.getElementById(PANEL_ID)?.remove();
    }
  }

  /* ---------- snapshot API for other widgets ---------- */

  function progressSummary() {
    const state = loadState();
    const progress = readProgress();
    return {
      unlocked: countUnlocked(state),
      totalBadges: BADGES.length,
      cleared: progress.cleared,
      stars: progress.stars,
      totalFound: progress.totalFound,
      dailyLevel: dailyLevelIndex() + 1,
      dailyPlayed: state.dailyPlayed,
    };
  }

  function shareText() {
    const s = progressSummary();
    return (
      `Twin Peaks Café — Spot the Difference: ` +
      `${s.cleared}/${LEVEL_COUNT} levels cleared, ` +
      `${s.stars} stars, ${s.unlocked}/${s.totalBadges} achievements. ` +
      `Today's daily level is #${s.dailyLevel}.`
    );
  }

  window.TwinPeaksAchievements = {
    summary: progressSummary,
    shareText,
    toggle: togglePanel,
    dailyLevel: () => dailyLevelIndex() + 1,
  };

  /* ---------- boot ---------- */

  function init() {
    addTrophyButton();
    // Catch badges earned in a previous session (or by the expedition
    // module finishing a level) as soon as the page opens.
    announceNewBadges(loadState(), readProgress());
    document.addEventListener("keydown", onKeydown);
    // Another tab finishing a level should update this tab's cabinet.
    window.addEventListener("storage", (event) => {
      if (event.key === "tpc-stars" || event.key === "tpc-unlocked") {
        announceNewBadges(loadState(), readProgress());
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
