"use strict";
/*
 * Twin Peaks Café — Daily Expedition
 * -----------------------------------
 * A date-seeded route across five of the eighteen mornings. The route is
 * the same for every player on a given calendar day, so friends can race
 * the identical expedition and compare stamps. Progress is read from the
 * game's own star record; finishing a stop on the route earns a stamp,
 * and collecting all five stamps fills the day's passport page.
 *
 * Self-contained on purpose: it injects its own button, panel and styles,
 * listens for the E key, and never touches the core game loop. The only
 * shared surface is localStorage ("tpc-stars" / "tpc-unlocked") plus the
 * level tab buttons, which it clicks to jump to a stop.
 */

(function () {
  var LEVEL_NAMES = [
    "Sunrise Café",
    "Harbour Dusk",
    "Snowy Bookshop",
    "Cat Café",
    "Venice Canal",
    "Kyoto Garden",
    "Alpine Station",
    "Balloon Festival",
    "Tulip Windmill",
    "Desert Oasis",
    "Coral Reef",
    "Autumn Farm",
    "Paris Corner",
    "Glass Greenhouse",
    "Aurora Cabin",
    "Lantern Night Market",
    "Lighthouse Library",
    "Treehouse Village"
  ];

  var STOP_NOTES = [
    "First light, first coffee.",
    "Boats coming home.",
    "A quiet shelf by the window.",
    "Someone is asleep on the menu.",
    "Water instead of streets.",
    "Stone, moss and stillness.",
    "Mind the departure board.",
    "The sky is full of colour.",
    "Tulips in neat, bright rows.",
    "Shade is a kind of treasure.",
    "Everything drifts, nothing hurries.",
    "Harvest gold and long shadows.",
    "A corner made for lingering.",
    "Glass, green and warm air.",
    "The night sky does the talking.",
    "Lanterns over the evening crowd.",
    "Books with a view of the sea.",
    "A village up in the branches."
  ];

  var STAMPS = ["☕", "⚓", "❄", "🐾", "🛶", "🍁", "🚂", "🎈", "🌷",
                "🌴", "🐠", "🌾", "🗼", "🌿", "🌌", "🏮", "📚", "🌳"];

  var ROUTE_LENGTH = 5;
  var PASSPORT_KEY = "tpc-expedition-passport";

  /* ---------- deterministic daily route ---------- */

  function dayKey(date) {
    var y = date.getFullYear();
    var m = String(date.getMonth() + 1).padStart(2, "0");
    var d = String(date.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + d;
  }

  function hashString(text) {
    var h = 2166136261;
    for (var i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function seededRandom(seed) {
    var state = seed || 1;
    return function () {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      state >>>= 0;
      return state / 4294967296;
    };
  }

  function routeForDay(key) {
    var pool = LEVEL_NAMES.map(function (_, index) { return index; });
    var random = seededRandom(hashString("expedition:" + key));
    for (var i = pool.length - 1; i > 0; i--) {
      var j = Math.floor(random() * (i + 1));
      var swap = pool[i];
      pool[i] = pool[j];
      pool[j] = swap;
    }
    return pool.slice(0, ROUTE_LENGTH).sort(function (a, b) { return a - b; });
  }

  /* ---------- progress ---------- */

  function readStars() {
    try {
      var parsed = JSON.parse(localStorage.getItem("tpc-stars") || "[]");
      return LEVEL_NAMES.map(function (_, index) { return parsed[index] || 0; });
    } catch (error) {
      return LEVEL_NAMES.map(function () { return 0; });
    }
  }

  function readUnlocked() {
    try {
      return Number(localStorage.getItem("tpc-unlocked")) || 0;
    } catch (error) {
      return 0;
    }
  }

  function readPassport() {
    try {
      return JSON.parse(localStorage.getItem(PASSPORT_KEY) || "{}");
    } catch (error) {
      return {};
    }
  }

  function writePassport(passport) {
    try {
      localStorage.setItem(PASSPORT_KEY, JSON.stringify(passport));
    } catch (error) {
      /* Private browsing: the passport simply does not persist. */
    }
  }

  function expeditionState() {
    var key = dayKey(new Date());
    var route = routeForDay(key);
    var stars = readStars();
    var stops = route.map(function (levelIndex, position) {
      return {
        position: position,
        levelIndex: levelIndex,
        name: LEVEL_NAMES[levelIndex],
        note: STOP_NOTES[levelIndex],
        stamp: STAMPS[levelIndex],
        stars: stars[levelIndex],
        done: stars[levelIndex] > 0,
        locked: levelIndex > readUnlocked()
      };
    });
    var doneCount = stops.filter(function (stop) { return stop.done; }).length;
    return {
      key: key,
      stops: stops,
      doneCount: doneCount,
      complete: doneCount === ROUTE_LENGTH,
      nextStop: stops.filter(function (stop) { return !stop.done; })[0] || null
    };
  }

  function syncPassport(state) {
    var passport = readPassport();
    var page = passport[state.key] || { stamps: [], complete: false };
    var changed = false;
    state.stops.forEach(function (stop) {
      if (stop.done && page.stamps.indexOf(stop.levelIndex) === -1) {
        page.stamps.push(stop.levelIndex);
        changed = true;
      }
    });
    if (state.complete && !page.complete) {
      page.complete = true;
      page.completedAt = new Date().toISOString();
      changed = true;
    }
    if (changed) {
      passport[state.key] = page;
      writePassport(passport);
    }
    return passport;
  }

  function passportSummary(passport) {
    var days = Object.keys(passport).sort();
    var completedDays = days.filter(function (day) {
      return passport[day] && passport[day].complete;
    });
    var stampTotal = days.reduce(function (sum, day) {
      var stamps = (passport[day] && passport[day].stamps) || [];
      return sum + stamps.length;
    }, 0);
    var streak = 0;
    var cursor = new Date();
    for (;;) {
      var key = dayKey(cursor);
      if (passport[key] && passport[key].complete) {
        streak += 1;
        cursor.setDate(cursor.getDate() - 1);
      } else if (streak === 0 && key === dayKey(new Date())) {
        cursor.setDate(cursor.getDate() - 1);
      } else {
        break;
      }
    }
    return {
      daysPlayed: days.length,
      completedDays: completedDays.length,
      stampTotal: stampTotal,
      streak: streak
    };
  }

  /* ---------- styles ---------- */

  var CSS = [
    "#expeditionOverlay{position:fixed;inset:0;display:none;align-items:center;",
    "justify-content:center;background:rgba(43,26,10,.55);z-index:60;padding:16px}",
    "#expeditionOverlay.open{display:flex}",
    ".expedition-card{background:#fff8ec;color:#402b12;border-radius:18px;",
    "max-width:560px;width:100%;padding:22px 24px;box-shadow:0 18px 50px rgba(0,0,0,.35);",
    "font-family:inherit;max-height:92vh;overflow:auto}",
    ".expedition-card h2{margin:0 0 4px;font-size:24px}",
    ".expedition-sub{margin:0 0 14px;color:#8a6a3f;font-size:14px}",
    "#expeditionMap{width:100%;height:150px;display:block;background:linear-gradient(",
    "180deg,#fdeed3,#f7dfba);border:1px solid #e3c491;border-radius:12px}",
    ".expedition-stops{list-style:none;margin:14px 0;padding:0;display:grid;gap:8px}",
    ".expedition-stop{display:flex;align-items:center;gap:12px;background:#fff;",
    "border:1px solid #ecd9b4;border-radius:12px;padding:10px 12px}",
    ".expedition-stop.done{border-color:#9ccc65;background:#f4faec}",
    ".expedition-stamp{font-size:24px;width:40px;height:40px;flex:0 0 40px;",
    "display:flex;align-items:center;justify-content:center;border-radius:50%;",
    "border:2px dashed #c9a86a;background:#fff8ec}",
    ".expedition-stop.done .expedition-stamp{border-style:solid;border-color:#7cb342;",
    "transform:rotate(-8deg)}",
    ".expedition-stop-text{flex:1;min-width:0}",
    ".expedition-stop-name{font-weight:700}",
    ".expedition-stop-note{color:#8a6a3f;font-size:13px}",
    ".expedition-stop-stars{color:#f2a81d;letter-spacing:2px;white-space:nowrap}",
    ".expedition-go{border:0;border-radius:999px;padding:8px 14px;cursor:pointer;",
    "background:#402b12;color:#fff8ec;font-weight:700}",
    ".expedition-go[disabled]{opacity:.4;cursor:default}",
    ".expedition-foot{display:flex;gap:10px;align-items:center;flex-wrap:wrap}",
    ".expedition-summary{flex:1;color:#8a6a3f;font-size:13px}",
    ".expedition-close{border:1px solid #c9a86a;background:transparent;color:#402b12;",
    "border-radius:999px;padding:8px 16px;cursor:pointer;font-weight:700}",
    ".expedition-banner{background:#402b12;color:#ffe9bd;border-radius:12px;",
    "padding:10px 14px;margin:0 0 14px;font-weight:700;text-align:center}"
  ].join("\n");

  /* ---------- route map ---------- */

  function drawMap(canvas, state) {
    var ratio = window.devicePixelRatio || 1;
    var width = canvas.clientWidth || 512;
    var height = 150;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    var ctx = canvas.getContext("2d");
    ctx.scale(ratio, ratio);
    ctx.clearRect(0, 0, width, height);

    var margin = 46;
    var points = state.stops.map(function (stop, index) {
      var x = margin + (width - margin * 2) * (index / (ROUTE_LENGTH - 1));
      var wave = Math.sin(index * 1.7 + 0.6) * 34;
      return { x: x, y: height / 2 + wave, stop: stop };
    });

    ctx.strokeStyle = "#c9a86a";
    ctx.lineWidth = 3;
    ctx.setLineDash([2, 7]);
    ctx.lineCap = "round";
    ctx.beginPath();
    points.forEach(function (point, index) {
      if (index === 0) {
        ctx.moveTo(point.x, point.y);
      } else {
        var prev = points[index - 1];
        var midX = (prev.x + point.x) / 2;
        ctx.quadraticCurveTo(midX, prev.y, point.x, point.y);
      }
    });
    ctx.stroke();
    ctx.setLineDash([]);

    points.forEach(function (point) {
      var done = point.stop.done;
      ctx.beginPath();
      ctx.arc(point.x, point.y, done ? 19 : 15, 0, Math.PI * 2);
      ctx.fillStyle = done ? "#7cb342" : "#fff8ec";
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = done ? "#558b2f" : "#c9a86a";
      ctx.stroke();
      ctx.font = "16px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(done ? "✓" : String(point.stop.levelIndex + 1),
                   point.x, point.y + 1);
      ctx.font = "11px sans-serif";
      ctx.fillStyle = "#8a6a3f";
      var labelY = point.y > height / 2 ? point.y - 30 : point.y + 30;
      ctx.fillText(point.stop.stamp, point.x, labelY);
    });
  }

  /* ---------- panel ---------- */

  var overlay = null;
  var lastFocus = null;

  function starText(count) {
    var text = "";
    for (var i = 0; i < 3; i++) {
      text += i < count ? "★" : "☆";
    }
    return text;
  }

  function jumpToLevel(levelIndex) {
    var tab = document.querySelector(
      '#tabs button[data-lv="' + levelIndex + '"]');
    if (tab && !tab.disabled) {
      tab.click();
      return true;
    }
    return false;
  }

  function renderPanel() {
    var state = expeditionState();
    var passport = syncPassport(state);
    var summary = passportSummary(passport);

    var banner = state.complete
      ? '<p class="expedition-banner">🧭 Expedition complete — ' +
        'today\'s passport page is full!</p>'
      : "";

    var items = state.stops.map(function (stop) {
      var action = stop.done
        ? '<span class="expedition-stop-stars">' + starText(stop.stars) + "</span>"
        : '<button class="expedition-go" data-go="' + stop.levelIndex + '"' +
          (stop.locked ? " disabled" : "") + ">" +
          (stop.locked ? "Locked" : "Play") + "</button>";
      return '<li class="expedition-stop' + (stop.done ? " done" : "") + '">' +
        '<span class="expedition-stamp">' + stop.stamp + "</span>" +
        '<span class="expedition-stop-text">' +
        '<span class="expedition-stop-name">' + (stop.levelIndex + 1) +
        ". " + stop.name + "</span><br>" +
        '<span class="expedition-stop-note">' + stop.note + "</span></span>" +
        action + "</li>";
    }).join("");

    overlay.innerHTML =
      '<div class="expedition-card" role="dialog" aria-modal="true" ' +
      'aria-label="Daily Expedition">' +
      "<h2>🧭 Daily Expedition</h2>" +
      '<p class="expedition-sub">' + state.key + " · five mornings, " +
      "one route · " + state.doneCount + " of " + ROUTE_LENGTH +
      " stamps collected</p>" +
      banner +
      '<canvas id="expeditionMap" aria-hidden="true"></canvas>' +
      '<ol class="expedition-stops">' + items + "</ol>" +
      '<div class="expedition-foot">' +
      '<span class="expedition-summary">Passport: ' + summary.stampTotal +
      " stamps · " + summary.completedDays + " full days · streak " +
      summary.streak + "</span>" +
      '<button class="expedition-close" id="expeditionClose">Close</button>' +
      "</div></div>";

    drawMap(overlay.querySelector("#expeditionMap"), state);

    overlay.querySelector("#expeditionClose")
      .addEventListener("click", closePanel);
    overlay.querySelectorAll("[data-go]").forEach(function (button) {
      button.addEventListener("click", function () {
        var levelIndex = Number(button.getAttribute("data-go"));
        if (jumpToLevel(levelIndex)) {
          closePanel();
        }
      });
    });
  }

  function openPanel() {
    if (!overlay) {
      buildOverlay();
    }
    lastFocus = document.activeElement;
    renderPanel();
    overlay.classList.add("open");
    var close = overlay.querySelector("#expeditionClose");
    if (close) {
      close.focus();
    }
  }

  function closePanel() {
    if (overlay) {
      overlay.classList.remove("open");
    }
    if (lastFocus && lastFocus.focus) {
      lastFocus.focus();
    }
  }

  function buildOverlay() {
    var style = document.createElement("style");
    style.textContent = CSS;
    document.head.appendChild(style);
    overlay = document.createElement("div");
    overlay.id = "expeditionOverlay";
    overlay.addEventListener("click", function (event) {
      if (event.target === overlay) {
        closePanel();
      }
    });
    document.body.appendChild(overlay);
  }

  /* ---------- entry points ---------- */

  function injectButton() {
    var anchor = document.getElementById("share");
    if (!anchor || document.getElementById("expedition")) {
      return;
    }
    var button = document.createElement("button");
    button.className = "ghost";
    button.id = "expedition";
    button.type = "button";
    button.textContent = "🧭 Expedition";
    button.title = "Today's five-stop route (E)";
    button.addEventListener("click", openPanel);
    anchor.parentNode.insertBefore(button, anchor.nextSibling);
    refreshButton();
  }

  function refreshButton() {
    var button = document.getElementById("expedition");
    if (!button) {
      return;
    }
    var state = expeditionState();
    button.textContent = state.complete
      ? "🧭 Expedition ✓"
      : "🧭 Expedition " + state.doneCount + "/" + ROUTE_LENGTH;
  }

  document.addEventListener("keydown", function (event) {
    if (event.metaKey || event.ctrlKey || event.altKey) {
      return;
    }
    var key = event.key.toLowerCase();
    if (key === "e") {
      if (overlay && overlay.classList.contains("open")) {
        closePanel();
      } else {
        openPanel();
      }
    } else if (key === "escape" && overlay &&
               overlay.classList.contains("open")) {
      closePanel();
    }
  });

  window.addEventListener("storage", refreshButton);
  window.setInterval(refreshButton, 4000);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", injectButton);
  } else {
    injectButton();
  }

  /* Small public surface, handy for QA and future modes. */
  window.TwinPeaksExpedition = {
    routeForDay: routeForDay,
    state: expeditionState,
    open: openPanel,
    close: closePanel
  };
})();
