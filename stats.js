const API_BASE = window.WEDDING_API_BASE || window.location.origin;
const STATS_TOKEN_KEY = "weddingStatsToken";

document.addEventListener("DOMContentLoaded", function () {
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
  };

  let pollingTimer = null;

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
});

function loginToStats(pageEls, onSuccess) {
  fetch(`${API_BASE}/api/stats/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      password: pageEls.input.value,
    }),
  })
    .then(function (response) {
      if (!response.ok) {
        throw new Error("Incorrect password");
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
    .catch(function () {
      pageEls.error.textContent = "Incorrect password. Please try again.";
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
