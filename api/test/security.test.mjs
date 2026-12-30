// attacks the API has to survive: each one worked before the hardening of December 2026

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { keyFor } from "../src/safe.js";
import { codeFor, base32Decode } from "../src/totp.js";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-security-test-"));
for (const sub of ["data", "plugin", "archived"]) fs.mkdirSync(path.join(dir, sub));
const token = crypto.randomBytes(24).toString("hex");
const secret = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
const port = 50000 + Math.floor(Math.random() * 9000);
const origin = `http://127.0.0.1:${port}`;
const site = "http://site.test";
const stranger = crypto.randomUUID();
const player = crypto.randomUUID();
const hash = function (text) { return crypto.createHash("sha256").update(text).digest("hex"); };

fs.writeFileSync(path.join(dir, "plugin/seen.tsv"), `${stranger}\tStranger\tjava\t1700000000000\t1700000500000\t3\ttrue\n`);
fs.writeFileSync(path.join(dir, "plugin/map-logins.tsv"), [hash("link"), hash("ABCD2345"), player, "Alex", Date.now() + 600_000].join("\t"));
fs.writeFileSync(path.join(dir, "data/whitelist.json"), JSON.stringify({
    version: 1, enforced: true, players: [{ key: `java:${player}`, edition: "java", name: "Alex", uuid: player, source: "admin" }],
}), { mode: 0o644 });

function varInt(value) {
    const bytes = [];
    do {
        bytes.push((value & 0x7f) | (value > 0x7f ? 0x80 : 0));
        value >>>= 7;
    } while (value);
    return Buffer.from(bytes);
}

// a Minecraft server that went bad and answers a ping with this
function badServer(answer) {
    return net.createServer(function (socket) {
        socket.on("error", function () { });
        socket.once("data", function () {
            if (answer === null) {
                socket.write(varInt(60_000));
                const drip = setInterval(function () { socket.write("x"); }, 300);
                return socket.on("close", function () { clearInterval(drip); });
            }
            const text = Buffer.from(answer);
            const body = Buffer.concat([varInt(0), varInt(text.length), text]);
            socket.write(Buffer.concat([varInt(body.length), body]));
        });
    });
}
const deep = '{"extra":['.repeat(5000) + '"x"' + "]}".repeat(5000);
const bad = {
    deep: badServer(`{"players":{"online":1,"max":2},"description":${deep}}`),
    icon: badServer(JSON.stringify({ players: { online: "many", sample: [null, 5] }, description: "x", favicon: "data:image/png;base64," + "A".repeat(200_000) })),
    drip: badServer(null),
};
const bluemap = http.createServer(function (req, res) {
    res.writeHead(200, { "Content-Type": "text/html", "Content-Security-Policy": "default-src *", "Set-Cookie": "a=b", "Location": "https://evil.test" });
    res.end("<p>map</p>");
});

let api;
let cookie = "";

async function start() {
    // with the same lock as in the Dockerfile
    api = spawn(process.execPath, [
        "--permission", "--allow-net", `--allow-fs-read=${repo}`, `--allow-fs-read=${dir}`,
        `--allow-fs-write=${path.join(dir, "data")}`, path.join(repo, "api/src/server.js"),
    ], {
        stdio: "ignore",
        env: {
            ...process.env, PORT: String(port), ADMIN_TOKEN: token, ADMIN_TOTP_SECRET: secret, ADMIN_ORIGIN: origin,
            ADMIN_NETWORKS: "10.0.0.0/24", CLIENT_IP_HEADER: "x-real-ip", SITE_URL: site, ALLOWED_ORIGINS: site,
            PUBLIC_API_URL: origin, PAGE_DIR: repo, DATA_DIR: path.join(dir, "data"), EXPORT_DIR: path.join(dir, "data/export"),
            SEEN_FILE: path.join(dir, "plugin/seen.tsv"), ARCHIVED_FILE: path.join(dir, "archived/archived.txt"),
            LISTEN_HOST: "localhost", MAP_UPSTREAM: `http://127.0.0.1:${bluemap.address().port}`,
            STATUS_SERVERS: `deep=127.0.0.1:${bad.deep.address().port}, icon=127.0.0.1:${bad.icon.address().port}, drip=127.0.0.1:${bad.drip.address().port}`,
        },
    });
    for (let i = 0; i < 100; i++) {
        try {
            await fetch(origin + "/api/health");
            return;
        } catch {
            await new Promise(function (resolve) { setTimeout(resolve, 100); });
        }
    }
    throw new Error("the API didn't start");
}

before(async function () {
    for (const server of [...Object.values(bad), bluemap]) await new Promise(function (resolve) { server.listen(0, "127.0.0.1", resolve); });
    await start();
});

