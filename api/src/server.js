/*the whitelist api: status, requests and the admin, without dependencies*/

import dns from "node:dns/promises";
import http from "node:http";
import net from "node:net";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { base32Decode, checkCode, useCode } from "./totp.js";
import { config, checkConfig } from "./config.js";
import { addressGroup, keyFor, oneLine, sameText } from "./safe.js";
import * as store from "./store.js";
import { handleMap } from "./map.js";
import { getSkin, getSkinByName } from "./skins.js";
import { getStatus, onlinePlayer } from "./status.js";
import { lookupJavaProfile } from "./mojang.js";
import { notifyNewRequest, notifyDecision, notifyTest, notifySecurity, notifyTurnedAway, verifyAction, ntfyEnabled } from "./notify.js";

// one line per event, whatever a name or address contains
function log(...parts) {
    console.log(new Date().toISOString(), ...parts.map(function (part) { return oneLine(part?.stack || part, 1000); }));
}

// SMALL HELPERS

class HttpError extends Error {
    constructor(status, message, extra = {}) {
        super(message);
        this.status = status;
        this.extra = extra;
    }
}

// the same answer as last time is sent as an empty 304
function send(res, status, body, headers = {}, req = null) {
    const text = JSON.stringify(body);
    if (req?.method === "GET" && status === 200) {
        const etag = `"${crypto.createHash("sha1").update(text).digest("base64url")}"`;
        res.setHeader("ETag", etag);
        if (req.headers["if-none-match"] === etag) {
            res.writeHead(304, headers);
            return res.end();
        }
    }
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", ...headers });
    res.end(text);
}

function clientIp(req) {
    if (config.clientIpHeader) {
        const value = String(req.headers[config.clientIpHeader] || "").split(",").pop().trim();
        if (value) return net.isIP(value) ? value.replace(/^::ffff:(?=[\d.]+$)/i, "") : "unknown";
    }
    return (req.socket.remoteAddress || "unknown").replace(/^::ffff:/, "");
}

function hashIp(ip) {
    return crypto.createHmac("sha256", keyFor("address", config.adminToken)).update(ip).digest("base64url").slice(0, 16);
}

// always gives back an object, never null, a list or a bare value
async function readJsonBody(req) {
    // the exact type: a form on another site can send "text/plain; application/json" without asking
    if (String(req.headers["content-type"] || "").split(";")[0].trim().toLowerCase() !== "application/json") {
        throw new HttpError(415, "Send JSON.");
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
        size += chunk.length;
        if (size > 8 * 1024) throw new HttpError(413, "Too much data.");
        chunks.push(chunk);
    }
    let body;
    try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
    } catch {
        throw new HttpError(400, "That is not valid JSON.");
    }
    if (body === null || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "Send an object.");
    return body;
}

// a value from a body as text; anything that isn't text counts as empty
function textOf(value) { return typeof value === "string" ? value : ""; }

function decodeKey(text) {
    try {
        return decodeURIComponent(text);
    } catch {
        throw new HttpError(400, "That address is not valid.");
    }
}

// fixed-window rate limits kept in memory
const buckets = new Map();
const maxBuckets = 20_000;

function bucketId(name, key) { return `${name}:${addressGroup(key)}`; }

// room for a new address during a flood: the oldest one goes, but never a login limit
function makeRoom() {
    for (const id of buckets.keys()) {
        if (buckets.size < maxBuckets) return;
        if (!id.startsWith("admin-")) buckets.delete(id);
    }
}

// throws while a limit is used up, without counting this try
function checkLimit(name, key, limit) {
    const bucket = buckets.get(bucketId(name, key));
    if (bucket && bucket.resetAt > Date.now() && bucket.count >= limit) {
        const wait = Math.ceil((bucket.resetAt - Date.now()) / 1000);
        throw new HttpError(429, "Too many wrong tries, wait a while.", { retryAfter: wait });
    }
}

function rateLimit(name, key, limit, windowSeconds) {
    const id = bucketId(name, key);
    const now = Date.now();
    let bucket = buckets.get(id);
    if (!bucket || bucket.resetAt <= now) {
        if (buckets.size >= maxBuckets) makeRoom();
        bucket = { count: 0, resetAt: now + windowSeconds * 1000 };
        buckets.set(id, bucket);
    }
    bucket.count++;
    if (bucket.count > limit) {
        const wait = Math.ceil((bucket.resetAt - now) / 1000);
        throw new HttpError(429, "Slow down a little and try again later.", { retryAfter: wait });
    }
}
setInterval(function () {
    const now = Date.now();
    for (const [id, bucket] of buckets) if (bucket.resetAt <= now) buckets.delete(id);
    for (const [id, session] of sessions) if (session.expires <= now || session.idleUntil <= now) sessions.delete(id);
}, 60_000).unref();

