/*the words of links roll up or down, away from the mouse*/
const rollLinks = ".corner a";

// the word gets a window it can roll through
function addRoll(link) {
    if (link.children.length) return;
    const view = document.createElement("span");
    const label = document.createElement("span");
    view.className = "roll";
    label.textContent = link.textContent.trim();
    view.append(label);
    link.replaceChildren(view);
}

document.querySelectorAll(rollLinks).forEach(addRoll);

// also for links that come in later or get another word
onMouse(document, "pointerover", function (e) {
    const area = e.target.closest("a, button, summary, " + rollLinks);
    if (!area || area.contains(e.relatedTarget)) return;
    const link = area.matches(rollLinks) ? area : area.querySelector(rollLinks);
    if (!link) return;
    addRoll(link);
    const box = link.getBoundingClientRect();
    link.style.setProperty("--roll", e.clientY < box.top + box.height / 2 ? 1 : -1);
});
