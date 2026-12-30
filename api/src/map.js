// the map for players only: checks who you are, then passes the request on to BlueMap

import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { pipeline } from "node:stream";
import { config } from "./config.js";
import { mapPage } from "./mapPage.js";
import * as store from "./store.js";

const cookieName = "__Host-mc_map";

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
    const now = Date.now();
    for (const [key, session] of Object.entries(state.sessions)) if (session.expires <= now) delete state.sessions[key];
    for (const [key, expires] of Object.entries(state.used)) if (expires <= now) delete state.used[key];
    return state;
}

function saveState() {
    fs.writeFileSync(`${stateFile()}.tmp`, JSON.stringify(state));
    fs.renameSync(`${stateFile()}.tmp`, stateFile());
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
    let lines;
    try {
        lines = fs.readFileSync(config.mapLoginsFile, "utf8").split("\n");
    } catch {
        return null;
    }
    const wanted = hash(secret);
    const { used } = loadState();
    for (const line of lines) {
        const [link, code, uuid, name, expires] = line.split("\t");
        if ([link, code][column] !== wanted || !(Number(expires) > Date.now()) || used[link]) continue;
        if (!isPlayer(uuid, name)) return null;
        used[link] = Number(expires);
        return { uuid, name };
    }
    return null;
}

function startSession(res, player) {
    const id = crypto.randomBytes(32).toString("base64url");
    const lifetime = config.mapDays * 86400;
    loadState().sessions[hash(id)] = { ...player, expires: Date.now() + lifetime * 1000 };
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
    return Boolean(session) && isPlayer(session.uuid, session.name);
}

function page(res, status, error = "") {
    res.writeHead(status, {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'",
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

function proxy(req, res, target) {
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
            "Content-Security-Policy": "frame-ancestors 'none'",
            "Cache-Control": cache,
            "Vary": "Cookie, Accept-Encoding",
            ...(live ? { "X-Accel-Buffering": "no" } : {}),
        });
        pipeline(answer, res, function () { });
    });
    out.on("error", function () {
        if (res.headersSent) return res.destroy();
        res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("The map is offline right now.");
    });
    res.on("close", function () { out.destroy(); });
    out.end();
}

// everything under /map. limit(name, key, tries, seconds) throws when someone guesses too often
export async function handleMap(req, res, url, ip, limit) {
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
    if (rest === "/_icon" && reading) {
        res.writeHead(200, { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400" });
        return pipeline(fs.createReadStream(path.join(config.pageDir, "site", "images", "favicon.svg")), res, function () { });
    }
    if (rest === "/login") {
        const link = url.searchParams.get("t");
        if (!link && req.method !== "POST") return page(res, 200);
        try {
            limit("map-login", ip, 10, 10 * 60);
            limit("map-login-all", "all", 100, 10 * 60);
        } catch {
            return page(res, 429, "Too many tries. Wait ten minutes.");
        }
        const code = link ? "" : String((await readForm(req)).get("code") || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
        const player = link ? redeem(0, link) : redeem(1, code);
        if (!player) return page(res, 401, "That link or code is wrong, used or too old. Type /map again.");
        return startSession(res, player);
    }
    if (!reading) return page(res, 405);
    if (!hasSession(req)) return rest === "/" ? page(res, 200) : page(res, 401);
    proxy(req, res, rest + url.search);
}