// ADMIN ACCESS

// the networks the admin works from (ADMIN_NETWORKS)
const adminNetworks = new net.BlockList();
for (const network of config.adminNetworks) {
    const [address, prefix] = network.split("/");
    try {
        adminNetworks.addSubnet(address, Number(prefix), net.isIPv6(address) ? "ipv6" : "ipv4");
    } catch {
        // a typo: checkConfig() names it and stops the API at startup
    }
}

function fromAdminNetwork(req) {
    if (config.adminNetworks.length === 0) return true;
    const ip = clientIp(req);
    const type = net.isIPv6(ip) ? "ipv6" : net.isIPv4(ip) ? "ipv4" : null;
    return Boolean(type) && adminNetworks.check(ip, type);
}

// where a login came from, in words, for the alerts and "last login"
const tailscaleNetworks = new net.BlockList();
tailscaleNetworks.addSubnet("100.64.0.0", 10, "ipv4");
tailscaleNetworks.addSubnet("fd7a:115c:a1e0::", 48, "ipv6");

function placeOf(ip) {
    const type = net.isIPv6(ip) ? "ipv6" : "ipv4";
    if (net.isIP(ip) && tailscaleNetworks.check(ip, type)) return "Tailscale";
    if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|f[cd])/i.test(ip)) return "the home network";
    return "outside the home network";
}

// wrong tokens lock the login for 15 minutes: 10 from one address or 30 in total
const lockout = { name: "admin-fail", limit: 10, seconds: 15 * 60 };
const lockoutAll = { name: "admin-fail-all", key: "all", limit: 30, seconds: 15 * 60 };

function checkLockouts(ip) {
    checkLimit(lockoutAll.name, lockoutAll.key, lockoutAll.limit);
    checkLimit(lockout.name, ip, lockout.limit);
}

// counts a wrong token, and sends an alert when an address (or everyone) just got locked out
function wrongToken(ip) {
    for (const [limit, key] of [[lockout, ip], [lockoutAll, lockoutAll.key]]) {
        try {
            rateLimit(limit.name, key, limit.limit, limit.seconds);
        } catch {
            // the limit is reached: the alert below has gone out already
        }
        if (buckets.get(bucketId(limit.name, key))?.count === limit.limit) {
            const who = limit === lockout ? `${ip} (${placeOf(ip)})` : "several addresses";
            notifySecurity("Admin login locked", `${limit.limit} wrong admin tokens from ${who}. Logging in is blocked for 15 minutes${limit === lockout ? " from there" : " for everyone"}.`)
                .catch(function (error) { log("ntfy:", error.message); });
        }
    }
    log("admin: wrong token from", hashIp(ip));
}

function tokenMatches(value) {
    return sameText(value, config.adminToken);
}

// the token is swapped for a random session id in a strict HttpOnly cookie
const sessionCookie = "__Host-mc_admin";
const sessions = new Map();
const maxSessions = 20;

function readSessionId(req) {
    const cookies = String(req.headers.cookie || "").split(";").map(function (part) { return part.trim(); });
    const found = cookies.find(function (part) { return part.startsWith(sessionCookie + "="); });
    return found ? found.slice(sessionCookie.length + 1) : "";
}

// a login ends at its end time, or earlier after a while without using the admin (idle)
function startSession(res, remember) {
    const id = crypto.randomBytes(32).toString("base64url");
    const lifetime = remember ? config.rememberDays * 86400 : config.sessionHours * 3600;
    const idleMs = remember ? config.rememberIdleDays * 86400_000 : config.idleMinutes * 60_000;
    if (sessions.size >= maxSessions) sessions.delete(sessions.keys().next().value);
    sessions.set(id, { expires: Date.now() + lifetime * 1000, idleMs, idleUntil: Date.now() + idleMs });
    // without "remember" the cookie goes when the browser closes
    const maxAge = remember ? `; Max-Age=${lifetime}` : "";
    res.setHeader("Set-Cookie", `${sessionCookie}=${id}; Path=/; Secure; HttpOnly; SameSite=Strict${maxAge}`);
}

function endSession(req, res) {
    sessions.delete(readSessionId(req));
    res.setHeader("Set-Cookie", `${sessionCookie}=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0`);
}

// the refreshes of the page itself (?auto=1) don't keep a login alive
function hasSession(req, isAuto = false) {
    const session = sessions.get(readSessionId(req));
    const now = Date.now();
    if (!session || session.expires <= now || session.idleUntil <= now) return false;
    if (!isAuto) session.idleUntil = now + session.idleMs;
    return true;
}

function activeSessions() {
    const now = Date.now();
    return [...sessions.values()].filter(function (session) { return session.expires > now && session.idleUntil > now; }).length;
}

// calls to the admin only count when they come from the admin page
function adminOrigin(req) {
    return config.adminOrigin || `https://${req.headers.host}`;
}

