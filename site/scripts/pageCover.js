/*what the preloader and the page transition share: the cover over the page and how it moves*/
const htmlElement = document.documentElement;
let tellPageShown = null;
const pageShown = new Promise(function (resolve) { tellPageShown = resolve; });

// tells the other scripts that the page can be seen
function showPage() {
    htmlElement.classList.remove("is-covered");
    tellPageShown();
}

// a colour from the stylesheet
function coverColor(name) {
    return getComputedStyle(htmlElement).getPropertyValue(name).trim();
}

function makeBox(className = "", style = "", ...children) {
    const box = document.createElement("div");
    box.className = className;
    box.style.cssText = style;
    box.append(...children);
    return box;
}

// moves an element for a part of the time, a real delay would wait for a busy page
function playWithin(element, from, to, time, start, length, easing) {
    const begin = clamp(start / time), end = clamp((start + length) / time);
    return element.animate([{ ...from, offset: 0 }, { ...from, offset: begin, easing: easing }, { ...to, offset: end }, { ...to, offset: 1 }], { duration: time, fill: "both" }).finished;
}

// shows elements one after the other, also while the page is busy
function flipThrough(moments, time, isKept, overlap) {
    const step = 1 / (moments.length - 1);
    return Promise.all(moments.map(function (moment, index) {
        const isLast = isKept && index === moments.length - 1;
        const frames = [[0, 0], [index * step, 1], [(index + 1 + overlap) * step, isLast ? 1 : 0], [1, isLast ? 1 : 0]];
        return moment.animate(frames.map(function ([offset, opacity]) { return { offset: clamp(offset), opacity: opacity, easing: "step-end" }; }), { duration: time, fill: "both" }).finished;
    }));
}

// nothing covers the page
if (!htmlElement.matches(".is-loading, .is-arriving")) showPage();
