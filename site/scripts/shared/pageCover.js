/*what the preloader and the page transition share: the cover over the page and how it moves*/
const htmlElement = document.documentElement;
let tellPageShown = null;
const pageShown = new Promise(function (resolve) { tellPageShown = resolve; });

// tells the other scripts that the page can be seen
function showPage() {
    htmlElement.classList.remove("is-covered");
    tellPageShown();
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

// nothing covers the page
if (!htmlElement.matches(".is-loading, .is-arriving")) showPage();

// the fonts a popup needs, before the first press asks for them; the rare signs can wait
function loadFonts() {
    const families = getComputedStyle(htmlElement).getPropertyValue("--font-mono").toLowerCase();
    document.fonts.forEach(function (font) {
        if (font.unicodeRange === "U+0-10FFFF" && families.includes(font.family.replaceAll('"', "").toLowerCase())) font.load();
    });
}
pageShown.then(loadFonts);