function fromAdminPage(req) {
    const origin = req.headers.origin;
    const site = req.headers["sec-fetch-site"];
    if (site && site !== "same-origin" && site !== "none") return false;
    return !origin || origin === adminOrigin(req);
}

// a session cookie; the token as "Authorization: Bearer" only while there is no second step to skip
function requireAdmin(req, isAuto = false) {
    const ip = clientIp(req);
    if (hasSession(req, isAuto)) {
        if (!fromAdminPage(req) || (req.method !== "GET" && req.headers.origin !== adminOrigin(req))) {
            throw new HttpError(403, "Changes only work from the admin page.");
        }
        return;
    }
    const bearer = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    if (!bearer || totpSecret) throw new HttpError(401, "Log in first.");
    checkLockouts(ip);
    if (!tokenMatches(bearer)) {
        wrongToken(ip);
        throw new HttpError(401, "Wrong admin token.");
    }
}

function cleanNote(value) {
    return oneLine(textOf(value), 300);
}

// checks a name and returns how it will look in game: { edition, name, enteredName, uuid }
async function resolvePlayer(edition, rawName) {
    if (edition !== "java" && edition !== "bedrock") throw new HttpError(400, "Pick Java or Bedrock.");
    let entered = textOf(rawName).trim();

    if (edition === "java") {
        if (!store.JAVA_NAME.test(entered)) {
            throw new HttpError(422, "Java names are 3 to 16 letters, numbers or underscores.");
        }
        let profile;
        try {
            profile = await lookupJavaProfile(entered);
        } catch (error) {
            log("mojang:", error.message);
            throw new HttpError(503, "Could not check that name with Mojang right now. Try again in a minute.");
        }
        if (!profile) throw new HttpError(422, `There is no Java account called ${entered}.`);
        return { edition, name: profile.name, enteredName: entered, uuid: profile.uuid };
    }

    if (config.floodgatePrefix && entered.startsWith(config.floodgatePrefix)) {
        entered = entered.slice(config.floodgatePrefix.length);
    }
    entered = entered.replace(/\s+/g, " ");
    if (!store.GAMERTAG.test(entered)) {
        throw new HttpError(422, "Gamertags are up to 16 letters, numbers and spaces.");
    }
    return { edition, name: store.floodgateName(entered), enteredName: entered, uuid: null };
}

function publicRequest(request) {
    return { edition: request.edition, name: request.name, status: request.status, createdAt: request.createdAt };
}

async function decide(id, approve, via) {
    const found = store.findRequest(id);
    if (!found) throw new HttpError(404, "No such request.");
    if (via === "ntfy" && found.status !== "pending") {
        return { request: found, alreadyDecided: true };
    }
    if (approve && store.findBlocked(found.edition, found.name, found.uuid)) {
        throw new HttpError(409, `${found.name} is on the blacklist: take them off it first.`);
    }
    const { request } = store.decideRequest(id, approve, via);
    log(`request ${id} ${request.status} via ${via}: ${request.name} (${request.edition})`);
    notifyDecision(request, via).catch(function (error) { log("ntfy:", error.message); });
    return { request };
}

// ROUTES

const routes = [];
function route(method, pattern, handler) { routes.push({ method, pattern, handler }); }

route("GET", /^\/api\/health$/, function () { return { ok: true }; });

route("GET", /^\/api\/status$/, async function (req, res) {
    rateLimit("status", clientIp(req), 120, 60);
    const status = await getStatus();
    const whitelist = store.getWhitelist();
    res.setHeader("Cache-Control", "public, max-age=10");
    return {
        ...status,
        whitelist: { enforced: whitelist.enforced },
        floodgate: { prefix: config.floodgatePrefix, replaceSpaces: config.floodgateReplaceSpaces },
    };
});

// a picture instead of json
function sendSkin(res, skin) {
    if (!skin) throw new HttpError(404, "No skin.");
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    res.writeHead(200, { "Content-Type": "image/png", "Content-Length": skin.length });
    res.end(skin);
}

// only of who is online now, so nobody can use this to look up others
route("GET", /^\/api\/skins\/(\.?\w{1,16})$/, async function (req, res, url, [name]) {
    rateLimit("skins", clientIp(req), 120, 60);
    await getStatus();
    const uuid = config.showPlayerNames ? onlinePlayer(name) : undefined;
    if (uuid === undefined) throw new HttpError(404, "Nobody with that name is online.");
    sendSkin(res, await getSkinByName(name, uuid));
});

