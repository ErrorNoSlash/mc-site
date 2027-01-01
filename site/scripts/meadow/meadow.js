/*the meadow behind the box: tells meadowWorker.js what happens on the page, that one draws it*/
const meadowBox = document.querySelector(".meadow");
const meadowSheet = meadowBox.parentElement;
const meadowFile = new URL("../meadow/meadowWorker.js", document.currentScript.src); // also right from a packed file
const meadowNews = {}; // everything told so far, for a new worker
let meadowWorker = null;
let meadowTries = 3;

function tellMeadow(news) {
    Object.assign(meadowNews, news);
    if (meadowWorker) meadowWorker.postMessage(news);
}

// it stands still behind a popup
function restMeadow(isResting) { tellMeadow({ isResting: isResting }); }

// the cover can open, the admin has none
function openCover() {
    if (typeof tellPageDrawn !== "undefined") tellPageDrawn();
}

// without a canvas for workers the sky colours of the stylesheet stay
function plantMeadow() {
    const canvas = document.createElement("canvas");
    if (!canvas.transferControlToOffscreen) return openCover();
    const paper = canvas.transferControlToOffscreen();
    meadowWorker = new Worker(meadowFile);
    meadowWorker.postMessage({ canvas: paper, isPhone: isTouchScreen(), ...meadowNews }, [paper]);
    meadowBox.append(canvas);
    // it writes when there is a picture (or never will be one) and when the graphics card is gone
    meadowWorker.addEventListener("message", function (e) {
        if (e.data === "drawn") return openCover();
        meadowWorker.terminate();
        meadowWorker = null;
        canvas.remove();
        replantMeadow();
    });
}

// phones take the graphics card away sometimes, a new meadow grows once you look again
function replantMeadow() {
    if (!meadowTries--) return;
    if (!document.hidden) return setTimeout(plantMeadow, 400);
    document.addEventListener("visibilitychange", function () { setTimeout(plantMeadow, 400); }, { once: true });
}

onMouse(meadowSheet, "pointermove", function (e) {
    const box = meadowBox.getBoundingClientRect();
    if (!box.width) return; // the admin hides it
    tellMeadow({ isInside: true, mouse: { x: (e.clientX - box.left) / box.width * 2 - 1, y: 1 - (e.clientY - box.top) / box.height * 2 } });
});
onMouse(meadowSheet, "pointerdown", function () { tellMeadow({ isDown: true }); });
onMouse(meadowSheet, "pointerleave", function () { tellMeadow({ isInside: false }); });
onMouse(window, "pointerup", function () { tellMeadow({ isDown: false }); });

let meadowTimer = 0;
new ResizeObserver(function ([change]) {
    const size = { width: Math.round(change.contentRect.width), height: Math.round(change.contentRect.height), ratio: window.devicePixelRatio || 1 };
    clearTimeout(meadowTimer);
    meadowTimer = setTimeout(tellMeadow, meadowNews.size ? 160 : 0, { size: size });
}).observe(meadowBox);
watchView(meadowBox, function (isVisible) { tellMeadow({ isOnScreen: isVisible }); });

// one still picture until the preloader is done
(typeof pageShown === "undefined" ? Promise.resolve() : pageShown).then(function () { tellMeadow({ isShown: true }); });

plantMeadow();
