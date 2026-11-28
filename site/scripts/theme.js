/*the light / dark toggle in the nav: dark is the default, light is remembered once picked.
  firstPaint.js already applied the saved choice before the page was drawn; this handles the button.
  going to light asks first: the site is made for dark, light is there for people who prefer it or
  need it for accessibility. pages and canvases that draw with the colors listen for "themechange"*/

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

function setTheme(theme) {
    const html = document.documentElement;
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

// a soft cross-fade where the browser can do it, an instant switch otherwise
function switchTheme(theme) {
    if (document.startViewTransition && !reduceMotion.matches) {
        document.startViewTransition(function () { setTheme(theme); });
    } else {
        setTheme(theme);
    }
}

// the card under the toggle (card.js): switch to light, or stay dark (the suggested answer, focused first)
function openThemeWarn(button) {
    themeWarn = themeWarn || makeCard("theme", "dialog", button.dataset.warnHead, button.dataset.warnBody, [
        cardAnswer(button.dataset.warnYes, function () { hideCard(themeWarn, true); switchTheme("light"); }),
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
            switchTheme("dark");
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
    if (e.key === "theme") setTheme(e.newValue === "light" ? "light" : "dark");
});

labelThemeButtons();
