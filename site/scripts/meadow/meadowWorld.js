/*builds the meadow for meadowScene.js: every blade, flower, cloud and hill as a list of blocks*/
const meadowEye = 1;
const meadowBlock = 0.072;
const meadowTableHorizon = 0.47;
const meadowCloudDepth = 40;
const meadowKinds = { grass: 0, flower: 1, dirt: 2, cloud: 3, leaf: 4, log: 5, bush: 6 };
const meadowParts = 6; // the world is a round of parts, each a view of its own
const treeBlock = 0.62;

function hexColor(text) {
    const number = parseInt(text.slice(1), 16);
    return [(number >> 16 & 255) / 255, (number >> 8 & 255) / 255, (number & 255) / 255];
}

const meadowColors = {
    grassDark: hexColor("#46200C"), grassMid: hexColor("#8E3E12"), grassLight: hexColor("#BC561A"), grassTip: hexColor("#DC7A2E"),
    stem: hexColor("#4A8C24"), leaf: hexColor("#2C5A16"), dirt: hexColor("#74491E")
};
// the leaves of the trees, dark and light
const treeLeaves = [["#3A6A34", "#477C3E"], ["#C4581A", "#D8702A"], ["#A02C22", "#B83C2C"], ["#D09A2A", "#DCAC3C"], ["#4F8038", "#5E9044"], ["#CC6420", "#DE8030"]];
const flowerColors = ["#E0402C", "#F08030", "#F0B23A", "#C8341E", "#F2E6D2", "#7E9A34", "#F6F0EA", "#F2C83A"];

// flowers: x, head, size, foot, petals, centre
const bigFlowers = [
    [0.118, 0.655, 0.04, 0.735, "#D8352A", "#F08030"], [0.03, 0.69, 0.036, 0.765, "#F07A30", "#F2C83A"],
    [0.3, 0.728, 0.05, 0.83, "#F6F0EE", "#F2C83A"], [0.847, 0.69, 0.022, 0.745, "#D8352A", "#F2C83A"],
    [0.905, 0.655, 0.038, 0.74, "#E0402C", "#F2C83A"], [0.935, 0.74, 0.046, 0.85, "#F6B83A", "#E09A2A"],
    [0.69, 0.79, 0.07, 0.975, "#FFF4EC", "#F4C24A"]
];
const frontFlowers = [[0.45, 1, 0.068, 1.16, "#F2E6D2", "#F2C83A"], [0.95, 0.965, 0.068, 1.16, "#F6C040", "#E09A2A"]];
const smallFlowers = [
    [0.075, 0.603, 0.018, 0.64, "#F0B23A", "#F2C83A"], [0.45, 0.598, 0.021, 0.64, "#F4F0EA", "#F2C83A"],
    [0.67, 0.603, 0.018, 0.642, "#D83030", "#F2C83A"], [0.63, 0.632, 0.019, 0.672, "#F4F0EA", "#F2C83A"],
    [0.2, 0.62, 0.018, 0.66, "#F08030", "#F2C83A"], [0.88, 0.598, 0.016, 0.632, "#F2E6D2", "#F2C83A"],
    [0.94, 0.62, 0.016, 0.655, "#F2C83A", "#E86A2A"], [0.61, 0.567, 0.012, 0.592, "#E86A2A", "#F2C83A"],
    [0.4, 0.575, 0.013, 0.6, "#7E9A34", "#F2C83A"]
];

// clouds: blocks as left, top, right, bottom around an anchor
const cloudShapes = [
    { anchor: 1, color: "#F8D4B8", blocks: [[0.83, 0.024, 1.04, 0.127], [0.74, 0.078, 0.8, 0.098], [0.69, 0.098, 0.83, 0.127], [0.615, 0.122, 0.82, 0.18], [0.82, 0.122, 0.995, 0.17], [0.67, 0.17, 0.99, 0.21]] },
    { anchor: 0.3, color: "#F4B0BA", blocks: [[0.19, 0.255, 0.415, 0.288], [0.235, 0.243, 0.3, 0.256], [0.27, 0.232, 0.37, 0.256], [0.36, 0.246, 0.4, 0.256]] },
    { anchor: 0.83, color: "#FAF2F2", blocks: [[0.7, 0.318, 0.965, 0.352], [0.72, 0.308, 0.79, 0.319], [0.76, 0.296, 0.86, 0.319], [0.86, 0.302, 0.93, 0.319], [0.93, 0.311, 0.952, 0.319]] }
];
// more clouds for wide windows
const wideClouds = [[1, 2, 0.5, -0.13, 0.8], [1.5, 1, 0.66, 0.05, 0.9], [2.2, 2, 0.18, -0.18, 0.7]];

