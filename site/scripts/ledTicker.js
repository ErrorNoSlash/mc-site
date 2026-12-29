/*text that scrolls by on a board of small led squares*/
const ledRows = 7;
const ledSpeed = 85;
const ledGlyphs = "000000000000005f00000007000700147f147f14242a7f2a12231308646236495522500005030000001c2241000041221c0014083e081408083e0808"
    + "00503000000808080808006060000020100804023e5149453e00427f400042615149462141454b311814127f1027454545393c4a4949300171090503"
    + "3649494936064949291e003636000000563600000008142241141414141441221408000201510906324979413e7e1111117e7f494949363e41414122"
    + "7f4141221c7f494949417f090901013e414151327f0808087f00417f41002040413f017f081422417f404040407f0204027f7f0408107f3e4141413e"
    + "7f090909063e4151215e7f09192946464949493101017f01013f4040403f1f2040201f7f2018207f631408146303047804036151494543";

// the five columns of a letter
function ledGlyph(character) {
    if (character === "●") return [0x1c, 0x3e, 0x3e, 0x3e, 0x1c];
    const start = Math.max(character.toUpperCase().charCodeAt(0) - 32, 0) * 10;
    return [0, 2, 4, 6, 8].map(function (offset) { return parseInt(ledGlyphs.substr(start + offset, 2), 16) || 0; });
}

// a text as columns of squares, with a dot after it
function ledColumns(text) {
    const columns = [];
    [...text].forEach(function (character) {
        if (character === " ") columns.push(0, 0, 0);
        else columns.push(...ledGlyph(character), 0);
    });
    return [...columns, 0, 0, 0, 0, ...ledGlyph("●"), 0, 0, 0, 0, 0];
}

// draws one round of the text once, the browser only has to slide it
function makeTicker(board, text, direction, speed) {
    let columns = ledColumns(text);
    const track = document.createElement("div");
    let slide = null, lastHeight = 0, isInView = false;
    track.className = "led-track";
    board.append(track);

    function drawBoard() {
        const height = board.clientHeight;
        if (!height) return;
        lastHeight = height;
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        const cell = Math.max(Math.round(height / (ledRows + 3) * ratio), 2);
        const rows = Math.ceil(height * ratio / cell / 2) * 2 + 1, first = (rows - ledRows) / 2;
        const side = Math.max(Math.round(cell * 0.78), 1);
        const sheet = document.createElement("canvas");
        const context = sheet.getContext("2d");
        sheet.width = columns.length * cell;
        sheet.height = rows * cell;
        context.fillStyle = getComputedStyle(board).color;
        columns.forEach(function (bits, column) {
            for (let row = 0; row < rows; row++) {
                context.globalAlpha = row >= first && bits >> (row - first) & 1 ? 1 : 0.13;
                context.fillRect(column * cell, row * cell, side, side);
            }
        });
        const width = sheet.width / ratio;
        track.style.width = `calc(100% + ${width}px)`;
        track.style.background = `url("${sheet.toDataURL()}") 0 50% / ${width}px ${sheet.height / ratio}px repeat-x`;
        if (slide) slide.cancel();
        slide = track.animate([{ transform: "none" }, { transform: `translateX(${-width}px)` }], { duration: width / speed * 1000, iterations: Infinity, direction: direction === "right" ? "reverse" : "normal" });
        if (!isInView) slide.pause();
    }

    drawBoard();
    new ResizeObserver(function () { if (board.clientHeight !== lastHeight) drawBoard(); }).observe(board);
    window.addEventListener("themechange", drawBoard);
    watchView(board, function (isVisible) {
        isInView = isVisible;
        if (!slide) return;
        if (isVisible) slide.play();
        else slide.pause();
    });
    // puts another text on the board
    return function (newText) {
        if (newText === text) return;
        text = newText;
        columns = ledColumns(text);
        drawBoard();
    };
}