route("POST", /^\/api\/requests$/, async function (req, res) {
    const ip = clientIp(req);
    const body = await readJsonBody(req);

    // bots fill in every field, people never see this one
    if (body.website) {
        log("honeypot hit from", hashIp(ip));
        res.statusCode = 201;
        return { status: "pending", name: oneLine(textOf(body.name), 16), edition: body.edition === "bedrock" ? "bedrock" : "java" };
    }

    // typos are fine (20 tries an hour), but at most 3 new requests an hour from one address
    rateLimit("request-try", ip, 20, 60 * 60);
    // who is asking: required, so a request is never just a name
    const note = cleanNote(body.note);
    if (note.length < 5) throw new HttpError(400, "Say who you are: who invited you, or your Discord name.");
    const player = await resolvePlayer(body.edition, body.name);

    // the blacklist isn't shown to anyone: it reads the same as a declined request
    const declined = new HttpError(409, "Your last request was declined. Get in touch if you think that's a mistake.", { status: "denied" });
    if (store.findBlocked(player.edition, player.name, player.uuid)) throw declined;
    if (store.findPlayer(player.edition, player.name, player.uuid)) {
        return { status: "approved", name: player.name, edition: player.edition, message: "You're already whitelisted." };
    }
    const previous = store.latestRequestFor(player.edition, player.name);
    if (previous?.status === "pending") {
        return { status: "pending", name: player.name, edition: player.edition, message: "Your request is already waiting." };
    }
    if (previous?.status === "denied") throw declined;
    if (store.pendingCount() >= config.maxPending) {
        throw new HttpError(503, "Too many requests are waiting right now. Try again later.");
    }
    rateLimit("request-new", ip, 3, 60 * 60);

    const request = store.addRequest({ ...player, note, ipHash: hashIp(ip) });
    log(`new request ${request.id}: ${request.name} (${request.edition})`);
    // a wave of requests still waits on the admin page, but doesn't bury the phone
    try {
        rateLimit("request-alert", "all", 20, 60 * 60);
        notifyNewRequest(request, store.pendingCount()).catch(function (error) { log("ntfy:", error.message); });
    } catch {
        log("not notified: 20 requests this hour already");
    }

    res.statusCode = 201;
    return { status: "pending", name: request.name, edition: request.edition };
});

route("GET", /^\/api\/requests\/lookup$/, async function (req, res, url) {
    rateLimit("lookup", clientIp(req), 30, 60);
    const edition = url.searchParams.get("edition");
    if (edition !== "java" && edition !== "bedrock") throw new HttpError(400, "Pick Java or Bedrock.");
    let name = String(url.searchParams.get("name") || "").trim();
    if (edition === "bedrock") {
        if (config.floodgatePrefix && name.startsWith(config.floodgatePrefix)) name = name.slice(config.floodgatePrefix.length);
        name = store.floodgateName(name);
    }
    if (!name || name.length > 17) throw new HttpError(400, "Give a name.");
    // a blacklisted player just reads "declined": the blacklist itself isn't shown to anyone
    if (store.findBlocked(edition, name)) return { status: "denied", name };
    if (store.isListedByName(edition, name)) return { status: "approved", name };
    const request = store.latestRequestFor(edition, name);
    return request ? publicRequest(request) : { status: "none", name };
});

// the signed buttons in a notification, they work without a login
route("POST", /^\/api\/act\/([\w-]+)\/(approve|deny|block|add|delete)$/, async function (req, res, url, [id, action]) {
    rateLimit("act", clientIp(req), 30, 60);
    if (!verifyAction(id, action, url.searchParams.get("exp"), url.searchParams.get("sig"))) {
        throw new HttpError(403, "This link is invalid or has expired.");
    }
    // each kind has its own three buttons (the signature already holds the action; this keeps them apart)
    const seen = id.startsWith("seen-");
    if (!(seen ? ["add", "block", "delete"] : ["approve", "deny", "block"]).includes(action)) {
        throw new HttpError(404, "No such button.");
    }
    // one press per notification: an old button can't undo what was decided later
    const expires = url.searchParams.get("exp");
    if (store.isLinkUsed(id, expires)) return { ok: true, alreadyDecided: true };
    if (seen) {
        const entry = seenEntry(id.slice("seen-".length));
        if (action === "add") {
            store.addPlayer({ edition: entry.edition, name: entry.name, uuid: entry.uuid.toLowerCase(), source: "seen" });
        } else if (action === "block") {
            store.blockPlayer({ edition: entry.edition, name: entry.name, uuid: entry.uuid.toLowerCase(), reason: "", source: "ntfy" });
        } else {
            store.deleteSeen(entry);
        }
        store.useLink(id, expires);
        log(`${action} ${entry.name} (${entry.edition}) from the seen list via ntfy`);
        return { ok: true, status: action };
    }
    if (action === "block") {
        const request = store.findRequest(id);
        if (!request) throw new HttpError(404, "No such request.");
        store.blockPlayer({ edition: request.edition, name: request.name, uuid: request.uuid, reason: "", source: "ntfy" });
        store.useLink(id, expires);
        log(`blacklisted ${request.name} (${request.edition}) via ntfy`);
        notifyDecision(store.findRequest(id), "ntfy").catch(function (error) { log("ntfy:", error.message); });
        return { ok: true, status: "blocked" };
    }
    const { request, alreadyDecided } = await decide(id, action === "approve", "ntfy");
    store.useLink(id, expires);
    return { ok: true, status: request.status, alreadyDecided: Boolean(alreadyDecided) };
});

