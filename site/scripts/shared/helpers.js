/*the small tools every other script shares*/

// true when the page is shown inside another one
const isInsidePreview = window.self !== window.top;

// a finger instead of a mouse
function isTouchScreen() { return window.matchMedia("(pointer: coarse)").matches; }

// keeps a value between two others
function clamp(value, from = 0, to = 1) {
    return Math.min(Math.max(value, from), to);
}

// starts and ends softly
function easeInOut(value) {
    return value < 0.5 ? 4 * value * value * value : 1 - Math.pow(-2 * value + 2, 3) / 2;
}

// the part of the way to go this frame, the same on 60 and 144 hz
function glideStep(amount, frames) {
    return 1 - Math.pow(1 - amount, frames);
}

// calls draw every frame until it returns false
function makeLoop(draw) {
    let frame = null;
    let lastTime = 0;

    function stop() {
        cancelAnimationFrame(frame);
        frame = null;
        lastTime = 0;
    }

    function step(now) {
        const frames = lastTime ? clamp((now - lastTime) / 16.7, 0, 6) : 1;
        lastTime = now;
        frame = requestAnimationFrame(step);
        if (draw(now, frames) === false) stop();
    }

    function wake() {
        if (frame === null) frame = requestAnimationFrame(step);
    }

    return { wake: wake, stop: stop };
}

// calls draw with 0 to 1 over a time
function playFor(time, draw, done) {
    const start = performance.now();
    const loop = makeLoop(function (now) {
        const amount = clamp((now - start) / time);
        draw(amount);
        if (amount < 1) return true;
        if (done) done();
        return false;
    });
    loop.wake();
    return loop;
}

// tells when an element comes on the screen or leaves it
function watchView(element, change) {
    let isInView = false;
    function tell() { change(isInView && !document.hidden); }
    new IntersectionObserver(function (entries) {
        isInView = entries[entries.length - 1].isIntersecting;
        tell();
    }).observe(element);
    document.addEventListener("visibilitychange", tell);
}

// calls show once for every element that comes on the screen
function onceInView(elements, threshold, show) {
    const observer = new IntersectionObserver(function (entries) {
        entries.filter(function (entry) { return entry.isIntersecting; }).forEach(function (entry, index) {
            observer.unobserve(entry.target);
            show(entry.target, index);
        });
    }, { threshold: threshold });
    elements.forEach(function (element) { observer.observe(element); });
}

// calls run once the page has nothing else to do
function whenQuiet(run) {
    if (window.requestIdleCallback) requestIdleCallback(run, { timeout: 4000 });
    else setTimeout(run, 1500);
}

// listens to a real mouse only, not to a finger or a pen
function onMouse(element, type, handler) {
    element.addEventListener(type, function (e) {
        if (e.pointerType === "mouse") handler(e);
    }, { passive: true });
}

// runs for a new width only, not when a phone hides its address bar
function onNewWidth(run) {
    let width = window.innerWidth;
    window.addEventListener("resize", function () {
        if (window.innerWidth === width) return;
        width = window.innerWidth;
        run();
    });
}