function mixColors(from, to, amount) {
    return from.map(function (value, index) { return value + (to[index] - value) * amount; });
}

function shadeColor(color, amount) {
    return color.map(function (value) { return value * amount; });
}

// the same random numbers every time, so the meadow never changes
function seededRandom(seed) {
    let state = seed;
    return function () {
        state = state + 0x6d2b79f5 | 0;
        let value = Math.imul(state ^ state >>> 15, 1 | state);
        value = value + Math.imul(value ^ value >>> 7, 61 | value) ^ value;
        return ((value ^ value >>> 14) >>> 0) / 4294967296;
    };
}

// how wide the camera looks, narrower in wide windows
function meadowView(aspect) {
    const amount = clamp((aspect - 0.6) / 1.4);
    return (50 - 14 * amount * amount * (3 - 2 * amount)) * Math.PI / 180;
}

// oak bark, 16 by 64 pixels: brown wood with long dark grooves and light ridges in it, and how high each of them is
const barkColors = { groove: ["#392B1B", "#40311F", "#4B3B26"], wood: ["#634D2D", "#6A5433", "#705B39", "#7B6140"], ridge: ["#977748", "#9F7D4D"] };
const barkHeights = { groove: 0, wood: 150, ridge: 255 };
const barkGrooves = [0.3, 0.12, 0.55, 0.15, 0.1, 0.2, 0.6, 0.15, 0.1, 0.65, 0.12, 0.35, 0.6, 0.1, 0.65, 0.2];
function drawBark() {
    const random = seededRandom(41), pixels = new Uint8Array(16 * 64 * 4);
    let beside = [];
    barkGrooves.forEach(function (grooves, column) {
        const kinds = [];
        let kind = "wood", left = 0, color;
        for (let row = 0; row < 64; row++) {
            if (left-- <= 0) {
                const chance = random();
                if (kind !== "wood" && chance < 0.75) kind = "wood";
                else kind = chance < grooves ? "groove" : chance > 0.7 + grooves * 0.25 ? "ridge" : "wood";
                left = kind === "wood" ? Math.floor(random() * 3) : 1 + Math.floor(random() * (kind === "groove" ? 6 : 4));
                color = "";
            }
            // two grooves or ridges never touch, that would make a big patch
            if (kind !== "wood" && beside[row] === kind) {
                kind = "wood";
                color = "";
            }
            kinds.push(kind);
            const tones = barkColors[kind];
            if (!color || random() < 0.35) color = tones[Math.floor(random() * tones.length)];
            pixels.set([...hexColor(color).map(function (value) { return value * 255; }), barkHeights[kind]], (row * 16 + column) * 4);
        }
        beside = kinds;
    });
    return pixels;
}

// the ridges of the bark as strips: column, first row, how long and the color
const barkStrips = (function () {
    const pixels = drawBark(), strips = [];
    for (let column = 0; column < 16; column++) for (let row = 0; row < 64; row++) {
        const at = (row * 16 + column) * 4;
        if (pixels[at + 3] !== barkHeights.ridge) continue;
        const last = strips[strips.length - 1];
        // a strip ends with its log
        if (last && last.column === column && last.row + last.tall === row && row % 16) last.tall += 1;
        else strips.push({ column: column, row: row, tall: 1, color: [...pixels.subarray(at, at + 3)].map(function (value) { return value / 255; }) });
    }
    return strips;
})();
const barkDepth = 26; // further away the bark is flat