// ADMIN

// what the login form asks for: the token, and the authenticator code when 2FA is set up
route("GET", /^\/api\/admin\/login$/, function () { return { code: Boolean(totpSecret) }; });

route("POST", /^\/api\/admin\/login$/, async function (req, res) {
    const ip = clientIp(req);
    if (req.headers.origin !== adminOrigin(req)) throw new HttpError(403, "Log in from the admin page.");
    const body = await readJsonBody(req);
    // after the body, with no waiting in between: many tries at once are still counted one by one
    checkLockouts(ip);
    // both are checked every time and a miss doesn't say which was wrong
    const tokenOk = tokenMatches(textOf(body.token).trim());
    const codeStep = totpSecret ? checkCode(totpSecret, textOf(body.code).trim()) : 0;
    if (!tokenOk || codeStep < 0) {
        wrongToken(ip);
        throw new HttpError(401, totpSecret ? "Wrong token or code." : "Wrong admin token.");
    }
    if (totpSecret) useCode(codeStep);
    const remember = body.remember === true;
    startSession(res, remember);
    store.recordLogin({ ip, from: placeOf(ip), remember, codeStep });
    log("admin: logged in from", hashIp(ip), remember ? "(remembered)" : "");
    // an alert for every login, so one that wasn't you stands out
    notifySecurity("Admin login", `Someone logged in to the admin from ${ip} (${placeOf(ip)})${totpSecret ? " with token and code" : " with the token"}${remember ? ", remembered for 30 days" : ""}. Not you? Open the admin and press "log out everywhere".`)
        .catch(function (error) { log("ntfy:", error.message); });
    return { ok: true };
});

route("POST", /^\/api\/admin\/logout$/, function (req, res) {
    if (!fromAdminPage(req)) throw new HttpError(403, "Log out from the admin page.");
    endSession(req, res);
    return { ok: true };
});

// ends every login on every device, this one too
route("POST", /^\/api\/admin\/logout-everywhere$/, function (req, res) {
    requireAdmin(req);
    const count = activeSessions();
    sessions.clear();
    endSession(req, res);
    log(`admin: logged out everywhere (${count} sessions)`);
    return { ok: true };
});

// the seen list, with who is listed, blacklisted or deleted
function seenWithState() {
    const whitelist = store.getWhitelist();
    const listedUuids = new Set(whitelist.players.map(function (player) { return player.uuid; }).filter(Boolean));
    const listedKeys = new Set(whitelist.players.map(function (player) { return player.key; }));
    return store.readSeen().map(function (entry) {
        return {
            ...entry,
            listed: listedUuids.has(entry.uuid)
                || (entry.edition === "bedrock" && listedKeys.has(store.playerKey("bedrock", entry.name))),
            blocked: Boolean(store.findBlocked(entry.edition, entry.name, entry.uuid)),
            deleted: store.isSeenDeleted(entry),
        };
    });
}

// someone on the seen list, by uuid, for the buttons that act on them
function seenEntry(uuid) {
    const entry = store.readSeen().find(function (item) { return item.uuid.toLowerCase() === uuid.toLowerCase(); });
    if (!entry) throw new HttpError(404, "Not on the seen list.");
    return entry;
}

// tells about new players that were turned away, at most 10 an hour
setInterval(function () {
    const everyone = seenWithState();
    const waiting = everyone.filter(function (entry) { return !entry.listed && !entry.blocked; });
    for (const entry of store.takeUnannounced(waiting, everyone)) {
        try {
            rateLimit("turned-away-alert", "all", 10, 60 * 60);
        } catch {
            log(`turned away ${entry.name} (${entry.edition}), not notified: 10 this hour already`);
            continue;
        }
        log(`turned away ${entry.name} (${entry.edition}), notifying`);
        notifyTurnedAway(entry).catch(function (error) { log("ntfy:", error.message); });
    }
}, 15_000).unref();

route("GET", /^\/api\/admin\/skins\/([0-9a-f-]{36})$/, async function (req, res, url, [uuid]) {
    requireAdmin(req, true);
    sendSkin(res, await getSkin(uuid));
});

