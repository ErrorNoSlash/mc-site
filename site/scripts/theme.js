/*the light / dark toggle in the nav: dark is the default, light is remembered once picked.
  firstPaint.js already applied the saved choice before the page was drawn; this handles the button.
  going to light asks first: the site is made for dark, light is there for people who prefer it or
  need it for accessibility. the new colours grow out of the toggle as a circle. pages and canvases
  that draw with the colors listen for "themechange"*/

const themeButtons = document.querySelectorAll(".theme-toggle");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
let themeWarn = null;

// the label for screen readers and the tooltip: what a click does
function labelThemeButtons() {
    const light = document.documentElement.dataset.theme === "light";
    themeButtons.forEach(function (button) {
        const text = light ? button.dataset.titleDark : button.dataset.titleLight;
        button.setAttribute("aria-label", text);
        button.title = text;
        button.setAttribute("aria-pressed", String(light));
        button.setAttribute("aria-haspopup", light ? "false" : "dialog");
    });
}

// how long the circle takes to cover the screen (style.css, THEME SWITCH, gets it from here)
const themeRevealTime = 600;

// the browser bar (the address bar on phones) in the colour of the page
function colorBrowserBar(theme) {
    const bar = document.querySelector('meta[name="theme-color"]');
    if (bar) bar.content = theme === "light" ? "#e4e4e4" : "#040507";
}

// sets the theme (and the browser bar, unless the circle does that on its way)
function setTheme(theme, barLater) {
    const html = document.documentElement;
    if (theme === "light") html.dataset.theme = "light";
    else delete html.dataset.theme;
    if (!barLater) colorBrowserBar(theme);
    try {
        if (theme === "light") localStorage.setItem("theme", "light");
        else localStorage.removeItem("theme");
    } catch (error) { }
    labelThemeButtons();
    window.dispatchEvent(new CustomEvent("themechange", { detail: { theme: theme } }));
}

// for the length of a switch nothing on the page fades or moves (style.css, THEME SWITCH): the page is
// restyled once, and the picture in the circle stays still while it grows, which phones need to keep up.
// started together with the new colours, so the whole page is restyled once, not once more for this
function startThemeSwitch() {
    document.documentElement.classList.add("theme-switching");
}
function endThemeSwitch() {
    // the circle's numbers go together with the class: one restyle for both
    const html = document.documentElement;
    ["--reveal-x", "--reveal-y", "--reveal-radius", "--reveal-time"].forEach(function (name) { html.style.removeProperty(name); });
    html.classList.remove("theme-switching");
}

// when the circle has grown to a part of its full size (0 to 1), in ms, along the same curve as the
// css (--ease-out): the curve is followed point by point until it gets there
function revealMomentFor(part) {
    const curveText = getComputedStyle(document.documentElement).getPropertyValue("--ease-out");
    const curve = (curveText.match(/[\d.]+/g) || [0.2, 0.8, 0.2, 1]).map(Number);
    for (let step = 0; step <= 100; step++) {
        const t = step / 100;
        const time = 3 * (1 - t) * (1 - t) * t * curve[0] + 3 * (1 - t) * t * t * curve[2] + t * t * t;
        const grown = 3 * (1 - t) * (1 - t) * t * curve[1] + 3 * (1 - t) * t * t * curve[3] + t * t * t;
        if (grown >= part) return time * themeRevealTime;
    }
    return themeRevealTime;
}

// the new colours grow out of the toggle as a circle where the browser can do it, an instant switch otherwise
function switchTheme(theme, button) {
    if (!document.startViewTransition || reduceMotion.matches) {
        startThemeSwitch();
        setTheme(theme);
        afterTwoFrames(endThemeSwitch);
        return;
    }
    const html = document.documentElement;
    const box = button.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    // far enough for the furthest corner, also on phones where the browser bars come and go
    // (the screen height is the most the page can ever get)
    const width = window.innerWidth;
    const height = Math.max(window.innerHeight, screen.height || 0);
    const radius = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));

    // everything changes inside the switch, after the picture of the old page: one restyle for all of it
    // (the circle's numbers are inherited by every element, so setting them on their own would cost one too)
    const transition = document.startViewTransition(function () {
        html.style.setProperty("--reveal-x", x + "px");
        html.style.setProperty("--reveal-y", y + "px");
        html.style.setProperty("--reveal-radius", radius + "px");
        html.style.setProperty("--reveal-time", themeRevealTime + "ms");
        startThemeSwitch();
        setTheme(theme, true);
    });
    // the browser bar changes once the circle has covered the whole top edge of the page
    const topCovered = Math.hypot(Math.max(x, width - x), y) / radius;
    transition.ready.then(function () {
        setTimeout(function () { colorBrowserBar(theme); }, revealMomentFor(topCovered));
    }, function () { colorBrowserBar(theme); });
    transition.finished.finally(endThemeSwitch);
}

// runs something once the next frame has been drawn
function afterTwoFrames(callback) {
    requestAnimationFrame(function () { requestAnimationFrame(callback); });
}

// the card under the toggle (card.js): switch to light, or stay dark (the suggested answer, focused first)
function openThemeWarn(button) {
    themeWarn = themeWarn || makeCard("theme", "dialog", button.dataset.warnHead, button.dataset.warnBody, [
        cardAnswer(button.dataset.warnYes, function () { hideCard(themeWarn, true, true); switchTheme("light", button); }),
        cardAnswer(button.dataset.warnNo, function () { hideCard(themeWarn, true); }, true)
    ]);
    // just under the toggle, right edges lined up (kept on screen on small phones)
    const box = button.getBoundingClientRect();
    themeWarn.style.top = Math.round(box.bottom + 10) + "px";
    themeWarn.style.right = Math.max(12, Math.round(window.innerWidth - box.right)) + "px";
    showCard(themeWarn, button);
}

themeButtons.forEach(function (button) {
    button.addEventListener("click", function (e) {
        e.stopPropagation();
        if (document.documentElement.dataset.theme === "light") {
            // back to dark needs no question
            switchTheme("dark", button);
        } else if (!hideCard(themeWarn)) {
            openThemeWarn(button);
        }
    });
});

// the card closes with a click elsewhere or when the page scrolls (Escape is card.js)
document.addEventListener("click", function (e) {
    if (themeWarn && !themeWarn.contains(e.target)) hideCard(themeWarn);
});
window.addEventListener("scroll", function () { hideCard(themeWarn); }, { passive: true });

// another tab switched: follow it
window.addEventListener("storage", function (e) {
    if (e.key !== "theme") return;
    startThemeSwitch();
    setTheme(e.newValue === "light" ? "light" : "dark");
    afterTwoFrames(endThemeSwitch);
});

labelThemeButtons();
