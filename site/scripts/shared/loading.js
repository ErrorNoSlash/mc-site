/*how a preloader counts: to 95, then it waits for the page; the browser plays it, so a busy page can't stop it*/
const coverNumber = document.querySelector("#cover-number");
const loadTime = Number(htmlElement.dataset.time || 2200);
const loadLimit = 3000; // longer than this it doesn't wait
const loadPause = 0.95;
const loadStep = 33;
// overlapping pieces, so it never stands still: size, start and length
const loadPieces = [[0.9, 0, 0.3], [0.5, 0.1, 0.24], [1.4, 0.2, 0.34], [0.6, 0.4, 0.24], [1.2, 0.46, 0.34], [0.8, 0.64, 0.3], [0.6, 0.72, 0.28]];
const loadTotal = loadPieces.reduce(function (sum, piece) { return sum + piece[0]; }, 0);
const pageLoaded = new Promise(function (resolve) {
    if (document.readyState === "complete") resolve();
    else window.addEventListener("load", resolve, { once: true });
    setTimeout(resolve, loadLimit);
});

// remembers that it played, firstPaint.js knows for how long
function rememberPreloader(key) {
    ["sessionStorage", "localStorage"].forEach(function (name) {
        try {
            window[name].setItem(key, "true");
        } catch (error) { }
    });
}

// how far a value is between two others, 0 to 1
function part(value, from, to) {
    return clamp((value - from) / (to - from));
}

// how much is loaded at a moment, both 0 to 1
function loadedAt(moment) {
    if (moment >= 1) return 1;
    return loadPieces.reduce(function (sum, piece) {
        return sum + piece[0] * easeInOut(part(moment, piece[1], piece[1] + piece[2]));
    }, 0) / loadTotal;
}

// the first moment with this much loaded
function momentOf(loaded) {
    let from = 0, to = 1;
    for (let round = 0; round < 14; round++) {
        const middle = (from + to) / 2;
        if (loadedAt(middle) < loaded) from = middle;
        else to = middle;
    }
    return to;
}

// shows a text for every step, the same one twice stays one box; also while the page is busy
function showSteps(box, texts, time) {
    const starts = texts.map(function (text, index) { return index; }).filter(function (index) { return texts[index] !== texts[index - 1]; });
    const moments = starts.map(function (start) {
        const moment = makeBox();
        moment.innerHTML = texts[start];
        return moment;
    });
    box.replaceChildren(...moments);
    return Promise.all(moments.map(function (moment, index) {
        const isLast = index === moments.length - 1, step = 1 / (texts.length - 1);
        const frames = [[0, 0], [starts[index] * step, 1], [isLast ? 1 : starts[index + 1] * step, isLast ? 1 : 0], [1, isLast ? 1 : 0]];
        return moment.animate(frames.map(function ([offset, opacity]) { return { offset: offset, opacity: opacity, easing: "step-end" }; }), { duration: time, fill: "both" }).finished;
    }));
}

// plays the loading in two parts, timeOf says when something is loaded
async function playLoading(play) {
    // what would come in later comes now, and the count waits for it
    document.querySelectorAll("img[loading=lazy]").forEach(function (picture) { picture.loading = "eager"; });
    loadFonts();
    const pause = momentOf(loadPause);
    for (const [from, to] of [[0, pause], [pause, 1]]) {
        if (from) await pageLoaded;
        const time = (to - from) * loadTime, count = Math.max(Math.round(time / loadStep), 2);
        const steps = Array.from({ length: count + 1 }, function (nothing, index) { return loadedAt(from + (to - from) * index / count); });
        const counted = showSteps(coverNumber, steps.map(function (loaded) { return `<span>${Math.round(loaded * 100)}</span><i>%</i>`; }), time);
        coverNumber.classList.add("is-counting");
        play(steps, time, function (loaded) { return (momentOf(loaded) - from) * loadTime; });
        await counted;
    }
    coverNumber.classList.remove("is-counting");
}
