// the skins: fake answers of Mojang and Geyser, nothing real is asked

import { test } from "node:test";
import assert from "node:assert/strict";
import { getSkin, getSkinByName } from "../src/skins.js";

const java = "11111111-2222-4333-8444-555555555555";
const hash = "a".repeat(64);
const answers = new Map();
const asked = [];

function png(width = 64, height = 64, size = 200) {
    const file = Buffer.alloc(size);
    Buffer.from("\x89PNG\r\n\x1a\n", "latin1").copy(file);
    file.writeUInt32BE(width, 16);
    file.writeUInt32BE(height, 20);
    return file;
}
function profile(url) {
    const value = Buffer.from(JSON.stringify({ textures: { SKIN: { url } } })).toString("base64");
    return JSON.stringify({ properties: [{ name: "textures", value }] });
}
globalThis.fetch = async function (url) {
    asked.push(url);
    const answer = answers.get(url);
    if (answer instanceof Error) throw answer;
    return answer === undefined ? new Response(null, { status: 404 }) : new Response(answer);
};
const session = function (uuid) { return "https://sessionserver.mojang.com/session/minecraft/profile/" + uuid.replaceAll("-", ""); };

test("a Java skin comes from Mojang, and only once", async function () {
    answers.set(session(java), profile("http://textures.minecraft.net/texture/" + hash));
    answers.set("https://textures.minecraft.net/texture/" + hash, png());
    const [one, two] = await Promise.all([getSkin(java), getSkin(java)]);
    assert.equal(one.length, 200);
    assert.equal(one, two);
    await getSkin(java);
    assert.equal(asked.length, 2);
});

test("a Bedrock skin comes from Geyser, by the xbox number in the uuid", async function () {
    answers.set("https://api.geysermc.org/v2/skin/2535432196048835", JSON.stringify({ texture_id: hash }));
    const uuid = "00000000-0000-0000-" + BigInt("2535432196048835").toString(16).padStart(16, "0").replace(/^(.{4})/, "$1-");
    assert.equal((await getSkin(uuid)).length, 200);
});

test("strange answers give no skin", async function () {
    const strange = [profile("https://evil.test/texture/../../x"), "[]", "{", JSON.stringify({ properties: [{ name: "textures", value: "%%%" }] }), new Error("down")];
    for (const [index, answer] of strange.entries()) {
        const uuid = java.replace(/^1/, String(index + 2));
        answers.set(session(uuid), answer);
        assert.equal(await getSkin(uuid), null);
    }
    assert.ok(!asked.some(function (url) { return url.includes("evil"); }));
    for (const [index, file] of [Buffer.from("<html>"), png(4096, 4096), png(64, 64, 70 * 1024)].entries()) {
        const uuid = java.replace(/^11/, "9" + index), other = String(index).repeat(64);
        answers.set(session(uuid), profile("http://textures.minecraft.net/texture/" + other));
        answers.set("https://textures.minecraft.net/texture/" + other, file);
        assert.equal(await getSkin(uuid), null);
    }
});

test("a Bedrock name without a uuid asks nobody", async function () {
    const before = asked.length;
    assert.equal(await getSkinByName(".Some_Player", null), null);
    assert.equal(asked.length, before);
});
