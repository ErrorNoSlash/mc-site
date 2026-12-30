/*squares fill from the side the mouse comes in and empty to the side it leaves*/
const fillSquares = ".pill:not(:disabled), .icon-button, .enforce, .mc-close, .slot[data-name], .address, .submit, .contact-link, .icon-link, .mc-button, .mc-entry:not(.is-archived), .choice span";
const fillTime = 340;
const fillEase = "cubic-bezier(0.65, 0, 0.35, 1)";
const fullFill = "inset(0px 0px 0px 0px)";

// the closed fill at the side nearest to the mouse
function nearestSide(box, x, y) {
    const sides = [
        [(y - box.top) / box.height, "inset(0px 0px 100% 0px)"],
        [(box.right - x) / box.width, "inset(0px 0px 0px 100%)"],
        [(box.bottom - y) / box.height, "inset(100% 0px 0px 0px)"],
        [(x - box.left) / box.width, "inset(0px 100% 0px 0px)"]
    ];
    return sides.sort(function (a, b) { return a[0] - b[0]; })[0][1];
}

function addFill(square) {
    const fill = document.createElement("span");
    let motion = null;
    fill.className = "fill";
    square.classList.add("has-fill");
    square.append(fill);

    function moveFill(e, isFilling) {
        const side = nearestSide(square.getBoundingClientRect(), e.clientX, e.clientY);
        const isBusy = motion && motion.playState === "running";
        const from = isBusy ? getComputedStyle(fill).clipPath : isFilling ? side : fullFill;
        if (motion) motion.cancel();
        motion = fill.animate([
            { clipPath: from, visibility: "visible" },
            { clipPath: isFilling ? fullFill : side, visibility: "visible" }
        ], { duration: fillTime, easing: fillEase, fill: isFilling ? "forwards" : "none" });
    }

    onMouse(square, "pointerenter", function (e) { moveFill(e, true); });
    onMouse(square, "pointerleave", function (e) { moveFill(e, false); });
}

// added on the first visit of the mouse, so squares that come in later work too
onMouse(document, "pointerover", function (e) {
    const square = e.target.closest(fillSquares);
    if (square && !square.querySelector(":scope > .fill")) addFill(square);
});
