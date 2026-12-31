/*smooth scrolling for the wheel, the keys and links on the page, by Lenis (lenis.min.js, shared)*/
let pageScroll = null;

// a popup or an open menu holds the page still
function isPageLocked() {
    return document.body.classList.contains("popup-open") || [document.documentElement, document.body].some(function (element) { return getComputedStyle(element).overflowY === "hidden"; });
}

// a phone scrolls smoothly on its own, Lenis would make every touch wait for the scripts
if (!isInsidePreview && !isTouchScreen()) {
    // the browser would glide a second time
    document.documentElement.style.scrollBehavior = "auto";
    pageScroll = new Lenis({
        autoRaf: true,
        anchors: true,
        smoothKeyboard: true,
        allowNestedScroll: true,
        naiveDimensions: true,
        stopInertiaOnNavigate: true,
        respectReducedMotion: false,
        prevent: function (element) { return element.matches("dialog, [role='dialog'], select"); },
        virtualScroll: function () { return !isPageLocked(); }
    });
    // a press takes over
    window.addEventListener("pointerdown", function () {
        if (pageScroll.isScrolling !== "smooth") return;
        pageScroll.stop();
        pageScroll.start();
    }, { passive: true });
}
