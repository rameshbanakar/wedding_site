const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = Number(process.env.PORT || 3000);
const STATS_PASSWORD = process.env.STATS_PASSWORD || "Ramesh";
const DATA_FILE = path.join(__dirname, "visitor-data.json");
const ACTIVE_WINDOW_MS = 5 * 60 * 1000;
const SESSION_TTL_MS = 30 * 60 * 1000;
const ALLOWED_ORIGINS = new Set([
  "http://127.0.0.1:5500",
  "http://localhost:5500",
  `http://localhost:${PORT}`,
  `http://127.0.0.1:${PORT}`,
  "https://mymarriage.netlify.app/",
]);

const CONTENT_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

const sessions = new Map();
const visitorData = loadVisitorData();

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    applyCors(req, res);

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      return res.end();
    }

    if (req.method === "POST" && url.pathname === "/api/track") {
      return handleTrack(req, res);
    }

    if (req.method === "POST" && url.pathname === "/api/ping") {
      return handlePing(req, res);
    }

    if (req.method === "POST" && url.pathname === "/api/stats/login") {
      return handleStatsLogin(req, res);
    }

    if (req.method === "POST" && url.pathname === "/api/stats/logout") {
      return handleStatsLogout(req, res);
    }

    if (req.method === "POST" && url.pathname === "/api/stats/reset") {
      return handleStatsReset(req, res);
    }

    if (req.method === "GET" && url.pathname === "/api/stats") {
      return handleStats(req, res);
    }

    if (req.method === "GET") {
      return serveStaticFile(url.pathname, res);
    }

    sendJson(res, 405, { error: "Method not allowed" });
  } catch (error) {
    console.error("Request error:", error);
    sendJson(res, 500, { error: "Internal server error" });
  }
});

server.listen(PORT, () => {
  console.log(`Wedding site running at http://localhost:${PORT}`);
});

function handleTrack(req, res) {
  return readJsonBody(req).then((body) => {
    const visitorId = typeof body?.visitorId === "string" && body.visitorId.trim()
      ? body.visitorId.trim()
      : crypto.randomUUID();
    const isNewVisitor = !visitorData.visitors[visitorId];

    const now = new Date().toISOString();
    const existingVisitor = visitorData.visitors[visitorId];

    if (!existingVisitor) {
      visitorData.uniqueVisitors += 1;
      visitorData.visitors[visitorId] = {
        firstSeen: now,
        lastSeen: now,
        visits: 1,
        userAgent: req.headers["user-agent"] || "Unknown",
      };
    } else {
      existingVisitor.lastSeen = now;
      existingVisitor.visits += 1;
    }

    visitorData.totalVisits += 1;
    incrementDailyVisits(now);
    visitorData.lastUpdated = now;
    persistVisitorData();

    sendJson(res, 200, {
      tracked: true,
      isNewVisitor,
      visitorId,
      uniqueVisitors: visitorData.uniqueVisitors,
      totalVisits: visitorData.totalVisits,
      activeVisitors: getActiveVisitorsCount(),
      lastUpdated: visitorData.lastUpdated,
    });
  });
}

function handlePing(req, res) {
  return readJsonBody(req).then((body) => {
    const visitorId = typeof body?.visitorId === "string" ? body.visitorId.trim() : "";

    if (visitorId && visitorData.visitors[visitorId]) {
      visitorData.visitors[visitorId].lastSeen = new Date().toISOString();
      visitorData.lastUpdated = visitorData.visitors[visitorId].lastSeen;
      persistVisitorData();
    }

    sendJson(res, 200, {
      ok: true,
      activeVisitors: getActiveVisitorsCount(),
      lastUpdated: visitorData.lastUpdated,
    });
  });
}

async function handleStatsLogin(req, res) {
  const body = await readJsonBody(req);

  if (!body || body.password !== STATS_PASSWORD) {
    return sendJson(res, 401, { error: "Incorrect password" });
  }

  const sessionToken = crypto.randomUUID();
  sessions.set(sessionToken, Date.now() + SESSION_TTL_MS);
  cleanupSessions();

  sendJson(res, 200, { ok: true, token: sessionToken });
}

function handleStatsLogout(req, res) {
  const token = getBearerToken(req);
  if (token) {
    sessions.delete(token);
  }

  sendJson(res, 200, { ok: true });
}

