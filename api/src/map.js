// the server map (BlueMap) for players only, at /map/. BlueMap's own web server is never published: this
// asks who you are, then passes the request through to it.
//
// logging in: /map in game (the proxy plugin) gives a link and a short code, good once, for 10 minutes. the
// plugin writes only their fingerprints to map-logins.tsv, which is read here. every request is checked
// against the whitelist again, so taking someone off it closes the map for them too

import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { pipeline } from "node:stream";
import { config } from "./config.js";
import * as store from "./store.js";

const cookieName = "__Host-mc_map";

function hash(text) {
    return crypto.createHash("sha256").update(text).digest("hex");
}

/* sessions and used logins are kept in a file, so a restart of the API doesn't log every player out */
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

/* still on the whitelist and not on the blacklist. Java by uuid, Bedrock by name, like the proxy */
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

/* the login the link or code belongs to, if it is still good. it only works once */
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

/* ---------- the login page ---------- */

const css = `
/* the site's game font, served from here */
@font-face { font-family: Monocraft; src: url("/map/_font") format("woff2"); font-display: swap; }
/* sizes include padding and borders */
* { box-sizing: border-box; margin: 0; }
/* dark page, the card in the middle */
body { min-height: 100vh; min-height: 100dvh; display: grid; place-items: center; padding: 1rem;
    background: #040507; color: #ececec; font-family: Monocraft, ui-monospace, monospace; line-height: 1.6; }
/* the card */
main { width: min(100%, 24rem); border: 1px solid #8a8a8a; background: #1c1c1c; padding: 1.5rem; text-align: center; }
/* the title */
h1 { font-size: 1.25rem; margin-bottom: 0.75rem; color: #9beaff; }
/* the explanation */
p { font-size: 0.875rem; }
/* the command to type */
code { font: inherit; color: #ffd166; }
/* a wrong or old code */
.error { color: #ff5f57; margin-top: 0.75rem; }
/* code field above its button */
form { display: grid; gap: 0.625rem; margin-top: 1.25rem; }
/* field and button, big enough to tap; 16px stops phones zooming in */
input, button { font: inherit; font-size: 1rem; min-height: 2.75rem; width: 100%; border: 1px solid #8a8a8a; border-radius: 0; }
/* the code is shown large and spaced out */
input { background: #040507; color: inherit; text-align: center; text-transform: uppercase; letter-spacing: 0.2em; }
/* the button, like the game's */
button { background: #3a3a3a; color: inherit; cursor: pointer; }
/* the button under the pointer or focus */
button:hover, button:focus-visible { border-color: #9beaff; color: #9beaff; }
/* the keyboard's position in the field */
input:focus-visible { outline: 2px solid #9beaff; outline-offset: 2px; }
/* the way back */
a { display: inline-block; margin-top: 1rem; font-size: 0.875rem; color: #8a8a8a; }
`;

function page(res, status, error = "") {
    res.writeHead(status, {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; form-action 'self'; frame-ancestors 'none'",
    });
    res.end(`<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">`
        + `<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">`
        + `<title>DS Network · Map</title><style>${css}</style></head><body><main>`
        + `<h1>Players only</h1><p>Join the server and type <code>/map</code>. Click the link it gives you, or enter the code here.</p>`
        + (error ? `<p class="error" role="alert">${error}</p>` : "")
        + `<form method="post" action="/map/login"><input name="code" aria-label="Code" placeholder="CODE" maxlength="9" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" required><button>Open the map</button></form>`
        + (config.siteUrl ? `<a href="${config.siteUrl}">back to the site</a>` : "")
        + `</main></body></html>`);
}

async function readForm(req) {
    let text = "";
    for await (const chunk of req) {
        text += chunk;
        if (text.length > 1024) return new URLSearchParams();
    }
    return new URLSearchParams(text);
}

/* ---------- passing through to BlueMap ---------- */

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

/* everything under /map. limit(name, key, tries, seconds) throws when someone guesses too often */
export async function handleMap(req, res, url, ip, limit) {
    const rest = url.pathname.slice("/map".length);
    const reading = req.method === "GET" || req.method === "HEAD";
    if (rest === "") {
        res.writeHead(301, { Location: "/map/" });
        return res.end();
    }
    if (rest === "/_font" && reading) {
        res.writeHead(200, { "Content-Type": "font/woff2", "Cache-Control": "public, max-age=86400" });
        return pipeline(fs.createReadStream(path.join(config.pageDir, "site", "fonts", "monocraft-regular.woff2")), res, function () { });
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
