/*popups: one panel at a time over the page*/
const veil = document.querySelector("#veil");
let popupName = "";
let popupOpener = null;
let lastPressPoint = null;

// the panel with this name
function popupPanel(name) {
    return name ? veil.querySelector("#panel-" + CSS.escape(name)) : null;
}

// the panel in the address, like #menu
function hashPanel() {
    const panel = popupPanel(location.hash.slice(1));
    return panel && panel.hasAttribute("data-hash") ? panel : null;
}

// opens a panel, an empty name closes it
function showPopup(name, opener, keepFocus) {
    const panel = popupPanel(name);
    if (!panel && !popupName) return;
    // whoever wants to finish something first stops this and calls again
    const leaving = { name: popupName, next: name, go: function () { showPopup(name, opener, keepFocus); } };
    if (popupName && !document.dispatchEvent(new CustomEvent("popupleave", { cancelable: true, detail: leaving }))) return;
    if (panel && !popupName) popupOpener = opener || document.activeElement;
    popupName = panel ? name : "";

    if (panel) veil.querySelectorAll(".panel").forEach(function (other) { other.hidden = other !== panel; });
    if (panel && panel.hasAttribute("data-hash")) history.replaceState(null, "", "#" + name);
    else if (hashPanel()) history.replaceState(null, "", location.pathname + location.search);

    veil.classList.toggle("is-open", Boolean(panel));
    veil.inert = !panel;
    document.querySelector(".sheet").inert = Boolean(panel);
    document.body.classList.toggle("popup-open", Boolean(panel));
    document.querySelectorAll("[data-popup]").forEach(function (button) {
        if (!veil.contains(button)) button.classList.toggle("is-active", button.dataset.popup === popupName);
    });
    document.dispatchEvent(new CustomEvent("popupchange", { detail: { name: popupName } }));

    // a field with the focus opens the keyboard of a phone
    if (panel) focusInPopup(panel.querySelector(isTouchScreen() ? "button[data-autofocus]" : "[data-autofocus]") || panel.querySelector("[data-close]"), 30);
    else if (popupOpener && !keepFocus) popupOpener.focus({ preventScroll: true });
}

// tries again until the panel can take the focus
function focusInPopup(target, tries) {
    target.focus({ preventScroll: true });
    if (document.activeElement !== target && tries > 0 && popupName) {
        requestAnimationFrame(function () { focusInPopup(target, tries - 1); });
    }
}

// ignores a press that slid off the button
function isPressInside(element) {
    const box = element.getBoundingClientRect();
    return !lastPressPoint || (lastPressPoint.x >= box.left && lastPressPoint.x <= box.right
        && lastPressPoint.y >= box.top && lastPressPoint.y <= box.bottom);
}

document.addEventListener("pointerdown", function (e) {
    lastPressPoint = { x: e.clientX, y: e.clientY };
});

window.addEventListener("keydown", function (e) {
    lastPressPoint = null;
    if (e.key === "Escape") showPopup("");
});

document.addEventListener("click", function (e) {
    const button = e.target.closest("[data-popup]");
    if (!button) return;
    e.preventDefault();
    if (isPressInside(button)) showPopup(button.dataset.popup, button);
});

veil.addEventListener("click", function (e) {
    if (e.target === veil || e.target.closest("[data-close]")) showPopup("");
    else if (e.target.closest("a[href^='#']")) showPopup("", null, true);
});

window.addEventListener("hashchange", function () {
    showPopup(hashPanel() ? location.hash.slice(1) : "", null, true);
});

window.matchMedia("(min-width: 761px)").addEventListener("change", function (e) {
    if (e.matches && veil.querySelector(".panel[data-phone-only]:not([hidden])")) showPopup("", null, true);
});

document.addEventListener("DOMContentLoaded", function () {
    if (hashPanel()) showPopup(location.hash.slice(1));
});
