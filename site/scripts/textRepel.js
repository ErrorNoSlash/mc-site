/*the big title: letters move away from the mouse and spring back
  after Text Repel from Componentry by Harsh Jadhav, MIT*/
const repelReach = 1.667; // in letter heights
const repelPush = 0.4; // in letter heights
const repelTilt = 0.3;
const repelSpring = { stiffness: 180, damping: 14, mass: 0.4 };

function repelTitle(heading) {
    let letters = [];
    let area = null;
    let size = 0;
    let isSeen = false;
    let pointer = null;

    // where the letters rest; offsets ignore the push
    function measure() {
        const old = letters;
        area = heading.getBoundingClientRect();
        size = parseFloat(getComputedStyle(heading).fontSize);
        letters = [...heading.children].map(function (element) {
            const known = old.find(function (letter) { return letter.element === element; });
            const letter = known || { element: element, x: 0, y: 0, speedX: 0, speedY: 0 };
            letter.homeX = element.offsetLeft - heading.offsetLeft + element.offsetWidth / 2;
            letter.homeY = element.offsetTop - heading.offsetTop + element.offsetHeight / 2;
            return letter;
        });
        if (isSeen) loop.wake();
    }

    function moveLetter(letter, frames) {
        let goalX = 0;
        let goalY = 0;
        if (pointer) {
            const x = letter.homeX - pointer.x;
            const y = letter.homeY - pointer.y;
            const distance = Math.hypot(x, y);
            const reach = size * repelReach;
            if (distance > 0 && distance < reach) {
                const push = Math.pow(1 - distance / reach, 2) * size * repelPush;
                goalX = x / distance * push;
                goalY = y / distance * push;
            }
        }

        // small steps keep the spring calm on slow screens
        const steps = Math.max(1, Math.ceil(frames * 4));
        const time = frames * 0.0167 / steps;
        for (let i = 0; i < steps; i++) {
            letter.speedX += ((goalX - letter.x) * repelSpring.stiffness - letter.speedX * repelSpring.damping) / repelSpring.mass * time;
            letter.speedY += ((goalY - letter.y) * repelSpring.stiffness - letter.speedY * repelSpring.damping) / repelSpring.mass * time;
            letter.x += letter.speedX * time;
            letter.y += letter.speedY * time;
        }

        const isStill = Math.hypot(goalX - letter.x, goalY - letter.y) < 0.05 && Math.hypot(letter.speedX, letter.speedY) < 1;
        if (isStill) {
            letter.x = goalX;
            letter.y = goalY;
            letter.speedX = 0;
            letter.speedY = 0;
        }
        const tilt = letter.x / size * 72 * repelTilt;
        letter.element.style.transform = letter.x || letter.y ? `translate(${letter.x.toFixed(2)}px, ${letter.y.toFixed(2)}px) rotate(${tilt.toFixed(2)}deg)` : "";
        return isStill;
    }

    const loop = makeLoop(function (now, frames) {
        const still = letters.filter(function (letter) { return moveLetter(letter, frames); });
        return still.length < letters.length;
    });

    function follow(e) {
        if (!isSeen) return;
        const x = e.clientX - area.left;
        const y = e.clientY - area.top;
        const reach = size * repelReach;
        const isNear = x > -reach && y > -reach && x < area.width + reach && y < area.height + reach;
        if (!isNear) {
            leave();
            return;
        }
        pointer = { x: x, y: y };
        loop.wake();
    }

    function leave() {
        if (!pointer) return;
        pointer = null;
        loop.wake();
    }

    window.addEventListener("pointermove", follow, { passive: true });
    window.addEventListener("pointerdown", follow, { passive: true });
    window.addEventListener("pointercancel", leave);
    window.addEventListener("pointerup", function (e) { if (e.pointerType !== "mouse") leave(); });
    document.documentElement.addEventListener("pointerleave", leave);
    window.addEventListener("resize", measure);
    new ResizeObserver(measure).observe(heading);
    new MutationObserver(measure).observe(heading, { childList: true });
    measure();

    (typeof pageShown === "undefined" ? Promise.resolve() : pageShown).then(function () {
        watchView(heading, function (isInView) {
            isSeen = isInView;
            if (isInView) loop.wake();
            else loop.stop();
        });
    });
}

document.querySelectorAll(".logo h1").forEach(repelTitle);
