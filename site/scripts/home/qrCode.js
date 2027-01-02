/*a button that turns into a qr code: its squares fly out of the button and land in their place (shared)*/
const qrTime = 1150;
const qrLevels = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const qrBlocks = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
const qrMasks = [
    function (x, y) { return (x + y) % 2 === 0; },
    function (x, y) { return y % 2 === 0; },
    function (x) { return x % 3 === 0; },
    function (x, y) { return (x + y) % 3 === 0; },
    function (x, y) { return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; },
    function (x, y) { return x * y % 2 + x * y % 3 === 0; },
    function (x, y) { return (x * y % 2 + x * y % 3) % 2 === 0; },
    function (x, y) { return ((x + y) % 2 + x * y % 3) % 2 === 0; }
];

function qrMultiply(a, b) {
    let result = 0;
    for (let bit = 7; bit >= 0; bit--) {
        result = (result << 1) ^ ((result >>> 7) * 0x11d);
        result ^= ((b >>> bit) & 1) * a;
    }
    return result;
}

// the extra bytes that repair a code that is hard to read
function qrRepair(data, count) {
    const divisor = new Array(count).fill(0), rest = new Array(count).fill(0);
    divisor[count - 1] = 1;
    for (let round = 0, root = 1; round < count; round++, root = qrMultiply(root, 2)) {
        for (let index = 0; index < count; index++) {
            divisor[index] = qrMultiply(divisor[index], root);
            if (index + 1 < count) divisor[index] ^= divisor[index + 1];
        }
    }
    data.forEach(function (byte) {
        const factor = byte ^ rest.shift();
        rest.push(0);
        divisor.forEach(function (part, index) { rest[index] ^= qrMultiply(part, factor); });
    });
    return rest;
}

// how many bytes fit in a version
function qrRoom(version) {
    let room = (16 * version + 128) * version + 64;
    if (version >= 2) {
        const marks = Math.floor(version / 7) + 2;
        room -= (25 * marks - 10) * marks - 55 + (version >= 7 ? 36 : 0);
    }
    return Math.floor(room / 8);
}

// the text as bytes, with the repair bytes mixed in
function qrBytes(text, version) {
    const bytes = [...new TextEncoder().encode(text)], bits = [];
    const blocks = qrBlocks[version], level = qrLevels[version], room = qrRoom(version), space = (room - level * blocks) * 8;
    function push(value, length) { for (let bit = length - 1; bit >= 0; bit--) bits.push((value >>> bit) & 1); }
    push(4, 4);
    push(bytes.length, version < 10 ? 8 : 16);
    bytes.forEach(function (byte) { push(byte, 8); });
    push(0, Math.min(4, space - bits.length));
    push(0, (8 - bits.length % 8) % 8);
    for (let fill = 0xec; bits.length < space; fill ^= 0xec ^ 0x11) push(fill, 8);
    const data = [];
    for (let index = 0; index < bits.length; index += 8) data.push(parseInt(bits.slice(index, index + 8).join(""), 2));

    const short = blocks - room % blocks, length = Math.floor(room / blocks), parts = [], words = [];
    for (let block = 0, start = 0; block < blocks; block++) {
        const part = data.slice(start, start + length - level + (block < short ? 0 : 1));
        start += part.length;
        const repair = qrRepair(part, level);
        if (block < short) part.push(0);
        parts.push([...part, ...repair]);
    }
    for (let index = 0; index < parts[0].length; index++) {
        parts.forEach(function (part, block) { if (index !== length - level || block >= short) words.push(part[index]); });
    }
    return words;
}

// how hard a pattern is to read, lower is better
function qrPenalty(cells, size) {
    let penalty = 0, dark = 0;
    for (let y = 0; y < size; y++) {
        let runX = 1, runY = 1;
        for (let x = 0; x < size; x++) {
            dark += cells[y * size + x];
            if (!x) continue;
            if (cells[y * size + x] === cells[y * size + x - 1]) runX++;
            else { penalty += runX >= 5 ? runX - 2 : 0; runX = 1; }
            if (cells[x * size + y] === cells[(x - 1) * size + y]) runY++;
            else { penalty += runY >= 5 ? runY - 2 : 0; runY = 1; }
            if (y && cells[y * size + x] === cells[y * size + x - 1] && cells[y * size + x] === cells[(y - 1) * size + x] && cells[y * size + x] === cells[(y - 1) * size + x - 1]) penalty += 3;
        }
        penalty += (runX >= 5 ? runX - 2 : 0) + (runY >= 5 ? runY - 2 : 0);
    }
    return penalty + Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
}

