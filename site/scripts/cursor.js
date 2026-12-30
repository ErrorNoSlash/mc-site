/*the game's crosshair on a real mouse; over things you can click its attack bar fills up (style.css)*/
const cursorDot = document.querySelector("[data-cursor-dot]");
const cursorBar = document.querySelector("[data-cursor-bar]");
const cursorLinks = "a, button, label, input, textarea, select, summary, [data-copy], [data-server], [data-archive], .splash, .slot[data-name]";
const cursorState = document.body.classList;

window.addEventListener("pointermove", function (e) {
    if (e.pointerType !== "mouse") return;
    const place = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
    cursorDot.style.transform = place;
    cursorBar.style.transform = place;
    cursorState.add("cursor-visible");
    cursorState.remove("cursor-away");
    cursorState.toggle("cursor-on-link", Boolean(e.target.closest && e.target.closest(cursorLinks)));
}, { passive: true });

window.addEventListener("pointerdown", function (e) {
    if (e.pointerType === "mouse") cursorState.add("cursor-down");
});
window.addEventListener("pointerup", function () { cursorState.remove("cursor-down"); });

document.addEventListener("mouseout", function (e) {
    if (!e.relatedTarget) cursorState.add("cursor-away");
});
