/*a popup grows out of the button you pressed and shrinks back into it, after "Button Morph Card" by Originkit*/
const morphOpenTime = 380;
const morphCloseTime = 240;
const morphFrame = document.createElement("div");
const morphLabel = document.createElement("div");
morphFrame.className = "morph";
morphLabel.className = "morph-label";

let morphPressed = null;
let morphHome = null;
// what is moving now: the panel, its places and how far it is open, 0 to 1
let morphNow = null;
let morphLoop = null;

// remembered before the popup changes, its button may be gone after that
document.addEventListener("click", function (e) {
    const button = e.target.closest("button, a, .slot");
    morphPressed = button ? { button: button, box: button.getBoundingClientRect() } : null;
}, true);

function between(from, to, amount) { return from + (to - from) * amount; }
function easeOut(value) { return 1 - Math.pow(1 - value, 4); }

// everything is placed in the same frame, so nothing can run apart
function drawMorph(amount) {
    const { panel, from, to, title, isClosing } = morphNow;
    morphNow.amount = amount;
    const left = between(from.left, to.left, amount), top = between(from.top, to.top, amount);
    const right = between(from.right, to.right, amount), bottom = between(from.bottom, to.bottom, amount);
    morphFrame.style.transform = `translate(${left}px, ${top}px)`;
    morphFrame.style.width = right - left + "px";
    morphFrame.style.height = bottom - top + "px";
    morphFrame.style.setProperty("--tint", clamp(1 - amount * 1.6));
    panel.style.clipPath = `inset(${top - to.top}px ${to.right - right}px ${to.bottom - bottom}px ${left - to.left}px)`;
    // the content is gone before the title crosses it
    panel.style.setProperty("--inside", isClosing ? clamp(amount * 2.4 - 1.4) : 1);
    const x = between((from.left + from.right) / 2 - title.width / 2, title.left, amount);
    const y = between((from.top + from.bottom) / 2 - title.height / 2, title.top, amount);
    morphLabel.style.transform = `translate(${x}px, ${y}px)`;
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

function startMorph(panel, from, amount, isClosing) {
    const heading = panel.querySelector("h2");
    morphNow = { panel: panel, from: from, to: panel.getBoundingClientRect(), title: heading.getBoundingClientRect(), amount: amount, isClosing: isClosing };
    morphLabel.textContent = heading.textContent;
    morphLabel.style.width = morphNow.title.width + "px";
    morphLabel.style.font = getComputedStyle(heading).font;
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
    startMorph(panel, pressed.box, 0);
    moveMorph(1, morphOpenTime, easeOut, endMorph);
    // what is inside follows piece by piece
    panel.querySelectorAll(".mc-close, .panel-body, .contact-icons, .panel-buttons").forEach(function (piece, index) {
        piece.animate([{ opacity: 0, transform: "translateY(0.75rem)" }, { opacity: 1, transform: "none" }], { duration: 240, delay: 90 + index * 45, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)", fill: "backwards" });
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
    startMorph(panel, home, amount, true);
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