after(function () {
    api?.kill("SIGKILL");
    for (const server of Object.values(bad)) server.close();
    bluemap.closeAllConnections();
    bluemap.close();
    fs.rmSync(dir, { recursive: true, force: true });
});

let nextAddress = 1;
async function call(pathname, { method = "GET", body, headers = {} } = {}) {
    const response = await fetch(origin + pathname, {
        method, redirect: "manual",
        headers: { "x-real-ip": `203.0.113.${nextAddress++ % 250 + 1}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...headers },
        body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });
    const text = await response.text();
    let data = null;
    try {
        data = JSON.parse(text);
    } catch { }
    return { status: response.status, headers: response.headers, text, data };
}

// bytes straight into the connection, for requests fetch refuses to make
function raw(text, waitMs = 300) {
    return new Promise(function (resolve) {
        const socket = net.connect(port, "127.0.0.1", function () { socket.write(text); });
        let answer = "";
        socket.on("data", function (chunk) { answer += chunk; });
        socket.on("error", function () { });
        setTimeout(function () {
            socket.destroy();
            resolve(answer);
        }, waitMs);
    });
}

const home = { "x-real-ip": "10.0.0.7" };
function asAdmin(extra = {}) { return { ...home, cookie, origin, "sec-fetch-site": "same-origin", ...extra }; }
function signed(id, action, exp = Math.floor(Date.now() / 1000) + 600) {
    const sig = crypto.createHmac("sha256", keyFor("act", token)).update(`act:${id}:${action}:${exp}`).digest("base64url");
    return `/api/act/${id}/${action}?exp=${exp}&sig=${sig}`;
}

test("no strange address stops the API", async function () {
    for (const address of ["//", "///", "//[", "http://[", "*", "/%zz", "/\\\\", "/api/%00", "/map/%zz", "/admin/%zz"]) {
        await raw(`GET ${address} HTTP/1.1\r\nHost: x\r\n\r\n`, 80);
        assert.equal((await call("/api/health")).status, 200, `after ${address}`);
    }
});

test("bodies of the wrong shape are refused, not an internal error", async function () {
    for (const body of ["null", "[]", "5", '"x"', "{", '{"note":{"toString":1},"name":[[[]]],"edition":{}}', '{"__proto__":{"note":"let me in"}}']) {
        const { status } = await call("/api/requests", { method: "POST", body });
        assert.equal(status, 400, body);
    }
    const trick = await call("/api/requests", { method: "POST", body: "{}", headers: { "Content-Type": "text/plain; application/json" } });
    assert.equal(trick.status, 415, "another site's form can't pass as JSON");
});

test("the token alone doesn't get past the second step", async function () {
    assert.equal((await call("/api/admin/overview", { headers: { ...home, authorization: `Bearer ${token}` } })).status, 401);
});

test("an address header that isn't an address is nobody's home", async function () {
    for (const value of ["10.0.0.7.evil.test", "10.0.0.7, 203.0.113.9", "0x0a.0.0.7", "localhost"]) {
        assert.equal((await call("/admin/", { headers: { "x-real-ip": value } })).status, 404, value);
    }
});

test("one home with many IPv6 addresses counts as one visitor", async function () {
    let allowed = 0;
    for (let i = 1; i <= 40; i++) {
        const { status } = await call("/api/requests/lookup?edition=java&name=abc", { headers: { "x-real-ip": `2001:db8:1:1::${i.toString(16)}` } });
        if (status === 200) allowed++;
    }
    assert.equal(allowed, 30);
});

test("the bot trap repeats nothing but a short name", async function () {
    const { text } = await call("/api/requests", { method: "POST", body: { website: "x", name: "y".repeat(3000), edition: { long: "z".repeat(3000) } } });
    assert.ok(text.length < 100);
});

test("bad game servers can't break, slow down or fatten the status", async function () {
    const started = Date.now();
    const { status, data, text } = await call("/api/status");
    assert.equal(status, 200);
    assert.ok(Date.now() - started < 4500);
    assert.ok(text.length < 5000);
    assert.equal(data.servers[0].players.online, 0);
    assert.equal(data.servers[1].online, false);
});

test("the public site gets no cookies along and nothing from the map or the admin", async function () {
    const open = await call("/api/status", { headers: { origin: site } });
    assert.equal(open.headers.get("access-control-allow-origin"), site);
    assert.equal(open.headers.get("access-control-allow-credentials"), null);
    for (const pathname of ["/map/", "/admin/", "/api/admin/login"]) {
        assert.equal((await call(pathname, { headers: { ...home, origin: site } })).headers.get("access-control-allow-origin"), null, pathname);
    }
});

test("guesses sent all at once are still counted", async function () {
    const body = JSON.stringify({ token: "wrong", code: "000000" });
    const head = `POST /api/admin/login HTTP/1.1\r\nHost: x\r\nOrigin: ${origin}\r\nX-Real-IP: 10.0.0.99\r\nContent-Type: application/json\r\nContent-Length: ${body.length}\r\nConnection: close\r\n\r\n`;
    const answers = await Promise.all(Array.from({ length: 25 }, function () {
        return new Promise(function (resolve) {
            const socket = net.connect(port, "127.0.0.1", function () { socket.write(head + body.slice(0, 5)); });
            let answer = "";
            socket.on("data", function (chunk) { answer += chunk; });
            socket.on("close", function () { resolve(answer.slice(9, 12)); });
            setTimeout(function () { socket.write(body.slice(5)); }, 400);
        });
    }));
    assert.equal(answers.filter(function (status) { return status === "401"; }).length, 10);
    assert.equal(answers.filter(function (status) { return status === "429"; }).length, 15);
});

test("a login code stays used after a restart", async function () {
    const code = codeFor(base32Decode(secret), Math.floor(Date.now() / 30_000));
    const login = function () { return call("/api/admin/login", { method: "POST", body: { token, code }, headers: { ...home, origin } }); };
    assert.equal((await login()).status, 200);
    api.kill("SIGKILL");
    await new Promise(function (resolve) { api.once("exit", resolve); });
    await start();
    assert.equal((await login()).status, 401);
    const next = codeFor(base32Decode(secret), Math.floor(Date.now() / 30_000) + 1);
    const again = await call("/api/admin/login", { method: "POST", body: { token, code: next }, headers: { ...home, origin } });
    cookie = again.headers.get("set-cookie").split(";")[0];
});

test("a notification's buttons work once, together", async function () {
    const id = `seen-${stranger}`;
    const exp = Math.floor(Date.now() / 1000) + 600;
    const isListed = async function () {
        const { data } = await call("/api/admin/overview", { headers: asAdmin() });
        return data.whitelist.players.some(function (item) { return item.uuid === stranger; });
    };
    assert.equal((await call(signed(id, "add", exp), { method: "POST" })).status, 200);
    assert.equal(await isListed(), true);
    assert.equal((await call(`/api/admin/players/${encodeURIComponent("java:" + stranger)}`, { method: "DELETE", headers: asAdmin() })).status, 200);
    assert.equal((await call(signed(id, "add", exp), { method: "POST" })).data.alreadyDecided, true);
    assert.equal(await isListed(), false, "an old button can't bring a removed player back");
    assert.equal((await call(signed(id, "block", exp), { method: "POST" })).data.alreadyDecided, true);
});

test("a broken key in an address is a bad request", async function () {
    assert.equal((await call("/api/admin/players/%zz", { method: "DELETE", headers: asAdmin() })).status, 400);
});

test("the map can't reach the admin, whatever runs in it", async function () {
    const login = await call("/map/login?t=link");
    const mapCookie = login.headers.get("set-cookie").split(";")[0];
    const map = await call("/map/", { headers: { cookie: mapCookie } });
    const policy = map.headers.get("content-security-policy");
    assert.match(policy, new RegExp(`connect-src ${origin}/map/ data: blob:;`));
    assert.match(policy, /form-action 'none'/);
    assert.match(policy, /frame-src 'none'/);
    assert.equal(map.headers.get("set-cookie"), null);
    assert.equal(map.headers.get("location"), null);
    assert.equal((await call("/map/..%2f..%2fetc/passwd", { headers: { cookie: mapCookie } })).status, 404);
});

test("the API's own files are for the API only", async function () {
    for (const name of ["whitelist.json", "logins.json", "map-sessions.json", "used-links.json"]) {
        assert.equal(fs.statSync(path.join(dir, "data", name)).mode & 0o077, 0, name);
    }
    assert.equal(fs.statSync(path.join(dir, "data/export/whitelist.txt")).mode & 0o777, 0o644, "the proxy reads this one");
});

test("a pipe or a link in place of the plugin's file doesn't hang or leak", async function () {
    const file = path.join(dir, "plugin/seen.tsv");
    fs.rmSync(file);
    execFileSync("mkfifo", [file]);
    assert.deepEqual((await call("/api/admin/overview", { headers: asAdmin() })).data.seen, []);
    fs.rmSync(file);
    fs.symlinkSync("/etc/passwd", file);
    assert.deepEqual((await call("/api/admin/overview", { headers: asAdmin() })).data.seen, []);
});

test("half-sent requests are closed", async function () {
    const sockets = Array.from({ length: 50 }, function () {
        const socket = net.connect(port, "127.0.0.1");
        socket.on("error", function () { });
        socket.resume();
        socket.write("POST /api/requests HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: 100\r\n\r\n{");
        return socket;
    });
    await new Promise(function (resolve) { setTimeout(resolve, 19_000); });
    assert.equal(sockets.filter(function (socket) { return !socket.closed; }).length, 0);
});