// oak leaves, 16 by 16 pixels: small leaves on top of each other, holes between them
const leafShapes = [
    [[0, 0], [1, 0], [1, 1], [2, 1]], [[1, 0], [0, 1], [1, 1], [0, 2]], [[0, 0], [0, 1], [1, 1], [1, 2]],
    [[0, 1], [1, 0], [1, 1], [2, 0]], [[0, 0], [1, 0], [0, 1]], [[1, 0], [0, 1], [1, 1]]
];
function drawLeaves() {
    const random = seededRandom(23), pixels = new Uint8Array(16 * 16 * 4).fill(255), count = 90;
    for (let index = 0; index < 256; index++) pixels.set([92, 92, 92, 0], index * 4);
    for (let index = 0; index < count; index++) {
        const left = Math.floor(random() * 16), top = Math.floor(random() * 16);
        const light = 96 + index / count * 92 + random() * 30;
        leafShapes[Math.floor(random() * leafShapes.length)].forEach(function (pixel, step) {
            const shade = Math.round(light * (step === 0 ? 1.14 : 1 - step * 0.07));
            pixels.set([shade, shade, shade, 255], ((top + pixel[1]) % 16 * 16 + (left + pixel[0]) % 16) * 4);
        });
    }
    return pixels;
}

// the bush that sticks out of a block of leaves, like "Better Leaves" by Motschen: the leaves twice as big, with a ragged round edge
function drawBush() {
    const leaves = drawLeaves(), random = seededRandom(5), pixels = new Uint8Array(32 * 32 * 4);
    for (let row = 0; row < 32; row++) for (let column = 0; column < 32; column++) {
        const from = ((row + 8) % 16 * 16 + (column + 8) % 16) * 4;
        // between a circle and a square, the last pixels come loose
        const far = Math.pow(Math.pow(Math.abs(column - 15.5), 2.6) + Math.pow(Math.abs(row - 15.5), 2.6), 1 / 2.6);
        if (far < 9.6 + random() * 2.6) pixels.set(leaves.subarray(from, from + 4), (row * 32 + column) * 4);
    }
    return pixels;
}

// how the two planes of a bush are turned, in degrees
const bushTurns = [[22.5, -45], [45, -22.5], [22.5, -67.5], [-22.5, 67.5]];
const bushDepth = 52; // trees further away have no bushes

