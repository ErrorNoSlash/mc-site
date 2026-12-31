/*looks up a Java account by name, so typos are caught and the whitelist can match by UUID*/

import { readJsonAnswer } from "./safe.js";

const LOOKUPS = [
    function (name) { return `https://api.mojang.com/users/profiles/minecraft/${encodeURIComponent(name)}`; },
    function (name) { return `https://api.minecraftservices.com/minecraft/profile/lookup/name/${encodeURIComponent(name)}`; },
];

const cache = new Map(); // lower-case name → { at, profile }
const CACHE_MS = 10 * 60 * 1000;
const CACHE_SIZE = 1000;
// Mojang also counts the proxy's logins on this address: a flood of names must not use that up
const LOOKUPS_PER_MINUTE = 60;
const waiting = new Map();
let minute = 0;
let lookups = 0;

function remember(key, profile) {
    cache.delete(key);
    cache.set(key, { at: Date.now(), profile });
    if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value);
    return profile;
}

function dashed(id) {
    return id.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5").toLowerCase();
}

// { uuid, name } of the account, null when it does not exist
export async function lookupJavaProfile(name) {
    const key = name.toLowerCase();
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.profile;
    if (waiting.has(key)) return waiting.get(key);

    const now = Math.floor(Date.now() / 60_000);
    if (now !== minute) {
        minute = now;
        lookups = 0;
    }
    if (++lookups > LOOKUPS_PER_MINUTE) throw new Error("too many names this minute, not asking");
    const answer = ask(name, key).finally(function () { waiting.delete(key); });
    waiting.set(key, answer);
    return answer;
}

async function ask(name, key) {
    let lastError;
    for (const url of LOOKUPS) {
        try {
            const response = await fetch(url(name), { redirect: "error", signal: AbortSignal.timeout(5000) });
            if (response.status === 204 || response.status === 404) return remember(key, null);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const body = await readJsonAnswer(response, 64 * 1024);
            if (!/^[0-9a-f]{32}$/i.test(body?.id) || !/^\w{1,16}$/.test(body.name)) throw new Error("strange answer");
            return remember(key, { uuid: dashed(body.id), name: body.name });
        } catch (error) {
            lastError = error;
        }
    }
    throw new Error(`Mojang lookup failed: ${lastError?.message}`);
}
