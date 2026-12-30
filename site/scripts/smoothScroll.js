/*the mouse wheel glides instead of jumping, touch and keys stay as they are (shared)*/
const smoothGlide = 0.115;
let smoothGoal = 0, smoothAt = 0, isSmooth = false;

function smoothEnd() {
    return document.documentElement.scrollHeight - window.innerHeight;
}

const smoothLoop = makeLoop(function (now, frames) {
    smoothGoal = clamp(smoothGoal, 0, smoothEnd());
    smoothAt += (smoothGoal - smoothAt) * glideStep(smoothGlide, frames);
    if (Math.abs(smoothGoal - smoothAt) < 0.4) smoothAt = smoothGoal;
    window.scrollTo({ top: smoothAt, behavior: "instant" });
    isSmooth = smoothAt !== smoothGoal;
    return isSmooth;
});

// a list, a popup or a text field that can still scroll goes first
function hasOwnScroll(e) {
    return e.composedPath().some(function (element) {
        if (!(element instanceof Element) || element === document.documentElement || element === document.body) return false;
        if (element.matches("dialog, [role='dialog'], select")) return true;
        if (element.scrollHeight <= element.clientHeight + 1) return false;
        const style = getComputedStyle(element);
        if (!/auto|scroll/.test(style.overflowY)) return false;
        if (style.overscrollBehaviorY !== "auto") return true;
        return e.deltaY < 0 ? element.scrollTop > 0 : element.scrollTop + element.clientHeight < element.scrollHeight - 1;
    });
}

function isPageLocked() {
    return document.body.classList.contains("popup-open") || [document.documentElement, document.body].some(function (element) { return getComputedStyle(element).overflowY === "hidden"; });
}

if (!isInsidePreview) window.addEventListener("wheel", function (e) {
    if (e.defaultPrevented || e.ctrlKey || e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || !e.deltaY) return;
    if (smoothEnd() < 1 || isPageLocked() || hasOwnScroll(e)) return;
    e.preventDefault();
    // firefox can count in lines or pages
    const step = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? window.innerHeight : 1);
    if (!isSmooth) smoothGoal = smoothAt = window.scrollY;
    smoothGoal = clamp(smoothGoal + step, 0, smoothEnd());
    isSmooth = true;
    smoothLoop.wake();
}, { passive: false });

// a link, a key or a finger takes over
["pointerdown", "keydown", "touchstart", "hashchange"].forEach(function (type) {
    window.addEventListener(type, function () {
        isSmooth = false;
        smoothLoop.stop();
    }, { passive: true });
});