route("GET", /^\/api\/admin\/overview$/, async function (req, res, url) {
    requireAdmin(req, url.searchParams.get("auto") === "1");
    const whitelist = store.getWhitelist();
    const seen = seenWithState();
    // the same cached pings as the public page
    const status = await getStatus().then(function (live) {
        return JSON.parse(JSON.stringify(live, function (key, value) { return key === "favicon" ? undefined : value; }));
    }, function () { return null; });
    return {
        status,
        requests: [...store.allRequests()].sort(function (a, b) { return b.createdAt.localeCompare(a.createdAt); }).slice(0, 500),
        whitelist: { ...whitelist, defaultMessage: store.DEFAULT_MESSAGE, blockedMessage: store.BLOCKED_MESSAGE },
        // what {site} in the kick message becomes, for the preview
        siteHost: config.siteUrl.replace(/^https?:\/\//, ""),
        seen,
        activity: store.getActivity().slice(-100).reverse(),
        ntfy: ntfyEnabled(),
        // the login before this one, and how many devices are logged in now
        security: {
            previousLogin: store.getLogins().slice(-2, -1)[0] || null,
            sessions: activeSessions(),
            idleMinutes: config.idleMinutes,
            twoFactor: Boolean(totpSecret),
        },
    };
});

route("POST", /^\/api\/admin\/requests\/([\w-]+)\/(approve|deny)$/, async function (req, res, url, [id, action]) {
    requireAdmin(req);
    const { request } = await decide(id, action === "approve", "admin");
    return { request };
});

route("DELETE", /^\/api\/admin\/requests\/([\w-]+)$/, function (req, res, url, [id]) {
    requireAdmin(req);
    if (!store.deleteRequest(id)) throw new HttpError(404, "No such request.");
    return { ok: true };
});

// add a player by hand, or straight from the "seen" list (then uuid and exact name are known)
route("POST", /^\/api\/admin\/players$/, async function (req) {
    requireAdmin(req);
    const body = await readJsonBody(req);
    let player;
    if (body.fromSeen && /^[0-9a-f-]{36}$/i.test(body.uuid || "") && /^[.\w]{1,16}$/.test(body.name || "")) {
        player = { edition: body.edition === "bedrock" ? "bedrock" : "java", name: body.name, uuid: body.uuid.toLowerCase() };
    } else {
        player = await resolvePlayer(body.edition, body.name);
    }
    if (store.findBlocked(player.edition, player.name, player.uuid)) {
        throw new HttpError(409, `${player.name} is on the blacklist: take them off it first.`);
    }
    const added = store.addPlayer({ ...player, source: body.fromSeen ? "seen" : "admin" });
    log(`added ${added.name} (${added.edition}) by hand`);
    return { player: added };
});

route("DELETE", /^\/api\/admin\/players\/(.+)$/, function (req, res, url, [key]) {
    requireAdmin(req);
    const player = decodeKey(key);
    if (!store.removePlayer(player)) throw new HttpError(404, "Not on the whitelist.");
    log(`removed ${player}`);
    return { ok: true };
});

// blacklist someone: from a request, the seen list, the whitelist, or by name
route("POST", /^\/api\/admin\/blocked$/, async function (req) {
    requireAdmin(req);
    const body = await readJsonBody(req);
    let player;
    let source = "admin";
    const request = body.requestId ? store.findRequest(String(body.requestId)) : null;
    const listed = body.key ? store.getWhitelist().players.find(function (item) { return item.key === body.key; }) : null;
    if (request) {
        player = { edition: request.edition, name: request.name, uuid: request.uuid };
        source = "request";
    } else if (listed) {
        player = { edition: listed.edition, name: listed.name, uuid: listed.uuid };
        source = "whitelist";
    } else if (body.fromSeen && /^[0-9a-f-]{36}$/i.test(body.uuid || "") && /^[.\w]{1,16}$/.test(body.name || "")) {
        player = { edition: body.edition === "bedrock" ? "bedrock" : "java", name: body.name, uuid: body.uuid.toLowerCase() };
        source = "seen";
    } else {
        player = await resolvePlayer(body.edition, body.name);
    }
    const blocked = store.blockPlayer({ ...player, reason: cleanNote(body.reason).slice(0, 100), source });
    log(`blacklisted ${blocked.name} (${blocked.edition})`);
    return { player: blocked };
});

route("DELETE", /^\/api\/admin\/blocked\/(.+)$/, function (req, res, url, [key]) {
    requireAdmin(req);
    const player = decodeKey(key);
    if (!store.unblockPlayer(player)) throw new HttpError(404, "Not on the blacklist.");
    log(`took ${player} off the blacklist`);
    return { ok: true };
});

// off the seen list until they join or try again, which then notifies again
route("DELETE", /^\/api\/admin\/seen\/([0-9a-f-]{36})$/i, function (req, res, url, [uuid]) {
    requireAdmin(req);
    const entry = seenEntry(uuid);
    store.deleteSeen(entry);
    log(`took ${entry.name} (${entry.edition}) off the seen list`);
    return { ok: true };
});

route("POST", /^\/api\/admin\/test-notification$/, async function (req) {
    requireAdmin(req);
    rateLimit("ntfy-test", clientIp(req), 5, 60);
    try {
        await notifyTest();
    } catch (error) {
        log("ntfy test:", error.message);
        throw new HttpError(502, `ntfy: ${error.message}`);
    }
    return { ok: true };
});

route("PUT", /^\/api\/admin\/settings$/, async function (req) {
    requireAdmin(req);
    const body = await readJsonBody(req);
    const update = {};
    if (typeof body.enforced === "boolean") update.enforced = body.enforced;
    if (typeof body.message === "string") {
        if (body.message.length > 600) throw new HttpError(422, "Keep the kick message under 600 characters.");
        update.message = body.message.trim();
    }
    const whitelist = store.updateSettings(update);
    log(`settings: enforced=${whitelist.enforced}`);
    return { enforced: whitelist.enforced, message: whitelist.message };
});

// SERVER

// the public site may read the public routes; the admin routes only answer their own page
function applyCors(req, res, pathname) {
    const origin = req.headers.origin;
    // never with cookies, and never the admin or the map
    if (origin && config.allowedOrigins.includes(origin) && pathname.startsWith("/api/") && !pathname.startsWith("/api/admin/")) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Access-Control-Allow-Headers", "Content-Type, If-None-Match");
        res.setHeader("Access-Control-Expose-Headers", "ETag");
        res.setHeader("Access-Control-Allow-Methods", "GET, POST");
        res.setHeader("Access-Control-Max-Age", "600");
    }
    res.setHeader("Vary", "Origin");
}

