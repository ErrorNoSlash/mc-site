/*small tools for input nobody vouches for: other programs' files, other servers' answers, addresses*/

import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";

// reads a plain file up to maxBytes; null for a missing, too big or strange one (a link, a pipe)
export function readUntrustedFile(file, maxBytes) {
    let handle;
    try {
        handle = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
        const info = fs.fstatSync(handle);
        if (!info.isFile() || info.size > maxBytes) return null;
        const buffer = Buffer.alloc(info.size);
        const length = fs.readSync(handle, buffer, 0, info.size, 0);
        return buffer.toString("utf8", 0, length);
    } catch {
        return null;
    } finally {
        if (handle !== undefined) fs.closeSync(handle);
    }
}

// written to a new file first and flushed, so a power cut leaves the old or the new one, never half
export function writeAtomic(file, text, { mode = 0o600, mtimeMs } = {}) {
    const temporary = `${file}.${process.pid}.tmp`;
    // O_SYNC: every write is on the disk when it returns
    const { O_WRONLY, O_CREAT, O_TRUNC, O_SYNC } = fs.constants;
    const handle = fs.openSync(temporary, O_WRONLY | O_CREAT | O_TRUNC | O_SYNC, mode);
    try {
        fs.writeFileSync(handle, text);
    } finally {
        fs.closeSync(handle);
    }
    fs.chmodSync(temporary, mode);
    if (mtimeMs) fs.utimesSync(temporary, mtimeMs / 1000, mtimeMs / 1000);
    fs.renameSync(temporary, file);
}

// the answer of another server, cut off above maxBytes
export async function readAnswer(response, maxBytes) {
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
        size += chunk.length;
        if (size > maxBytes) throw new Error("answer too large");
        chunks.push(chunk);
    }
    return Buffer.concat(chunks);
}

export async function readJsonAnswer(response, maxBytes) {
    return JSON.parse((await readAnswer(response, maxBytes)).toString("utf8"));
}

// one line of plain text: no control characters, and nothing invisible or that turns text around
export function oneLine(value, maxLength) {
    return String(value ?? "")
        .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ")
        .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, "")
        .replace(/\s+/g, " ").trim().slice(0, maxLength);
}

// an address as it is counted: IPv4 whole, IPv6 per /64, because one home has a whole /64
export function addressGroup(ip) {
    if (!net.isIPv6(ip)) return ip;
    const [head, tail] = ip.split("%")[0].toLowerCase().split("::");
    const start = head ? head.split(":") : [];
    const end = tail ? tail.split(":") : [];
    const zeros = tail === undefined ? [] : Array(Math.max(0, 8 - start.length - end.length)).fill("0");
    return [...start, ...zeros, ...end].slice(0, 4).map(function (part) { return parseInt(part, 16).toString(16); }).join(":") + "::/64";
}

export function sameText(given, expected) {
    const hash = function (text) { return crypto.createHash("sha256").update(String(text)).digest(); };
    return crypto.timingSafeEqual(hash(given), hash(expected));
}

const keys = new Map();

// a separate key per purpose, slow to make, so nobody can work back to the token from a signature
export function keyFor(purpose, token) {
    const id = `${purpose}\n${token}`;
    if (!keys.has(id)) keys.set(id, crypto.scryptSync(token, `mc-whitelist:${purpose}`, 32));
    return keys.get(id);
}
