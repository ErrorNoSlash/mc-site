/*the squares that cover the page when you go to another one, with the ds logo in the middle*/
const storageKey = "pageTransition";
const coverTime = 260;
const uncoverTime = 380;
const maximumWaitTime = 200;
const pixelSize = 16;
const looseEdge = 0.2; // how much of the screen the loose squares are
const flipSteps = 24;
const logoDetail = 16; // pixels per square of the logo

let pageFlip = null;
let isLeaving = false;

// a colour from the stylesheet
function coverColor(name) {
    return getComputedStyle(htmlElement).getPropertyValue(name).trim();
}

function makePicture(className, width, height) {
    const picture = document.createElement("canvas");
    picture.className = className;
    picture.width = width;
    picture.height = height;
    return picture;
}

// a pixel for every square, with loose ones along the side that moves over the page
function makeSheet(columns, rows, edge, isLeavingPage) {
    const sheet = makePicture("flip-sheet", columns, rows + edge), context = sheet.getContext("2d");
    context.fillStyle = coverColor("--cover");
    for (let row = 0; row < rows + edge; row++) {
        const depth = isLeavingPage ? row : rows + edge - 1 - row;
        for (let column = 0; column < columns; column++) {
            if (depth >= edge || Math.random() < (depth + 1) / (edge + 1)) context.fillRect(column, row, 1, 1);
        }
    }
    sheet.style.height = (rows + edge) / rows * 100 + "%";
    return sheet;
}

function makeLogo(columns, rows) {
    const squares = logoSquares(columns, rows);
    const left = squares[0].column, top = squares[0].row, wide = columns - left * 2, tall = squares[squares.length - 1].row - top + 1;
    const logo = makePicture("flip-logo", wide * logoDetail, tall * logoDetail), context = logo.getContext("2d");
    logo.style.cssText = `left: ${left / columns * 100}%; top: ${top / rows * 100}%; width: ${wide / columns * 100}%; height: ${tall / rows * 100}%`;
    context.fillStyle = coverColor("--foreground");
    squares.forEach(function (square) {
        const side = square.side * logoDetail, gap = (logoDetail - side) / 2;
        context.fillRect((square.column - left) * logoDetail + gap, (square.row - top) * logoDetail + gap, side, side);
    });
    return logo;
}

// one sheet slides up over the page or away from it, the logo in it stays in its place
function flipPage(isLeavingPage, time) {
    const columns = Math.ceil(window.innerWidth / pixelSize), rows = Math.ceil(window.innerHeight / pixelSize);
    const edge = Math.ceil(rows * looseEdge), square = window.innerHeight / rows;
    const sheet = makeSheet(columns, rows, edge, isLeavingPage), logo = makeBox("", "", makeLogo(columns, rows)), solid = makeBox("flip-solid", "", logo);
    dropFlip();
    pageFlip = makeBox("page-flip", "", sheet, solid);
    document.body.append(pageFlip);

    // whole squares at a time, fast at once so a press never feels late
    function slide(element, start, side) {
        return element.animate(Array.from({ length: flipSteps + 1 }, function (nothing, step) {
            const left = 1 - step / flipSteps, moved = Math.round((rows + edge) * (1 - left * left));
            return { transform: `translateY(${side * square * (start - moved)}px)`, easing: "step-end" };
        }), { duration: time, fill: "both" }).finished;
    }
    const start = isLeavingPage ? rows + edge : 0;
    return Promise.all([slide(sheet, isLeavingPage ? rows : 0, 1), slide(solid, start, 1), slide(logo, start, -1)]);
}

function dropFlip() {
    if (pageFlip) pageFlip.remove();
    pageFlip = null;
}

// the address of the next page, it knows that it opens from under the squares
function curtainUrl(url) {
    const nextUrl = new URL(url);
    nextUrl.searchParams.set("via", "curtain");
    return nextUrl.href;
}

// gets a page in advance, so it is there when the squares are
const fetchedPages = new Set();
function fetchPage(url) {
    const address = curtainUrl(url);
    if (fetchedPages.has(address)) return;
    fetchedPages.add(address);
    const hint = document.createElement("link");
    hint.rel = "prefetch";
    hint.href = address;
    document.head.append(hint);
}

// covers the page, then opens the next one
function goToPage(url) {
    if (isLeaving) return;
    isLeaving = true;
    fetchPage(url);
    try {
        sessionStorage.setItem(storageKey, "true");
    } catch (error) { }

    flipPage(true, coverTime).then(function () { window.location.href = curtainUrl(url); });
}

// the address of a link, only when it goes to another page of this site
function pageBehind(target) {
    const link = target.closest && target.closest("a[href]");
    if (!link || link.target === "_blank" || link.hasAttribute("download")) return "";
    const url = new URL(link.href);
    if (url.protocol !== location.protocol || url.origin !== location.origin) return "";
    return url.pathname === location.pathname ? "" : url.href;
}

// the other pages come in while the preloader plays
if (htmlElement.classList.contains("is-loading")) document.querySelectorAll("a[href]").forEach(function (link) {
    const url = pageBehind(link);
    if (url) fetchPage(url);
});

document.addEventListener("click", function (e) {
    if (e.defaultPrevented || e.button !== 0) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const url = pageBehind(e.target);
    if (!url) return;
    e.preventDefault();
    goToPage(url);
});

// pointing at a link or touching it is enough to start loading
["pointerover", "touchstart", "focusin"].forEach(function (name) {
    document.addEventListener(name, function (e) {
        const url = pageBehind(e.target);
        if (url) fetchPage(url);
    }, { passive: true });
});

// back button: the page must not still be covered
window.addEventListener("pageshow", function (e) {
    if (!e.persisted) return;
    isLeaving = false;
    dropFlip();
    try {
        sessionStorage.removeItem(storageKey);
    } catch (error) { }
});

// coming from another page: open once the fonts are ready
if (htmlElement.classList.contains("is-arriving")) {
    try {
        sessionStorage.removeItem(storageKey);
    } catch (error) { }
    let isOpened = false;
    const open = function () {
        if (isOpened) return;
        isOpened = true;
        flipPage(false, uncoverTime).then(dropFlip);
        htmlElement.classList.remove("is-arriving");
        setTimeout(showPage, uncoverTime * 0.35);
    };
    document.fonts.ready.then(open);
    setTimeout(open, maximumWaitTime);
}
