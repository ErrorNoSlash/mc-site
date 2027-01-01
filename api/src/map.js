/*the map for players only: checks who you are, then passes the request on to BlueMap*/

import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { pipeline } from "node:stream";
import { config } from "./config.js";
import { mapPage } from "./mapPage.js";
import { readUntrustedFile, sameText, writeAtomic } from "./safe.js";
import * as store from "./store.js";

const cookieName = "__Host-mc_map";
const LOGINS_MAX_BYTES = 1024 * 1024;
const SESSIONS_PER_PLAYER = 5;
// tiles and live updates that may be on their way at once, for everyone together
const MAX_OPEN = 200;
let open = 0;

function hash(text) {
    return crypto.createHash("sha256").update(text).digest("hex");
}

// sessions and used logins are kept in a file, so a restart of the API doesn't log every player out
function stateFile() { return path.join(config.dataDir, "map-sessions.json"); }

let state = null;

function loadState() {
    if (!state) {
        try {
            state = JSON.parse(fs.readFileSync(stateFile(), "utf8"));
        } catch {
            state = {};
        }
        state.sessions ||= {};
        state.used ||= {};
    }
    return state;
}

function saveState() {
    const now = Date.now();
    for (const [key, session] of Object.entries(state.sessions)) if (session.expires <= now) delete state.sessions[key];
    for (const [key, expires] of Object.entries(state.used)) if (expires <= now) delete state.used[key];
    writeAtomic(stateFile(), JSON.stringify(state));
}

// still on the whitelist and not on the blacklist. Java by uuid, Bedrock by name, like the proxy
function isPlayer(uuid, name) {
    const bedrock = uuid.startsWith("00000000-0000-0000");
    const edition = bedrock ? "bedrock" : "java";
    if (store.findBlocked(edition, name, bedrock ? null : uuid)) return false;
    const plain = function (value) { return String(value || "").replace(/-/g, "").toLowerCase(); };
    return store.getWhitelist().players.some(function (player) {
        if (player.edition !== edition) return false;
        return bedrock ? player.name.toLowerCase() === name.toLowerCase() : plain(player.uuid) === plain(uuid);
    });
}

// the login the link or code belongs to, if it is still good. it only works once
function redeem(column, secret) {
    const lines = (readUntrustedFile(config.mapLoginsFile, LOGINS_MAX_BYTES) || "").split("\n");
    const wanted = hash(secret);
    const { used } = loadState();
    for (const line of lines) {
        const [link, code, uuid, name, expires] = line.split("\t");
        if (!/^[0-9a-f-]{36}$/i.test(uuid || "") || !/^[.\w ]{1,32}$/.test(name || "")) continue;
        if (!sameText([link, code][column], wanted) || !(Number(expires) > Date.now()) || Object.hasOwn(used, link)) continue;
        if (!isPlayer(uuid, name)) return null;
        used[link] = Number(expires);
        return { uuid, name };
    }
    return null;
}

function startSession(res, player) {
    const id = crypto.randomBytes(32).toString("base64url");
    const lifetime = config.mapDays * 86400;
    const { sessions } = loadState();
    const own = Object.keys(sessions).filter(function (key) { return sessions[key].uuid === player.uuid; });
    // the oldest login makes room for a new one
    for (const key of own.slice(0, Math.max(0, own.length - SESSIONS_PER_PLAYER + 1))) delete sessions[key];
    sessions[hash(id)] = { ...player, expires: Date.now() + lifetime * 1000 };
    saveState();
    res.writeHead(303, {
        Location: "/map/",
        "Set-Cookie": `${cookieName}=${id}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${lifetime}`,
    });
    res.end();
}

function hasSession(req) {
    const found = String(req.headers.cookie || "").split(";").map(function (part) { return part.trim(); })
        .find(function (part) { return part.startsWith(cookieName + "="); });
    if (!found) return false;
    const session = loadState().sessions[hash(found.slice(cookieName.length + 1))];
    return session?.expires > Date.now() && isPlayer(session.uuid, session.name);
}

function page(res, status, error = "") {
    res.writeHead(status, {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": "default-src 'none'; base-uri 'none'; script-src 'self'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self' data:; form-action 'self'; frame-ancestors 'none'",
    });
    res.end(mapPage(error));
}

async function readForm(req) {
    let text = "";
    for await (const chunk of req) {
        text += chunk;
        if (text.length > 1024) return new URLSearchParams();
    }
    return new URLSearchParams(text);
}

// PASSING THROUGH TO BLUEMAP

const requestHeaders = ["accept", "accept-encoding", "if-none-match", "if-modified-since", "range", "last-event-id"];
const responseHeaders = ["content-type", "content-length", "content-encoding", "content-range", "accept-ranges", "etag", "last-modified"];