// a text as a square of dark and light cells
function makeQr(text) {
    const length = new TextEncoder().encode(text).length;
    let version = 1;
    while (version < 10 && 12 + (version < 10 ? 0 : 8) + length * 8 > (qrRoom(version) - qrLevels[version] * qrBlocks[version]) * 8) version++;
    const size = version * 4 + 17, cells = new Uint8Array(size * size), fixed = new Uint8Array(size * size), words = qrBytes(text, version);
    function set(x, y, isDark) {
        if (x < 0 || y < 0 || x >= size || y >= size) return;
        cells[y * size + x] = isDark ? 1 : 0;
        fixed[y * size + x] = 1;
    }
    for (let index = 0; index < size; index++) {
        set(6, index, index % 2 === 0);
        set(index, 6, index % 2 === 0);
    }
    [[3, 3], [size - 4, 3], [3, size - 4]].forEach(function ([cx, cy]) {
        for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
            const ring = Math.max(Math.abs(dx), Math.abs(dy));
            set(cx + dx, cy + dy, ring !== 2 && ring !== 4);
        }
    });
    if (version > 1) {
        const marks = Math.floor(version / 7) + 2, step = Math.ceil((version * 4 + 4) / (marks * 2 - 2)) * 2, places = [6];
        for (let place = size - 7; places.length < marks; place -= step) places.splice(1, 0, place);
        places.forEach(function (cx, column) {
            places.forEach(function (cy, row) {
                if ((!column && !row) || (!column && row === marks - 1) || (column === marks - 1 && !row)) return;
                for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
            });
        });
    }
    function writeFormat(target, mask) {
        let rest = mask;
        for (let round = 0; round < 10; round++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
        const code = ((mask << 10) | rest) ^ 0x5412;
        function write(x, y, bit) {
            target[y * size + x] = (code >>> bit) & 1;
            fixed[y * size + x] = 1;
        }
        for (let bit = 0; bit <= 5; bit++) write(8, bit, bit);
        write(8, 7, 6);
        write(8, 8, 7);
        write(7, 8, 8);
        for (let bit = 9; bit < 15; bit++) write(14 - bit, 8, bit);
        for (let bit = 0; bit < 8; bit++) write(size - 1 - bit, 8, bit);
        for (let bit = 8; bit < 15; bit++) write(8, size - 15 + bit, bit);
        target[(size - 8) * size + 8] = fixed[(size - 8) * size + 8] = 1;
    }
    writeFormat(cells, 0);
    if (version >= 7) {
        let rest = version;
        for (let round = 0; round < 12; round++) rest = (rest << 1) ^ ((rest >>> 11) * 0x1f25);
        for (let bit = 0; bit < 18; bit++) {
            const isDark = (((version << 12) | rest) >>> bit) & 1, far = size - 11 + bit % 3, near = Math.floor(bit / 3);
            set(far, near, isDark);
            set(near, far, isDark);
        }
    }
    let bit = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
        if (right === 6) right = 5;
        for (let row = 0; row < size; row++) for (let side = 0; side < 2; side++) {
            const x = right - side, y = (right + 1) & 2 ? row : size - 1 - row;
            if (fixed[y * size + x] || bit >= words.length * 8) continue;
            cells[y * size + x] = (words[bit >>> 3] >>> (7 - (bit & 7))) & 1;
            bit++;
        }
    }
    const best = qrMasks.map(function (mask, number) {
        const masked = cells.slice();
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y * size + x] && mask(x, y)) masked[y * size + x] ^= 1;
        writeFormat(masked, number);
        return { cells: masked, penalty: qrPenalty(masked, size) };
    }).sort(function (a, b) { return a.penalty - b.penalty; })[0];
    return { size: size, cells: best.cells };
}

