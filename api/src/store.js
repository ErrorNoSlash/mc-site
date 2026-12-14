// Requests, the whitelist and the history of changes live in small JSON files in DATA_DIR.
// After every change the whitelist is also written to EXPORT_DIR/whitelist.txt for the Velocity plugin.
// Files other programs write (the plugin's seen.tsv, mc-backup's archived.txt) are only read, and
// treated as untrusted: size-capped, and any line that doesn't look right is skipped.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { config } from "./config.js";

function requestsFile() { return path.join(config.dataDir, "requests.json"); }
function whitelistFile() { return path.join(config.dataDir, "whitelist.json"); }
function activityFile() { return path.join(config.dataDir, "activity.json"); }
function loginsFile() { return path.join(config.dataDir, "logins.json"); }
function seenAlertsFile() { return path.join(config.dataDir, "seen-alerts.json"); }
function exportFile() { return path.join(config.exportDir, "whitelist.txt"); }

export const DEFAULT_MESSAGE =
    "<red>You're not on the whitelist yet.</red><newline><newline>"
    + "<gray>Request access at</gray> <white>{site}</white>";
// what a blacklisted player sees, whitelist on or off
export const BLOCKED_MESSAGE = "<red>You can't join this server.</red>";

// the history keeps the newest changes only, the login list the last few logins
const ACTIVITY_LIMIT = 300;
const LOGINS_LIMIT = 10;
// files from other programs bigger than this are not read at all
const SEEN_MAX_BYTES = 5 * 1024 * 1024;
const ARCHIVED_MAX_BYTES = 64 * 1024;

let requests = [];
let whitelist = { enforced: false, message: "", players: [], blocked: [] };
let activity = [];
let logins = [];
// who on the seen list was already notified about (uuid: the attempt it was about), and who was deleted from
// it (uuid: when): both as times in ms, so a later attempt can be told apart
let seenAlerts = { alerted: {}, deleted: {} };
let lastExportTime = 0;

function readJson(file, fallback) {
    try {
        return JSON.parse(fs.readFileSync(file, "utf8"));
    } catch (error) {
        if (error.code === "ENOENT") return fallback;
        throw new Error(`could not read ${file}: ${error.message}`);
    }
}

function writeAtomic(file, text, mtimeMs) {
    const temporary = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, text);
    if (mtimeMs) fs.utimesSync(temporary, mtimeMs / 1000, mtimeMs / 1000);
    fs.renameSync(temporary, file);
}

export function load() {
    for (const directory of [config.dataDir, config.exportDir]) {
        fs.mkdirSync(directory, { recursive: true });
        try {
            fs.accessSync(directory, fs.constants.W_OK);
        } catch {
            throw new Error(`${directory} is not writable by uid ${process.getuid?.()}; run: sudo chown -R 1000:1000 <the host folder>`);
        }
    }
    requests = readJson(requestsFile(), { requests: [] }).requests || [];
    const stored = readJson(whitelistFile(), {});
    whitelist = {
        enforced: Boolean(stored.enforced),
        message: typeof stored.message === "string" ? stored.message : "",
        players: Array.isArray(stored.players) ? stored.players : [],
        blocked: Array.isArray(stored.blocked) ? stored.blocked : [],
    };
    activity = readJson(activityFile(), null)?.activity || seedActivity();
    logins = readJson(loginsFile(), { logins: [] }).logins || [];
    const alerts = readJson(seenAlertsFile(), null);
    seenAlerts = { alerted: alerts?.alerted || {}, deleted: alerts?.deleted || {} };
    if (!alerts) {
        // the first start with alerts: whoever was already turned away counts as told, so there's no flood
        for (const entry of readSeen()) {
            if (entry.turnedAway) seenAlerts.alerted[entry.uuid] = Date.parse(entry.lastSeen);
        }
        saveSeenAlerts();
    }
    exportWhitelist();
}

