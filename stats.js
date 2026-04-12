const API_BASE = window.WEDDING_API_BASE || window.location.origin;
const STATS_TOKEN_KEY = "weddingStatsToken";
const VISITOR_ID_KEY = "weddingVisitorId";

document.addEventListener("DOMContentLoaded", function () {
  const hamburger = document.getElementById("hamburger");
  const navMenu = document.getElementById("nav-menu");
  const pageEls = {
    lock: document.getElementById("statsLock"),
    dashboard: document.getElementById("statsDashboard"),
    form: document.getElementById("statsPasswordForm"),
    input: document.getElementById("statsPasswordInput"),
    error: document.getElementById("statsError"),
    uniqueVisitors: document.getElementById("uniqueVisitors"),
    totalVisits: document.getElementById("totalVisits"),
    activeVisitors: document.getElementById("activeVisitors"),
    lastUpdated: document.getElementById("lastUpdated"),
    trackingStatus: document.getElementById("trackingStatus"),
    visitorsHistogram: document.getElementById("visitorsHistogram"),
    histogramRange: document.getElementById("histogramRange"),
    resetStatsButton: document.getElementById("resetStatsButton"),
    resetStatsMessage: document.getElementById("resetStatsMessage"),
  };

  let pollingTimer = null;

  if (hamburger && navMenu) {
    hamburger.addEventListener("click", function () {
      navMenu.classList.toggle("active");
      hamburger.classList.toggle("active");
    });

    const navLinks = document.querySelectorAll("#nav-menu a");
    navLinks.forEach(function (link) {
      link.addEventListener("click", function () {
        navMenu.classList.remove("active");
        hamburger.classList.remove("active");
      });
    });
  }

  pageEls.form.addEventListener("submit", function (event) {
    event.preventDefault();
    loginToStats(pageEls, function () {
      if (pollingTimer) {
        clearInterval(pollingTimer);
      }

      pollingTimer = setInterval(function () {
        loadStats(pageEls, false);
      }, 15000);
    });
  });

  if (pageEls.resetStatsButton) {
    pageEls.resetStatsButton.addEventListener("click", function () {
      resetStats(pageEls);
    });
  }
});

