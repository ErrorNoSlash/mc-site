/*the words of the small buttons roll up or down, away from the mouse*/
const rollLinks = ".nav-tabs .pill:not(.theme-toggle), .footer-chip";

function rollText(link) {
    if (link.children.length) return;
    const view = document.createElement("span");
    const label = document.createElement("span");
    view.className = "roll";
    label.textContent = link.textContent;
    view.append(label);
    link.replaceChildren(view);
}

document.querySelectorAll(rollLinks).forEach(rollText);
onMouse(document, "pointerover", function (e) {
    const link = e.target.closest(rollLinks);
    if (!link || link.contains(e.relatedTarget)) return;
    // the script can have put another word in it
    rollText(link);
    const box = link.getBoundingClientRect();
    link.style.setProperty("--roll", e.clientY < box.top + box.height / 2 ? 1 : -1);
});
