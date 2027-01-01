/*the world that loads before the page shows, once per browser*/
const loadStages = [[0, "Generating world"], [0.35, "Building terrain"], [0.75, "Joining server"], [1, "Done!"]];
const preloaderSeenKey = "worldSeen";
const fallTime = 900;
const fallEasing = "cubic-bezier(0.33, 0, 0.67, 0.33)"; // like gravity
const mapSide = 21; // chunks
const blockColors = ["#2b1f16", "#32241a", "#3a2a1e", "#241a13", "#40332a"];
const chunkSteps = ["#1c1e25", "#3d404a", "#6d717c"];
const landColors = { water: ["#2f56b0", "#3763c4"], sand: ["#d3c48b", "#c9b97e"], grass: ["#5c9a3a", "#66a842", "#549036"], trees: ["#2f6a26", "#28601f"], stone: ["#8b8d90", "#7d7f83"] };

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
    return Array.from({ length: mapSide * mapSide }, function (nothing, index) {
        const x = index % mapSide - middle, y = Math.floor(index / mapSide) - middle;
        const height = Math.sin(x * 0.42 + turn) + Math.cos(y * 0.38 - turn) + Math.sin((x + y) * 0.27 + turn * 2) * 0.7 + Math.random() * 0.25;
        const land = height < -0.75 ? "water" : height < -0.45 ? "sand" : height < 0.7 ? "grass" : height < 1.6 ? "trees" : "stone";
        return { x: x + middle, y: y + middle, color: pick(landColors[land]), start: Math.hypot(x, y) / Math.hypot(middle, middle) * 0.68 + Math.random() * 0.14 };
    });
}

// the wall of dirt: every block knows when it falls, the lowest first
function makeWall() {
    const width = window.innerWidth, height = window.innerHeight, ratio = window.devicePixelRatio || 1;
    // whole pixels of the screen, so there are no lines between the blocks
    const side = Math.max(Math.round(Math.min(width, height) * ratio / 8 / 16), 1) * 16 / ratio;
    const columns = Math.ceil(width / side), rows = Math.ceil(height / side), dirt = drawDirt().toDataURL();
    return Array.from({ length: columns * rows }, function (nothing, index) {
        const row = Math.floor(index / columns), shade = `rgb(0 0 0 / ${(Math.random() * 0.22).toFixed(2)})`;
        const element = makeBox("dirt", `left: ${index % columns * side}px; top: ${row * side}px; width: ${side}px; height: ${side}px; background-image: linear-gradient(${shade}, ${shade}), url(${dirt})`);
        return { element: element, wait: (rows - 1 - row) / Math.max(rows - 1, 1) * 0.42 + Math.random() * 0.14 };
    });
}

// the map at every step under each other, a pixel for every chunk
function drawMaps(chunks, steps) {
    const maps = document.createElement("canvas"), context = maps.getContext("2d");
    maps.width = mapSide;
    maps.height = mapSide * steps.length;
    maps.style.height = steps.length * 100 + "%";
    steps.forEach(function (loaded, index) {
        chunks.forEach(function (chunk) {
            const step = Math.floor(part(loaded, chunk.start, chunk.start + 0.18) * 4);
            if (!step) return;
            context.fillStyle = step === 4 ? chunk.color : chunkSteps[step - 1];
            context.fillRect(chunk.x, index * mapSide + chunk.y, 1, 1);
        });
    });
    return maps;
}

function stageOf(loaded) {
    return loadStages.findLast(function (stage) { return loaded >= stage[0]; })[1];
}

function fall(element, distance, start, length) {
    return playWithin(element, { transform: "translateY(0)" }, { transform: `translateY(${distance}px)` }, fallTime, start * fallTime, length * fallTime, fallEasing);
}

async function playPreloader() {
    const chunks = makeWorld(), wall = makeWall();
    const words = makeBox("load-words"), map = makeBox("load-map"), bar = makeBox(), board = makeBox("load-board", "", words, map, makeBox("load-bar", "", bar));
    const cover = makeBox("preloader", "", ...wall.map(function (block) { return block.element; }), board);
    document.body.append(cover);
    // the page gets ready under it, so nothing has to start when the blocks fall
    htmlElement.classList.remove("is-loading");

    await playLoading(function (steps, time) {
        const maps = drawMaps(chunks, steps);
        map.replaceChildren(maps);
        maps.animate(steps.map(function (loaded, index) { return { transform: `translateY(${-index / steps.length * 100}%)`, easing: "step-end" }; }), { duration: time, fill: "forwards" });
        showSteps(words, steps.map(stageOf), time);
        bar.animate(steps.map(function (loaded) { return { transform: `scaleX(${loaded})` }; }), { duration: time, fill: "forwards" });
    });
    rememberPreloader(preloaderSeenKey);
    words.remove();

    const height = window.innerHeight;
    const falls = wall.map(function (block) { return fall(block.element, height * 1.1, block.wait, 0.44); });
    falls.push(fall(board, height, 0, 0.6));
    await Promise.all(falls);
    cover.remove();
    // the meadow only starts to move now, so nothing slows the blocks down
    showPage();
}

if (htmlElement.classList.contains("is-loading")) playPreloader();
else rememberPreloader(preloaderSeenKey);