function loginToStats(pageEls, onSuccess) {
  fetch(`${API_BASE}/api/stats/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      password: pageEls.input.value.trim(),
    }),
  })
    .then(function (response) {
      if (!response.ok) {
        if (response.status === 401) {
          throw new Error("Incorrect password");
        }
        throw new Error("Unable to reach the stats server");
      }
      return response.json();
    })
    .then(function (data) {
      sessionStorage.setItem(STATS_TOKEN_KEY, data.token);
      pageEls.error.textContent = "";
      pageEls.input.value = "";
      pageEls.lock.classList.add("is-hidden");
      pageEls.dashboard.classList.remove("is-hidden");
      return loadStats(pageEls, true);
    })
    .then(function () {
      if (typeof onSuccess === "function") {
        onSuccess();
      }
    })
    .catch(function (error) {
      pageEls.error.textContent = error.message === "Incorrect password"
        ? "Incorrect password. Please try again."
        : "Could not reach the stats server. Check backend deploy and allowed origins.";
      pageEls.input.focus();
      pageEls.input.select();
    });
}

function loadStats(pageEls, isInitialLoad) {
  const token = sessionStorage.getItem(STATS_TOKEN_KEY);

  return fetch(`${API_BASE}/api/stats`, {
    method: "GET",
    cache: "no-store",
    headers: token
      ? {
          Authorization: `Bearer ${token}`,
        }
      : {},
  })
    .then(function (response) {
      if (!response.ok) {
        throw new Error("Unable to load stats");
      }
      return response.json();
    })
    .then(function (data) {
      pageEls.uniqueVisitors.textContent = formatValue(data.uniqueVisitors);
      pageEls.totalVisits.textContent = formatValue(data.totalVisits);
      pageEls.activeVisitors.textContent = formatValue(data.activeVisitors);
      pageEls.lastUpdated.textContent = data.lastUpdated
        ? new Date(data.lastUpdated).toLocaleString()
        : "No visits yet";
      renderHistogram(pageEls, data.dailyVisits || []);
      pageEls.trackingStatus.textContent = isInitialLoad
        ? "Connected to the live visitor server"
        : "Live polling every 15 seconds";
    })
    .catch(function () {
      pageEls.trackingStatus.textContent = "Could not load live stats";
    });
}

function formatValue(value) {
  const numericValue = Number(value);
  return Number.isFinite(numericValue) ? numericValue.toLocaleString() : "--";
}

function resetStats(pageEls) {
  const token = sessionStorage.getItem(STATS_TOKEN_KEY);

  if (!token) {
    pageEls.resetStatsMessage.textContent = "Please unlock the stats page again.";
    return;
  }

  const shouldReset = window.confirm(
    "This will permanently clear all visitor totals and daily history. Do you want to continue?",
  );

  if (!shouldReset) {
    return;
  }

  pageEls.resetStatsButton.disabled = true;
  pageEls.resetStatsMessage.textContent = "Clearing visitor data...";

  fetch(`${API_BASE}/api/stats/reset`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  })
    .then(function (response) {
      if (!response.ok) {
        throw new Error("Unable to reset stats");
      }
      return response.json();
    })
    .then(function () {
      clearLocalVisitorState();
      paintResetState(pageEls);
      pageEls.resetStatsMessage.textContent = "Visitor data cleared. Fresh tracking will start from zero.";
    })
    .catch(function () {
      pageEls.resetStatsMessage.textContent = "Could not reset visitor data.";
    })
    .finally(function () {
      pageEls.resetStatsButton.disabled = false;
    });
}

function renderHistogram(pageEls, dailyVisits) {
  if (!pageEls.visitorsHistogram) {
    return;
  }

  const points = Array.isArray(dailyVisits) ? dailyVisits : [];
  pageEls.visitorsHistogram.innerHTML = "";

  if (points.length === 0) {
    pageEls.histogramRange.textContent = "No visit history yet";
    pageEls.visitorsHistogram.innerHTML = '<p class="stats-empty">No daily visitor data available yet.</p>';
    return;
  }

  const maxCount = Math.max(...points.map(function (point) {
    return Number(point.count) || 0;
  }), 1);

  const firstLabel = formatShortDate(points[0].date);
  const lastLabel = formatShortDate(points[points.length - 1].date);
  pageEls.histogramRange.textContent = `${firstLabel} - ${lastLabel}`;

  points.forEach(function (point) {
    const count = Number(point.count) || 0;
    const bar = document.createElement("div");
    bar.className = "stats-bar";
    bar.style.setProperty("--bar-height", `${Math.max((count / maxCount) * 100, count > 0 ? 12 : 4)}%`);
    bar.title = `${point.date}: ${count} visits`;
    bar.innerHTML = `
      <div class="stats-bar-column">
        <span class="stats-bar-value">${count}</span>
        <span class="stats-bar-fill"></span>
      </div>
      <span class="stats-bar-label">${formatDayLabel(point.date)}</span>
    `;
    pageEls.visitorsHistogram.appendChild(bar);
  });
}

function clearLocalVisitorState() {
  localStorage.removeItem(VISITOR_ID_KEY);
  sessionStorage.removeItem(STATS_TOKEN_KEY);
}

function paintResetState(pageEls) {
  pageEls.uniqueVisitors.textContent = "0";
  pageEls.totalVisits.textContent = "0";
  pageEls.activeVisitors.textContent = "0";
  pageEls.lastUpdated.textContent = "No visits yet";
  pageEls.trackingStatus.textContent = "Live stats were reset";
  pageEls.histogramRange.textContent = "No visit history yet";
  pageEls.visitorsHistogram.innerHTML = '<p class="stats-empty">No daily visitor data available yet.</p>';
}

function formatShortDate(dateValue) {
  const date = new Date(`${dateValue}T00:00:00`);
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function formatDayLabel(dateValue) {
  const date = new Date(`${dateValue}T00:00:00`);
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}