function saveSeenAlerts() {
    writeAtomic(seenAlertsFile(), JSON.stringify({ version: 1, ...seenAlerts }, null, 2));
}

function saveRequests() {
    writeAtomic(requestsFile(), JSON.stringify({ version: 1, requests }, null, 2));
}

function saveWhitelist() {
    writeAtomic(whitelistFile(), JSON.stringify({ version: 1, ...whitelist }, null, 2));
    exportWhitelist();
}

/* ---------- history ---------- */

/* one change: who, what and when (newest last) */
function record(action, details) {
    activity.push({ at: new Date().toISOString(), action, ...details });
    if (activity.length > ACTIVITY_LIMIT) activity = activity.slice(-ACTIVITY_LIMIT);
    writeAtomic(activityFile(), JSON.stringify({ version: 1, activity }, null, 2));
}

/* before the history existed: rebuild what the requests and the whitelist still tell */
function seedActivity() {
    const events = [];
    for (const player of whitelist.players) {
        if (!String(player.source || "").startsWith("request")) {
            events.push({ at: player.addedAt, action: "added", edition: player.edition, name: player.name, source: player.source });
        }
    }
    for (const request of requests) {
        events.push({ at: request.createdAt, action: "requested", edition: request.edition, name: request.name, requestId: request.id });
        if (request.decidedAt) {
            events.push({ at: request.decidedAt, action: request.status, edition: request.edition, name: request.name, via: request.decidedVia, requestId: request.id });
        }
    }
    return events.filter(function (event) { return event.at; }).sort(function (a, b) { return a.at.localeCompare(b.at); }).slice(-ACTIVITY_LIMIT);
}

export function getActivity() {
    return activity;
}

