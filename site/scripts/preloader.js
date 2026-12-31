/*the world that loads before the page shows, once per browser*/
const coverNumber = document.querySelector("#cover-number");
const coverDigits = coverNumber.querySelector("span");
const coverStage = document.querySelector("#cover-stage");
const loadStages = [[0, "Generating world"], [0.35, "Building terrain"], [0.75, "Joining server"], [1, "Done!"]];
const preloaderSeenKey = "worldSeen";
const loadTime = 2200;
const maximumTime = 4000;
const fallTime = 900;
const mapSide = 21; // chunks
const blockColors = ["#2b1f16", "#32241a", "#3a2a1e", "#241a13", "#40332a"];
const chunkSteps = ["#1c1e25", "#3d404a", "#6d717c"];
const landColors = { water: ["#2f56b0", "#3763c4"], sand: ["#d3c48b", "#c9b97e"], grass: ["#5c9a3a", "#66a842", "#549036"], trees: ["#2f6a26", "#28601f"], stone: ["#8b8d90", "#7d7f83"] };
const wall = { size: 0, order: [], shades: [], picture: null };
let chunks = [];
let isPageLoaded = document.readyState === "complete";

window.addEventListener("load", function () { isPageLoaded = true; });

// never shows it again in this browser
function rememberPreloader() {
    try {
        sessionStorage.setItem(preloaderSeenKey, "true");
    } catch (error) { }
    try {
        localStorage.setItem(preloaderSeenKey, "true");
    } catch (error) { }
}

// how far a value is between two others, 0 to 1
function part(value, from, to) {
    return clamp((value - from) / (to - from));
}

function pick(list) {
    return list[Math.floor(Math.random() * list.length)];
}

// one dirt block of 16 by 16 pixels
function drawDirt() {
    const block = document.createElement("canvas"), context = block.getContext("2d");
    block.width = 16;
    block.height = 16;
    for (let index = 0; index < 256; index++) {
        context.fillStyle = pick(blockColors);
        context.fillRect(index % 16, Math.floor(index / 16), 1, 1);
    }
    return block;
}

// a small world: its land, and when every chunk loads, the middle first
function makeWorld() {
    const middle = (mapSide - 1) / 2, turn = Math.random() * 6.28;
    chunks = Array.from({ length: mapSide * mapSide }, function (nothing, index) {
        const x = index % mapSide - middle, y = Math.floor(index / mapSide) - middle;
        const height = Math.sin(x * 0.42 + turn) + Math.cos(y * 0.38 - turn) + Math.sin((x + y) * 0.27 + turn * 2) * 0.7 + Math.random() * 0.25;
        const land = height < -0.75 ? "water" : height < -0.45 ? "sand" : height < 0.7 ? "grass" : height < 1.6 ? "trees" : "stone";
        return { x: x + middle, y: y + middle, color: pick(landColors[land]), start: Math.hypot(x, y) / Math.hypot(middle, middle) * 0.68 + Math.random() * 0.14 };
    });
}

// the wall of dirt; the blocks fall when the world is ready, the lowest first
function drawWall(size, gone) {
    const pixel = Math.max(Math.round(Math.min(size.width, size.height) / 8 / 16), 1), block = pixel * 16;
    const columns = Math.ceil(size.width / block), rows = Math.ceil(size.height / block);
    if (wall.order.length !== columns * rows || wall.size !== block) {
        wall.size = block;
        wall.picture = wall.picture || drawDirt();
        wall.order = Array.from({ length: columns * rows }, Math.random);
        wall.shades = Array.from({ length: columns * rows }, function () { return Math.random() * 0.22; });
    }
    coverContext.imageSmoothingEnabled = false;
    coverContext.fillStyle = "#000";
    wall.order.forEach(function (own, index) {
        const column = index % columns, row = Math.floor(index / columns);
        const wait = (rows - 1 - row) / Math.max(rows - 1, 1) * 0.42 + own * 0.14;
        const fall = part(gone, wait, wait + 0.44);
        const top = row * block + Math.round(fall * fall * size.height * 1.1 / pixel) * pixel;
        if (top >= size.height) return;
        coverContext.drawImage(wall.picture, column * block, top, block, block);
        coverContext.globalAlpha = wall.shades[index];
        coverContext.fillRect(column * block, top, block, block);
        coverContext.globalAlpha = 1;
    });
}