// THE ADMIN PAGE

const totpSecret = config.adminTotpSecret ? base32Decode(config.adminTotpSecret) : null;

const fileTypes = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg",
    ".ico": "image/x-icon", ".woff2": "font/woff2", ".json": "application/json",
};
// the page only loads its own files and this api
const adminPagePolicy = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
    + "font-src 'self'; img-src 'self' data:; connect-src 'self'; "
    + "object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

function sendPlain(res, status, text) {
    res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(text);
}

// only known file types in these folders, never outside them
function adminFile(relative) {
    if (relative === "" || relative === "index.html") return path.join(config.pageDir, "admin", "index.html");
    // the page's own scripts and styles
    if (/^(admin|codeCells|goo|gooeyDelete)\.(js|css)$/.test(relative)) return path.join(config.pageDir, "admin", relative);
    if (!/^(scripts|styles|fonts|images)(\/[\w.-]+)+$/.test(relative) || relative.includes("..")) return null;
    const root = path.join(config.pageDir, "site");
    const file = path.resolve(root, relative);
    return file.startsWith(root + path.sep) ? file : null;
}

// read and packed once: the files can't change while the container runs
const pageFiles = new Map();

async function readPageFile(file, type) {
    if (!pageFiles.has(file)) {
        const body = await fs.promises.readFile(file);
        const packed = /^(text|image\/svg|application)/.test(type) ? zlib.gzipSync(body) : null;
        const etag = `"${crypto.createHash("sha256").update(body).digest("base64url").slice(0, 27)}"`;
        pageFiles.set(file, { body, packed, etag });
    }
    return pageFiles.get(file);
}

async function serveAdminPage(req, res, relative) {
    const file = adminFile(relative);
    const type = file && fileTypes[path.extname(file)];
    if (!type) return sendPlain(res, 404, "Not found.");
    try {
        const { body, packed, etag } = await readPageFile(file, type);
        res.setHeader("Content-Security-Policy", adminPagePolicy);
        res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
        res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
        res.setHeader("Cache-Control", type.startsWith("text/html") ? "no-store" : "private, no-cache");
        res.setHeader("Vary", "Accept-Encoding");
        res.setHeader("ETag", etag);
        // unchanged since last time: nothing to send
        if (req.headers["if-none-match"] === etag) {
            res.writeHead(304);
            return res.end();
        }
        const canUnpack = packed && /\bgzip\b/.test(req.headers["accept-encoding"] || "");
        res.writeHead(200, { "Content-Type": type, ...(canUnpack ? { "Content-Encoding": "gzip" } : {}) });
        res.end(canUnpack ? packed : body);
    } catch {
        sendPlain(res, 404, "Not found.");
    }
}

