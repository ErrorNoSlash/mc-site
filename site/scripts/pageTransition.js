/*the squares that cover the page when you go to another one, with the ds logo in the middle*/
const pageTransition = document.querySelector("#page-transition");
const coverContext = pageTransition.getContext("2d");
const htmlElement = document.documentElement;
const storageKey = "pageTransition";
const coverTime = 260;
const uncoverTime = 380;
const maximumWaitTime = 200;
const pixelSize = 16;
const pixelNoise = 0.2;
const flipCount = 24; // pictures from covered to open
const logoDetail = 16; // pixels per square of the logo

let coverLoop = null;
let pageFlip = null;
let isLeaving = false;
let tellPageShown = null;
const pageShown = new Promise(function (resolve) { tellPageShown = resolve; });

// makes the canvas as sharp as the screen
function sizeCover() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(window.innerWidth * ratio), height = Math.round(window.innerHeight * ratio);
    if (pageTransition.width !== width || pageTransition.height !== height) {
        pageTransition.width = width;
        pageTransition.height = height;
    }
    return { width: width, height: height };
}

function makePicture(className, width, height) {
    const picture = document.createElement("canvas");
    picture.className = className;
    picture.width = width;
    picture.height = height;
    return picture;
}

// draws moments of the squares, from the bottom up: one pixel for every square and the logo on its own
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

// flips through the moments of the squares, the browser does that on its own while a page is busy
function flipPage(isLeavingPage, time, done) {
    const paint = pixelPainter(isLeavingPage), step = time / flipCount;
    dropFlip();
    pageFlip = document.createElement("div");
    pageFlip.className = "page-flip";
    document.body.append(pageFlip);
    for (let index = 0; index <= flipCount; index++) {
        const moment = document.createElement("div");
        moment.append(...paint(index / flipCount));
        pageFlip.append(moment);
        // each one stays until the next is there, the last one keeps the page covered
        const isLast = index === flipCount;
        const turn = moment.animate([{ opacity: 1 }, { opacity: 1 }], { duration: step * 2, delay: index * step, fill: isLast && isLeavingPage ? "forwards" : "none" });
        if (isLast) turn.onfinish = done;
    }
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

// a colour from the stylesheet
function coverColor(name) {
    return getComputedStyle(htmlElement).getPropertyValue(name).trim();
}

// takes the cover of the preloader away
function uncoverPage(draw, time = uncoverTime) {
    draw(0);
    pageTransition.classList.add("is-covering");
    htmlElement.classList.remove("is-loading");
    if (coverLoop) coverLoop.stop();
    coverLoop = playFor(time, draw, function () { pageTransition.classList.remove("is-covering"); });
    setTimeout(showPage, time * 0.35);
}

// tells the other scripts that the page can be seen
function showPage() {
    htmlElement.classList.remove("is-covered");
    tellPageShown();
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

    flipPage(true, coverTime, function () { window.location.href = curtainUrl(url); });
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
    if (coverLoop) coverLoop.stop();
    pageTransition.classList.remove("is-covering");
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
        flipPage(false, uncoverTime, dropFlip);
        htmlElement.classList.remove("is-arriving");
        setTimeout(showPage, uncoverTime * 0.35);
    };
    document.fonts.ready.then(open);
    setTimeout(open, maximumWaitTime);
} else if (!htmlElement.classList.contains("is-loading")) {
    showPage();
}
