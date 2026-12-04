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

// the fades of single elements come back once the switch is drawn (taking them off and on restyles the
// whole page, so that happens once, after the circle, not in the middle of it)
function endThemeSwitch() {
    document.documentElement.classList.remove("theme-switching");
}

// sets the theme. no colour fades on single elements while switching: with them the whole page was
// restyled on every frame of the fade, which made phones stutter
function setTheme(theme) {
    const html = document.documentElement;
    html.classList.add("theme-switching");
    if (theme === "light") html.dataset.theme = "light";
    else delete html.dataset.theme;
    const bar = document.querySelector('meta[name="theme-color"]');
    if (bar) bar.content = theme === "light" ? "#e4e4e4" : "#040507";
    try {
        if (theme === "light") localStorage.setItem("theme", "light");
        else localStorage.removeItem("theme");
    } catch (error) { }
    labelThemeButtons();
    window.dispatchEvent(new CustomEvent("themechange", { detail: { theme: theme } }));
}

// the new colours grow out of the toggle as a circle where the browser can do it (one picture of the page,
// drawn by the graphics chip, so it stays smooth on phones), an instant switch otherwise
function switchTheme(theme, button) {
    if (!document.startViewTransition || reduceMotion.matches) {
        setTheme(theme);
        afterTwoFrames(endThemeSwitch);
        return;
    }
    const box = button.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    // far enough to reach the corner of the screen furthest from the toggle
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    const ease = getComputedStyle(document.documentElement).getPropertyValue("--ease-out").trim() || "ease-out";
    const transition = document.startViewTransition(function () { setTheme(theme); });
    transition.ready.then(function () {
        document.documentElement.animate(
            { clipPath: ["circle(0px at " + x + "px " + y + "px)", "circle(" + radius + "px at " + x + "px " + y + "px)"] },
            { duration: 600, easing: ease, pseudoElement: "::view-transition-new(root)" }
        );
    }).catch(function () { });
    transition.finished.finally(endThemeSwitch);
}

// runs something once the next frame has been drawn
function afterTwoFrames(callback) {
    requestAnimationFrame(function () { requestAnimationFrame(callback); });
}

// the card under the toggle (card.js): switch to light, or stay dark (the suggested answer, focused first)
function openThemeWarn(button) {
    themeWarn = themeWarn || makeCard("theme", "dialog", button.dataset.warnHead, button.dataset.warnBody, [
        cardAnswer(button.dataset.warnYes, function () { hideCard(themeWarn, true); switchTheme("light", button); }),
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
    setTheme(e.newValue === "light" ? "light" : "dark");
    afterTwoFrames(endThemeSwitch);
});

labelThemeButtons();