async function handle(req, res) {
    // the api only answers with data, nothing may run or frame it
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("Cache-Control", "no-store");
    // only a plain path: "//" and "http://…" would name another server, and some of those can't be read
    if (!req.url.startsWith("/") || !URL.canParse("http://localhost" + req.url)) return sendPlain(res, 400, "Not a valid address.");
    const url = new URL("http://localhost" + req.url);
    applyCors(req, res, url.pathname);

    if (req.method === "OPTIONS") {
        res.writeHead(204);
        return res.end();
    }

    // the map: only for players who logged in with /map (map.js)
    if (url.pathname === "/map" || url.pathname.startsWith("/map/")) {
        return handleMap(req, res, url, clientIp(req), rateLimit, adminOrigin(req)).catch(function (error) {
            log("map:", error.message);
            if (!res.headersSent) sendPlain(res, 500, "Something broke on our side.");
        });
    }

    // the admin page: only on the home network and the VPN; anywhere else it doesn't exist
    if (url.pathname === "/admin" || url.pathname.startsWith("/admin/")) {
        if (req.method !== "GET" || !fromAdminNetwork(req)) return sendPlain(res, 404, "Not found.");
        if (url.pathname === "/admin") {
            res.writeHead(301, { Location: "/admin/" });
            return res.end();
        }
        return serveAdminPage(req, res, url.pathname.slice("/admin/".length));
    }

    try {
        // the admin only answers on the home network and the VPN (ADMIN_NETWORKS)
        if (url.pathname.startsWith("/api/admin/") && !fromAdminNetwork(req)) {
            throw new HttpError(403, "The admin only works from home or over the VPN.", { reason: "network" });
        }
        for (const { method, pattern, handler } of routes) {
            const match = url.pathname.match(pattern);
            if (match && method === req.method) {
                const body = await handler(req, res, url, match.slice(1));
                if (res.headersSent) return;
                return send(res, res.statusCode || 200, body, {}, req);
            }
        }
        throw new HttpError(404, "Not found.");
    } catch (error) {
        if (error instanceof HttpError) {
            const headers = error.extra.retryAfter ? { "Retry-After": String(error.extra.retryAfter) } : {};
            const { retryAfter, ...extra } = error.extra;
            return send(res, error.status, { error: error.message, ...extra }, headers);
        }
        log("error:", error);
        return send(res, 500, { error: "Something broke on our side." });
    }
}

// whatever goes wrong with one request, the others keep working
function safely(req, res) {
    res.on("error", function () { });
    handle(req, res).catch(function (error) {
        log("error:", error);
        if (res.headersSent) return res.destroy();
        sendPlain(res, 500, "Something broke on our side.");
    });
}

// a request has to arrive within these times, so half-sent ones can't pile up
function createServer() {
    const created = http.createServer({
        headersTimeout: 10_000, requestTimeout: 15_000, connectionsCheckingInterval: 2_000, maxHeaderSize: 16 * 1024,
    }, safely);
    created.maxConnections = 1000;
    created.maxRequestsPerSocket = 1000;
    return created;
}

const problems = checkConfig();
if (problems.length) {
    for (const problem of problems) console.error("config:", problem);
    process.exit(1);
}
try {
    store.load();
    // a code that was used before a restart stays used
    useCode(Math.max(-1, ...store.getLogins().map(function (login) { return login.codeStep || -1; })));
} catch (error) {
    console.error("startup:", error.message);
    process.exit(1);
}

// with LISTEN_HOST: only the network with the proxy on it, and the container itself for its health check
async function addresses() {
    if (!config.listenHost) return [undefined];
    for (let tries = 0; tries < 10; tries++) {
        try {
            return [(await dns.lookup(config.listenHost)).address, "127.0.0.1"];
        } catch {
            await new Promise(function (resolve) { setTimeout(resolve, 1000); });
        }
    }
    console.error(`startup: LISTEN_HOST "${config.listenHost}" is not a name of this container (its alias in docker-compose.yml)`);
    process.exit(1);
}

// slow on purpose, so made before the first visitor needs them
keyFor("act", config.adminToken);
keyFor("address", config.adminToken);

const servers = [];
for (const address of new Set(await addresses())) {
    const server = createServer();
    server.on("error", function (error) {
        console.error(`startup: can't listen on ${address || "any address"}:${config.port}: ${error.message}`);
        process.exit(1);
    });
    servers.push(server);
    await new Promise(function (resolve) { server.listen(config.port, address, resolve); });
}

{
    const whitelist = store.getWhitelist();
    log(`whitelist API on ${servers.map(function (server) { return server.address().address; }).join(" and ")} port ${config.port}, ${whitelist.players.length} players, enforced=${whitelist.enforced}, ntfy=${ntfyEnabled() ? config.ntfy.topic : "off"}`);
    log(config.adminNetworks.length ? `admin only from ${config.adminNetworks.join(", ")}` : "admin from anywhere (ADMIN_NETWORKS is empty)");
}

for (const signal of ["SIGTERM", "SIGINT"]) {
    process.on(signal, function () {
        let left = servers.length;
        for (const server of servers) server.close(function () { if (--left === 0) process.exit(0); });
        // live map streams never end by themselves
        setTimeout(function () { process.exit(0); }, 3000).unref();
    });
}
