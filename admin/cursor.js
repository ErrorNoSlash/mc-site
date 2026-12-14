/*controls custom cursor: a small square on the pointer that becomes a thin frame over things you can click
  and a text caret over text you can select. It only moves with a real mouse; fingers and pens keep the normal cursor*/
const cursorDot = document.querySelector("[data-cursor-dot]");
const cursorLinks = "a, button, label, select, summary, input:not([type], [type=text], [type=search], [type=email], [type=url])";
const cursorTyping = "input, textarea, [contenteditable]";
const cursorText = "p, li, h1, h2, h3, h4, h5, h6, td, th, pre, blockquote, figcaption, dt, dd";
let cursorShown = false;

/* what the pointer is over: something to click (link), text to select or type in (text), or nothing */
function cursorMode(target) {
    if (!target.closest) return "";
    if (target.closest(cursorLinks)) return "link";
    if (target.closest(cursorTyping) || target.closest(cursorText)) return "text";
    return "";
}

/* the square follows the pointer and takes the shape of what it is over (the css draws the shapes) */
window.addEventListener("pointermove", function (e) {
    if (e.pointerType !== "mouse") return;

    cursorDot.style.transform = "translate3d(" + e.clientX + "px, " + e.clientY + "px, 0)";
    // the shape only changes when the mode does, and on the cursor itself, so the page is never restyled
    const mode = cursorMode(e.target);
    if (cursorDot.dataset.mode !== mode) cursorDot.dataset.mode = mode;
    if (!cursorShown) {
        cursorShown = true;
        document.body.classList.add("cursor-visible");
        document.body.classList.remove("cursor-away");
    }
}, { passive: true });

/* pressing the button: the shape sinks in a little, like a key */
window.addEventListener("pointerdown", function (e) {
    if (e.pointerType === "mouse") cursorDot.toggleAttribute("data-down", true);
}, { passive: true });

window.addEventListener("pointerup", function () {
    cursorDot.toggleAttribute("data-down", false);
}, { passive: true });

/* the mouse leaves the window: the cursor hides instead of staying stuck at the edge */
document.addEventListener("mouseout", function (e) {
    if (e.relatedTarget) return;
    cursorShown = false;
    document.body.classList.add("cursor-away");
});

/* menus and dialogs that open in the browser's top layer (the blog's menu on small screens, the docs' search)
   are drawn over every z-index. so the cursor lives in that layer too, as a manual popover (which never closes
   anything else), and is lifted back on top right after anything could have opened there */
function liftCursor() {
    try {
        if (cursorDot.matches(":popover-open")) cursorDot.hidePopover();
        cursorDot.showPopover();
    } catch (error) { }
}

if (typeof cursorDot.showPopover === "function") {
    cursorDot.setAttribute("popover", "manual");
    liftCursor();
    ["click", "keydown"].forEach(function (type) {
        document.addEventListener(type, function () { requestAnimationFrame(liftCursor); }, true);
    });
    document.addEventListener("toggle", function (e) {
        if (e.target !== cursorDot) requestAnimationFrame(liftCursor);
    }, true);
}
