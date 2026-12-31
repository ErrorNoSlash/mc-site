/*runes fly up from the edge of an element and into it, like at an enchanting table*/
const enchantTime = 1100;
const enchantRunes = 46;
const enchantColors = ["#6f3fc4", "#9a6bea", "#4d2a94"];
const runeSide = 5; // pixels
const runeShapes = [
    "1...1.1.1...1...1.1.1...1", "11111....1..11..1....1...", "1.1.11.1.11.1.1..1.......", "..1...1...1...1...1..11..", "111..1.1..111....1....1..",
    "1...11...1.111...1....1..", ".111.1...1..1....1..11...", "1.....1..1..1.1....1....1", "11.11.....1...1.....11.11", "..1..11111..1..1...11..1."
];

// every rune in every colour, drawn once
let runeSheets = null;
function makeRunes() {
    return enchantColors.map(function (color) {
        const sheet = document.createElement("canvas"), context = sheet.getContext("2d");
        sheet.width = runeSide * runeShapes.length;
        sheet.height = runeSide;
        context.fillStyle = color;
        runeShapes.forEach(function (shape, rune) {
            [...shape].forEach(function (pixel, index) { if (pixel === "1") context.fillRect(rune * runeSide + index % runeSide, Math.floor(index / runeSide), 1, 1); });
        });
        return sheet;
    });
}

function pickRune(width, height) {
    const angle = Math.random() * Math.PI * 2, x = (0.15 + Math.random() * 0.7) * width, y = (0.12 + Math.random() * 0.76) * height;
    return {
        sheet: runeSheets[Math.floor(Math.random() * runeSheets.length)], rune: Math.floor(Math.random() * runeShapes.length),
        fromX: width / 2 + Math.cos(angle) * width * 0.52, fromY: height / 2 + Math.sin(angle) * height * 0.52, toX: x, toY: y,
        start: Math.random() * 0.45, side: runeSide * (2 + Math.floor(Math.random() * 2)), rise: 14 + Math.random() * 26
    };
}

function enchant(element) {
    runeSheets = runeSheets || makeRunes();
    const width = element.offsetWidth, height = element.offsetHeight, ratio = Math.min(window.devicePixelRatio || 1, 2);
    const canvas = document.createElement("canvas"), context = canvas.getContext("2d");
    canvas.className = "enchant";
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    context.scale(ratio, ratio);
    context.imageSmoothingEnabled = false;
    element.append(canvas);
    const runes = Array.from({ length: enchantRunes }, function () { return pickRune(width, height); });
    playFor(enchantTime, function (amount) {
        context.clearRect(0, 0, width, height);
        runes.forEach(function (rune) {
            const way = clamp((amount - rune.start) / 0.55);
            if (!way || way === 1) return;
            const part = easeInOut(way);
            context.globalAlpha = Math.min(1, way * 5, (1 - way) * 4);
            context.drawImage(rune.sheet, rune.rune * runeSide, 0, runeSide, runeSide,
                between(rune.fromX, rune.toX, part) - rune.side / 2, between(rune.fromY, rune.toY, part) - Math.sin(way * Math.PI) * rune.rise - rune.side / 2, rune.side, rune.side);
        });
    }, function () { canvas.remove(); });
}
