/*a bin that splits into "yes" and "no" where it stands, after "Gooey Delete Confirm" by Originkit*/
const deletePixel = 3; // the goo is drawn in the game's big pixels, 16 units are 1rem
let openDelete = null;

// from inside (below 0) to outside a box in the middle of the row
function boxDistance(x, y, box) {
    const dx = Math.abs(x - box.x) - box.halfWidth, dy = Math.abs(y) - box.halfHeight;
    return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0);
}

// how high two boxes reach at x when they melt together, in whole pixels
function gooHeight(x, first, second, melt, most) {
    for (let y = most; y > 0; y -= deletePixel) {
        const a = boxDistance(x, y - deletePixel / 2, first), b = boxDistance(x, y - deletePixel / 2, second);
        const mix = clamp(0.5 + 0.5 * (b - a) / Math.max(melt, 0.001));
        if (b + (a - b) * mix - melt * mix * (1 - mix) < 0) return y;
    }
    return 0;
}

// the outline, and its top and bottom edges for the light and the shadow
function drawDelete(width, first, second, melt, most) {
    const shapes = [];
    let shape = null;
    for (let x = 0; x < width; x += deletePixel) {
        const height = gooHeight(x + deletePixel / 2, first, second, melt, most);
        if (!height) shape = null;
        else {
            if (!shape) shapes.push(shape = { left: x, heights: [] });
            shape.heights.push(height);
        }
    }
    const edge = function (side, inset) {
        return shapes.map(function ({ left, heights }) {
            return `M${left} ${side * (heights[0] - inset)}` + heights.map(function (height, index) { return `V${side * (height - inset)}H${left + (index + 1) * deletePixel}`; }).join("");
        }).join("");
    };
    const body = shapes.map(function ({ left, heights }) {
        const back = [...heights].reverse(), right = left + heights.length * deletePixel;
        return `M${left} 0` + heights.map(function (height, index) { return `V${-height}H${left + (index + 1) * deletePixel}`; }).join("")
            + back.map(function (height, index) { return `V${height}H${right - (index + 1) * deletePixel}`; }).join("") + "Z";
    }).join("");
    return { body: body, light: edge(-1, 3), dark: edge(1, 3) };
}

// what is the tooltip, yes the word on the button, action what it does
function gooeyDelete(what, yes, action) {
    const size = 36, gap = 9, pill = Math.max(84, yes.length * 9 + 33), width = pill * 2 + gap + deletePixel * 2;
    const id = "goo-" + crypto.randomUUID();
    const box = h("span", { class: "goo-delete", style: `--goo-width: ${width / 16}rem; --goo-pill: ${pill / 16}rem; --goo-gap: ${gap / 16}rem` });
    box.innerHTML = `<svg viewBox="0 ${-size / 2 - 3} ${width} ${size + 6}" aria-hidden="true"><defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse"><stop class="goo-yes"/><stop class="goo-no" offset="1"/></linearGradient></defs>`
        + `<path class="goo-body" fill="url(#${id})"/><path class="goo-light"/><path class="goo-dark"/></svg>`;
    const blend = box.querySelector("linearGradient"), [body, light, dark] = box.querySelectorAll("path");
    const bin = h("button", { class: "goo-bin", type: "button", title: what, "aria-label": what, "aria-expanded": "false" }, icon("trash"));
    const yesButton = h("button", { class: "goo-answer", type: "button", tabindex: "-1" }, yes);
    const noButton = h("button", { class: "goo-answer is-no", type: "button", tabindex: "-1" }, "Cancel");
    box.append(bin, yesButton, noButton);

    // the parts: 0 is the bin, 1 is its place among the two buttons
    let yesPart = 0, noPart = 0, isOpen = false, stop = null;
    const right = width - deletePixel, easing = function (value) { return 1 - Math.pow(1 - clamp(value), 3); };

    function draw() {
        const pressed = Math.sin(Math.PI * yesPart), other = Math.sin(Math.PI * noPart);
        const first = { x: right - size / 2 - (pill * 1.5 + gap - size / 2) * yesPart, halfWidth: size / 2 + (pill - size) / 2 * yesPart, halfHeight: size / 2 * (1 - 0.08 * pressed) };
        const second = { x: first.x + (right - pill / 2 - first.x) * noPart, halfWidth: size * 0.2 + (pill / 2 - size * 0.2) * noPart, halfHeight: size / 2 * (0.4 + 0.6 * noPart) };
        const paths = drawDelete(width, first, second, size * 0.45 * Math.max(pressed, other), size / 2);
        body.setAttribute("d", paths.body);
        light.setAttribute("d", paths.light);
        dark.setAttribute("d", paths.dark);
        const middle = (first.x + first.halfWidth + second.x - second.halfWidth) / 2;
        blend.setAttribute("x1", middle - 12);
        blend.setAttribute("x2", middle + 12);
        box.style.setProperty("--yes", clamp((yesPart - 0.8) / 0.2));
        box.style.setProperty("--no", clamp((noPart - 0.7) / 0.3));
        box.style.setProperty("--bin", clamp(1 - yesPart * 2.2));
    }

    function toggle(value) {
        if (isOpen === value) return;
        isOpen = value;
        if (value && openDelete) openDelete();
        openDelete = value ? function () { toggle(false); } : null;
        box.classList.toggle("is-open", value);
        bin.setAttribute("aria-expanded", String(value));
        [yesButton, noButton].forEach(function (button) { button.tabIndex = value ? 0 : -1; });
        const hadFocus = box.contains(document.activeElement);
        if (hadFocus) (value ? noButton : bin).focus({ preventScroll: true });
        const fromYes = yesPart, fromNo = noPart, start = performance.now(), time = value ? 560 : 340;
        if (stop) stop();
        const loop = makeLoop(function (now) {
            const part = clamp((now - start) / time);
            yesPart = value ? mixGoo(fromYes, 1, easing((part - 0.1) / 0.9)) : fromYes * (1 - easing(part));
            noPart = value ? mixGoo(fromNo, 1, easing(part / 0.85)) : fromNo * (1 - easing(part / 0.6));
            draw();
            return part < 1;
        });
        stop = loop.stop;
        loop.wake();
    }

    bin.addEventListener("click", function () { toggle(true); });
    noButton.addEventListener("click", function () { toggle(false); });
    yesButton.addEventListener("click", function () {
        toggle(false);
        action();
    });
    draw();
    return box;
}

// true while a question is open: the lists wait with drawing themselves again
function isDeleteOpen() {
    return Boolean(openDelete && document.querySelector(".goo-delete.is-open"));
}

document.addEventListener("pointerdown", function (e) {
    if (openDelete && !e.target.closest(".goo-delete.is-open")) openDelete();
});
document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape" || !isDeleteOpen()) return;
    e.stopImmediatePropagation();
    openDelete();
}, true);