// one moment: how much of the world is loaded and how far the wall is gone
function drawLoading(loaded, gone) {
    const size = sizeCover(), ratio = size.width / window.innerWidth;
    const cell = Math.max(Math.floor(Math.min(size.width * 0.62, size.height * 0.46) / mapSide), 2), side = cell * mapSide;
    const left = Math.round((size.width - side) / 2), fall = part(gone, 0, 0.6);
    const top = Math.round((size.height - side) / 2 + fall * fall * size.height);
    const line = Math.max(Math.round(2 * ratio), 1);

    function box(color, x, y, width, height) {
        coverContext.fillStyle = color;
        coverContext.fillRect(x, y, width, height);
    }

    coverContext.globalAlpha = 1;
    coverContext.clearRect(0, 0, size.width, size.height);
    drawWall(size, gone);
    if (fall === 1) return;
    coverNumber.style.setProperty("--map", side / ratio + "px");

    box("#000", left - line * 2, top - line * 2, side + line * 4, side + line * 4);
    chunks.forEach(function (chunk) {
        const step = Math.floor(part(loaded, chunk.start, chunk.start + 0.18) * 4);
        if (step) box(step === 4 ? chunk.color : chunkSteps[step - 1], left + chunk.x * cell, top + chunk.y * cell, cell, cell);
    });

    // the bar under it, filled like experience
    const barTop = top + side + Math.round(18 * ratio), barHeight = Math.round(10 * ratio);
    box("#000", left - line * 2, barTop - line, side + line * 4, barHeight + line * 2);
    box("#2c2f39", left - line, barTop, side + line * 2, barHeight);
    const filled = Math.round((side + line * 2) * loaded);
    box("#5fae3f", left - line, barTop, filled, barHeight);
    box("#97dc6f", left - line, barTop, filled, line);
    box("#33691f", left - line, barTop + barHeight - line, filled, line);
}

// loading comes in pieces: size, start and length
const loadPieces = [[0.9, 0, 0.2], [0.5, 0.12, 0.1], [1.4, 0.24, 0.22], [0.6, 0.42, 0.12], [1.2, 0.5, 0.2], [0.8, 0.68, 0.14], [0.6, 0.88, 0.12]];
const loadTotal = loadPieces.reduce(function (sum, piece) { return sum + piece[0]; }, 0);

// how much is loaded at a moment, 0 to 1
function loadedAt(time) {
    if (time >= 1) return 1;
    return loadPieces.reduce(function (sum, piece) {
        return sum + piece[0] * easeInOut(part(time, piece[1], piece[1] + piece[2]));
    }, 0) / loadTotal;
}

// counts to 100 and waits at 95 until the page is loaded
function playPreloader() {
    const start = performance.now();
    let progress = 0;

    const loop = makeLoop(function (now, frames) {
        const isReady = isPageLoaded || now - start >= maximumTime;
        const wanted = Math.min(loadedAt((now - start) / loadTime), isReady ? 1 : 0.95);
        progress = Math.max(progress, Math.min(wanted, progress + frames * 0.03));
        drawLoading(progress, 0);
        coverDigits.textContent = Math.round(progress * 100);
        coverStage.textContent = loadStages.findLast(function (stage) { return progress >= stage[0]; })[1];
        if (progress < 1) return true;
        rememberPreloader();
        coverNumber.classList.remove("is-counting");
        uncoverPage(function (amount) { drawLoading(1, amount); }, fallTime);
        return false;
    });

    makeWorld();
    drawLoading(0, 0);
    pageTransition.classList.add("is-covering");
    coverNumber.classList.add("is-counting");
    loop.wake();
}

if (!htmlElement.classList.contains("is-loading")) {
    rememberPreloader();
} else {
    playPreloader();
}
