/*pings the servers like the multiplayer screen does, except the archived ones*/

import net from "node:net";
import { config } from "./config.js";
import { oneLine } from "./safe.js";
import { readArchived, readOff } from "./store.js";

// more than any real server sends
const MAX_ANSWER = 256 * 1024;
const MAX_ICON = 40 * 1024;
const MAX_NAMES = 100;

function writeVarInt(value) {
    const bytes = [];
    let rest = value >>> 0;
    do {
        let byte = rest & 0x7f;
        rest >>>= 7;
        if (rest !== 0) byte |= 0x80;
        bytes.push(byte);
    } while (rest !== 0);
    return Buffer.from(bytes);
}

function readVarInt(buffer, offset) {
    let value = 0;
    for (let index = 0; index < 5; index++) {
        if (offset + index >= buffer.length) return null;
        const byte = buffer[offset + index];
        value |= (byte & 0x7f) << (7 * index);
        if ((byte & 0x80) === 0) return { value, size: index + 1 };
    }
    throw new Error("VarInt too long");
}

function packet(id, ...parts) {
    const body = Buffer.concat([writeVarInt(id), ...parts]);
    return Buffer.concat([writeVarInt(body.length), body]);
}

function mcString(text) {
    const bytes = Buffer.from(text, "utf8");
    return Buffer.concat([writeVarInt(bytes.length), bytes]);
}

// a chat component (string or JSON) → plain text without colour codes
function plainText(component, depth = 0) {
    if (component == null || depth > 20) return "";
    const inside = function (part) { return plainText(part, depth + 1); };
    if (typeof component === "string") return component.replace(/§./g, "").replace(/&[0-9a-fk-or]/gi, "");
    if (Array.isArray(component)) return component.map(inside).join("");
    if (typeof component !== "object") return String(component);
    let text = inside(component.text ?? component.translate);
    if (Array.isArray(component.extra)) text += component.extra.map(inside).join("");
    return text;
}

export function ping(host, port, timeoutMs = 3000) {
    return new Promise(function (resolve) {
        const started = Date.now();
        const socket = net.connect({ host, port });
        let buffer = Buffer.alloc(0);
        let finished = false;

        const finish = function (result) {
            if (finished) return;
            finished = true;
            clearTimeout(deadline);
            socket.destroy();
            resolve(result);
        };

        // for the whole answer: a server that sends one byte at a time doesn't get longer
        const deadline = setTimeout(function () { finish({ online: false, error: "timeout" }); }, timeoutMs);
        socket.on("error", function (error) { finish({ online: false, error: error.code || error.message }); });
        socket.on("close", function () { finish({ online: false, error: "closed" }); });

        socket.on("connect", function () {
            const portBytes = Buffer.alloc(2);
            portBytes.writeUInt16BE(port);
            // handshake (protocol -1 = "just asking"), next state 1 = status; then the status request
            socket.write(packet(0x00, writeVarInt(-1), mcString(host), portBytes, writeVarInt(1)));
            socket.write(packet(0x00));
        });

        socket.on("data", function (chunk) {
            buffer = Buffer.concat([buffer, chunk]);
            if (buffer.length > MAX_ANSWER) return finish({ online: false, error: "response too large" });
            try {
                const length = readVarInt(buffer, 0);
                if (length && (length.value < 2 || length.value > MAX_ANSWER)) throw new Error("bad length");
                if (!length || buffer.length < length.size + length.value) return;
                let offset = length.size;
                const id = readVarInt(buffer, offset);
                offset += id.size;
                const textLength = readVarInt(buffer, offset);
                offset += textLength.size;
                const json = JSON.parse(buffer.subarray(offset, offset + textLength.value).toString("utf8"));
                finish({ online: true, latencyMs: Date.now() - started, response: json });
            } catch (error) {
                finish({ online: false, error: "bad response" });
            }
        });
    });
}

function count(value) {
    return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function summarise(server, result) {
    const summary = { name: server.name, online: result.online };
    if (!result.online) return summary;

    const response = Object(result.response);
    const players = Object(response.players);
    summary.latencyMs = result.latencyMs;
    summary.version = oneLine(plainText(response.version?.name), 80);
    summary.motd = plainText(response.description).trim().slice(0, 500);
    summary.players = {
        online: count(players.online),
        max: count(players.max),
        names: config.showPlayerNames && Array.isArray(players.sample)
            ? players.sample.slice(0, MAX_NAMES).map(function (player) { return plainText(player?.name); }).filter(function (name) { return /^[.\w]{1,16}$/.test(name); })
            : [],
    };
    if (typeof response.favicon === "string" && response.favicon.length <= MAX_ICON
        && /^data:image\/png;base64,[A-Za-z0-9+/=\s]+$/.test(response.favicon)) {
        summary.favicon = response.favicon;
    }
    return summary;
}

// the uuid of everyone who is online by name, only for their skin
const onlinePlayers = new Map();

function rememberPlayers(results) {
    onlinePlayers.clear();
    results.flatMap(function (result) {
        const sample = Object(Object(result.response).players).sample;
        return Array.isArray(sample) ? sample.slice(0, MAX_NAMES) : [];
    }).forEach(function (player) {
        const uuid = String(player?.id || "").toLowerCase();
        onlinePlayers.set(plainText(player?.name).toLowerCase(), /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(uuid) && !/^[0-]+$/.test(uuid) ? uuid : null);
    });
}

// undefined for someone who isn't online, null without a uuid
export function onlinePlayer(name) {
    return onlinePlayers.get(name.toLowerCase());
}

let cached = null;
let cachedAt = 0;
let inFlight = null;

// pings everything at most once per STATUS_CACHE_SECONDS, however many visitors ask
export async function getStatus() {
    if (cached && Date.now() - cachedAt < config.statusCacheSeconds * 1000) return cached;
    if (inFlight) return inFlight;

    inFlight = (async function () {
        // archived worlds (mc-backup --archive) are not pinged or shown; they are listed apart
        const archived = readArchived();
        const archivedNames = new Set(archived.map(function (world) { return world.name.toLowerCase(); }));
        const live = config.servers.filter(function (server, index) { return index === 0 || !archivedNames.has(server.name.toLowerCase()); });
        const results = await Promise.all(live.map(function (server) { return ping(server.host, server.port); }));
        rememberPlayers(results);
        // a server that isn't answering but was turned off on purpose (mc-off) says so, instead of "down"
        const off = new Map(readOff().map(function (entry) { return [entry.name.toLowerCase(), entry]; }));
        const summaries = live.map(function (server, index) {
            const summary = summarise(server, results[index]);
            if (index === 0 || summary.online) return summary;
            const name = server.name.toLowerCase(), turnedOff = off.get(name);
            if (turnedOff) summary.off = { since: turnedOff.since, reason: turnedOff.reason };
            else if (config.sleepingWorlds.includes(name)) summary.asleep = true;
            return summary;
        });
        const [network, ...servers] = summaries;
        cached = { updatedAt: new Date().toISOString(), network, servers, archived };
        cachedAt = Date.now();
        return cached;
    })().finally(function () {
        inFlight = null;
    });
    return inFlight;
}
