/*a button that pulls apart into a button and a field, after "Gooey Search" by Originkit*/
const gooStep = 1 / 240;
const gooThread = 1.1; // half the neck when it snaps
const gooNeck = 0.85; // how far the corner has turned at the snap

function mixGoo(from, to, part) {
    return from + (to - from) * part;
}

// from the middle of the button to the middle of the field's first end
function gooPitch(part, shape) {
    const way = Math.max(0, (part - 0.15) / 0.85);
    return (shape.size + shape.gap) * way * way;
}

// the whole outline: one shape while the two hang together, two once the neck snapped
function gooOutline(goo, shape) {
    const body = shape.size / 2 - 0.5, r = Math.min(shape.corner, body), flat = body - r, snap = shape.gap * 0.8;
    const a = shape.left * goo.part, b = a + gooPitch(goo.part, shape), c = Math.max(b, shape.right * goo.part);
    const A = a + flat, B = b - flat, middle = (A + B) / 2;
    let angle, waist = 0, shrink = 1;
    if (goo.isJoined) {
        const apart = 1 - (1 - clamp((B - A) / (2 * r + 1 + snap))) * goo.knit, half = Math.max(0, B - A) / 2;
        angle = Math.max(mixGoo(Math.PI / 2, gooNeck, apart), r > 0 ? Math.acos(Math.min(1, half * 0.62 / r)) : 0);
        const cross = half < r ? Math.sqrt(r * r - half * half) : 0;
        const seam = cross * (1 + flat / Math.max(r, 1)), fill = 0.5 * Math.sqrt(cross / Math.max(r, 1));
        waist = Math.max(seam + (flat + r * Math.sin(angle) - seam) * fill, gooThread + (body - gooThread) * (1 - apart * apart));
    } else {
        shrink = Math.min(1, Math.abs(goo.tip) / (snap / 2));
        angle = gooNeck * Math.sqrt(shrink);
    }

    const sin = Math.sin(angle), cos = Math.cos(angle), px = r * cos, py = flat + r * sin;
    const reach = goo.isJoined ? middle : a + body + goo.tip, run = Math.max(0, reach - A - px);
    const round = 4 / 3 * Math.tan(angle / 2) * r;
    let pull = Math.max(0, Math.min(run * 0.6 / Math.max(sin, 0.05), (py - (goo.isJoined ? waist : gooThread)) / Math.max(cos, 0.001)));
    if (!goo.isJoined) pull = mixGoo(round, pull, shrink);
    const x1 = A + px + pull * sin, y1 = py - pull * cos;

    const at = function (...numbers) { return numbers.map(function (number) { return number.toFixed(2); }).join(" "); };
    const mirror = function (x) { return A + B - x; };
    const arc = `A${at(r, r)} 0 0 1 `;
    const head = `M${at(a - body, flat)}V${at(-flat)}${arc}${at(a - flat, -body)}H${at(A)}${arc}${at(A + px, -py)}`;
    const foot = `${arc}${at(A, body)}H${at(a - flat)}${arc}${at(a - body, flat)}Z`;
    const field = `${arc}${at(B, -body)}H${at(c + flat)}${arc}${at(c + body, -flat)}V${at(flat)}${arc}${at(c + flat, body)}H${at(B)}${arc}${at(B - px, py)}`;
    if (goo.isJoined) {
        const x2 = middle - run * 0.5;
        return `${head}C${at(x1, -y1, x2, -waist, middle, -waist)}C${at(mirror(x2), -waist, mirror(x1), -y1, B - px, -py)}${field}`
            + `C${at(mirror(x1), y1, mirror(x2), waist, middle, waist)}C${at(x2, waist, x1, y1, A + px, py)}${foot}`;
    }
    const end = mixGoo(round, gooThread, shrink), tipA = a + body + goo.tip, tipB = b - body - goo.tip, x2 = tipA - run * 0.5 * shrink;
    return `${head}C${at(x1, -y1, x2, -end, tipA, 0)}C${at(x2, end, x1, y1, A + px, py)}${foot}`
        + `M${at(tipB, 0)}C${at(mirror(x2), -end, mirror(x1), -y1, B - px, -py)}${field}C${at(mirror(x1), y1, mirror(x2), end, tipB, 0)}Z`;
}

// one small step of the spring, the neck and the two loose ends
function moveGoo(goo, shape, isOpen) {
    const snap = shape.gap * 0.8, meet = snap * 0.6;
    goo.aim += ((isOpen ? 1 : 0) - goo.aim) * (isOpen ? 11 : 7.5) * gooStep;
    goo.speed += ((goo.aim - goo.part) * 196 - goo.speed * 23.5) * gooStep;
    goo.part += goo.speed * gooStep;
    const gap = gooPitch(goo.part, shape) - shape.size;
    if (goo.isJoined) {
        goo.knitSpeed += ((1 - goo.knit) * 576 - goo.knitSpeed * 48) * gooStep;
        goo.knit += goo.knitSpeed * gooStep;
        if (isOpen && gap >= snap) Object.assign(goo, { isJoined: false, tip: snap / 2, tipSpeed: 0 });
        return;
    }
    const want = isOpen ? 0 : clamp((shape.gap - gap) / (shape.gap - meet)) * meet / 2;
    goo.tipSpeed += ((want - goo.tip) * 1156 - goo.tipSpeed * 28.6) * gooStep;
    goo.tip += goo.tipSpeed * gooStep;
    if (!isOpen && gap <= 2 * Math.max(goo.tip, 0) + 0.25) Object.assign(goo, { isJoined: true, knit: 0, knitSpeed: 0 });
}

function isGooStill(goo, isOpen) {
    return Math.abs((isOpen ? 1 : 0) - goo.part) < 0.0008 && Math.abs(goo.speed) < 0.008
        && (goo.isJoined ? goo.knit > 0.999 : Math.abs(goo.tip) < 0.02 && Math.abs(goo.tipSpeed) < 0.4);
}

// shape: size, corner, gap, and how far the button (left) and the field's end (right) travel.
// onFrame gets 0 (shut) to 1 (open)
function makeGoo(paths, shape, onFrame) {
    const goo = { aim: 0, part: 0, speed: 0, isJoined: true, knit: 1, knitSpeed: 0, tip: 0, tipSpeed: 0 };
    let isOpen = false;
    let left = 0;

    function draw() {
        const outline = gooOutline(goo, shape);
        paths.forEach(function (path) { path.setAttribute("d", outline); });
        onFrame(goo.part);
    }

    const loop = makeLoop(function (now, frames) {
        left += Math.min(frames * 0.0167, 0.05);
        for (; left >= gooStep; left -= gooStep) moveGoo(goo, shape, isOpen);
        const isStill = isGooStill(goo, isOpen);
        if (isStill) Object.assign(goo, { aim: isOpen ? 1 : 0, part: isOpen ? 1 : 0, speed: 0, tip: 0, tipSpeed: 0, knit: 1 });
        draw();
        return !isStill;
    });

    draw();
    return {
        open: function (value) {
            isOpen = value;
            loop.wake();
        },
        resize: function (changes) {
            Object.assign(shape, changes);
            draw();
        }
    };
}
