/*popups: the veil dims the page and shows one of its panels (#panel-<name>) at a time. the same file on
  the contact site, the portfolio and the minecraft site; each site's own scripts only fill their panels.
  - anything with data-popup="name" opens that panel (a tap that only landed next to it does nothing)
  - its ✕ ([data-close]), a click on the dark veil, Escape, or a link to a spot on this page closes it
  - a panel with data-hash shows in the address (#name), so back / forward and a shared link open it
  - a panel with data-phone-only closes when the window gets wide (its button is gone there)
  - focus goes into the panel ([data-autofocus], else its ✕) and back to what opened it afterwards
  - "popupchange" (detail.name, "" once closed) tells the site's scripts which panel is open*/
const veil = document.querySelector("#veil");
let popupName = "";
let popupOpener = null;
let lastPressPoint = null;

// the panel for a name, if there is one (the name can come from the address, so it is looked up safely)
function popupPanel(name) {
    return name ? veil.querySelector("#panel-" + CSS.escape(name)) : null;
}

// the data-hash panel the address names, if any
function hashPanel() {
    const panel = popupPanel(location.hash.slice(1));
    return panel && panel.hasAttribute("data-hash") ? panel : null;
}

// shows a panel (or switches to it), or with "" closes the open one; the focus goes back to what opened
// it, unless the visitor is moving on (keepFocus)
function showPopup(name, opener, keepFocus) {
    const panel = popupPanel(name);
    if (!panel && !popupName) return;
    if (panel && !popupName) popupOpener = opener || document.activeElement;
    popupName = panel ? name : "";

    if (panel) veil.querySelectorAll(".panel").forEach(function (other) { other.hidden = other !== panel; });
    if (panel && panel.hasAttribute("data-hash")) history.replaceState(null, "", "#" + name);
    else if (hashPanel()) history.replaceState(null, "", location.pathname + location.search);

    // the page behind can't be reached and holds still, so no work is spent on what nobody can see
    veil.classList.toggle("is-open", Boolean(panel));
    veil.inert = !panel;
    document.querySelector(".sheet").inert = Boolean(panel);
    document.body.classList.toggle("popup-open", Boolean(panel));
    document.querySelectorAll("[data-popup]").forEach(function (button) {
        if (!veil.contains(button)) button.classList.toggle("is-active", button.dataset.popup === popupName);
    });
    document.dispatchEvent(new CustomEvent("popupchange", { detail: { name: popupName } }));

    if (panel) focusInPopup(panel.querySelector("[data-autofocus]") || panel.querySelector("[data-close]"), 30);
    else if (popupOpener && !keepFocus) popupOpener.focus({ preventScroll: true });
}

// while the veil is still fading in, its contents can't take the focus yet: try again on the next frames
function focusInPopup(target, tries) {
    target.focus({ preventScroll: true });
    if (document.activeElement !== target && tries > 0 && popupName) {
        requestAnimationFrame(function () { focusInPopup(target, tries - 1); });
    }
}

// was the last press really on this element? phones move a tap to the nearest button
function isPressInside(element) {
    const box = element.getBoundingClientRect();
    return !lastPressPoint || (lastPressPoint.x >= box.left && lastPressPoint.x <= box.right
        && lastPressPoint.y >= box.top && lastPressPoint.y <= box.bottom);
}

/* remember where the finger or mouse really went down */
document.addEventListener("pointerdown", function (e) {
    lastPressPoint = { x: e.clientX, y: e.clientY };
});

/* a key press has no point, so it always counts; Escape closes the popup */
window.addEventListener("keydown", function (e) {
    lastPressPoint = null;
    if (e.key === "Escape") showPopup("");
});

/* the buttons that open a popup, anywhere on the page or in another popup */
document.addEventListener("click", function (e) {
    const button = e.target.closest("[data-popup]");
    if (!button) return;
    e.preventDefault();
    if (isPressInside(button)) showPopup(button.dataset.popup, button);
});

/* in a popup: the ✕, the dark veil around the panel, or a link to a spot on this page closes it */
veil.addEventListener("click", function (e) {
    if (e.target === veil || e.target.closest("[data-close]")) showPopup("");
    else if (e.target.closest("a[href^='#']")) showPopup("", null, true);
});

/* back / forward or a typed address: a panel's #name opens it, anything else closes the open one */
window.addEventListener("hashchange", function () {
    showPopup(hashPanel() ? location.hash.slice(1) : "", null, true);
});

/* a phone-only panel closes when the window gets wide, its button is not there anymore */
window.matchMedia("(min-width: 761px)").addEventListener("change", function (e) {
    if (e.matches && veil.querySelector(".panel[data-phone-only]:not([hidden])")) showPopup("", null, true);
});

/* a link straight to a popup (#name) opens it, once every script of the page is there to fill it */
document.addEventListener("DOMContentLoaded", function () {
    if (hashPanel()) showPopup(location.hash.slice(1));
});
