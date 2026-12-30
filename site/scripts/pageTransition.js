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

const pixelSheet = document.createElement("canvas");
const pixelContext = pixelSheet.getContext("2d");
let pixelMoments = [];
let pixelLogo = [];

let coverLoop = null;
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

// one moment of the squares, from the bottom up
function drawPixels(amount, isLeavingPage, ink, light) {
    const size = sizeCover();
    const columns = Math.ceil(window.innerWidth / pixelSize), rows = Math.ceil(window.innerHeight / pixelSize);
    if (pixelSheet.width !== columns || pixelSheet.height !== rows || !pixelMoments.length) {
        pixelSheet.width = columns;
        pixelSheet.height = rows;
        pixelLogo = logoSquares(columns, rows);
        pixelMoments = Array.from({ length: columns * rows }, function (nothing, index) {
            const height = 1 - Math.floor(index / columns) / Math.max(rows - 1, 1);
            return height * (1 - pixelNoise) + Math.random() * pixelNoise;
        });
    }
    // fast at once, so a click never feels late
    const moment = 1 - (1 - amount) * (1 - amount);
    const picture = pixelContext.createImageData(columns, rows);
    function isCovered(index) {
        return (moment >= 1 || pixelMoments[index] < moment) === isLeavingPage;
    }
    for (let index = 0; index < pixelMoments.length; index++) {
        if (isCovered(index)) picture.data.set(ink, index * 4);
    }
    pixelContext.putImageData(picture, 0, 0);

    coverContext.globalAlpha = 1;
    coverContext.clearRect(0, 0, size.width, size.height);
    coverContext.imageSmoothingEnabled = false;
    coverContext.drawImage(pixelSheet, 0, 0, size.width, size.height);

    const cellWidth = size.width / columns, cellHeight = size.height / rows;
    coverContext.fillStyle = light;
    pixelLogo.forEach(function (square) {
        if (!isCovered(square.row * columns + square.column)) return;
        const gap = (1 - square.side) / 2;
        coverContext.fillRect((square.column + gap) * cellWidth, (square.row + gap) * cellHeight, square.side * cellWidth, square.side * cellHeight);
    });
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

// plays one cover at a time
function playCover(time, draw, done) {
    if (coverLoop) coverLoop.stop();
    coverLoop = playFor(time, draw, done);
}

// takes the cover away
function uncoverPage(draw) {
    draw(0);
    pageTransition.classList.add("is-covering");
    htmlElement.classList.remove("is-arriving", "is-loading");
    playCover(uncoverTime, draw, function () { pageTransition.classList.remove("is-covering"); });
    setTimeout(showPage, uncoverTime * 0.35);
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

    const ink = pixelColor("--cover"), light = coverColor("--foreground");
    drawPixels(0, true, ink, light);
    pageTransition.classList.add("is-covering");
    playCover(coverTime, function (amount) { drawPixels(amount, true, ink, light); }, function () {
        window.location.href = curtainUrl(url);
    });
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
    try {
        sessionStorage.removeItem(storageKey);
    } catch (error) { }
});

// coming from another page: open once the fonts are ready
if (htmlElement.classList.contains("is-arriving")) {
    try {
        sessionStorage.removeItem(storageKey);
    } catch (error) { }
    const ink = pixelColor("--cover"), light = coverColor("--foreground");
    drawPixels(0, false, ink, light);
    let isOpened = false;
    const open = function () {
        if (isOpened) return;
        isOpened = true;
        uncoverPage(function (amount) { drawPixels(amount, false, ink, light); });
    };
    document.fonts.ready.then(open);
    setTimeout(open, maximumWaitTime);
} else if (!htmlElement.classList.contains("is-loading")) {
    showPage();
}
