// the player-only map: a fake BlueMap behind it, a login like the plugin writes it, and the API as a real process

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-map-test-"));
for (const sub of ["data", "plugin"]) fs.mkdirSync(path.join(dir, sub));
const port = 40000 + Math.floor(Math.random() * 10000);
const origin = `http://127.0.0.1:${port}`;
const player = crypto.randomUUID();
const stranger = crypto.randomUUID();
const hash = function (text) { return crypto.createHash("sha256").update(text).digest("hex"); };

fs.writeFileSync(path.join(dir, "data/whitelist.json"), JSON.stringify({
    version: 1, enforced: true, message: "", blocked: [],
    players: [{ key: `java:${player}`, edition: "java", name: "Alex", uuid: player }],
}));
fs.writeFileSync(path.join(dir, "plugin/map-logins.tsv"), [
    [hash("link1"), hash("ABCD2345"), player, "Alex", Date.now() + 60_000],
    [hash("link2"), hash("WXYZ6789"), stranger, "Eve", Date.now() + 60_000],
    [hash("old"), hash("OLDCODE2"), player, "Alex", Date.now() - 1],
].map(function (row) { return row.join("\t"); }).join("\n"));

const bluemap = http.createServer(function (req, res) {
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "public, max-age=999" });
    res.end(JSON.stringify({ path: req.url, cookie: req.headers.cookie || null }));
});
let api;

before(async function () {
    await new Promise(function (resolve) { bluemap.listen(0, "127.0.0.1", resolve); });
    api = spawn("node", [path.join(repo, "api/src/server.js")], {
        stdio: "ignore",
        env: {
            ...process.env, PORT: String(port), ADMIN_TOKEN: crypto.randomBytes(24).toString("hex"),
            ALLOWED_ORIGINS: "http://site.test", DATA_DIR: path.join(dir, "data"), EXPORT_DIR: path.join(dir, "data"),
            SEEN_FILE: path.join(dir, "plugin/seen.tsv"), PAGE_DIR: repo,
            MAP_UPSTREAM: `http://127.0.0.1:${bluemap.address().port}`,
        },
    });
    for (let i = 0; i < 100; i++) {
        try {
            await fetch(origin + "/api/health");
            return;
        } catch {
            await new Promise(function (resolve) { setTimeout(resolve, 50); });
        }
    }
});

after(function () { api.kill(); bluemap.close(); });

function get(pathname, headers = {}) { return fetch(origin + pathname, { redirect: "manual", headers }); }
function enter(code) {
    return fetch(origin + "/map/login", { method: "POST", redirect: "manual", body: new URLSearchParams({ code }) });
}

test("without a login there is only the login page", async function () {
    const home = await get("/map/");
    assert.equal(home.status, 200);
    assert.match(await home.text(), /Players only/);
    assert.equal((await get("/map/maps/world/settings.json")).status, 401);
    assert.equal((await get("/map/maps/world/settings.json", { cookie: "__Host-mc_map=guess" })).status, 401);
});

test("a code lets a whitelisted player in, once", async function () {
    const first = await enter("abcd 2345");
    assert.equal(first.status, 303);
    const cookie = first.headers.get("set-cookie").split(";")[0];
    const answer = await get("/map/maps/world/settings.json?a=1", { cookie });
    assert.equal(answer.status, 200);
    assert.equal(answer.headers.get("cache-control"), "private, max-age=300");
    assert.deepEqual(await answer.json(), { path: "/maps/world/settings.json?a=1", cookie: null });
    assert.equal((await enter("ABCD2345")).status, 401);
    assert.equal((await get("/map/login?t=link1")).status, 401);
});

test("strangers and old codes are refused", async function () {
    assert.equal((await enter("WXYZ6789")).status, 401);
    assert.equal((await enter("OLDCODE2")).status, 401);
    assert.equal((await get("/map/login?t=nothing")).status, 401);
});

test("the login page has the code boxes and the ground, and only their scripts", async function () {
    const page = await get("/map/");
    assert.match(page.headers.get("content-security-policy"), /default-src 'none'.*script-src 'self'/);
    assert.equal((await page.text()).match(/class="code-cell"/g).length, 8);
    for (const [name, part] of [["_code", /codeBox/], ["_first", /is-arriving/], ["_ground", /function flipPage/]]) {
        const script = await get("/map/" + name);
        assert.equal(script.status, 200);
        assert.match(script.headers.get("content-type"), /javascript/);
        assert.match(await script.text(), part);
    }
});