/* the file the plugin reads; tabs separate columns, so none may appear inside a value */
function exportWhitelist() {
    const clean = function (text) { return String(text).replace(/[\t\r]/g, " ").replace(/\n/g, "<newline>"); };
    const site = config.siteUrl.replace(/^https?:\/\//, "") || "our website";
    const message = (whitelist.message || DEFAULT_MESSAGE).replaceAll("{site}", site);

    const lines = [
        "# written by the whitelist API, do not edit: change it on the admin page",
        `enabled\t${whitelist.enforced}`,
        `message\t${clean(message)}`,
        ...whitelist.players.map(function (player) {
            return player.edition === "java"
                ? `java\t${player.uuid}\t${clean(player.name)}`
                : `bedrock\t${player.uuid || "-"}\t${clean(player.name)}`;
        }),
        // the blacklist: turned away whether the whitelist is on or not (older plugins skip these lines)
        `blockmessage\t${clean(BLOCKED_MESSAGE)}`,
        ...whitelist.blocked.map(function (player) { return `blocked\t${player.edition}\t${player.uuid || "-"}\t${clean(player.name)}`; }),
    ];
    // the plugin notices changes by modification time, so every export gets a strictly newer one
    lastExportTime = Math.max(Date.now(), lastExportTime + 1000);
    writeAtomic(exportFile(), lines.join("\n") + "\n", lastExportTime);
}

/* ---------- names ---------- */

export const JAVA_NAME = /^[A-Za-z0-9_]{3,16}$/;
export const GAMERTAG = /^[A-Za-z0-9 _]{1,16}$/;

/* the name Floodgate gives a Bedrock player: prefix + gamertag, cut to 16 characters */
export function floodgateName(gamertag) {
    const prefix = config.floodgatePrefix;
    let name = prefix + gamertag.slice(0, Math.max(0, 16 - prefix.length));
    if (config.floodgateReplaceSpaces) name = name.replaceAll(" ", "_");
    return name;
}

export function playerKey(edition, name, uuid) {
    return edition === "java" ? `java:${uuid}` : `bedrock:${name.toLowerCase()}`;
}

/* ---------- requests ---------- */

export function allRequests() {
    return requests;
}

export function findRequest(id) {
    return requests.find(function (request) { return request.id === id; });
}

/* the newest request for this player, matched by the name as stored */
export function latestRequestFor(edition, name) {
    const lower = name.toLowerCase();
    return requests
        .filter(function (request) { return request.edition === edition && request.name.toLowerCase() === lower; })
        .sort(function (a, b) { return b.createdAt.localeCompare(a.createdAt); })[0];
}

export function pendingCount() {
    return requests.filter(function (request) { return request.status === "pending"; }).length;
}

export function addRequest({ edition, name, enteredName, uuid, note, ipHash }) {
    const request = {
        id: crypto.randomBytes(6).toString("base64url"),
        edition,
        name,
        enteredName,
        uuid: uuid || null,
        note,
        status: "pending",
        createdAt: new Date().toISOString(),
        decidedAt: null,
        decidedVia: null,
        ipHash,
    };
    requests.push(request);
    saveRequests();
    record("requested", { edition, name, requestId: request.id });
    return request;
}

export function decideRequest(id, approve, via) {
    const request = findRequest(id);
    if (!request) return { error: "not_found" };
    const wasApproved = request.status === "approved";
    request.status = approve ? "approved" : "denied";
    request.decidedAt = new Date().toISOString();
    request.decidedVia = via;
    saveRequests();
    record(request.status, { edition: request.edition, name: request.name, via, requestId: request.id });
    // the decision is the history line, so adding or removing the player is not one of its own
    if (approve) {
        addPlayer({ edition: request.edition, name: request.name, uuid: request.uuid, source: `request ${request.id}` });
    } else if (wasApproved) {
        removePlayer(playerKey(request.edition, request.name, request.uuid), true);
    }
    return { request };
}

export function deleteRequest(id) {
    const request = findRequest(id);
    if (!request) return false;
    requests = requests.filter(function (item) { return item !== request; });
    saveRequests();
    record("forgotten", { edition: request.edition, name: request.name });
    return true;
}

/* ---------- whitelist ---------- */

export function getWhitelist() {
    return whitelist;
}

export function findPlayer(edition, name, uuid) {
    const key = playerKey(edition, name, uuid);
    return whitelist.players.find(function (player) { return player.key === key; });
}

/* also matches a Java player by name, for the public "check my request" lookup */
export function isListedByName(edition, name) {
    const lower = name.toLowerCase();
    return whitelist.players.some(function (player) { return player.edition === edition && player.name.toLowerCase() === lower; });
}

export function addPlayer({ edition, name, uuid, source }) {
    const key = playerKey(edition, name, uuid);
    const existing = whitelist.players.find(function (player) { return player.key === key; });
    if (existing) {
        existing.name = name; // keeps a Java name up to date after a rename
        saveWhitelist();
        return existing;
    }
    const player = { key, edition, name, uuid: uuid || null, addedAt: new Date().toISOString(), source };
    whitelist.players.push(player);
    saveWhitelist();
    if (!source.startsWith("request")) record("added", { edition, name, source });
    return player;
}

/* isPartOfDecision: a request decision already wrote the history line */
export function removePlayer(key, isPartOfDecision = false) {
    const player = whitelist.players.find(function (item) { return item.key === key; });
    if (!player) return false;
    whitelist.players = whitelist.players.filter(function (item) { return item !== player; });
    saveWhitelist();
    if (!isPartOfDecision) record("removed", { edition: player.edition, name: player.name });

    // their approved request no longer holds (and they can't simply ask again)
    let changed = false;
    for (const request of requests) {
        if (request.status === "approved" && playerKey(request.edition, request.name, request.uuid) === key) {
            request.status = "denied";
            request.decidedAt = new Date().toISOString();
            request.decidedVia = "removed";
            changed = true;
        }
    }
    if (changed) saveRequests();
    return true;
}

/* ---------- blacklist ---------- */

/* blacklisted: by uuid when it is known (a Java player who renames stays blocked), else by name */
export function findBlocked(edition, name, uuid) {
    const lower = String(name || "").toLowerCase();
    // when both uuids are known only they count: someone who later takes the old name isn't blocked
    return whitelist.blocked.find(function (player) {
        return player.edition === edition
            && (player.uuid && uuid ? player.uuid === uuid : player.name.toLowerCase() === lower);
    });
}

/* off the whitelist, any waiting request declined, and turned away from now on */
export function blockPlayer({ edition, name, uuid, reason, source }) {
    const existing = findBlocked(edition, name, uuid);
    if (existing) return existing;

    const listed = whitelist.players.find(function (player) {
        return player.edition === edition
            && ((uuid && player.uuid === uuid) || player.name.toLowerCase() === name.toLowerCase());
    });
    if (listed) whitelist.players = whitelist.players.filter(function (player) { return player !== listed; });

    let requestsChanged = false;
    for (const request of requests) {
        if (request.edition === edition && request.name.toLowerCase() === name.toLowerCase()
            && (request.status === "pending" || request.status === "approved")) {
            request.status = "denied";
            request.decidedAt = new Date().toISOString();
            request.decidedVia = "blocked";
            requestsChanged = true;
        }
    }
    if (requestsChanged) saveRequests();

    const player = {
        key: uuid ? `${edition}:${uuid}` : `${edition}:name:${name.toLowerCase()}`,
        edition,
        name,
        uuid: uuid || null,
        reason: reason || "",
        blockedAt: new Date().toISOString(),
        source,
    };
    whitelist.blocked.push(player);
    saveWhitelist();
    record("blocked", { edition, name, reason: player.reason || undefined });
    return player;
}

export function unblockPlayer(key) {
    const player = whitelist.blocked.find(function (item) { return item.key === key; });
    if (!player) return false;
    whitelist.blocked = whitelist.blocked.filter(function (item) { return item !== player; });
    saveWhitelist();
    record("unblocked", { edition: player.edition, name: player.name });
    return true;
}

export function updateSettings({ enforced, message }) {
    const wasEnforced = whitelist.enforced;
    const oldMessage = whitelist.message;
    if (typeof enforced === "boolean") whitelist.enforced = enforced;
    if (typeof message === "string") whitelist.message = message;
    saveWhitelist();
    if (whitelist.enforced !== wasEnforced) record(whitelist.enforced ? "turned on" : "turned off", {});
    if (whitelist.message !== oldMessage) record(whitelist.message ? "message changed" : "message reset", {});
    return whitelist;
}

/* ---------- admin logins (for "last login" on the admin page) ---------- */

export function recordLogin(login) {
    logins.push({ at: new Date().toISOString(), ...login });
    if (logins.length > LOGINS_LIMIT) logins = logins.slice(-LOGINS_LIMIT);
    writeAtomic(loginsFile(), JSON.stringify({ version: 1, logins }, null, 2));
}

export function getLogins() {
    return logins;
}

/* ---------- files other programs write: read-only, size-capped, checked line by line ---------- */

function readSmallFile(file, maxBytes) {
    try {
        if (fs.statSync(file).size > maxBytes) return null;
        return fs.readFileSync(file, "utf8");
    } catch {
        return null;
    }
}

const UUID_TEXT = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;
function validTime(value) { return Number.isFinite(value) && value > 0 && value < 8.64e15; }

/* everyone who joined, as the plugin wrote it to seen.tsv */
export function readSeen() {
    const text = readSmallFile(config.seenFile, SEEN_MAX_BYTES);
    if (!text) return [];
    return text.split("\n")
        .filter(function (line) { return line && !line.startsWith("#"); })
        .map(function (line) {
            const [uuid, name, edition, firstSeen, lastSeen, logins, turnedAway] = line.split("\t");
            return { uuid, name, edition, firstSeen: Number(firstSeen), lastSeen: Number(lastSeen), logins: Number(logins), turnedAway };
        })
        .filter(function (entry) {
            return UUID_TEXT.test(entry.uuid || "") && /^[.\w ]{1,32}$/.test(entry.name || "")
                && (entry.edition === "java" || entry.edition === "bedrock")
                && validTime(entry.firstSeen) && validTime(entry.lastSeen);
        })
        .slice(0, 5000)
        .map(function (entry) {
            return {
                uuid: entry.uuid, name: entry.name, edition: entry.edition,
                firstSeen: new Date(entry.firstSeen).toISOString(),
                lastSeen: new Date(entry.lastSeen).toISOString(),
                logins: Number.isFinite(entry.logins) ? entry.logins : 0,
                turnedAway: entry.turnedAway === "true",
            };
        });
}

/* deleted from the seen list, and not back since: hidden until they join (or try to) again */
export function isSeenDeleted(entry) {
    return (seenAlerts.deleted[entry.uuid] || 0) >= Date.parse(entry.lastSeen);
}

/* takes someone off the seen list until they come back, and arms the alert for that next attempt */
export function deleteSeen(entry) {
    seenAlerts.deleted[entry.uuid] = Date.now();
    delete seenAlerts.alerted[entry.uuid];
    saveSeenAlerts();
    record("seen deleted", { edition: entry.edition, name: entry.name });
}

/* the turned-away entries nobody was told about yet (each once, until it's deleted), marked as told.
   entries are the unlisted, unblocked ones on the seen list; marks for anyone gone from it are dropped
   (not when the list couldn't be read at all, or everyone would be announced again) */
export function takeUnannounced(entries, everyone) {
    const fresh = entries.filter(function (entry) {
        return entry.turnedAway && !(entry.uuid in seenAlerts.alerted) && !isSeenDeleted(entry);
    });
    const known = new Set(everyone.map(function (entry) { return entry.uuid; }));
    let changed = fresh.length > 0;
    for (const marks of known.size ? [seenAlerts.alerted, seenAlerts.deleted] : []) {
        for (const uuid of Object.keys(marks)) {
            if (!known.has(uuid)) {
                delete marks[uuid];
                changed = true;
            }
        }
    }
    for (const entry of fresh) seenAlerts.alerted[entry.uuid] = Date.parse(entry.lastSeen);
    if (changed) saveSeenAlerts();
    return fresh;
}

/* a small list the host scripts write (archived.txt, off.txt): one server per line,
   name <tab> a date <tab> one more field. read again only when the file changes; bad lines are skipped */
const listCache = new Map();

function readServerList(file, toEntry) {
    let mtimeMs;
    try {
        mtimeMs = fs.statSync(file).mtimeMs;
    } catch {
        return [];
    }
    const cached = listCache.get(file);
    if (cached && cached.mtimeMs === mtimeMs) return cached.entries;
    const text = readSmallFile(file, ARCHIVED_MAX_BYTES) || "";
    const entries = text.split("\n")
        .filter(function (line) { return line && !line.startsWith("#"); })
        .map(function (line) { return line.split("\t"); })
        .filter(function ([name, date]) { return /^[\w.-]{1,40}$/.test(name || "") && validTime(Date.parse(date)); })
        .slice(0, 100)
        .map(function ([name, date, extra]) { return toEntry(name, new Date(Date.parse(date)).toISOString(), extra); });
    listCache.set(file, { mtimeMs, entries });
    return entries;
}

/* the archived worlds, as mc-backup --archive wrote them: name, when, the archive's size in bytes */
export function readArchived() {
    return readServerList(config.archivedFile, function (name, archivedAt, size) {
        return {
            name,
            archivedAt,
            size: Number.isFinite(Number(size)) && Number(size) >= 0 && size !== "" ? Number(size) : null,
        };
    });
}

/* servers turned off on purpose, as mc-off wrote them: name, since when, and the reason (shown on
   the website as text; control characters dropped, 80 characters at most) */
export function readOff() {
    return readServerList(config.offFile, function (name, since, reason) {
        return {
            name,
            since,
            reason: String(reason || "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 80),
        };
    });
}