function handleStats(req, res) {
  if (!isStatsAuthorized(req)) {
    return sendJson(res, 401, { error: "Unauthorized" });
  }

  sendJson(res, 200, {
    uniqueVisitors: visitorData.uniqueVisitors,
    totalVisits: visitorData.totalVisits,
    activeVisitors: getActiveVisitorsCount(),
    dailyVisits: getDailyVisits(7),
    lastUpdated: visitorData.lastUpdated,
  });
}

function handleStatsReset(req, res) {
  if (!isStatsAuthorized(req)) {
    return sendJson(res, 401, { error: "Unauthorized" });
  }

  visitorData.totalVisits = 0;
  visitorData.uniqueVisitors = 0;
  visitorData.lastUpdated = null;
  visitorData.visitors = {};
  visitorData.dailyVisits = {};
  persistVisitorData();

  sendJson(res, 200, {
    ok: true,
    message: "Visitor data cleared",
  });
}

function serveStaticFile(requestPath, res) {
  const normalizedPath = requestPath === "/" ? "/index.html" : requestPath;
  const safePath = path.normalize(normalizedPath).replace(/^(\.\.[/\\])+/, "");
  const filePath = path.join(__dirname, safePath);

  if (!filePath.startsWith(__dirname)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      res.writeHead(error.code === "ENOENT" ? 404 : 500, {
        "Content-Type": "text/plain; charset=utf-8",
      });
      return res.end(error.code === "ENOENT" ? "Not found" : "Server error");
    }

    const extension = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": CONTENT_TYPES[extension] || "application/octet-stream",
      "Cache-Control": extension === ".html" ? "no-store" : "public, max-age=3600",
    });
    res.end(content);
  });
}

function isStatsAuthorized(req) {
  cleanupSessions();
  const token = getBearerToken(req);

  if (!token) {
    return false;
  }

  const expiresAt = sessions.get(token);
  if (!expiresAt || expiresAt < Date.now()) {
    sessions.delete(token);
    return false;
  }

  sessions.set(token, Date.now() + SESSION_TTL_MS);
  return true;
}

function getBearerToken(req) {
  const authHeader = req.headers.authorization || "";
  if (!authHeader.startsWith("Bearer ")) {
    return "";
  }

  return authHeader.slice("Bearer ".length).trim();
}

function getActiveVisitorsCount() {
  const threshold = Date.now() - ACTIVE_WINDOW_MS;

  return Object.values(visitorData.visitors).filter((visitor) => {
    return new Date(visitor.lastSeen).getTime() >= threshold;
  }).length;
}

function loadVisitorData() {
  if (!fs.existsSync(DATA_FILE)) {
    return {
      totalVisits: 0,
      uniqueVisitors: 0,
      lastUpdated: null,
      visitors: {},
      dailyVisits: {},
    };
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    return {
      totalVisits: Number(parsed.totalVisits || 0),
      uniqueVisitors: Number(parsed.uniqueVisitors || 0),
      lastUpdated: parsed.lastUpdated || null,
      visitors: parsed.visitors || {},
      dailyVisits: parsed.dailyVisits || {},
    };
  } catch (error) {
    console.error("Failed to read visitor data:", error);
    return {
      totalVisits: 0,
      uniqueVisitors: 0,
      lastUpdated: null,
      visitors: {},
      dailyVisits: {},
    };
  }
}

function persistVisitorData() {
  fs.writeFileSync(DATA_FILE, JSON.stringify(visitorData, null, 2));
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(payload));
}

function incrementDailyVisits(timestamp) {
  const dayKey = timestamp.slice(0, 10);
  const currentCount = Number(visitorData.dailyVisits[dayKey] || 0);
  visitorData.dailyVisits[dayKey] = currentCount + 1;
}

function getDailyVisits(days) {
  const result = [];

  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - offset);
    const key = date.toISOString().slice(0, 10);
    result.push({
      date: key,
      count: Number(visitorData.dailyVisits[key] || 0),
    });
  }

  return result;
}

function applyCors(req, res) {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }

  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    let rawBody = "";

    req.on("data", (chunk) => {
      rawBody += chunk;
      if (rawBody.length > 1e6) {
        req.destroy();
      }
    });

    req.on("end", () => {
      if (!rawBody) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(rawBody));
      } catch (error) {
        resolve(null);
      }
    });

    req.on("error", () => resolve(null));
  });
}

function cleanupSessions() {
  const now = Date.now();
  for (const [token, expiresAt] of sessions.entries()) {
    if (expiresAt < now) {
      sessions.delete(token);
    }
  }
}