// one part of the round, as wide as it needs to be to touch the next
function buildMeadow(focal, height, horizon, part) {
    const aspect = 2 * focal * Math.tan(Math.PI / meadowParts);
    const random = seededRandom((7 + part) * 9973 + 17), pickBush = seededRandom(part + 1);
    const wide = Math.pow(Math.max(1, aspect / 0.5), 0.8);
    const flowerAmount = 0.3;
    const layers = { far: [], soft: [], near: [], clouds: [], trees: [], bushes: [] };
    const white = [1, 1, 1];

    // from a place on the screen to a place in the meadow
    function screenY(y) { return y <= meadowTableHorizon ? y * horizon / meadowTableHorizon : horizon + (y - meadowTableHorizon) * (1 - horizon) / (1 - meadowTableHorizon); }
    function depthAt(y) { return focal * meadowEye / Math.max(1e-4, y - horizon); }
    function worldX(x, depth) { return (x - aspect / 2) / focal * depth; }
    function halfWidth(depth) { return aspect / 2 / focal * depth; }
    function heightAt(y, depth) { return meadowEye - (y - horizon) / focal * depth; }
    function worldSize(size, depth) { return size / focal * depth; }

    const front = depthAt(1);
    function layerFor(depth) { return depth < front * 0.94 ? layers.near : depth < front * 1.3 ? layers.soft : layers.far; }

    // one block: centre, size, colour, tip, root, height, kind
    function put(layer, x, y, z, width, tall, deep, color, tip, rootX, rootZ, bendHeight, kind) {
        layer.push(x, y, z, width, tall, deep, color[0], color[1], color[2], tip, rootX, rootZ, bendHeight, kind);
    }

    function addBlade(layer, x, depth, size, count, isBright, ground) {
        const tone = isBright ? 0.3 + random() * 0.7 : random();
        const body = mixColors(meadowColors.grassMid, meadowColors.grassLight, 0.1 + tone * 0.6);
        const slant = (random() - 0.5) * 0.5;
        for (let index = 0; index < count; index++) {
            const amount = count > 1 ? index / (count - 1) : 1;
            let color = mixColors(meadowColors.grassDark, body, Math.min(1, 0.3 + amount * 1.1));
            if (index === count - 1) color = mixColors(color, meadowColors.grassTip, 0.55);
            else if (index === count - 2) color = mixColors(color, meadowColors.grassTip, 0.2);
            const chance = random();
            if (chance < 0.18) color = shadeColor(color, 0.78);
            else if (chance < 0.28) color = mixColors(color, meadowColors.grassTip, 0.35);
            const up = (index + 0.5) * size;
            put(layer, x + Math.round(index * slant) * size * 0.8, ground + up, -depth, size * 0.8, size, size * 0.35, color, amount, x, -depth, up, meadowKinds.grass);
        }
    }

    // grass, with a path through it
    const pathX = 0.07 * front, pathHalf = 0.17 * front, pathEnd = front / 0.39;
    const waveA = random() * 6.28, waveB = random() * 6.28;
    const pixels = focal * Math.min(height, 900);
    let depth = front * 0.6;
    while (depth < 48) {
        const size = meadowBlock * Math.max(1, depth / 14);
        const step = Math.max(0.8 * size * depth, 2 * depth * depth / pixels);
        const edge = halfWidth(depth) + size * 4;
        for (let x = -edge + random() * size * 1.5; x < edge; x += size * 1.5 * (0.6 + random() * 0.8)) {
            const place = depth + random() * step;
            const clump = 0.5 + 0.5 * Math.sin(x * 2.3 + place * 0.9 + waveA) * Math.sin(x * 0.7 - place * 1.7 + waveB);
            const tall = (0.22 + 0.1 * front / depth) * (0.55 + 0.45 * random()) * (0.7 + 0.6 * clump);
            let count = Math.max(1, Math.round(tall / size));
            if (place < pathEnd * (0.85 + random() * 0.3) && Math.abs(x - pathX) < pathHalf + (random() - 0.5) * 0.12 * front) {
                if (random() > 0.08) continue;
                count = 1 + Math.floor(random() * 2);
            }
            addBlade(layerFor(place), x, place, size, count, false, 0);
        }
        depth += step;
    }

    // big blurred blades along the bottom
    [[11, 0, 0.3, 0.72, 0.8], [8, 0.66, 1, 0.84, 0.9]].forEach(function (group) {
        const count = Math.round(group[0] * wide);
        for (let index = 0; index < count; index++) {
            const near = front * (0.5 + random() * 0.35);
            const across = group[1] + (group[2] - group[1]) * (index + random() * 0.8) / count;
            const size = worldSize(0.05 + random() * 0.03, near);
            const top = heightAt(screenY(group[3] + random() * (group[4] - group[3])), near);
            addBlade(layers.near, worldX(across * aspect, near), near, size, Math.max(3, Math.round(top / size)), true, 0);
        }
    });

    function addFlower(row, scale, hasLeaves) {
        const away = depthAt(screenY(row[3])), z = -away;
        const size = worldSize(row[2] * 0.5 * scale, away);
        const tall = Math.max(size * 1.5, heightAt(screenY(row[1]), away) - size * 0.5);
        const x = worldX(row[0] * aspect, away), petal = hexColor(row[4]);
        const layer = layerFor(away), stemWidth = size * 0.55;
        const count = Math.max(1, Math.round(tall / stemWidth)), step = tall / count;
        const stem = mixColors(meadowColors.stem, meadowColors.grassDark, random() * 0.25);
        for (let index = 0; index < count; index++) {
            const y = (index + 0.5) * step;
            put(layer, x, y, z, stemWidth, step, stemWidth, index % 2 ? shadeColor(stem, 0.9) : stem, 0, x, z, y, meadowKinds.flower);
        }
        if (hasLeaves && count > 2) {
            const low = Math.max(1, Math.floor(count * 0.3)), high = Math.max(low + 1, Math.floor(count * 0.55));
            [[-1, low], [1, high]].forEach(function (leaf) {
                const y = (leaf[1] + 0.5) * step;
                put(layer, x + leaf[0] * stemWidth * 1.05, y, z, stemWidth * 1.1, stemWidth * 0.9, stemWidth * 1.1, meadowColors.leaf, 0, x, z, y, meadowKinds.flower);
            });
            for (let index = -1; index < 2; index++) {
                const leafTall = stemWidth * (0.9 + random() * 1.4);
                put(layer, x + index * stemWidth * 1.15, leafTall / 2, z + (random() - 0.5) * stemWidth * 1.4, stemWidth * 1.1, leafTall, stemWidth * 1.1, shadeColor(meadowColors.leaf, 0.75 + random() * 0.3), 0, x, z, leafTall / 2, meadowKinds.flower);
            }
        }
        const head = tall + size * 0.5, reach = size * 0.8;
        [[-reach, 0, 0], [reach, 0, 0], [0, reach * 0.82, -reach * 0.57], [0, -reach * 0.82, reach * 0.57]].forEach(function (side) {
            put(layer, x + side[0], head + side[1], z + side[2], size, size, size, mixColors(petal, white, (random() - 0.5) * 0.12), 0, x, z, head, meadowKinds.flower);
        });
        put(layer, x, head + size * 0.05, z + size * 0.5, size * 0.75, size * 0.75, size * 0.75, hexColor(row[5]), 0, x, z, head, meadowKinds.flower);
    }

    function pickFlowerColor() { return flowerColors[Math.floor(random() * flowerColors.length)]; }

    bigFlowers.concat(frontFlowers).forEach(function (row) { addFlower(row, 2, true); });
    smallFlowers.forEach(function (row) { addFlower(row, 2.7, random() < 0.5); });
    const repeats = Math.floor(aspect / 0.9);
    for (let index = 1; index < repeats; index++) {
        const row = bigFlowers[index * 3 % bigFlowers.length];
        addFlower([(index + 0.4 + random() * 0.3) / (repeats + 1), row[1], row[2] * 0.8, row[3], row[4], row[5]], 2, true);
    }
    for (let index = 0; index < Math.round(16 * flowerAmount * wide); index++) {
        const head = 0.56 + random() * 0.12, color = pickFlowerColor();
        addFlower([random(), head, (0.011 + random() * 0.008) * (1 + (head - 0.56) * 4), head + 0.028 + random() * 0.02, color, color === "#F2C83A" ? "#E86A2A" : "#F2C83A"], 2, random() < 0.4);
    }
    // specks of colour far away
    for (let index = 0; index < Math.round(70 * flowerAmount * wide); index++) {
        const away = depthAt(screenY(0.502 + Math.pow(random(), 1.6) * 0.1));
        const size = meadowBlock * Math.max(1, away / 14);
        const x = (random() * 2 - 1) * halfWidth(away), tall = size * (2 + Math.floor(random() * 4));
        put(layers.far, x, tall / 2, -away, size * 0.5, tall, size * 0.5, meadowColors.stem, 0, x, -away, tall / 2, meadowKinds.flower);
        put(layers.far, x, tall + size, -away, size * 2.2, size * 1.8, size * 2.2, hexColor(pickFlowerColor()), 0, x, -away, tall + size, meadowKinds.flower);
    }

    // raised turf on the horizon
    [[0.62, 1, 0.494, 0.438, 4], [0.48, 1, 0.508, 0.471, 2], [0, 0.23, 0.51, 0.476, 2]].forEach(function (terrace) {
        const away = depthAt(screenY(terrace[2])), tall = heightAt(screenY(terrace[3]), away);
        const block = tall / terrace[4], tuft = block / 5;
        const left = terrace[0] <= 0 ? -halfWidth(away) * 1.1 : worldX(terrace[0] * aspect, away);
        const right = terrace[1] >= 1 ? halfWidth(away) * 1.1 : worldX(terrace[1] * aspect, away);
        for (let x = left; x < right; x += block) {
            put(layers.far, x + block / 2, tall / 2, -away - block * 1.5, block, tall, block * 3, meadowColors.dirt, 8 / block, 0, 0, 0, meadowKinds.dirt);
        }
        for (let x = left; x < right; x += tuft * (0.5 + random() * 0.7)) {
            addBlade(layers.far, x, away + random() * tuft * 3, tuft, 1 + Math.floor(random() * 5), true, tall);
            if (random() < 0.05) put(layers.far, x + tuft / 2, tall + tuft * 2.2, -away - tuft, tuft * 1.8, tuft * 1.5, tuft * 1.8, hexColor(pickFlowerColor()), 0, x + tuft / 2, -away, tuft * 2.2, meadowKinds.flower);
        }
    });

    // trees like in the game; tip: the covered sides of leaves (and 32 for far trees, those have no holes), the height of a log
    function putBlock(x, y, z, color, kind, tip) {
        put(layers.trees, x, y, z, treeBlock, treeBlock, treeBlock, color, tip, 0, 0, 0, kind);
    }
    // a crown: a reach in blocks for every layer, with ragged edges
    function addCrown(x, away, color, bottom, reaches, ragged) {
        const leaves = new Map();
        reaches.forEach(function (reach, layer) {
            const side = Math.ceil(reach);
            for (let a = -side; a <= side; a++) for (let b = -side; b <= side; b++) {
                const far = reaches.length > 4 ? Math.hypot(a, b) : Math.max(Math.abs(a), Math.abs(b)) + (Math.abs(a) === side && Math.abs(b) === side ? 0.4 : 0);
                const isCorner = reaches.length > 4 || Math.abs(a) === side && Math.abs(b) === side;
                if (far > reach + 0.45 || isCorner && far > reach - 0.7 && random() < ragged) continue;
                leaves.set(a + "," + layer + "," + b, [a, layer, b]);
            }
        });
        leaves.forEach(function ([a, layer, b]) {
            // which sides touch other leaves: those are dark
            const covered = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1]].reduce(function (sum, side, bit) {
                return leaves.has([a + side[0], layer + side[1], b + side[2]].join(",")) ? sum + Math.pow(2, bit) : sum;
            }, 0);
            const place = [x + a * treeBlock, (bottom + layer + 0.5) * treeBlock, -away + b * treeBlock];
            putBlock(...place, color, meadowKinds.leaf, away > bushDepth ? covered + 32 : covered);
            if (covered === 31 || away > bushDepth) return;
            bushTurns[Math.floor(pickBush() * bushTurns.length)].forEach(function (turn) {
                put(layers.bushes, ...place, treeBlock * 2, treeBlock * 1.75, 0, color, 0, turn * Math.PI / 180, 0, 0, meadowKinds.bush);
            });
        });
    }
    // a log, up close with ridges that stick out of its free sides: left, right and front
    function putLog(x, up, z, tip, freeSides) {
        const pixel = treeBlock / 16, out = treeBlock / 2 + pixel * 0.15;
        putBlock(x, (up + 0.5) * treeBlock, z, white, meadowKinds.log, tip);
        if (-z > barkDepth) return;
        barkStrips.forEach(function (strip) {
            if (Math.floor(strip.row / 16) !== tip % 4) return;
            const across = (strip.column - 7.5) * pixel, y = up * treeBlock + (strip.row % 16 + strip.tall / 2) * pixel;
            freeSides.forEach(function ([sideX, sideZ]) {
                put(layers.trees, x + sideX * out + sideZ * across, y, z + sideZ * out + Math.abs(sideX) * across, sideX ? pixel * 0.3 : pixel, strip.tall * pixel, sideX ? pixel : pixel * 0.3, strip.color, 0, 0, 0, 0, meadowKinds.flower);
            });
        });
    }
    function addTree(x, away, colors, tall) {
        for (let up = 0; up < tall; up++) putLog(x, up, -away, up, [[-1, 0], [1, 0], [0, 1]]);
        addCrown(x, away, mixColors(hexColor(colors[0]), hexColor(colors[1]), random()), tall - 3, [2, 2, 1, 1], 0.5);
    }
    // the big one: a thick trunk and a wide crown over your head
    function addBigTree(x, away, colors, tall) {
        for (let up = 0; up < tall; up++) for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) putLog(x + (a - 0.5) * treeBlock, up, -away + (b - 0.5) * treeBlock, up + a * 2 + b, [[a * 2 - 1, 0], [0, 1]].slice(0, 1 + b));
        addCrown(x, away, mixColors(hexColor(colors[0]), hexColor(colors[1]), 0.5), tall - 2, [2.6, 4.2, 4.6, 4, 3, 1.6], 0.3);
    }
    const spots = [];
    // a free place, so the crowns do not grow into each other
    function treeSpot(from, to) {
        for (let tries = 0; tries < 12; tries++) {
            const away = from + random() * (to - from), x = (random() * 2 - 1) * halfWidth(away) * 0.95;
            const isFree = spots.every(function (spot) { return Math.hypot(spot[0] - x, spot[1] - away) > spot[2]; });
            if (!isFree) continue;
            spots.push([x, away, 3.8]);
            return [x, away];
        }
        return null;
    }

    // no trees between the camera and this place
    function keepFree(x, away) {
        for (let far = 9; far < away * 1.06; far *= 1.16) spots.push([x * far / away, far, 2.6 + far / away * 1.4]);
    }
    // someone without a face looks past a tree where the fog begins
    function addWatcher(place, away) {
        const size = treeBlock / 16, x = halfWidth(away) * place;
        [
            [-2, 6, 4, 12, 4, "#38363c"], [2, 6, 4, 12, 4, "#323036"], [0, 17, 8, 12, 4.4, "#4c3d55"], [-6, 18, 4, 11, 4, "#443650"], [6, 18, 4, 11, 4, "#443650"],
            [-6, 11.8, 3.6, 1.8, 3.6, "#d8cfc4"], [6, 11.8, 3.6, 1.8, 3.6, "#d8cfc4"], [0, 23, 8.6, 2.4, 5.6, "#a33c2e"], [0, 28, 8, 8, 8, "#e2dad0"]
        ].forEach(function (box) {
            put(layers.trees, x + box[0] * size, (box[1] + 6) * size, -away, box[2] * size, box[3] * size, box[4] * size, hexColor(box[5]), 0, 0, 0, 0, meadowKinds.flower);
        });
        // no trees in the way
        keepFree(x, away);
        addTree(x * (away - 1.5) / away + treeBlock * 0.62, away - 1.5, treeLeaves[0], 6);
    }
    if (part === 0) addWatcher(-0.3, 82);
    if (part === 3) addWatcher(-0.2, 82);

    if (part % 3 !== 1) {
        const away = 9 + random() * 2, x = (part % 2 ? 1 : -1) * halfWidth(away) * (0.72 + random() * 0.16);
        spots.push([x, away, 5.4]);
        addBigTree(x, away, treeLeaves[part % 2 ? 1 : 0], 6);
    }
    [[14, 19, 2], [20, 32, 5], [33, 60, 14], [62, 120, 36]].forEach(function (ring) {
        for (let index = 0; index < ring[2]; index++) {
            const spot = treeSpot(ring[0], ring[1]);
            if (spot) addTree(spot[0], spot[1], treeLeaves[Math.floor(random() * treeLeaves.length)], 5 + Math.floor(random() * 2));
        }
    });

    // hills on the skyline
    const hillEdge = halfWidth(170) * 1.1, hill = 2.4;
    for (let x = -hillEdge; x < hillEdge; x += hill) {
        const lift = Math.max(0, 1 - (x + hillEdge) / (2 * hillEdge) * 1.8);
        let rows = Math.sin(x * 0.09 + waveA) + random() * 0.8 > 0.6 ? 2 : 1;
        if (random() < 0.06 + lift * 0.2) rows += 1;
        put(layers.far, x + hill / 2, rows * hill / 2, -170 - random() * 10, hill, rows * hill, hill * 3, meadowColors.dirt, 8 / hill, 0, 0, 0, meadowKinds.dirt);
    }

    function addCloud(shape, anchor, down, scale) {
        const centre = anchor * aspect, rate = 0.85 + random() * 0.3, color = hexColor(shape.color);
        const boxes = shape.blocks.map(function (block) {
            return [centre + (block[0] - shape.anchor) * 0.5 * scale, screenY(block[1] + down), centre + (block[2] - shape.anchor) * 0.5 * scale, screenY(block[3] + down)];
        });
        const left = Math.min(...boxes.map(function (box) { return box[0]; })), right = Math.max(...boxes.map(function (box) { return box[2]; }));
        const span = worldSize(right - left, meadowCloudDepth), middle = worldX((left + right) / 2, meadowCloudDepth);
        boxes.forEach(function (box) {
            const x0 = worldX(box[0], meadowCloudDepth), x1 = worldX(box[2], meadowCloudDepth);
            const top = heightAt(box[1], meadowCloudDepth), bottom = heightAt(box[3], meadowCloudDepth);
            const deep = span * (0.6 + random() * 0.5);
            put(layers.clouds, (x0 + x1) / 2, (top + bottom) / 2, -meadowCloudDepth - deep / 2, x1 - x0, top - bottom, deep, color, 0, middle, rate, 0, meadowKinds.cloud);
        });
    }
    cloudShapes.forEach(function (shape) { addCloud(shape, shape.anchor, 0, 1); });
    wideClouds.forEach(function (row) { if (aspect >= row[0]) addCloud(cloudShapes[row[1]], row[2], row[3], row[4]); });

    return layers;
}
