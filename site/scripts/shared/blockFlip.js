/*the ground that grows over the page when you go to another one, and sinks away again*/
const coverTime = 260;
const uncoverTime = 380;
const growPart = 0.6; // how much of the time one column takes
const drawLimit = 3500; // longer than this the cover doesn't wait for the meadow

let groundCover = null;
let tellPageDrawn = null;
const pageDrawn = new Promise(function (resolve) { tellPageDrawn = resolve; });
setTimeout(tellPageDrawn, document.querySelector(".meadow") ? drawLimit : 0);

// one column of blocks with grass on top, the wave comes from the left
function makeGround(columns, isLeavingPage, time) {
    const height = window.innerHeight + groundBlock, hidden = { transform: `translateY(${height}px)` }, shown = { transform: "translateY(0)" };
    return Array.from({ length: columns }, function (nothing, index) {
        const column = makeBox("ground-column", `left: ${index * groundBlock}px`);
        const start = (index / columns * 0.7 + Math.random() * 0.3) * (1 - growPart) * time;
        const move = isLeavingPage
            ? playWithin(column, hidden, shown, time, start, growPart * time, "cubic-bezier(0.2, 0.7, 0.3, 1)")
            : playWithin(column, shown, hidden, time, start, growPart * time, "cubic-bezier(0.33, 0, 0.67, 0.33)");
        return { column: column, move: move };
    });
}

function flipPage(isLeavingPage, time) {
    const ground = makeGround(Math.ceil(window.innerWidth / groundBlock), isLeavingPage, time), words = makeBox("ground-words");
    dropFlip();
    groundCover = makeBox("ground", "", ...ground.map(function (part) { return part.column; }), words);
    document.body.append(groundCover);
    // the words come when the ground is there, and go at once
    words.animate({ opacity: isLeavingPage ? [0, 0, 1] : [1, 0, 0] }, { duration: time, fill: "both" });
    return Promise.all(ground.map(function (part) { return part.move; }));
}

function dropFlip() {
    if (groundCover) groundCover.remove();
    groundCover = null;
}

// the map is on another server, so pageTransition.js leaves its link alone
document.querySelectorAll("[data-ground]").forEach(function (link) {
    link.addEventListener("click", function (e) {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        flipPage(true, coverTime).then(function () { location.href = link.href; });
    });
});