// the full screen the code is shown on
const qrScreen = document.createElement("div");
const qrCanvas = document.createElement("canvas");
const qrContext = qrCanvas.getContext("2d");
const qrText = document.createElement("p");
const qrClose = document.createElement("button");
const qrWords = document.createElement("div");
let qrButton = null, qrPieces = [], qrSize = 0, qrAmount = 0, qrGoal = 0, qrTimer = null, qrLook = null, qrBack = null;

qrScreen.className = "qr-screen";
qrScreen.hidden = true;
qrScreen.setAttribute("role", "dialog");
qrScreen.setAttribute("aria-modal", "true");
qrCanvas.setAttribute("role", "img");
qrClose.type = "button";
qrClose.className = "qr-close";
qrWords.className = "qr-words";
qrWords.append(qrText, qrClose);
qrScreen.append(qrCanvas, qrWords);
document.body.append(qrScreen);

// soft at both ends, longest in the middle
function qrEase(value) { return value * value * (3 - 2 * value); }

// half the pixels of a sharp phone, squares stay just as sharp
function qrRatio() {
    const ratio = window.devicePixelRatio || 1;
    return ratio > 2 ? ratio / 2 : ratio;
}

// where everything comes, once for the whole animation
function measureQr() {
    const width = qrScreen.clientWidth, height = qrScreen.clientHeight, ratio = qrRatio();
    const wide = Math.round(width * ratio), tall = Math.round(height * ratio);
    if (qrCanvas.width !== wide || qrCanvas.height !== tall) {
        qrCanvas.width = wide;
        qrCanvas.height = tall;
    }
    // whole pixels, so the squares stay sharp
    const cell = Math.max(2, Math.floor(Math.min(width * 0.68, height * 0.46, 400) * ratio / qrSize));
    const left = Math.round((wide - cell * qrSize) / 2), top = Math.round(tall * 0.44 - cell * qrSize / 2);
    const from = qrButton.getBoundingClientRect(), startX = (from.left + from.width / 2) * ratio, startY = (from.top + from.height / 2) * ratio;
    // the light square under the code has the empty edge that a phone needs
    const edge = cell * 3, look = getComputedStyle(qrScreen);
    qrLook = { wide, tall, cell, left, top, startX, startY, edge, paper: look.getPropertyValue("--qr-paper"), ink: look.getPropertyValue("--qr-ink") };
    qrScreen.style.setProperty("--qr-end", (top + cell * qrSize + edge) / ratio + "px");
}

// what moves behind it can rest
function tellQr(isOpen) { document.dispatchEvent(new CustomEvent("qrchange", { detail: { isOpen: isOpen } })); }

function drawQr() {
    const { wide, tall, cell, left, top, startX, startY, edge, paper, ink } = qrLook;
    // it grows out of the button and shrinks back into it
    const grown = qrEase(clamp((qrAmount - 0.08) / 0.32)), side = Math.round((cell * qrSize + edge * 2) * grown);
    const middleX = startX + (left + cell * qrSize / 2 - startX) * grown, middleY = startY + (top + cell * qrSize / 2 - startY) * grown;
    const plate = [Math.round(middleX - side / 2), Math.round(middleY - side / 2), side, side];
    qrContext.setTransform(1, 0, 0, 1, 0, 0);
    qrContext.clearRect(0, 0, wide, tall);
    qrContext.fillStyle = paper;
    qrContext.fillRect(...plate);
    // light on the way there, dark on the light square
    [[ink, false], [paper, true]].forEach(function ([color, isOutside]) {
        qrContext.save();
        qrContext.beginPath();
        qrContext.rect(...plate);
        if (isOutside) qrContext.rect(0, 0, wide, tall);
        qrContext.clip("evenodd");
        qrContext.fillStyle = color;
        drawPieces(cell, left, top, startX, startY);
        qrContext.restore();
    });
}