function pick(headers, names) {
    return Object.fromEntries(names.filter(function (name) { return headers[name]; }).map(function (name) { return [name, headers[name]]; }));
}

// the map shares its address with the admin, so its scripts may only talk to the map
function mapPolicy(origin) {
    return "default-src * data: blob: 'unsafe-inline' 'unsafe-eval'; "
        + `connect-src ${origin}/map/ data: blob:; frame-src 'none'; object-src 'none'; `
        + "base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
}

function proxy(req, res, target, origin) {
    if (open >= MAX_OPEN) {
        res.writeHead(503, { "Content-Type": "text/plain; charset=utf-8", "Retry-After": "5" });
        return res.end("The map is busy.");
    }
    open++;
    const upstream = new URL(config.mapUpstream);
    const out = http.request({
        host: upstream.hostname, port: upstream.port, method: req.method, path: target,
        headers: pick(req.headers, requestHeaders),
    }, function (answer) {
        const type = String(answer.headers["content-type"] || "");
        const live = /\/live\//.test(target) || type.startsWith("text/event-stream");
        // "private": nothing in between (Nginx, Cloudflare) may keep a copy and hand it to someone not logged in
        const cache = live ? "private, no-store" : type.startsWith("text/html") ? "private, no-cache" : "private, max-age=300";
        res.removeHeader("Content-Security-Policy");
        res.writeHead(answer.statusCode, {
            ...pick(answer.headers, responseHeaders),
            "Content-Security-Policy": mapPolicy(origin),
            "Cache-Control": cache,
            "Vary": "Cookie, Accept-Encoding",
            ...(live ? { "X-Accel-Buffering": "no" } : {}),
        });
        pipeline(answer, res, function () { });
    });
    // a world that hangs doesn't keep the visitor waiting
    out.setTimeout(60_000, function () { out.destroy(new Error("no answer")); });
    out.on("error", function () {
        if (res.headersSent) return res.destroy();
        res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("The map is asleep, like its world. It wakes up when someone plays on survival.");
    });
    res.on("close", function () {
        open--;
        out.destroy();
    });
    out.end();
}

// the code boxes of the admin login and the ground of the site, used here too
const shared = "site/scripts/shared/";
const scripts = {
    "/_first": [shared + "firstPaint.js"],
    "/_ground": ["helpers.js", "pageCover.js", "blockFlip.js", "pageTransition.js"].map(function (name) { return shared + name; }),
    "/_code": ["admin/codeCells.js"],
};

// everything under /map. limit(name, key, tries, seconds) throws when someone guesses too often
export async function handleMap(req, res, url, ip, limit, origin) {
    const rest = url.pathname.slice("/map".length);
    const reading = req.method === "GET" || req.method === "HEAD";
    if (rest === "") {
        res.writeHead(301, { Location: "/map/" });
        return res.end();
    }
    const font = { "/_font": "minecraft-regular.woff2", "/_font-bold": "minecraft-bold.woff2" }[rest];
    if (font && reading) {
        res.writeHead(200, { "Content-Type": "font/woff2", "Cache-Control": "public, max-age=86400" });
        return pipeline(fs.createReadStream(path.join(config.pageDir, "site", "fonts", font)), res, function () { });
    }
    if (scripts[rest] && reading) {
        res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-cache" });
        return res.end(scripts[rest].map(function (file) { return fs.readFileSync(path.join(config.pageDir, file), "utf8"); }).join("\n"));
    }
    if (rest === "/_icon" && reading) {
        res.writeHead(200, { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400" });
        return pipeline(fs.createReadStream(path.join(config.pageDir, "site", "images", "favicon.svg")), res, function () { });
    }
    if (rest === "/login") {
        const link = url.searchParams.get("t");
        if (!link && req.method !== "POST") return page(res, 200);
        const code = link ? "" : String((await readForm(req)).get("code") || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
        try {
            limit("map-login", ip, 10, 10 * 60);
            // 8 letters: even this many guesses don't come near, and strangers can't use it up quickly
            limit("map-login-all", "all", 2000, 10 * 60);
        } catch {
            return page(res, 429, "Too many tries. Wait ten minutes.");
        }
        const player = link ? redeem(0, link) : redeem(1, code);
        if (!player) return page(res, 401, "That link or code is wrong, used or too old. Type /map again.");
        return startSession(res, player);
    }
    if (!reading) return page(res, 405);
    if (!hasSession(req)) return rest === "/" ? page(res, 200) : page(res, 401);
    // no hidden slashes: nothing here needs them, and BlueMap shouldn't have to think about them
    if (/%(2f|5c|00|2e)/i.test(rest) || rest.includes("//")) return page(res, 404);
    proxy(req, res, rest + url.search, origin);
}
