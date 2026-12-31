/*the skin of a player: Java from Mojang, Bedrock as Geyser converted it, checked and kept for a while*/

import { lookupJavaProfile } from "./mojang.js";
import { readAnswer, readJsonAnswer } from "./safe.js";

const cache = new Map(); // uuid → { until, skin }
const waiting = new Map();
const KEEP_MS = 60 * 60 * 1000;
const KEEP_MISSING_MS = 5 * 60 * 1000;
const CACHE_SIZE = 300;
const LOOKUPS_PER_MINUTE = 60;
const MAX_SKIN = 64 * 1024;
const bedrockStart = "00000000-0000-0000-";
let minute = 0;
let lookups = 0;

async function ask(url) {
    const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(5000) });
    if (response.status === 204 || response.status === 404) return null;
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response;
}

async function askJson(url) {
    const response = await ask(url);
    return response && readJsonAnswer(response, 64 * 1024);
}

// the name of the picture on Mojang's texture server
async function javaTexture(uuid) {
    const profile = await askJson(`https://sessionserver.mojang.com/session/minecraft/profile/${uuid.replaceAll("-", "")}`);
    const property = Array.isArray(profile?.properties) && profile.properties.find(function (item) { return item?.name === "textures"; });
    if (!property) return null;
    const url = JSON.parse(Buffer.from(String(property.value), "base64").toString("utf8")).textures?.SKIN?.url;
    return String(url || "").split("/texture/")[1];
}

// Floodgate's uuid is the player's xbox number
async function bedrockTexture(uuid) {
    const xuid = BigInt("0x" + uuid.slice(bedrockStart.length).replace("-", ""));
    return (await askJson(`https://api.geysermc.org/v2/skin/${xuid}`))?.texture_id;
}

// a png of 64 by 64, or 64 by 32 for the old ones
function isSkin(file) {
    return file.length > 33 && file.subarray(0, 8).equals(Buffer.from("\x89PNG\r\n\x1a\n", "latin1"))
        && file.readUInt32BE(16) === 64 && [32, 64].includes(file.readUInt32BE(20));
}

async function fetchSkin(uuid) {
    const texture = await (uuid.startsWith(bedrockStart) ? bedrockTexture(uuid) : javaTexture(uuid));
    if (!/^[0-9a-f]{40,64}$/.test(texture || "")) return null;
    const response = await ask(`https://textures.minecraft.net/texture/${texture}`);
    const file = response && await readAnswer(response, MAX_SKIN);
    return file && isSkin(file) ? file : null;
}

function remember(uuid, skin) {
    cache.delete(uuid);
    cache.set(uuid, { until: Date.now() + (skin ? KEEP_MS : KEEP_MISSING_MS), skin });
    if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value);
    return skin;
}

// the png, or null when there is none
export async function getSkin(uuid) {
    const hit = cache.get(uuid);
    if (hit && hit.until > Date.now()) return hit.skin;
    if (waiting.has(uuid)) return waiting.get(uuid);

    const now = Math.floor(Date.now() / 60_000);
    if (now !== minute) {
        minute = now;
        lookups = 0;
    }
    // an old one is better than none
    if (++lookups > LOOKUPS_PER_MINUTE) return hit?.skin || null;
    const answer = fetchSkin(uuid)
        .catch(function () { return hit?.skin || null; })
        .then(function (skin) { return remember(uuid, skin); })
        .finally(function () { waiting.delete(uuid); });
    waiting.set(uuid, answer);
    return answer;
}

// a Java name is enough, a Bedrock player has to have joined
export async function getSkinByName(name, uuid) {
    if (uuid) return getSkin(uuid);
    if (!/^\w{3,16}$/.test(name)) return null;
    const profile = await lookupJavaProfile(name).catch(function () { return null; });
    return profile && getSkin(profile.uuid);
}