function drawPieces(cell, left, top, startX, startY) {
    qrPieces.forEach(function (piece) {
        const way = qrEase(clamp((qrAmount - 0.12 - piece.late * 0.4) / 0.48));
        const endX = left + (piece.x + 0.5) * cell, endY = top + (piece.y + 0.5) * cell;
        if (way === 1) return qrContext.fillRect(endX - cell / 2, endY - cell / 2, cell, cell);
        if (way === 0) return;
        const bendX = startX + (endX - startX) * (0.6 + piece.bend * 0.9), bendY = startY + (endY - startY) * (0.15 + piece.bend * 0.3), back = 1 - way;
        const x = back * back * startX + 2 * back * way * bendX + way * way * endX, y = back * back * startY + 2 * back * way * bendY + way * way * endY;
        const angle = Math.atan2(back * (bendY - startY) + way * (endY - bendY), back * (bendX - startX) + way * (endX - bendX)) * (1 - qrEase(clamp(way * 2 - 1)));
        const square = qrEase(clamp((way - 0.5) * 2)), long = cell * (2.4 - 1.4 * square) * Math.min(1, way * 4), thin = cell * (0.45 + 0.55 * square);
        qrContext.setTransform(Math.cos(angle), Math.sin(angle), -Math.sin(angle), Math.cos(angle), x, y);
        qrContext.fillRect(-long / 2, -thin / 2, long, thin);
        qrContext.setTransform(1, 0, 0, 1, 0, 0);
    });
}

const qrLoop = makeLoop(function (now, frames) {
    const step = frames * 16.7 / qrTime;
    qrAmount = clamp(qrAmount + (qrGoal > qrAmount ? step : -step * 1.25));
    drawQr();
    qrScreen.classList.toggle("is-ready", qrGoal === 1 && qrAmount > 0.85);
    // on the way out the circle closes once everything is back in the button
    if (!qrGoal && qrAmount < 0.16 && qrScreen.classList.contains("is-open")) endQr();
    return qrAmount !== qrGoal;
});

// the circle closes and the button swallows it with a small bounce
function endQr() {
    qrScreen.classList.remove("is-open");
    qrTimer = setTimeout(function () {
        qrScreen.hidden = true;
        tellQr(false);
        qrButton.animate([{ scale: 1 }, { scale: 0.82, offset: 0.3 }, { scale: 1.08, offset: 0.65 }, { scale: 1 }], { duration: 420, easing: "ease-out" });
    }, 330);
}

function openQr(button) {
    clearTimeout(qrTimer);
    const code = makeQr(button.dataset.qr), box = button.getBoundingClientRect();
    const x = box.left + box.width / 2, y = box.top + box.height / 2;
    qrButton = button;
    qrSize = code.size;
    qrPieces = [];
    code.cells.forEach(function (isDark, index) {
        if (isDark) qrPieces.push({ x: index % code.size, y: Math.floor(index / code.size), late: (1 - Math.floor(index / code.size) / code.size) * 0.8 + Math.random() * 0.2, bend: Math.random() });
    });
    qrText.textContent = button.dataset.qrText;
    qrClose.textContent = button.dataset.qrClose;
    qrCanvas.setAttribute("aria-label", button.dataset.qr);
    qrScreen.setAttribute("aria-label", button.dataset.qrText);
    qrScreen.style.setProperty("--qr-at", `${x}px ${y}px`);
    qrScreen.style.setProperty("--qr-reach", Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 4 + "px");
    qrScreen.hidden = false;
    document.querySelector(".sheet").inert = true;
    qrScreen.getBoundingClientRect();
    qrScreen.classList.add("is-open");
    qrClose.focus({ preventScroll: true });
    qrGoal = 1;
    measureQr();
    tellQr(true);
    qrLoop.wake();
    // escape, and the back button of a phone
    if (!window.CloseWatcher) return;
    qrBack = new CloseWatcher();
    qrBack.onclose = closeQr;
}

function closeQr() {
    if (!qrGoal) return;
    qrGoal = 0;
    if (qrBack) qrBack.destroy();
    document.querySelector(".sheet").inert = false;
    qrScreen.classList.remove("is-ready");
    qrButton.focus({ preventScroll: true });
    qrLoop.wake();
}

document.querySelectorAll("[data-qr]").forEach(function (button) {
    button.addEventListener("click", function () { openQr(button); });
});
qrScreen.addEventListener("click", closeQr);
document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeQr(); });
window.addEventListener("resize", function () {
    if (qrScreen.hidden) return;
    measureQr();
    qrLoop.wake();
});
