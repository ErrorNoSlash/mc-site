/*a popup grows out of the button you pressed, after "Button Morph Card" by Originkit*/
const morphOpenTime = 380;
const morphCloseTime = 240;
const morphFrame = document.createElement("div");
const morphLabel = document.createElement("div");
morphFrame.className = "morph";
morphLabel.className = "morph-label";

let morphPressed = null;
let morphHome = null;
// what is moving now, and how far it is open, 0 to 1
let morphNow = null;
let morphLoop = null;

// remembered before the popup changes, its button may be gone after that
document.addEventListener("click", function (e) {
    if (!e.isTrusted) return;
    const button = e.target.closest("button, a, .slot");
    morphPressed = button ? { button: button, box: button.getBoundingClientRect() } : null;
}, true);

function between(from, to, amount) { return from + (to - from) * amount; }
function morphEase(value) { return 1 - Math.pow(1 - value, 4); }

// what stands on the button, so it can fade into the popup
function copyButton(button, box) {
    const copy = document.createElement("div"), style = getComputedStyle(button);
    copy.className = "morph-button";
    copy.innerHTML = button.innerHTML;
    copy.querySelectorAll(".fill").forEach(function (fill) { fill.remove(); });
    copy.querySelectorAll("[id]").forEach(function (element) { element.removeAttribute("id"); });
    copy.style.cssText = `width: ${box.width}px; height: ${box.height}px; font: ${style.font}; color: ${style.color}`;
    [...copy.children].forEach(function (child, index) {
        const size = button.children[index].getBoundingClientRect();
        if (child instanceof SVGElement || child instanceof HTMLImageElement) child.style.cssText = `width: ${size.width}px; height: ${size.height}px`;
    });
    return copy;
}

// everything is placed in the same frame, so nothing can run apart
function drawMorph(amount) {
    const { panel, heading, from, round, scale } = morphNow;
    const to = panel.getBoundingClientRect(), title = heading.getBoundingClientRect();
    morphNow.amount = amount;
    const left = between(from.left, to.left, amount), top = between(from.top, to.top, amount);
    const right = between(from.right, to.right, amount), bottom = between(from.bottom, to.bottom, amount);
    morphFrame.style.transform = `translate(${left}px, ${top}px)`;
    morphFrame.style.width = right - left + "px";
    morphFrame.style.height = bottom - top + "px";
    morphFrame.style.setProperty("--tint", clamp(1 - amount * 1.6) * 100 + "%");
    morphFrame.style.setProperty("--button", clamp(1 - amount * 5));
    morphFrame.style.borderRadius = round * (1 - amount) + "px";
    panel.style.clipPath = `inset(${top - to.top}px ${to.right - right}px ${to.bottom - bottom}px ${left - to.left}px round ${round * (1 - amount)}px)`;
    // the content waits until the title is out of its way
    morphFrame.style.setProperty("--cover", clamp(5 - amount * 5) * 100 + "%");
    // the title never sticks out on the left
    const edge = left + Math.min(title.left - to.left, (right - left - title.width) / 2);
    const x = Math.max(between((from.left + from.right) / 2 - title.width / 2, title.left, amount), edge);
    const y = between((from.top + from.bottom) / 2 - title.height / 2, title.top, amount);
    morphLabel.style.transform = `translate(${x}px, ${y}px) scale(${between(scale, 1, amount)})`;
    // the title waits until it fits
    morphLabel.style.opacity = Math.min(clamp(amount * 5 - 0.4), clamp((right - left - title.width) / 24));
}

// back to a normal popup
function endMorph() {
    if (morphLoop) morphLoop.stop();
    morphLoop = null;
    morphFrame.remove();
    morphLabel.remove();
    if (!morphNow) return;
    morphNow.panel.classList.remove("is-morphing");
    morphNow.panel.style.clipPath = "";
    morphNow = null;
}

function startMorph(panel, button, from, amount) {
    const heading = panel.querySelector(".panel-head > :first-child"), style = getComputedStyle(heading);
    const scale = parseFloat(getComputedStyle(button).fontSize) / parseFloat(style.fontSize);
    morphNow = { panel: panel, heading: heading, from: from, round: Math.min(parseFloat(getComputedStyle(button).borderRadius) || 0, from.height / 2), scale: clamp(scale, 0.5, 1), amount: amount };
    morphLabel.textContent = heading.textContent;
    morphLabel.style.width = heading.getBoundingClientRect().width + "px";
    morphLabel.style.font = style.font;
    morphFrame.classList.toggle("is-pointed", button.matches(":hover"));
    morphFrame.replaceChildren(copyButton(button, from));
    panel.classList.add("is-morphing");
    veil.append(morphFrame, morphLabel);
    drawMorph(amount);
}

function moveMorph(goal, time, ease, done) {
    const start = morphNow.amount;
    if (morphLoop) morphLoop.stop();
    morphLoop = playFor(time, function (part) { drawMorph(between(start, goal, ease(part))); }, done);
}

function leaveHome() {
    if (morphHome) morphHome.classList.remove("is-away");
    morphHome = null;
}

function openMorph(panel, pressed) {
    endMorph();
    veil.querySelectorAll(".panel").forEach(function (other) { other.style.visibility = ""; });
    if (!pressed || !pressed.box.width) {
        panel.animate([{ opacity: 0 }, { opacity: 1 }], 200);
        return;
    }
    // only a button on the page is a place to go back to
    if (!veil.contains(pressed.button)) {
        leaveHome();
        morphHome = pressed.button;
        morphHome.classList.add("is-away");
    }
    startMorph(panel, pressed.button, pressed.box, 0);
    moveMorph(1, morphOpenTime, morphEase, endMorph);
    // what is inside follows piece by piece
    panel.querySelectorAll(".panel-head > button, .panel-body, .contact-icons, .panel-icons, .panel-buttons").forEach(function (piece, index) {
        piece.animate([{ transform: "translateY(0.75rem)" }, { transform: "none" }], { duration: 240, delay: 90 + index * 45, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)", fill: "backwards" });
    });
}

function closeMorph(panel) {
    const home = morphHome && morphHome.isConnected ? morphHome.getBoundingClientRect() : null;
    if (!home || !home.width) {
        endMorph();
        leaveHome();
        panel.animate([{ opacity: 1 }, { opacity: 0 }], 150).onfinish = function () { if (!popupName) panel.style.visibility = "hidden"; };
        return;
    }
    const amount = morphNow ? morphNow.amount : 1;
    endMorph();
    startMorph(panel, morphHome, home, amount);
    moveMorph(0, morphCloseTime, easeInOut, function () {
        panel.style.visibility = "hidden";
        endMorph();
        leaveHome();
    });
}

document.addEventListener("popupchange", function (e) {
    const pressed = morphPressed, panel = popupPanel(e.detail.name);
    morphPressed = null;
    if (panel) openMorph(panel, pressed);
    else closeMorph(veil.querySelector(".panel:not([hidden])"));
});
