/*the squares that cover the page when you go to another one, with the ds logo in the middle*/
const storageKey = "pageTransition";
const coverTime = 260;
const uncoverTime = 380;
const maximumWaitTime = 200;
const pixelSize = 16;
const pixelNoise = 0.2;
const flipCount = 24; // pictures from covered to open
const logoDetail = 16; // pixels per square of the logo

let pageFlip = null;
let isLeaving = false;

function makePicture(className, width, height) {
    const picture = document.createElement("canvas");
    picture.className = className;
    picture.width = width;
    picture.height = height;
    return picture;
}

// draws one moment of the squares: a pixel per square, the logo on its own
function pixelPainter(isLeavingPage) {
    const ink = pixelColor("--cover"), light = coverColor("--foreground");
    const columns = Math.ceil(window.innerWidth / pixelSize), rows = Math.ceil(window.innerHeight / pixelSize);
    const moments = Array.from({ length: columns * rows }, function (nothing, index) {
        const height = 1 - Math.floor(index / columns) / Math.max(rows - 1, 1);
        return height * (1 - pixelNoise) + Math.random() * pixelNoise;
    });
    const logo = logoSquares(columns, rows);
    const left = logo[0].column, top = logo[0].row, wide = columns - left * 2, tall = logo[logo.length - 1].row - top + 1;

    return function (amount) {
        // fast at once, so a click never feels late
        const moment = 1 - (1 - amount) * (1 - amount);
        function isCovered(index) { return (moment >= 1 || moments[index] < moment) === isLeavingPage; }
        const sheet = makePicture("flip-sheet", columns, rows), sheetContext = sheet.getContext("2d");
        const picture = sheetContext.createImageData(columns, rows);
        moments.forEach(function (own, index) { if (isCovered(index)) picture.data.set(ink, index * 4); });
        sheetContext.putImageData(picture, 0, 0);

        const mark = makePicture("flip-logo", wide * logoDetail, tall * logoDetail), markContext = mark.getContext("2d");
        mark.style.cssText = `left: ${left / columns * 100}%; top: ${top / rows * 100}%; width: ${wide / columns * 100}%; height: ${tall / rows * 100}%`;
        markContext.fillStyle = light;
        logo.forEach(function (square) {
            if (!isCovered(square.row * columns + square.column)) return;
            const side = square.side * logoDetail, gap = (logoDetail - side) / 2;
            markContext.fillRect((square.column - left) * logoDetail + gap, (square.row - top) * logoDetail + gap, side, side);
        });
        return [sheet, mark];
    };
}

// the squares over the page, or away from it
function flipPage(isLeavingPage, time) {
    const paint = pixelPainter(isLeavingPage);
    dropFlip();
    const moments = Array.from({ length: flipCount + 1 }, function (nothing, index) { return makeBox("", "", ...paint(index / flipCount)); });
    pageFlip = makeBox("page-flip", "", ...moments);
    document.body.append(pageFlip);
    // each one stays until the next is there, the last one keeps the page covered
    return flipThrough(moments, time, isLeavingPage, 1);
}

function dropFlip() {
    if (pageFlip) pageFlip.remove();
    pageFlip = null;
}

// a colour from the stylesheet as four numbers
function pixelColor(name) {
    const spot = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    spot.fillStyle = coverColor(name);
    spot.fillRect(0, 0, 1, 1);
    return spot.getImageData(0, 0, 1, 1).data;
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
