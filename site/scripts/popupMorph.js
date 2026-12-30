/*a popup grows out of the button you pressed and shrinks back into it, after "Button Morph Card" by Originkit*/
const morphOpen = { duration: 420, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "both" };
const morphClose = { duration: 240, easing: "cubic-bezier(0.65, 0, 0.35, 1)", fill: "both" };
const morphBox = document.createElement("div");
let morphRuns = [];
let morphPressed = null;
let morphHome = null;
let morphPanel = null;
morphBox.className = "morph";

// remembered before the popup changes, its button may be gone after that
document.addEventListener("click", function (e) {
    const button = e.target.closest("button, a, .slot");
    morphPressed = button ? { button: button, box: button.getBoundingClientRect() } : null;
}, true);

function stopMorph() {
    morphRuns.forEach(function (run) { run.cancel(); });
    morphRuns = [];
    morphBox.remove();
    if (morphPanel) morphPanel.classList.remove("is-morphing");
}

function run(element, frames, timing) {
    const animation = element.animate(frames, timing);
    morphRuns.push(animation);
    return animation;
}

// from is the button's place, the panel already stands where it ends
function morph(panel, from, isOpening, done) {
    stopMorph();
    morphPanel = panel;
    panel.classList.add("is-morphing");
    veil.prepend(morphBox);
    const to = panel.getBoundingClientRect(), title = panel.querySelector("h2"), label = title.getBoundingClientRect();
    const timing = isOpening ? morphOpen : morphClose;
    function play(element, small, large, extra) {
        return run(element, isOpening ? [small, large] : [large, small], { ...timing, ...extra });
    }

    const last = play(morphBox,
        { left: from.left + "px", top: from.top + "px", width: from.width + "px", height: from.height + "px", backgroundColor: "#4a8f34" },
        { left: to.left + "px", top: to.top + "px", width: to.width + "px", height: to.height + "px", backgroundColor: "#282b35" });
    play(panel,
        { clipPath: `inset(${from.top - to.top}px ${to.right - from.right}px ${to.bottom - from.bottom}px ${from.left - to.left}px)` },
        { clipPath: "inset(0px 0px 0px 0px)" });
    const x = from.left + from.width / 2 - label.left - label.width / 2, y = from.top + from.height / 2 - label.top - label.height / 2;
    play(title, { transform: `translate(${x}px, ${y}px) scale(0.8)` }, { transform: "none" });

    // what is inside follows piece by piece
    const pieces = [panel.querySelector(".mc-close"), ...panel.querySelectorAll(".panel-body > *, .mc-list > *, .contact-icons > *, .panel-buttons > *")];
    pieces.filter(Boolean).forEach(function (piece, index) {
        if (isOpening) run(piece, [{ opacity: 0, transform: "translateY(0.75rem)" }, { opacity: 1, transform: "none" }], { duration: 260, delay: 110 + Math.min(index, 9) * 28, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)", fill: "backwards" });
        else run(piece, [{ opacity: 1 }, { opacity: 0 }], { duration: 90, fill: "forwards" });
    });
    last.onfinish = function () {
        if (isOpening) panel.classList.remove("is-morphing");
        morphBox.remove();
        if (done) done();
    };
}

function leaveHome() {
    if (morphHome) morphHome.classList.remove("is-away");
    morphHome = null;
}

document.addEventListener("popupchange", function (e) {
    const panel = popupPanel(e.detail.name);
    const pressed = morphPressed;
    morphPressed = null;
    if (panel) {
        stopMorph();
        if (!pressed || !pressed.box.width) return;
        // only a button on the page is a place to go back to
        if (!veil.contains(pressed.button)) {
            leaveHome();
            morphHome = pressed.button;
            morphHome.classList.add("is-away");
        }
        morph(panel, pressed.box, true);
        return;
    }
    const home = morphHome && morphHome.isConnected ? morphHome.getBoundingClientRect() : null;
    const open = veil.querySelector(".panel:not([hidden])");
    if (!home || !home.width || !open) {
        stopMorph();
        leaveHome();
        return;
    }
    morph(open, home, false, function () {
        leaveHome();
        // stays closed until the veil is gone
        setTimeout(function () { if (!popupName) stopMorph(); }, 200);
    });
});
