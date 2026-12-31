/*how a preloader counts: to 95, then it waits for the page; the browser plays it, so a busy page can't stop it*/
const coverNumber = document.querySelector("#cover-number");
const loadTime = 2200;
const loadLimit = 3000; // longer than this it doesn't wait
const loadPause = 0.95;
const loadStep = 33;
// loading comes in pieces that overlap, so it never stands still: size, start and length
const loadPieces = [[0.9, 0, 0.3], [0.5, 0.1, 0.24], [1.4, 0.2, 0.34], [0.6, 0.4, 0.24], [1.2, 0.46, 0.34], [0.8, 0.64, 0.3], [0.6, 0.72, 0.28]];
const loadTotal = loadPieces.reduce(function (sum, piece) { return sum + piece[0]; }, 0);
const pageLoaded = new Promise(function (resolve) {
    if (document.readyState === "complete") resolve();
    else window.addEventListener("load", resolve, { once: true });
    setTimeout(resolve, loadLimit);
});

// never shows it again in this browser
function rememberPreloader(key) {
    [sessionStorage, localStorage].forEach(function (storage) {
        try {
            storage.setItem(key, "true");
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

// the number and what stands with it, for every step of the loading
function showCount(steps, time, makeWords) {
    const moments = steps.map(function (loaded) {
        const moment = makeBox();
        moment.innerHTML = `<span>${Math.round(loaded * 100)}</span><i>%</i>` + (makeWords ? makeWords(loaded) : "");
        return moment;
    });
    coverNumber.replaceChildren(...moments);
    return flipThrough(moments, time, true, 0);
}

// plays the loading in two parts, play gets the steps, the time and a way to know when something is loaded
async function playLoading(play, makeWords) {
    const pause = momentOf(loadPause);
    for (const [from, to] of [[0, pause], [pause, 1]]) {
        if (from) await pageLoaded;
        const time = (to - from) * loadTime, count = Math.max(Math.round(time / loadStep), 2);
        const steps = Array.from({ length: count + 1 }, function (nothing, index) { return loadedAt(from + (to - from) * index / count); });
        const counted = showCount(steps, time, makeWords);
        coverNumber.classList.add("is-counting");
        play(steps, time, function (loaded) { return (momentOf(loaded) - from) * loadTime; });
        await counted;
    }
    coverNumber.classList.remove("is-counting");
}
