var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// server.ts
var import_config = require("dotenv/config");
var import_node_crypto = __toESM(require("node:crypto"), 1);
var import_promises = __toESM(require("node:dns/promises"), 1);
var import_node_fs = __toESM(require("node:fs"), 1);
var import_node_net = __toESM(require("node:net"), 1);
var import_node_path = __toESM(require("node:path"), 1);
var import_node_url = require("node:url");
var import_express = __toESM(require("express"), 1);
var import_meta = {};
var isCompiledCjs = typeof __dirname !== "undefined";
var ROOT_DIR = isCompiledCjs ? __dirname : import_node_path.default.dirname((0, import_node_url.fileURLToPath)(import_meta.url));
var VALID_PERMISSIONS = ["pos", "challan", "stock", "sales", "customers", "admin"];
var SHOP_ID = "main_shop";
var DATA_DIR = process.env.DATA_DIR && process.env.DATA_DIR.trim() ? import_node_path.default.resolve(process.env.DATA_DIR.trim()) : import_node_path.default.resolve(ROOT_DIR, "data");
var STORE_PATH = import_node_path.default.resolve(DATA_DIR, "pos-store.json");
var SESSION_SECRET = process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16 ? process.env.SESSION_SECRET.trim() : import_node_crypto.default.randomBytes(32).toString("hex");
function getEnvAdminConfig() {
  const username = (process.env.ADMIN_USERNAME || "admin").trim().toLowerCase() || "admin";
  const password = process.env.ADMIN_PASSWORD || "";
  return { username, password };
}
function createDefaultStore() {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  return {
    users: [],
    products: [],
    customers: [],
    sales: [],
    challans: [],
    shopSettings: {
      id: "default",
      shopId: SHOP_ID,
      shopName: "VoltGrid Battery House",
      phone: "01700-000000",
      address: "\u09A2\u09BE\u0995\u09BE, \u09AC\u09BE\u0982\u09B2\u09BE\u09A6\u09C7\u09B6",
      receiptFooter: "\u0993\u09DF\u09BE\u09B0\u09C7\u09A8\u09CD\u099F\u09BF \u0995\u09CD\u09B2\u09C7\u0987\u09AE\u09C7\u09B0 \u099C\u09A8\u09CD\u09AF \u09AE\u09C2\u09B2 \u0987\u09A8\u09AD\u09DF\u09C7\u09B8 \u0993 \u0993\u09DF\u09BE\u09B0\u09C7\u09A8\u09CD\u099F\u09BF \u0995\u09BE\u09B0\u09CD\u09A1 \u09B8\u0982\u09B0\u0995\u09CD\u09B7\u09A3 \u0995\u09B0\u09C1\u09A8\u0964",
      currencySymbol: "\u09F3",
      updatedBy: "system",
      createdAt: now,
      updatedAt: now
    },
    smsSettings: null,
    smsLogs: [],
    auditLogs: []
  };
}
function loadStore() {
  try {
    if (!import_node_fs.default.existsSync(DATA_DIR)) {
      import_node_fs.default.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!import_node_fs.default.existsSync(STORE_PATH)) {
      const fresh = createDefaultStore();
      saveStore(fresh);
      return fresh;
    }
    const raw = JSON.parse(import_node_fs.default.readFileSync(STORE_PATH, "utf-8"));
    const def = createDefaultStore();
    return {
      users: Array.isArray(raw.users) ? raw.users : [],
      products: Array.isArray(raw.products) ? raw.products : [],
      customers: Array.isArray(raw.customers) ? raw.customers : [],
      sales: Array.isArray(raw.sales) ? raw.sales : [],
      challans: Array.isArray(raw.challans) ? raw.challans : [],
      shopSettings: raw.shopSettings ? { ...def.shopSettings, ...raw.shopSettings } : def.shopSettings,
      smsSettings: raw.smsSettings || null,
      smsLogs: Array.isArray(raw.smsLogs) ? raw.smsLogs : [],
      auditLogs: Array.isArray(raw.auditLogs) ? raw.auditLogs : []
    };
  } catch (err) {
    console.error("Failed to load store, resetting default:", err);
    return createDefaultStore();
  }
}
function saveStore(store2) {
  if (!import_node_fs.default.existsSync(DATA_DIR)) {
    import_node_fs.default.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${STORE_PATH}.tmp`;
  import_node_fs.default.writeFileSync(tmpPath, JSON.stringify(store2, null, 2), "utf-8");
  import_node_fs.default.renameSync(tmpPath, STORE_PATH);
}
var store = loadStore();
var sseClients = /* @__PURE__ */ new Set();
function broadcastSync(scope) {
  const payload = `data: ${JSON.stringify({ type: "sync", scope, ts: Date.now() })}

`;
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch {
      sseClients.delete(client);
    }
  }
}
function hashPassword(password) {
  const salt = import_node_crypto.default.randomBytes(16).toString("hex");
  const hash = import_node_crypto.default.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}
function verifyPasswordHash(password, stored) {
  const [salt, keyHex] = stored.split(":");
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, "hex");
  const derived = import_node_crypto.default.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return import_node_crypto.default.timingSafeEqual(keyBuf, derived);
}
function verifyPlainSecret(input, expected) {
  const a = import_node_crypto.default.createHash("sha256").update(input).digest();
  const b = import_node_crypto.default.createHash("sha256").update(expected).digest();
  return import_node_crypto.default.timingSafeEqual(a, b);
}
function signSessionToken(uid, username) {
  const payload = {
    uid,
    username,
    exp: Date.now() + 24 * 60 * 60 * 1e3
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf-8").toString("base64url");
  const sig = import_node_crypto.default.createHmac("sha256", SESSION_SECRET).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}
function verifySessionToken(token) {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = import_node_crypto.default.createHmac("sha256", SESSION_SECRET).update(encoded).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !import_node_crypto.default.timingSafeEqual(a, b)) {
    return null;
  }
  try {
    const payload = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf-8")
    );
    if (!payload.uid || !payload.username || payload.exp < Date.now()) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}
function sanitizeUser(u) {
  return {
    id: u.id,
    username: u.username,
    name: u.name,
    role: u.role,
    permissions: u.permissions,
    active: u.active,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt
  };
}
function getActiveUserForPayload(payload) {
  const { username: envAdminUser, password: envAdminPass } = getEnvAdminConfig();
  if (envAdminPass.length > 0 && payload.username === envAdminUser && payload.uid === "env-admin") {
    return {
      id: "env-admin",
      username: envAdminUser,
      name: store.shopSettings.adminDisplayName || "Administrator",
      role: "admin",
      permissions: [...VALID_PERMISSIONS],
      active: true,
      createdAt: (/* @__PURE__ */ new Date(0)).toISOString(),
      updatedAt: (/* @__PURE__ */ new Date(0)).toISOString()
    };
  }
  const found = store.users.find((u) => u.id === payload.uid);
  if (!found || !found.active) return null;
  return sanitizeUser(found);
}
function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ ok: false, error: "\u09B2\u0997\u09BF\u09A8 \u099F\u09CB\u0995\u09C7\u09A8 \u09AA\u09BE\u0993\u09DF\u09BE \u09AF\u09BE\u09DF\u09A8\u09BF\u0964" });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ ok: false, error: "\u09B8\u09C7\u09B6\u09A8 \u09AE\u09C7\u09DF\u09BE\u09A6\u09CB\u09A4\u09CD\u09A4\u09C0\u09B0\u09CD\u09A3 \u09B9\u09DF\u09C7\u099B\u09C7\u0964 \u0986\u09AC\u09BE\u09B0 \u09B2\u0997\u09BF\u09A8 \u0995\u09B0\u09C1\u09A8\u0964" });
    return;
  }
  const activeUser = getActiveUserForPayload(payload);
  if (!activeUser) {
    res.status(403).json({ ok: false, error: "\u0986\u09AA\u09A8\u09BE\u09B0 \u0985\u09CD\u09AF\u09BE\u0995\u09BE\u0989\u09A8\u09CD\u099F\u099F\u09BF \u09A8\u09BF\u09B7\u09CD\u0995\u09CD\u09B0\u09BF\u09DF \u0995\u09B0\u09BE \u09B9\u09DF\u09C7\u099B\u09C7\u0964" });
    return;
  }
  req.authUser = activeUser;
  next();
}
function requirePermission(perm) {
  return (req, res, next) => {
    const user = req.authUser;
    if (!user) {
      res.status(401).json({ ok: false, error: "\u0985\u09A8\u09A8\u09C1\u09AE\u09CB\u09A6\u09BF\u09A4 \u09AA\u09CD\u09B0\u09AC\u09C7\u09B6\u0964" });
      return;
    }
    if (user.role === "admin" || user.permissions.includes(perm)) {
      next();
      return;
    }
    res.status(403).json({
      ok: false,
      error: "\u098F\u0987 \u0985\u09AA\u09B6\u09A8\u099F\u09BF \u09AC\u09CD\u09AF\u09AC\u09B9\u09BE\u09B0 \u0995\u09B0\u09BE\u09B0 \u0985\u09A8\u09C1\u09AE\u09A4\u09BF \u0986\u09AA\u09A8\u09BE\u09B0 \u0985\u09CD\u09AF\u09BE\u0995\u09BE\u0989\u09A8\u09CD\u099F\u09C7 \u09A8\u09C7\u0987\u0964"
    });
  };
}
function clampStr(val, max, fallback = "") {
  if (typeof val !== "string") return fallback;
  return val.trim().slice(0, max);
}
function clampNum(val, min = 0, max = 1e7) {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}
function sanitizeImageUrl(raw) {
  if (typeof raw !== "string") return void 0;
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed.length <= 35e4 ? trimmed : void 0;
  }
  if ((trimmed.startsWith("https://") || trimmed.startsWith("http://") || trimmed.startsWith("/src/assets/")) && trimmed.length <= 500) {
    return trimmed;
  }
  return void 0;
}
function filterPermissions(raw, role) {
  if (role === "admin") return [...VALID_PERMISSIONS];
  if (!Array.isArray(raw)) return ["pos"];
  const clean = raw.filter(
    (p) => typeof p === "string" && VALID_PERMISSIONS.includes(p)
  );
  return clean.length > 0 ? Array.from(new Set(clean)) : ["pos"];
}
function appendAudit(action, details, user) {
  store.auditLogs.unshift({
    id: import_node_crypto.default.randomUUID(),
    shopId: SHOP_ID,
    action,
    details: details.slice(0, 300),
    actorUid: user.id,
    actorEmail: user.username,
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  });
  store.auditLogs = store.auditLogs.slice(0, 100);
}
function isPrivateIp(ip) {
  if (import_node_net.default.isIPv4(ip)) {
    const parts = ip.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (import_node_net.default.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    return normalized === "::1" || normalized === "::" || normalized.startsWith("fc") || normalized.startsWith("fd") || normalized.startsWith("fe80") || normalized.startsWith("::ffff:127.") || normalized.startsWith("::ffff:10.") || normalized.startsWith("::ffff:192.168.") || normalized.startsWith("::ffff:169.254.");
  }
  return true;
}
async function validateExternalSmsUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("Invalid SMS API URL format.");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("SMS API URL must use http or https protocol.");
  }
  const host = parsed.hostname.toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host === "metadata.google.internal") {
    throw new Error("Blocked internal or restricted SMS API host.");
  }
  if (import_node_net.default.isIP(host)) {
    if (isPrivateIp(host)) throw new Error("Blocked private IP address for SMS API.");
    return parsed;
  }
  const records = await import_promises.default.lookup(host, { all: true });
  if (!records.length) throw new Error("Could not resolve SMS API host.");
  for (const record of records) {
    if (isPrivateIp(record.address)) {
      throw new Error("SMS API host resolves to a restricted private IP.");
    }
  }
  return parsed;
}
function renderTemplate(template, vars) {
  let out = template;
  for (const [k, v] of Object.entries(vars)) {
    out = out.replaceAll(`{${k}}`, String(v));
  }
  return out.trim().slice(0, 500);
}
async function sendSmsInternal(recipientPhone, customerName, message, sentByUid, overrideConfig) {
  const cfg = overrideConfig || store.smsSettings;
  if (!cfg || !cfg.apiUrl) {
    return { ok: false, gatewayResponse: "SMS API endpoint URL is not configured." };
  }
  let ok = false;
  let gatewayResponse = "";
  try {
    const validatedUrl = await validateExternalSmsUrl(cfg.apiUrl);
    const httpMethod = cfg.httpMethod === "GET" ? "GET" : "POST";
    const effectiveApiKey = process.env.SMS_API_KEY && process.env.SMS_API_KEY.trim() || (cfg.apiKey ? cfg.apiKey.trim() : "");
    const params = new URLSearchParams();
    params.set(cfg.phoneParam || "number", recipientPhone.replace(/\s+/g, ""));
    params.set(cfg.messageParam || "message", message);
    if (effectiveApiKey) params.set(cfg.apiKeyParam || "api_key", effectiveApiKey);
    if (cfg.senderId) params.set(cfg.senderParam || "senderid", cfg.senderId);
    let gatewayRes;
    if (httpMethod === "GET") {
      const target = new URL(validatedUrl.toString());
      params.forEach((v, k) => target.searchParams.set(k, v));
      gatewayRes = await fetch(target.toString(), {
        method: "GET",
        signal: AbortSignal.timeout(1e4)
      });
    } else {
      gatewayRes = await fetch(validatedUrl.toString(), {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
        body: params.toString(),
        signal: AbortSignal.timeout(1e4)
      });
    }
    const text = await gatewayRes.text();
    ok = gatewayRes.ok;
    gatewayResponse = (text || `HTTP ${gatewayRes.status}`).slice(0, 400);
  } catch (err) {
    ok = false;
    gatewayResponse = (err instanceof Error ? err.message : "SMS dispatch error").slice(0, 400);
  }
  store.smsLogs.unshift({
    id: import_node_crypto.default.randomUUID(),
    shopId: SHOP_ID,
    recipientPhone: recipientPhone.slice(0, 24),
    customerName: (customerName || "Walk-in").slice(0, 120),
    message: message.slice(0, 500),
    provider: String(cfg.providerPreset || "custom").slice(0, 40),
    status: ok ? "sent" : "failed",
    gatewayResponse,
    sentByUid,
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  });
  store.smsLogs = store.smsLogs.slice(0, 200);
  saveStore(store);
  broadcastSync("sms");
  return { ok, gatewayResponse };
}
async function createServer() {
  const app = (0, import_express.default)();
  app.set("trust proxy", 1);
  app.use(import_express.default.json({ limit: "8mb" }));
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, status: "healthy", timestamp: (/* @__PURE__ */ new Date()).toISOString() });
  });
  app.get("/api/auth/status", (_req, res) => {
    const { username: defaultUsername, password: envPass } = getEnvAdminConfig();
    const needsInitialSetup = envPass.length === 0 && store.users.length === 0;
    res.json({
      ok: true,
      needsInitialSetup,
      defaultUsername: needsInitialSetup ? defaultUsername : ""
    });
  });
  app.post("/api/auth/setup", (req, res) => {
    const { username: envAdminUser, password: envPass } = getEnvAdminConfig();
    if (envPass.length > 0 || store.users.length > 0) {
      res.status(409).json({
        ok: false,
        error: "\u0985\u09CD\u09AF\u09BE\u09A1\u09AE\u09BF\u09A8 \u0985\u09CD\u09AF\u09BE\u0995\u09BE\u0989\u09A8\u09CD\u099F \u0986\u0997\u09C7\u0987 \u09B8\u09C7\u099F \u0995\u09B0\u09BE \u09B9\u09DF\u09C7\u099B\u09C7\u0964 \u0985\u09A8\u09C1\u0997\u09CD\u09B0\u09B9 \u0995\u09B0\u09C7 \u09B2\u0997\u09BF\u09A8 \u0995\u09B0\u09C1\u09A8\u0964"
      });
      return;
    }
    const body = req.body;
    const rawUser = clampStr(body.username, 40).toLowerCase() || envAdminUser;
    if (!/^[a-zA-Z0-9_.-]{3,40}$/.test(rawUser)) {
      res.status(400).json({ ok: false, error: "\u0987\u0989\u099C\u09BE\u09B0\u09A8\u09C7\u09AE \u09E9-\u09EA\u09E6 \u0985\u0995\u09CD\u09B7\u09B0\u09C7\u09B0 \u09B9\u09A4\u09C7 \u09B9\u09AC\u09C7 (\u0985\u0995\u09CD\u09B7\u09B0/\u09B8\u0982\u0996\u09CD\u09AF\u09BE)\u0964" });
      return;
    }
    const password = typeof body.password === "string" ? body.password : "";
    if (password.length < 4 || password.length > 128) {
      res.status(400).json({ ok: false, error: "\u09AA\u09BE\u09B8\u0993\u09DF\u09BE\u09B0\u09CD\u09A1 \u0995\u09AE\u09AA\u0995\u09CD\u09B7\u09C7 \u09EA \u0985\u0995\u09CD\u09B7\u09B0\u09C7\u09B0 \u09B9\u09A4\u09C7 \u09B9\u09AC\u09C7\u0964" });
      return;
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const adminUser = {
      id: import_node_crypto.default.randomUUID(),
      username: rawUser,
      name: clampStr(body.name, 100) || "Shop Admin",
      role: "admin",
      permissions: [...VALID_PERMISSIONS],
      active: true,
      passwordHash: hashPassword(password),
      createdAt: now,
      updatedAt: now
    };
    store.users.push(adminUser);
    saveStore(store);
    const token = signSessionToken(adminUser.id, adminUser.username);
    res.json({ ok: true, token, user: sanitizeUser(adminUser) });
  });
  app.post("/api/auth/login", (req, res) => {
    const body = req.body;
    const username = clampStr(body.username, 80).toLowerCase();
    const password = typeof body.password === "string" ? body.password : "";
    if (!username || !password) {
      res.status(400).json({ ok: false, error: "\u0987\u0989\u099C\u09BE\u09B0\u09A8\u09C7\u09AE \u0993 \u09AA\u09BE\u09B8\u0993\u09DF\u09BE\u09B0\u09CD\u09A1 \u09A6\u09BF\u09A8\u0964" });
      return;
    }
    const { username: envAdminUser, password: envPass } = getEnvAdminConfig();
    if (envPass.length > 0 && username === envAdminUser) {
      if (!verifyPlainSecret(password, envPass)) {
        res.status(401).json({ ok: false, error: "\u0987\u0989\u099C\u09BE\u09B0\u09A8\u09C7\u09AE \u09AC\u09BE \u09AA\u09BE\u09B8\u0993\u09DF\u09BE\u09B0\u09CD\u09A1 \u09B8\u09A0\u09BF\u0995 \u09A8\u09DF\u0964" });
        return;
      }
      const envUser = {
        id: "env-admin",
        username: envAdminUser,
        name: store.shopSettings.adminDisplayName || "Administrator",
        role: "admin",
        permissions: [...VALID_PERMISSIONS],
        active: true,
        createdAt: (/* @__PURE__ */ new Date(0)).toISOString(),
        updatedAt: (/* @__PURE__ */ new Date(0)).toISOString()
      };
      const token2 = signSessionToken(envUser.id, envUser.username);
      res.json({ ok: true, token: token2, user: envUser });
      return;
    }
    const found = store.users.find((u) => u.username === username);
    if (!found || !verifyPasswordHash(password, found.passwordHash)) {
      res.status(401).json({ ok: false, error: "\u0987\u0989\u099C\u09BE\u09B0\u09A8\u09C7\u09AE \u09AC\u09BE \u09AA\u09BE\u09B8\u0993\u09DF\u09BE\u09B0\u09CD\u09A1 \u09B8\u09A0\u09BF\u0995 \u09A8\u09DF\u0964" });
      return;
    }
    if (!found.active) {
      res.status(403).json({
        ok: false,
        error: "\u0986\u09AA\u09A8\u09BE\u09B0 \u0985\u09CD\u09AF\u09BE\u0995\u09BE\u0989\u09A8\u09CD\u099F\u099F\u09BF \u0985\u09CD\u09AF\u09BE\u09A1\u09AE\u09BF\u09A8 \u09A6\u09CD\u09AC\u09BE\u09B0\u09BE \u09A8\u09BF\u09B7\u09CD\u0995\u09CD\u09B0\u09BF\u09DF \u0995\u09B0\u09BE \u09B9\u09DF\u09C7\u099B\u09C7\u0964"
      });
      return;
    }
    const token = signSessionToken(found.id, found.username);
    res.json({ ok: true, token, user: sanitizeUser(found) });
  });
  app.get("/api/auth/me", requireAuth, (req, res) => {
    res.json({ ok: true, user: req.authUser });
  });
  app.patch("/api/auth/profile", requireAuth, (req, res) => {
    const body = req.body;
    const cleanName = clampStr(body.name, 100);
    if (!cleanName) {
      res.status(400).json({ ok: false, error: "\u09B8\u09A0\u09BF\u0995 \u09A8\u09BE\u09AE \u09B2\u09BF\u0996\u09C1\u09A8\u0964" });
      return;
    }
    const u = req.authUser;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    if (u.id === "env-admin") {
      store.shopSettings.adminDisplayName = cleanName;
      store.shopSettings.updatedBy = u.id;
      store.shopSettings.updatedAt = now;
      appendAudit("staff_update", `Updated admin display name to "${cleanName}"`, u);
      saveStore(store);
      broadcastSync("users");
      res.json({
        ok: true,
        user: { ...u, name: cleanName, updatedAt: now }
      });
      return;
    }
    const target = store.users.find((x) => x.id === u.id);
    if (!target) {
      res.status(404).json({ ok: false, error: "\u0987\u0989\u099C\u09BE\u09B0 \u09AA\u09BE\u0993\u09DF\u09BE \u09AF\u09BE\u09DF\u09A8\u09BF\u0964" });
      return;
    }
    if (typeof body.username === "string" && body.username.trim()) {
      const nextUsername = clampStr(body.username, 40).toLowerCase();
      if (!/^[a-zA-Z0-9_.-]{3,40}$/.test(nextUsername)) {
        res.status(400).json({ ok: false, error: "\u0987\u0989\u099C\u09BE\u09B0\u09A8\u09C7\u09AE \u09E9-\u09EA\u09E6 \u0985\u0995\u09CD\u09B7\u09B0\u09C7\u09B0 \u09B9\u09A4\u09C7 \u09B9\u09AC\u09C7 (\u09B8\u09CD\u09AA\u09C7\u09B8 \u099B\u09BE\u09DC\u09BE)\u0964" });
        return;
      }
      const { username: envAdminUser } = getEnvAdminConfig();
      const duplicate = store.users.some((x) => x.id !== target.id && x.username === nextUsername) || process.env.ADMIN_PASSWORD && nextUsername === envAdminUser;
      if (duplicate) {
        res.status(409).json({ ok: false, error: "\u098F\u0987 \u0987\u0989\u099C\u09BE\u09B0\u09A8\u09C7\u09AE\u099F\u09BF \u0986\u0997\u09C7 \u09A5\u09C7\u0995\u09C7\u0987 \u0986\u099B\u09C7\u0964" });
        return;
      }
      target.username = nextUsername;
    }
    target.name = cleanName;
    target.updatedAt = now;
    appendAudit("staff_update", `Updated profile ${target.username} (name="${cleanName}")`, u);
    saveStore(store);
    broadcastSync("users");
    res.json({ ok: true, user: sanitizeUser(target) });
  });
  app.get("/api/events", requireAuth, (req, res) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();
    res.write(`data: ${JSON.stringify({ type: "connected", ts: Date.now() })}

`);
    sseClients.add(res);
    const keepAlive = setInterval(() => {
      try {
        res.write(": ping\n\n");
      } catch {
        clearInterval(keepAlive);
      }
    }, 25e3);
    req.on("close", () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });
  app.get("/api/pos/state", requireAuth, (req, res) => {
    const u = req.authUser;
    const canSeeProducts = u.role === "admin" || u.permissions.includes("pos") || u.permissions.includes("stock") || u.permissions.includes("sales") || u.permissions.includes("challan");
    const canSeeCustomers = u.role === "admin" || u.permissions.includes("pos") || u.permissions.includes("customers") || u.permissions.includes("sales");
    const canSeeSales = u.role === "admin" || u.permissions.includes("sales") || u.permissions.includes("customers") || u.permissions.includes("challan");
    const canSeeChallans = u.role === "admin" || u.permissions.includes("challan") || u.permissions.includes("sales") || u.permissions.includes("pos");
    const isAdmin = u.role === "admin" || u.permissions.includes("admin");
    res.json({
      ok: true,
      user: u,
      products: canSeeProducts ? store.products : [],
      customers: canSeeCustomers ? store.customers : [],
      sales: canSeeSales ? store.sales : [],
      challans: canSeeChallans ? store.challans : [],
      shopSettings: store.shopSettings,
      smsEnabled: Boolean(store.smsSettings?.enabled),
      autoSendOnSale: Boolean(store.smsSettings?.autoSendOnSale),
      smsSettings: isAdmin ? store.smsSettings : null,
      smsLogs: isAdmin ? store.smsLogs : [],
      auditLogs: isAdmin ? store.auditLogs : [],
      users: isAdmin ? store.users.map(sanitizeUser) : []
    });
  });
  app.post("/api/users", requireAuth, requirePermission("admin"), (req, res) => {
    const body = req.body;
    const username = clampStr(body.username, 40).toLowerCase();
    const name = clampStr(body.name, 100);
    const password = typeof body.password === "string" ? body.password : "";
    const role = body.role === "admin" ? "admin" : "staff";
    if (!/^[a-zA-Z0-9_.-]{3,40}$/.test(username)) {
      res.status(400).json({ ok: false, error: "\u0987\u0989\u099C\u09BE\u09B0\u09A8\u09C7\u09AE \u09E9-\u09EA\u09E6 \u0985\u0995\u09CD\u09B7\u09B0\u09C7\u09B0 \u09B9\u09A4\u09C7 \u09B9\u09AC\u09C7 (\u09B8\u09CD\u09AA\u09C7\u09B8 \u099B\u09BE\u09DC\u09BE)\u0964" });
      return;
    }
    if (!name) {
      res.status(400).json({ ok: false, error: "\u0987\u0989\u099C\u09BE\u09B0\u09C7\u09B0 \u09A8\u09BE\u09AE \u09B2\u09BF\u0996\u09C1\u09A8\u0964" });
      return;
    }
    if (password.length < 4 || password.length > 128) {
      res.status(400).json({ ok: false, error: "\u09AA\u09BE\u09B8\u0993\u09DF\u09BE\u09B0\u09CD\u09A1 \u0995\u09AE\u09AA\u0995\u09CD\u09B7\u09C7 \u09EA \u0985\u0995\u09CD\u09B7\u09B0\u09C7\u09B0 \u09B9\u09A4\u09C7 \u09B9\u09AC\u09C7\u0964" });
      return;
    }
    const { username: envAdminUser } = getEnvAdminConfig();
    if (store.users.some((u) => u.username === username) || process.env.ADMIN_PASSWORD && username === envAdminUser) {
      res.status(409).json({ ok: false, error: "\u098F\u0987 \u0987\u0989\u099C\u09BE\u09B0\u09A8\u09C7\u09AE\u099F\u09BF \u0986\u0997\u09C7 \u09A5\u09C7\u0995\u09C7\u0987 \u0986\u099B\u09C7\u0964" });
      return;
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const newUser = {
      id: import_node_crypto.default.randomUUID(),
      username,
      name,
      role,
      permissions: filterPermissions(body.permissions, role),
      active: true,
      passwordHash: hashPassword(password),
      createdAt: now,
      updatedAt: now
    };
    store.users.push(newUser);
    appendAudit(
      "staff_update",
      `Created user ${username} (${role}) [${newUser.permissions.join(",")}]`,
      req.authUser
    );
    saveStore(store);
    broadcastSync("users");
    res.json({ ok: true, user: sanitizeUser(newUser) });
  });
  app.patch("/api/users/:id", requireAuth, requirePermission("admin"), (req, res) => {
    const target = store.users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ ok: false, error: "\u0987\u0989\u099C\u09BE\u09B0 \u09AA\u09BE\u0993\u09DF\u09BE \u09AF\u09BE\u09DF\u09A8\u09BF\u0964" });
      return;
    }
    const body = req.body;
    if (typeof body.name === "string") {
      const cleanName = clampStr(body.name, 100);
      if (!cleanName) {
        res.status(400).json({ ok: false, error: "\u09A8\u09BE\u09AE \u0996\u09BE\u09B2\u09BF \u09B0\u09BE\u0996\u09BE \u09AF\u09BE\u09AC\u09C7 \u09A8\u09BE\u0964" });
        return;
      }
      target.name = cleanName;
    }
    if (typeof body.username === "string" && body.username.trim()) {
      const nextUsername = clampStr(body.username, 40).toLowerCase();
      if (!/^[a-zA-Z0-9_.-]{3,40}$/.test(nextUsername)) {
        res.status(400).json({ ok: false, error: "\u0987\u0989\u099C\u09BE\u09B0\u09A8\u09C7\u09AE \u09E9-\u09EA\u09E6 \u0985\u0995\u09CD\u09B7\u09B0\u09C7\u09B0 \u09B9\u09A4\u09C7 \u09B9\u09AC\u09C7 (\u09B8\u09CD\u09AA\u09C7\u09B8 \u099B\u09BE\u09DC\u09BE)\u0964" });
        return;
      }
      const { username: envAdminUser } = getEnvAdminConfig();
      const duplicate = store.users.some((x) => x.id !== target.id && x.username === nextUsername) || process.env.ADMIN_PASSWORD && nextUsername === envAdminUser;
      if (duplicate) {
        res.status(409).json({ ok: false, error: "\u098F\u0987 \u0987\u0989\u099C\u09BE\u09B0\u09A8\u09C7\u09AE\u099F\u09BF \u0986\u0997\u09C7 \u09A5\u09C7\u0995\u09C7\u0987 \u0986\u099B\u09C7\u0964" });
        return;
      }
      target.username = nextUsername;
    }
    if (body.role === "admin" || body.role === "staff") {
      if (target.id === req.authUser.id && body.role !== "admin") {
        res.status(400).json({ ok: false, error: "\u09A8\u09BF\u099C\u09C7\u09B0 Admin \u09B0\u09CB\u09B2 \u09AA\u09B0\u09BF\u09AC\u09B0\u09CD\u09A4\u09A8 \u0995\u09B0\u09BE \u09AF\u09BE\u09AC\u09C7 \u09A8\u09BE\u0964" });
        return;
      }
      target.role = body.role;
    }
    if (body.permissions !== void 0) {
      target.permissions = filterPermissions(body.permissions, target.role);
    }
    if (typeof body.active === "boolean") {
      if (target.id === req.authUser.id && !body.active) {
        res.status(400).json({ ok: false, error: "\u09A8\u09BF\u099C\u09C7\u09B0 \u0985\u09CD\u09AF\u09BE\u0995\u09BE\u0989\u09A8\u09CD\u099F \u09A8\u09BF\u09B7\u09CD\u0995\u09CD\u09B0\u09BF\u09DF \u0995\u09B0\u09BE \u09AF\u09BE\u09AC\u09C7 \u09A8\u09BE\u0964" });
        return;
      }
      target.active = body.active;
    }
    if (typeof body.password === "string" && body.password.length > 0) {
      if (body.password.length < 4 || body.password.length > 128) {
        res.status(400).json({ ok: false, error: "\u09AA\u09BE\u09B8\u0993\u09DF\u09BE\u09B0\u09CD\u09A1 \u0995\u09AE\u09AA\u0995\u09CD\u09B7\u09C7 \u09EA \u0985\u0995\u09CD\u09B7\u09B0\u09C7\u09B0 \u09B9\u09A4\u09C7 \u09B9\u09AC\u09C7\u0964" });
        return;
      }
      target.passwordHash = hashPassword(body.password);
    }
    target.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    appendAudit(
      "staff_update",
      `Updated user ${target.username} (active=${target.active}, perms=${target.permissions.join(",")})`,
      req.authUser
    );
    saveStore(store);
    broadcastSync("users");
    res.json({ ok: true, user: sanitizeUser(target) });
  });
  app.delete("/api/users/:id", requireAuth, requirePermission("admin"), (req, res) => {
    const idx = store.users.findIndex((u) => u.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ ok: false, error: "\u0987\u0989\u099C\u09BE\u09B0 \u09AA\u09BE\u0993\u09DF\u09BE \u09AF\u09BE\u09DF\u09A8\u09BF\u0964" });
      return;
    }
    if (store.users[idx].id === req.authUser.id) {
      res.status(400).json({ ok: false, error: "\u09A8\u09BF\u099C\u09C7\u09B0 \u0985\u09CD\u09AF\u09BE\u0995\u09BE\u0989\u09A8\u09CD\u099F \u09A1\u09BF\u09B2\u09BF\u099F \u0995\u09B0\u09BE \u09AF\u09BE\u09AC\u09C7 \u09A8\u09BE\u0964" });
      return;
    }
    const removed = store.users.splice(idx, 1)[0];
    appendAudit("staff_update", `Deleted user ${removed.username}`, req.authUser);
    saveStore(store);
    broadcastSync("users");
    res.json({ ok: true });
  });
  app.post("/api/pos/products", requireAuth, requirePermission("stock"), (req, res) => {
    const b = req.body;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const product = {
      id: import_node_crypto.default.randomUUID(),
      shopId: SHOP_ID,
      name: clampStr(b.name, 140) || "Battery",
      brand: clampStr(b.brand, 60) || "Generic",
      category: ["automotive", "ips", "motorcycle", "solar", "ups"].includes(String(b.category)) ? b.category : "automotive",
      sku: clampStr(b.sku, 60) || `SKU-${Date.now().toString().slice(-6)}`,
      voltage: clampStr(b.voltage, 20) || "12V",
      capacityAh: clampNum(b.capacityAh, 0, 5e3),
      purchasePrice: clampNum(b.purchasePrice, 0, 1e7),
      sellingPrice: clampNum(b.sellingPrice, 0, 1e7),
      stock: Math.floor(clampNum(b.stock, 0, 1e5)),
      minStockAlert: Math.floor(clampNum(b.minStockAlert, 0, 1e4)),
      warrantyMonths: Math.floor(clampNum(b.warrantyMonths, 0, 240)),
      imageKey: ["car", "ips", "bike", "solar"].includes(String(b.imageKey)) ? b.imageKey : "car",
      imageUrl: sanitizeImageUrl(b.imageUrl) || "",
      createdBy: req.authUser.id,
      createdAt: now,
      updatedAt: now
    };
    store.products.unshift(product);
    saveStore(store);
    broadcastSync("products");
    res.json({ ok: true, product });
  });
  app.patch("/api/pos/products/:id", requireAuth, requirePermission("stock"), (req, res) => {
    const product = store.products.find((p) => p.id === req.params.id);
    if (!product) {
      res.status(404).json({ ok: false, error: "\u09AA\u09A3\u09CD\u09AF\u099F\u09BF \u09AA\u09BE\u0993\u09DF\u09BE \u09AF\u09BE\u09DF\u09A8\u09BF\u0964" });
      return;
    }
    const b = req.body;
    if (typeof b.name === "string") product.name = clampStr(b.name, 140) || product.name;
    if (typeof b.brand === "string") product.brand = clampStr(b.brand, 60) || product.brand;
    if (["automotive", "ips", "motorcycle", "solar", "ups"].includes(String(b.category))) {
      product.category = b.category;
    }
    if (typeof b.sku === "string") product.sku = clampStr(b.sku, 60) || product.sku;
    if (typeof b.voltage === "string") product.voltage = clampStr(b.voltage, 20) || product.voltage;
    if (b.capacityAh !== void 0) product.capacityAh = clampNum(b.capacityAh, 0, 5e3);
    if (b.purchasePrice !== void 0) product.purchasePrice = clampNum(b.purchasePrice, 0, 1e7);
    if (b.sellingPrice !== void 0) product.sellingPrice = clampNum(b.sellingPrice, 0, 1e7);
    if (b.stock !== void 0) product.stock = Math.floor(clampNum(b.stock, 0, 1e5));
    if (b.minStockAlert !== void 0) product.minStockAlert = Math.floor(clampNum(b.minStockAlert, 0, 1e4));
    if (b.warrantyMonths !== void 0) product.warrantyMonths = Math.floor(clampNum(b.warrantyMonths, 0, 240));
    if (["car", "ips", "bike", "solar"].includes(String(b.imageKey))) {
      product.imageKey = b.imageKey;
    }
    if (b.imageUrl !== void 0) {
      const cleanImg = sanitizeImageUrl(b.imageUrl);
      if (cleanImg !== void 0) product.imageUrl = cleanImg;
    }
    product.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    saveStore(store);
    broadcastSync("products");
    res.json({ ok: true, product });
  });
  app.delete("/api/pos/products/:id", requireAuth, requirePermission("stock"), (req, res) => {
    const idx = store.products.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ ok: false, error: "\u09AA\u09A3\u09CD\u09AF\u099F\u09BF \u09AA\u09BE\u0993\u09DF\u09BE \u09AF\u09BE\u09DF\u09A8\u09BF\u0964" });
      return;
    }
    store.products.splice(idx, 1);
    saveStore(store);
    broadcastSync("products");
    res.json({ ok: true });
  });
  app.post("/api/pos/customers", requireAuth, (req, res) => {
    const u = req.authUser;
    if (u.role !== "admin" && !u.permissions.includes("customers") && !u.permissions.includes("pos")) {
      res.status(403).json({ ok: false, error: "\u0995\u09BE\u09B8\u09CD\u099F\u09AE\u09BE\u09B0 \u09AF\u09CB\u0997 \u0995\u09B0\u09BE\u09B0 \u0985\u09A8\u09C1\u09AE\u09A4\u09BF \u09A8\u09C7\u0987\u0964" });
      return;
    }
    const b = req.body;
    const name = clampStr(b.name, 120);
    const phone = clampStr(b.phone, 24);
    if (!name || !/^[0-9+\- ]{6,24}$/.test(phone)) {
      res.status(400).json({ ok: false, error: "\u09B8\u09A0\u09BF\u0995 \u09A8\u09BE\u09AE \u098F\u09AC\u0982 \u09AE\u09CB\u09AC\u09BE\u0987\u09B2 \u09A8\u09AE\u09CD\u09AC\u09B0 \u09A6\u09BF\u09A8\u0964" });
      return;
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const customer = {
      id: import_node_crypto.default.randomUUID(),
      shopId: SHOP_ID,
      name,
      phone,
      address: clampStr(b.address, 250),
      vehicleOrUse: clampStr(b.vehicleOrUse, 100),
      totalPurchases: 0,
      totalSpent: 0,
      dueBalance: 0,
      notes: clampStr(b.notes, 300),
      createdBy: u.id,
      createdAt: now,
      updatedAt: now
    };
    store.customers.unshift(customer);
    saveStore(store);
    broadcastSync("customers");
    res.json({ ok: true, customer });
  });
  app.patch("/api/pos/customers/:id", requireAuth, requirePermission("customers"), (req, res) => {
    const customer = store.customers.find((c) => c.id === req.params.id);
    if (!customer) {
      res.status(404).json({ ok: false, error: "\u0995\u09BE\u09B8\u09CD\u099F\u09AE\u09BE\u09B0 \u09AA\u09BE\u0993\u09DF\u09BE \u09AF\u09BE\u09DF\u09A8\u09BF\u0964" });
      return;
    }
    const b = req.body;
    if (typeof b.name === "string" && b.name.trim()) customer.name = clampStr(b.name, 120);
    if (typeof b.phone === "string" && /^[0-9+\- ]{6,24}$/.test(b.phone.trim())) {
      customer.phone = clampStr(b.phone, 24);
    }
    if (typeof b.address === "string") customer.address = clampStr(b.address, 250);
    if (typeof b.vehicleOrUse === "string") customer.vehicleOrUse = clampStr(b.vehicleOrUse, 100);
    if (typeof b.notes === "string") customer.notes = clampStr(b.notes, 300);
    customer.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    saveStore(store);
    broadcastSync("customers");
    res.json({ ok: true, customer });
  });
  app.delete("/api/pos/customers/:id", requireAuth, requirePermission("customers"), (req, res) => {
    const idx = store.customers.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ ok: false, error: "\u0995\u09BE\u09B8\u09CD\u099F\u09AE\u09BE\u09B0 \u09AA\u09BE\u0993\u09DF\u09BE \u09AF\u09BE\u09DF\u09A8\u09BF\u0964" });
      return;
    }
    store.customers.splice(idx, 1);
    saveStore(store);
    broadcastSync("customers");
    res.json({ ok: true });
  });
  app.post("/api/pos/checkout", requireAuth, requirePermission("pos"), async (req, res) => {
    const b = req.body;
    const rawItems = Array.isArray(b.items) ? b.items : [];
    if (rawItems.length === 0 || rawItems.length > 30) {
      res.status(400).json({ ok: false, error: "\u0995\u09BE\u09B0\u09CD\u099F\u09C7 \u09E7 \u09A5\u09C7\u0995\u09C7 \u09E9\u09E6\u099F\u09BF \u0986\u0987\u099F\u09C7\u09AE \u09A5\u09BE\u0995\u09A4\u09C7 \u09B9\u09AC\u09C7\u0964" });
      return;
    }
    const resolvedItems = [];
    for (const rawItem of rawItems) {
      const product = store.products.find((p) => p.id === rawItem.productId);
      if (!product) {
        res.status(400).json({ ok: false, error: "\u09A8\u09BF\u09B0\u09CD\u09AC\u09BE\u099A\u09BF\u09A4 \u09AA\u09A3\u09CD\u09AF\u099F\u09BF \u09B8\u09CD\u099F\u0995\u09C7 \u09AA\u09BE\u0993\u09DF\u09BE \u09AF\u09BE\u09DF\u09A8\u09BF\u0964" });
        return;
      }
      const qty = Math.floor(clampNum(rawItem.qty, 1, 1e4));
      if (product.stock < qty) {
        res.status(400).json({
          ok: false,
          error: `${product.name}-\u098F\u09B0 \u09AA\u09B0\u09CD\u09AF\u09BE\u09AA\u09CD\u09A4 \u09B8\u09CD\u099F\u0995 \u09A8\u09C7\u0987 (\u09AC\u09B0\u09CD\u09A4\u09AE\u09BE\u09A8 \u09B8\u09CD\u099F\u0995: ${product.stock})\u0964`
        });
        return;
      }
      resolvedItems.push({
        productId: product.id,
        name: product.name,
        sku: product.sku,
        qty,
        deliveredQty: 0,
        unitPrice: product.sellingPrice,
        purchasePrice: product.purchasePrice,
        serialNo: clampStr(rawItem.serialNo, 80),
        warrantyMonths: product.warrantyMonths,
        lineTotal: product.sellingPrice * qty
      });
    }
    const subtotal = resolvedItems.reduce((s, it) => s + it.lineTotal, 0);
    const totalCost = resolvedItems.reduce((s, it) => s + it.purchasePrice * it.qty, 0);
    const tradeInDiscount = clampNum(b.tradeInDiscount, 0, subtotal);
    const discount = clampNum(b.discount, 0, Math.max(0, subtotal - tradeInDiscount));
    const total = Math.max(0, subtotal - tradeInDiscount - discount);
    const paymentMethod = [
      "cash",
      "bkash",
      "nagad",
      "bank",
      "due"
    ].includes(String(b.paymentMethod)) ? b.paymentMethod : "cash";
    const paidAmount = paymentMethod === "due" ? 0 : clampNum(b.paidAmount ?? total, 0, total);
    const dueAmount = Math.max(0, total - paidAmount);
    const status = dueAmount === 0 ? "paid" : paidAmount > 0 ? "partial" : "due";
    const customer = typeof b.customerId === "string" && b.customerId ? store.customers.find((c) => c.id === b.customerId) || null : null;
    if (dueAmount > 0 && !customer) {
      res.status(400).json({
        ok: false,
        error: "\u09AC\u09BE\u0995\u09BF\u09A4\u09C7 \u09AC\u09BF\u0995\u09CD\u09B0\u09BF\u09B0 \u099C\u09A8\u09CD\u09AF \u0995\u09BE\u09B8\u09CD\u099F\u09AE\u09BE\u09B0 \u09A8\u09BF\u09B0\u09CD\u09AC\u09BE\u099A\u09A8 \u0995\u09B0\u09C1\u09A8\u0964"
      });
      return;
    }
    const now = /* @__PURE__ */ new Date();
    const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(
      now.getDate()
    ).padStart(2, "0")}`;
    const invoiceNo = `INV-${ymd}-${Math.floor(1e3 + Math.random() * 9e3)}`;
    const saleDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
      2,
      "0"
    )}-${String(now.getDate()).padStart(2, "0")} ${String(now.getHours()).padStart(
      2,
      "0"
    )}:${String(now.getMinutes()).padStart(2, "0")}`;
    for (const it of resolvedItems) {
      const prod = store.products.find((p) => p.id === it.productId);
      prod.stock -= it.qty;
      prod.updatedAt = now.toISOString();
    }
    if (customer) {
      customer.totalPurchases += 1;
      customer.totalSpent += total;
      customer.dueBalance += dueAmount;
      customer.updatedAt = now.toISOString();
    }
    const customerName = customer ? customer.name : clampStr(b.customerName, 120) || "\u09B8\u09BE\u09A7\u09BE\u09B0\u09A3 \u0995\u09CD\u09B0\u09C7\u09A4\u09BE";
    const customerPhone = customer ? customer.phone : clampStr(b.customerPhone, 24);
    const sale = {
      id: import_node_crypto.default.randomUUID(),
      shopId: SHOP_ID,
      invoiceNo,
      saleDate,
      customerId: customer ? customer.id : "",
      customerName,
      customerPhone,
      items: resolvedItems,
      subtotal,
      tradeInDiscount,
      discount,
      total,
      paidAmount,
      dueAmount,
      profit: total - totalCost,
      paymentMethod,
      status,
      challanStatus: "pending",
      sendLocked: false,
      notes: clampStr(b.notes, 300),
      soldByUid: req.authUser.id,
      soldByName: req.authUser.name,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString()
    };
    store.sales.unshift(sale);
    saveStore(store);
    broadcastSync("sale");
    if (b.sendSms !== false && store.smsSettings?.enabled && store.smsSettings.autoSendOnSale && /^[0-9+\- ]{6,24}$/.test(customerPhone)) {
      const msg = renderTemplate(store.smsSettings.saleTemplate, {
        customer: customerName,
        invoice: invoiceNo,
        total,
        paid: paidAmount,
        due: dueAmount,
        shop: store.shopSettings.shopName
      });
      void sendSmsInternal(customerPhone, customerName, msg, req.authUser.id);
    }
    res.json({ ok: true, sale });
  });
  app.post("/api/pos/sales/:id/collect-due", requireAuth, requirePermission("sales"), (req, res) => {
    const sale = store.sales.find((s) => s.id === req.params.id);
    if (!sale) {
      res.status(404).json({ ok: false, error: "\u0987\u09A8\u09AD\u09DF\u09C7\u09B8 \u09AA\u09BE\u0993\u09DF\u09BE \u09AF\u09BE\u09DF\u09A8\u09BF\u0964" });
      return;
    }
    if (sale.dueAmount <= 0 || sale.status === "paid") {
      res.status(400).json({ ok: false, error: "\u098F\u0987 \u0987\u09A8\u09AD\u09DF\u09C7\u09B8\u09C7 \u0995\u09CB\u09A8\u09CB \u09AC\u09BE\u0995\u09BF \u09A8\u09C7\u0987\u0964" });
      return;
    }
    const pay = clampNum(req.body.amount, 1, sale.dueAmount);
    const applied = Math.min(pay, sale.dueAmount);
    sale.paidAmount += applied;
    sale.dueAmount = Math.max(0, sale.dueAmount - applied);
    sale.status = sale.dueAmount === 0 ? "paid" : "partial";
    sale.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    if (sale.customerId) {
      const cust = store.customers.find((c) => c.id === sale.customerId);
      if (cust) {
        cust.dueBalance = Math.max(0, cust.dueBalance - applied);
        cust.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      }
    }
    saveStore(store);
    broadcastSync("sale");
    res.json({ ok: true, sale });
  });
  app.post("/api/pos/sales/:id/deliver", requireAuth, (req, res) => {
    const u = req.authUser;
    if (u.role !== "admin" && !u.permissions.includes("challan") && !u.permissions.includes("pos")) {
      res.status(403).json({ ok: false, error: "\u099A\u09BE\u09B2\u09BE\u09A8 \u09A1\u09C7\u09B2\u09BF\u09AD\u09BE\u09B0\u09BF \u0995\u09B0\u09BE\u09B0 \u0985\u09A8\u09C1\u09AE\u09A4\u09BF \u09A8\u09C7\u0987\u0964" });
      return;
    }
    const sale = store.sales.find((s) => s.id === req.params.id);
    if (!sale) {
      res.status(404).json({ ok: false, error: "\u0987\u09A8\u09AD\u09DF\u09C7\u09B8 \u09AA\u09BE\u0993\u09DF\u09BE \u09AF\u09BE\u09DF\u09A8\u09BF\u0964" });
      return;
    }
    if (sale.sendLocked) {
      res.status(409).json({
        ok: false,
        error: "\u098F\u0987 \u0987\u09A8\u09AD\u09DF\u09C7\u09B8\u09C7\u09B0 \u099A\u09BE\u09B2\u09BE\u09A8 \u09B8\u09C7\u09A8\u09CD\u09A1 \u09AC\u09BE\u099F\u09A8 \u09B2\u0995 \u0995\u09B0\u09BE \u0986\u099B\u09C7\u0964 \u09AA\u09B0\u09BF\u09AC\u09B0\u09CD\u09A4\u09A8 \u0995\u09B0\u09A4\u09C7 \u0987\u09A8\u09AD\u09DF\u09C7\u09B8 \u09A8\u09A4\u09C1\u09A8 \u0995\u09B0\u09C7 \u098F\u09A1\u09BF\u099F \u0995\u09B0\u09C1\u09A8\u0964"
      });
      return;
    }
    const body = req.body;
    const mode = body.mode === "partial" ? "partial" : "full";
    const note = clampStr(body.note, 240);
    const deliveredItems = [];
    let isReconfirm = false;
    if (mode === "full") {
      for (const item of sale.items) {
        const already = Math.max(0, Number(item.deliveredQty) || 0);
        const rem = Math.max(0, item.qty - already);
        if (rem > 0) {
          item.deliveredQty = item.qty;
          deliveredItems.push({
            productId: item.productId,
            name: item.name,
            sku: item.sku,
            qty: rem,
            serialNo: item.serialNo
          });
        }
      }
      if (deliveredItems.length === 0) {
        isReconfirm = true;
        for (const item of sale.items) {
          item.deliveredQty = item.qty;
          deliveredItems.push({
            productId: item.productId,
            name: item.name,
            sku: item.sku,
            qty: item.qty,
            serialNo: item.serialNo
          });
        }
      }
    } else {
      const requested = Array.isArray(body.items) ? body.items : [];
      for (const item of sale.items) {
        const already = Math.max(0, Number(item.deliveredQty) || 0);
        const rem = Math.max(0, item.qty - already);
        const reqEntry = requested.find((r) => r.productId === item.productId);
        const want = Math.floor(clampNum(reqEntry?.deliverQty, 0, rem));
        if (want > 0) {
          item.deliveredQty = already + want;
          deliveredItems.push({
            productId: item.productId,
            name: item.name,
            sku: item.sku,
            qty: want,
            serialNo: item.serialNo
          });
        }
      }
      if (deliveredItems.length === 0) {
        res.status(400).json({ ok: false, error: "\u0995\u09AE\u09AA\u0995\u09CD\u09B7\u09C7 \u09E7\u099F\u09BF \u09AA\u09A3\u09CD\u09AF\u09C7\u09B0 \u09A1\u09C7\u09B2\u09BF\u09AD\u09BE\u09B0\u09BF \u09AA\u09B0\u09BF\u09AE\u09BE\u09A3 \u09A6\u09BF\u09A8\u0964" });
        return;
      }
    }
    const allDelivered = sale.items.every(
      (it) => Math.max(0, Number(it.deliveredQty) || 0) >= it.qty
    );
    const anyDelivered = sale.items.some(
      (it) => Math.max(0, Number(it.deliveredQty) || 0) > 0
    );
    sale.challanStatus = allDelivered ? "delivered" : anyDelivered ? "partial" : "pending";
    sale.sendLocked = allDelivered;
    const now = /* @__PURE__ */ new Date();
    sale.updatedAt = now.toISOString();
    const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(
      now.getDate()
    ).padStart(2, "0")}`;
    const challanNo = `CHLN-${ymd}-${Math.floor(1e3 + Math.random() * 9e3)}`;
    const deliveredAt = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
      2,
      "0"
    )}-${String(now.getDate()).padStart(2, "0")} ${String(now.getHours()).padStart(
      2,
      "0"
    )}:${String(now.getMinutes()).padStart(2, "0")}`;
    const challan = {
      id: import_node_crypto.default.randomUUID(),
      shopId: SHOP_ID,
      challanNo,
      saleId: sale.id,
      invoiceNo: sale.invoiceNo,
      customerId: sale.customerId,
      customerName: sale.customerName,
      customerPhone: sale.customerPhone,
      deliveryType: isReconfirm ? "reconfirm" : allDelivered && mode === "full" ? "full" : "partial",
      items: deliveredItems,
      note,
      deliveredByUid: u.id,
      deliveredByName: u.name,
      deliveredAt
    };
    store.challans.unshift(challan);
    saveStore(store);
    broadcastSync("challan");
    res.json({ ok: true, sale, challan });
  });
  app.patch("/api/pos/sales/:id", requireAuth, (req, res) => {
    const u = req.authUser;
    if (u.role !== "admin" && !u.permissions.includes("sales") && !u.permissions.includes("challan") && !u.permissions.includes("pos")) {
      res.status(403).json({ ok: false, error: "\u0987\u09A8\u09AD\u09DF\u09C7\u09B8 \u098F\u09A1\u09BF\u099F \u0995\u09B0\u09BE\u09B0 \u0985\u09A8\u09C1\u09AE\u09A4\u09BF \u09A8\u09C7\u0987\u0964" });
      return;
    }
    const sale = store.sales.find((s) => s.id === req.params.id);
    if (!sale) {
      res.status(404).json({ ok: false, error: "\u0987\u09A8\u09AD\u09DF\u09C7\u09B8 \u09AA\u09BE\u0993\u09DF\u09BE \u09AF\u09BE\u09DF\u09A8\u09BF\u0964" });
      return;
    }
    const b = req.body;
    const rawItems = Array.isArray(b.items) ? b.items : [];
    if (rawItems.length === 0 || rawItems.length > 30) {
      res.status(400).json({ ok: false, error: "\u0987\u09A8\u09AD\u09DF\u09C7\u09B8\u09C7 \u09E7 \u09A5\u09C7\u0995\u09C7 \u09E9\u09E6\u099F\u09BF \u0986\u0987\u099F\u09C7\u09AE \u09A5\u09BE\u0995\u09A4\u09C7 \u09B9\u09AC\u09C7\u0964" });
      return;
    }
    const oldQtyByProd = /* @__PURE__ */ new Map();
    const oldDeliveredByProd = /* @__PURE__ */ new Map();
    for (const oldIt of sale.items) {
      oldQtyByProd.set(oldIt.productId, (oldQtyByProd.get(oldIt.productId) || 0) + oldIt.qty);
      oldDeliveredByProd.set(
        oldIt.productId,
        Math.max(0, Number(oldIt.deliveredQty) || 0)
      );
    }
    const newItems = [];
    const newQtyByProd = /* @__PURE__ */ new Map();
    for (const rawIt of rawItems) {
      const prodId = typeof rawIt.productId === "string" ? rawIt.productId : "";
      const qty = Math.floor(clampNum(rawIt.qty, 1, 1e4));
      const existingLine = sale.items.find((x) => x.productId === prodId);
      const product = store.products.find((p) => p.id === prodId);
      if (!product && !existingLine) {
        res.status(400).json({ ok: false, error: "\u09A8\u09BF\u09B0\u09CD\u09AC\u09BE\u099A\u09BF\u09A4 \u09AA\u09A3\u09CD\u09AF\u099F\u09BF \u09B8\u09CD\u099F\u0995\u09C7 \u09AA\u09BE\u0993\u09DF\u09BE \u09AF\u09BE\u09DF\u09A8\u09BF\u0964" });
        return;
      }
      const unitPrice = existingLine ? existingLine.unitPrice : product.sellingPrice;
      const purchasePrice = existingLine ? existingLine.purchasePrice : product.purchasePrice;
      const name = product ? product.name : existingLine.name;
      const sku = product ? product.sku : existingLine.sku;
      const warrantyMonths = product ? product.warrantyMonths : existingLine.warrantyMonths;
      const availableAfterRestore = (product ? product.stock : 0) + (oldQtyByProd.get(prodId) || 0);
      const alreadyPlanned = newQtyByProd.get(prodId) || 0;
      if (product && alreadyPlanned + qty > availableAfterRestore) {
        res.status(400).json({
          ok: false,
          error: `${name}-\u098F\u09B0 \u09AA\u09B0\u09CD\u09AF\u09BE\u09AA\u09CD\u09A4 \u09B8\u09CD\u099F\u0995 \u09A8\u09C7\u0987 (\u09B8\u09B0\u09CD\u09AC\u09CB\u099A\u09CD\u099A: ${availableAfterRestore})\u0964`
        });
        return;
      }
      newQtyByProd.set(prodId, alreadyPlanned + qty);
      const prevDelivered = oldDeliveredByProd.get(prodId) || 0;
      newItems.push({
        productId: prodId,
        name,
        sku,
        qty,
        deliveredQty: Math.min(prevDelivered, qty),
        unitPrice,
        purchasePrice,
        serialNo: clampStr(rawIt.serialNo, 80),
        warrantyMonths,
        lineTotal: unitPrice * qty
      });
    }
    const subtotal = newItems.reduce((s, it) => s + it.lineTotal, 0);
    const totalCost = newItems.reduce((s, it) => s + it.purchasePrice * it.qty, 0);
    const tradeInDiscount = clampNum(b.tradeInDiscount ?? sale.tradeInDiscount, 0, subtotal);
    const discount = clampNum(
      b.discount ?? sale.discount,
      0,
      Math.max(0, subtotal - tradeInDiscount)
    );
    const total = Math.max(0, subtotal - tradeInDiscount - discount);
    const paymentMethod = [
      "cash",
      "bkash",
      "nagad",
      "bank",
      "due"
    ].includes(String(b.paymentMethod)) ? b.paymentMethod : sale.paymentMethod;
    const paidAmount = paymentMethod === "due" ? 0 : clampNum(b.paidAmount ?? sale.paidAmount, 0, total);
    const dueAmount = Math.max(0, total - paidAmount);
    const status = dueAmount === 0 ? "paid" : paidAmount > 0 ? "partial" : "due";
    const customer = sale.customerId ? store.customers.find((c) => c.id === sale.customerId) || null : null;
    if (dueAmount > 0 && !customer) {
      res.status(400).json({
        ok: false,
        error: "\u09AC\u09BE\u0995\u09BF\u09A4\u09C7 \u0987\u09A8\u09AD\u09DF\u09C7\u09B8 \u09B0\u09BE\u0996\u09A4\u09C7 \u09B9\u09B2\u09C7 \u09A8\u09BF\u09AC\u09A8\u09CD\u09A7\u09BF\u09A4 \u0995\u09BE\u09B8\u09CD\u099F\u09AE\u09BE\u09B0 \u09A5\u09BE\u0995\u09A4\u09C7 \u09B9\u09AC\u09C7\u0964"
      });
      return;
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    for (const [prodId, oldQty] of oldQtyByProd.entries()) {
      const prod = store.products.find((p) => p.id === prodId);
      if (prod) {
        prod.stock += oldQty;
        prod.updatedAt = nowIso;
      }
    }
    for (const [prodId, newQty] of newQtyByProd.entries()) {
      const prod = store.products.find((p) => p.id === prodId);
      if (prod) {
        prod.stock = Math.max(0, prod.stock - newQty);
        prod.updatedAt = nowIso;
      }
    }
    if (customer) {
      const totalDelta = total - sale.total;
      const dueDelta = dueAmount - sale.dueAmount;
      customer.totalSpent = Math.max(0, customer.totalSpent + totalDelta);
      customer.dueBalance = Math.max(0, customer.dueBalance + dueDelta);
      customer.updatedAt = nowIso;
    }
    sale.items = newItems;
    sale.subtotal = subtotal;
    sale.tradeInDiscount = tradeInDiscount;
    sale.discount = discount;
    sale.total = total;
    sale.paidAmount = paidAmount;
    sale.dueAmount = dueAmount;
    sale.profit = total - totalCost;
    sale.paymentMethod = paymentMethod;
    sale.status = status;
    if (typeof b.notes === "string") {
      sale.notes = clampStr(b.notes, 300);
    }
    const allDelivered = newItems.every(
      (it) => Math.max(0, Number(it.deliveredQty) || 0) >= it.qty
    );
    const anyDelivered = newItems.some(
      (it) => Math.max(0, Number(it.deliveredQty) || 0) > 0
    );
    sale.challanStatus = allDelivered ? "delivered" : anyDelivered ? "partial" : "pending";
    sale.sendLocked = false;
    sale.lastEditedAt = nowIso;
    sale.updatedAt = nowIso;
    appendAudit("staff_update", `Edited invoice ${sale.invoiceNo} (challan unlocked)`, u);
    saveStore(store);
    broadcastSync("sale");
    res.json({ ok: true, sale });
  });
  app.post("/api/pos/seed-sample", requireAuth, (req, res) => {
    const u = req.authUser;
    if (u.role !== "admin" && !u.permissions.includes("stock") && !u.permissions.includes("admin")) {
      res.status(403).json({ ok: false, error: "\u09A8\u09AE\u09C1\u09A8\u09BE \u09A1\u09BE\u099F\u09BE \u09B2\u09CB\u09A1 \u0995\u09B0\u09BE\u09B0 \u0985\u09A8\u09C1\u09AE\u09A4\u09BF \u09A8\u09C7\u0987\u0964" });
      return;
    }
    const body = req.body;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    let count = 0;
    if (Array.isArray(body.batteries)) {
      for (const item of body.batteries.slice(0, 10)) {
        store.products.unshift({
          id: import_node_crypto.default.randomUUID(),
          shopId: SHOP_ID,
          name: clampStr(item.name, 140) || "Battery",
          brand: clampStr(item.brand, 60) || "Generic",
          category: ["automotive", "ips", "motorcycle", "solar", "ups"].includes(String(item.category)) ? item.category : "automotive",
          sku: clampStr(item.sku, 60) || `SKU-${count}`,
          voltage: clampStr(item.voltage, 20) || "12V",
          capacityAh: clampNum(item.capacityAh, 0, 5e3),
          purchasePrice: clampNum(item.purchasePrice, 0, 1e7),
          sellingPrice: clampNum(item.sellingPrice, 0, 1e7),
          stock: Math.floor(clampNum(item.stock, 0, 1e5)),
          minStockAlert: Math.floor(clampNum(item.minStockAlert, 0, 1e4)),
          warrantyMonths: Math.floor(clampNum(item.warrantyMonths, 0, 240)),
          imageKey: ["car", "ips", "bike", "solar"].includes(String(item.imageKey)) ? item.imageKey : "car",
          imageUrl: sanitizeImageUrl(item.imageUrl) || "",
          createdBy: u.id,
          createdAt: now,
          updatedAt: now
        });
        count++;
      }
    }
    if (Array.isArray(body.customers)) {
      for (const c of body.customers.slice(0, 10)) {
        store.customers.unshift({
          id: import_node_crypto.default.randomUUID(),
          shopId: SHOP_ID,
          name: clampStr(c.name, 120) || "Customer",
          phone: clampStr(c.phone, 24) || "01700000000",
          address: clampStr(c.address, 250),
          vehicleOrUse: clampStr(c.vehicleOrUse, 100),
          totalPurchases: 0,
          totalSpent: 0,
          dueBalance: 0,
          notes: clampStr(c.notes, 300),
          createdBy: u.id,
          createdAt: now,
          updatedAt: now
        });
        count++;
      }
    }
    appendAudit("sample_seed", `Seeded ${count} sample records`, u);
    saveStore(store);
    broadcastSync("seed");
    res.json({ ok: true, count });
  });
  app.put("/api/pos/shop-settings", requireAuth, requirePermission("admin"), (req, res) => {
    const b = req.body;
    store.shopSettings = {
      ...store.shopSettings,
      shopName: clampStr(b.shopName, 120) || store.shopSettings.shopName,
      phone: clampStr(b.phone, 30),
      address: clampStr(b.address, 250),
      receiptFooter: clampStr(b.receiptFooter, 250),
      currencySymbol: clampStr(b.currencySymbol, 10) || "\u09F3",
      updatedBy: req.authUser.id,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    saveStore(store);
    broadcastSync("settings");
    res.json({ ok: true, shopSettings: store.shopSettings });
  });
  app.put("/api/sms/config", requireAuth, requirePermission("admin"), (req, res) => {
    const b = req.body;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    store.smsSettings = {
      id: "default",
      shopId: SHOP_ID,
      enabled: Boolean(b.enabled),
      autoSendOnSale: Boolean(b.autoSendOnSale),
      providerPreset: ["bulksmsbd", "greenweb", "mimsms", "custom"].includes(String(b.providerPreset)) ? b.providerPreset : "custom",
      apiUrl: clampStr(b.apiUrl, 300),
      httpMethod: b.httpMethod === "GET" ? "GET" : "POST",
      apiKey: clampStr(b.apiKey, 200),
      senderId: clampStr(b.senderId, 40),
      phoneParam: clampStr(b.phoneParam, 40) || "number",
      messageParam: clampStr(b.messageParam, 40) || "message",
      apiKeyParam: clampStr(b.apiKeyParam, 40) || "api_key",
      senderParam: clampStr(b.senderParam, 40) || "senderid",
      saleTemplate: clampStr(b.saleTemplate, 400),
      dueTemplate: clampStr(b.dueTemplate, 400),
      updatedBy: req.authUser.id,
      createdAt: store.smsSettings?.createdAt || now,
      updatedAt: now
    };
    appendAudit(
      "sms_config_update",
      `Updated SMS API (${store.smsSettings.providerPreset}, enabled=${store.smsSettings.enabled})`,
      req.authUser
    );
    saveStore(store);
    broadcastSync("sms");
    res.json({ ok: true, smsSettings: store.smsSettings });
  });
  app.get("/api/sms/env-status", requireAuth, requirePermission("admin"), (_req, res) => {
    res.json({
      ok: true,
      hasServerSmsKey: Boolean(process.env.SMS_API_KEY && process.env.SMS_API_KEY.trim().length > 0)
    });
  });
  app.post("/api/sms/send", requireAuth, async (req, res) => {
    const u = req.authUser;
    if (u.role !== "admin" && !u.permissions.includes("customers") && !u.permissions.includes("pos")) {
      res.status(403).json({ ok: false, error: "SMS \u09AA\u09BE\u09A0\u09BE\u09A8\u09CB\u09B0 \u0985\u09A8\u09C1\u09AE\u09A4\u09BF \u09A8\u09C7\u0987\u0964" });
      return;
    }
    const body = req.body;
    const recipientPhone = clampStr(body.recipientPhone, 24);
    const message = clampStr(body.message, 500);
    if (!/^[0-9+\- ]{6,24}$/.test(recipientPhone) || !message) {
      res.status(400).json({ ok: false, error: "\u09B8\u09A0\u09BF\u0995 \u09AE\u09CB\u09AC\u09BE\u0987\u09B2 \u09A8\u09AE\u09CD\u09AC\u09B0 \u0993 \u09AC\u09BE\u09B0\u09CD\u09A4\u09BE \u09A6\u09BF\u09A8\u0964" });
      return;
    }
    const override = u.role === "admin" && body.config ? body.config : void 0;
    const result = await sendSmsInternal(
      recipientPhone,
      clampStr(body.customerName, 120),
      message,
      u.id,
      override
    );
    res.json(result);
  });
  app.post("/api/sms/send-bulk", requireAuth, async (req, res) => {
    const u = req.authUser;
    if (u.role !== "admin" && !u.permissions.includes("customers")) {
      res.status(403).json({ ok: false, error: "\u098F\u0995\u09B8\u09BE\u09A5\u09C7 SMS \u09AA\u09BE\u09A0\u09BE\u09A8\u09CB\u09B0 \u0985\u09A8\u09C1\u09AE\u09A4\u09BF \u09A8\u09C7\u0987\u0964" });
      return;
    }
    const body = req.body;
    const requestedIds = Array.isArray(body.customerIds) ? body.customerIds.filter((id) => typeof id === "string") : [];
    const targets = store.customers.filter((c) => c.dueBalance > 0 && /^[0-9+\- ]{6,24}$/.test(c.phone)).filter((c) => requestedIds.length === 0 || requestedIds.includes(c.id)).slice(0, 100);
    if (targets.length === 0) {
      res.status(400).json({ ok: false, error: "\u09AC\u0995\u09C7\u09DF\u09BE \u0995\u09CB\u09A8\u09CB \u0995\u09BE\u09B8\u09CD\u099F\u09AE\u09BE\u09B0 \u09AC\u09BE \u09B8\u09A0\u09BF\u0995 \u09AE\u09CB\u09AC\u09BE\u0987\u09B2 \u09A8\u09AE\u09CD\u09AC\u09B0 \u09AA\u09BE\u0993\u09DF\u09BE \u09AF\u09BE\u09DF\u09A8\u09BF\u0964" });
      return;
    }
    const rawTemplate = clampStr(body.template, 400) || store.smsSettings?.dueTemplate || "\u09B8\u09AE\u09CD\u09AE\u09BE\u09A8\u09BF\u09A4 {customer}, {shop}-\u098F \u0986\u09AA\u09A8\u09BE\u09B0 \u09AC\u09B0\u09CD\u09A4\u09AE\u09BE\u09A8 \u09AC\u0995\u09C7\u09DF\u09BE {due}\u09F3\u0964 \u0985\u09A8\u09C1\u0997\u09CD\u09B0\u09B9 \u0995\u09B0\u09C7 \u09AA\u09B0\u09BF\u09B6\u09CB\u09A7 \u0995\u09B0\u09C1\u09A8\u0964";
    let sentCount = 0;
    let failedCount = 0;
    const results = [];
    for (const c of targets) {
      const msg = renderTemplate(rawTemplate, {
        customer: c.name,
        due: c.dueBalance,
        shop: store.shopSettings.shopName,
        total: c.totalSpent
      });
      const r = await sendSmsInternal(c.phone, c.name, msg, u.id);
      if (r.ok) sentCount++;
      else failedCount++;
      results.push({
        customerId: c.id,
        name: c.name,
        ok: r.ok,
        gatewayResponse: r.gatewayResponse
      });
    }
    res.json({
      ok: sentCount > 0,
      total: targets.length,
      sentCount,
      failedCount,
      results
    });
  });
  app.get("/api/pos/backup", requireAuth, requirePermission("admin"), (req, res) => {
    appendAudit(
      "backup_export",
      `Exported ${store.products.length} products, ${store.customers.length} customers, ${store.sales.length} sales, ${store.challans.length} challans`,
      req.authUser
    );
    saveStore(store);
    res.json({
      ok: true,
      backup: {
        exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
        shopSettings: store.shopSettings,
        products: store.products,
        customers: store.customers,
        sales: store.sales,
        challans: store.challans
      }
    });
  });
  app.post("/api/pos/restore", requireAuth, requirePermission("admin"), (req, res) => {
    const body = req.body;
    let count = 0;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    if (Array.isArray(body.products)) {
      store.products = body.products.slice(0, 1e3).map((raw) => {
        count++;
        return {
          id: typeof raw.id === "string" && raw.id ? raw.id : import_node_crypto.default.randomUUID(),
          shopId: SHOP_ID,
          name: clampStr(raw.name, 140) || "Battery",
          brand: clampStr(raw.brand, 60) || "Generic",
          category: ["automotive", "ips", "motorcycle", "solar", "ups"].includes(String(raw.category)) ? raw.category : "automotive",
          sku: clampStr(raw.sku, 60) || `SKU-${count}`,
          voltage: clampStr(raw.voltage, 20) || "12V",
          capacityAh: clampNum(raw.capacityAh, 0, 5e3),
          purchasePrice: clampNum(raw.purchasePrice, 0, 1e7),
          sellingPrice: clampNum(raw.sellingPrice, 0, 1e7),
          stock: Math.floor(clampNum(raw.stock, 0, 1e5)),
          minStockAlert: Math.floor(clampNum(raw.minStockAlert, 0, 1e4)),
          warrantyMonths: Math.floor(clampNum(raw.warrantyMonths, 0, 240)),
          imageKey: ["car", "ips", "bike", "solar"].includes(String(raw.imageKey)) ? raw.imageKey : "car",
          imageUrl: sanitizeImageUrl(raw.imageUrl) || "",
          createdBy: req.authUser.id,
          createdAt: typeof raw.createdAt === "string" ? raw.createdAt : now,
          updatedAt: now
        };
      });
    }
    if (Array.isArray(body.customers)) {
      store.customers = body.customers.slice(0, 1e3).map((raw) => {
        count++;
        return {
          id: typeof raw.id === "string" && raw.id ? raw.id : import_node_crypto.default.randomUUID(),
          shopId: SHOP_ID,
          name: clampStr(raw.name, 120) || "Customer",
          phone: clampStr(raw.phone, 24) || "01700000000",
          address: clampStr(raw.address, 250),
          vehicleOrUse: clampStr(raw.vehicleOrUse, 100),
          totalPurchases: clampNum(raw.totalPurchases, 0, 1e5),
          totalSpent: clampNum(raw.totalSpent, 0, 1e8),
          dueBalance: clampNum(raw.dueBalance, 0, 1e8),
          notes: clampStr(raw.notes, 300),
          createdBy: req.authUser.id,
          createdAt: typeof raw.createdAt === "string" ? raw.createdAt : now,
          updatedAt: now
        };
      });
    }
    if (Array.isArray(body.sales)) {
      store.sales = body.sales.slice(0, 2e3).map((raw) => {
        count++;
        return {
          id: typeof raw.id === "string" && raw.id ? raw.id : import_node_crypto.default.randomUUID(),
          shopId: SHOP_ID,
          invoiceNo: clampStr(raw.invoiceNo, 40) || `INV-${count}`,
          saleDate: clampStr(raw.saleDate, 40) || now.slice(0, 16),
          customerId: clampStr(raw.customerId, 128),
          customerName: clampStr(raw.customerName, 120) || "Walk-in",
          customerPhone: clampStr(raw.customerPhone, 24),
          items: Array.isArray(raw.items) ? raw.items.slice(0, 30) : [],
          subtotal: clampNum(raw.subtotal, 0, 1e8),
          tradeInDiscount: clampNum(raw.tradeInDiscount, 0, 1e8),
          discount: clampNum(raw.discount, 0, 1e8),
          total: clampNum(raw.total, 0, 1e8),
          paidAmount: clampNum(raw.paidAmount, 0, 1e8),
          dueAmount: clampNum(raw.dueAmount, 0, 1e8),
          profit: Number(raw.profit) || 0,
          paymentMethod: ["cash", "bkash", "nagad", "bank", "due"].includes(String(raw.paymentMethod)) ? raw.paymentMethod : "cash",
          status: ["paid", "partial", "due"].includes(String(raw.status)) ? raw.status : "paid",
          notes: clampStr(raw.notes, 300),
          soldByUid: req.authUser.id,
          soldByName: clampStr(raw.soldByName, 100) || req.authUser.name,
          createdAt: typeof raw.createdAt === "string" ? raw.createdAt : now,
          updatedAt: now
        };
      });
    }
    if (Array.isArray(body.challans)) {
      store.challans = body.challans.slice(0, 3e3).map((raw) => {
        count++;
        return {
          id: typeof raw.id === "string" && raw.id ? raw.id : import_node_crypto.default.randomUUID(),
          shopId: SHOP_ID,
          challanNo: clampStr(raw.challanNo, 40) || `CHLN-${count}`,
          saleId: clampStr(raw.saleId, 128),
          invoiceNo: clampStr(raw.invoiceNo, 40),
          customerId: clampStr(raw.customerId, 128),
          customerName: clampStr(raw.customerName, 120) || "Walk-in",
          customerPhone: clampStr(raw.customerPhone, 24),
          deliveryType: ["full", "partial", "reconfirm"].includes(String(raw.deliveryType)) ? raw.deliveryType : "full",
          items: Array.isArray(raw.items) ? raw.items.slice(0, 30) : [],
          note: clampStr(raw.note, 240),
          deliveredByUid: req.authUser.id,
          deliveredByName: clampStr(raw.deliveredByName, 100) || req.authUser.name,
          deliveredAt: clampStr(raw.deliveredAt, 40) || now.slice(0, 16)
        };
      });
    }
    appendAudit("backup_restore", `Restored ${count} records from JSON backup`, req.authUser);
    saveStore(store);
    broadcastSync("restore");
    res.json({ ok: true, count });
  });
  app.post("/api/pos/reset", requireAuth, requirePermission("admin"), (req, res) => {
    const mode = req.body.mode;
    let deleted = 0;
    if (mode === "reset_sales" || mode === "factory_reset") {
      deleted += store.sales.length + store.challans.length;
      store.sales = [];
      store.challans = [];
    }
    if (mode === "reset_customers" || mode === "factory_reset") {
      deleted += store.customers.length;
      store.customers = [];
    }
    if (mode === "reset_products" || mode === "factory_reset") {
      deleted += store.products.length;
      store.products = [];
    }
    if (mode === "factory_reset") {
      deleted += store.smsLogs.length;
      store.smsLogs = [];
    }
    if (mode === "reset_sales" || mode === "reset_customers" || mode === "reset_products" || mode === "factory_reset") {
      appendAudit(mode, `Reset ${deleted} records`, req.authUser);
      saveStore(store);
      broadcastSync("reset");
      res.json({ ok: true, deleted });
      return;
    }
    res.status(400).json({ ok: false, error: "Invalid reset mode." });
  });
  const distPath = import_node_path.default.resolve(ROOT_DIR, "dist");
  const hasDistBuild = import_node_fs.default.existsSync(import_node_path.default.join(distPath, "index.html"));
  const useProductionStatic = process.env.NODE_ENV === "production" || isCompiledCjs && hasDistBuild;
  if (useProductionStatic) {
    app.use(import_express.default.static(distPath));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(import_node_path.default.join(distPath, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  }
  const rawPort = process.env.PORT;
  const portOrPipe = rawPort && !Number.isNaN(Number(rawPort)) ? Number(rawPort) : rawPort || 3e3;
  if (typeof portOrPipe === "string") {
    app.listen(portOrPipe, () => {
      console.log(`VoltGrid Battery POS server listening on ${portOrPipe}`);
    });
  } else {
    app.listen(portOrPipe, "0.0.0.0", () => {
      console.log(`VoltGrid Battery POS server listening on http://0.0.0.0:${portOrPipe}`);
    });
  }
}
createServer().catch((err) => {
  console.error("Server failed to start:", err);
  process.exit(1);
});
