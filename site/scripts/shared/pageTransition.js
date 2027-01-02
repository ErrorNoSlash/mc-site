/*covers the page, opens the next one and uncovers that (the cover itself is in the file before this one)*/
const storageKey = "pageTransition";
const maximumWaitTime = 200;

let isLeaving = false;

// the address of the next page, it knows that it opens from under the squares
function curtainUrl(url) {
    const nextUrl = new URL(url);
    nextUrl.searchParams.set("via", "curtain");
    return nextUrl.href;
}

// gets a page in advance, so it is there when the squares are
const fetchedPages = new Set();
function fetchPage(url) {
    const address = curtainUrl(url);
    if (fetchedPages.has(address)) return;
    fetchedPages.add(address);
    const hint = document.createElement("link");
    hint.rel = "prefetch";
    hint.href = address;
    document.head.append(hint);
}

// covers the page, then opens the next one
function goToPage(url) {
    if (isLeaving) return;
    isLeaving = true;
    fetchPage(url);
    // an open menu would stand on top of the cover
    document.querySelectorAll("[popover]").forEach(function (box) { if (box.hidePopover) box.hidePopover(); });
    try {
        sessionStorage.setItem(storageKey, "true");
    } catch (error) { }

    flipPage(true, coverTime).then(function () { window.location.href = curtainUrl(url); });
}

// the address of a link, only when it goes to another page of this site
function pageBehind(target) {
    const link = target.closest && target.closest("a[href]");
    if (!link || link.target === "_blank" || link.hasAttribute("download") || link.pathname.endsWith(".xml")) return "";
    const url = new URL(link.href);
    if (url.protocol !== location.protocol || url.origin !== location.origin) return "";
    return url.pathname === location.pathname ? "" : url.href;
}

// the other pages come in while the preloader plays
if (htmlElement.classList.contains("is-loading")) document.querySelectorAll("a[href]").forEach(function (link) {
    const url = pageBehind(link);
    if (url) fetchPage(url);
});

document.addEventListener("click", function (e) {
    if (e.defaultPrevented || e.button !== 0) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const url = pageBehind(e.target);
    if (!url) return;
    e.preventDefault();
    goToPage(url);
});

// the same page in the other language is there before you press
pageShown.then(function () {
    whenQuiet(function () { document.querySelectorAll(".lang-toggle").forEach(function (link) { fetchPage(link.href); }); });
});

// pointing at a link or touching it is enough to start loading
["pointerover", "touchstart", "focusin"].forEach(function (name) {
    document.addEventListener(name, function (e) {
        const url = pageBehind(e.target);
        if (url) fetchPage(url);
    }, { passive: true });
});

// back button: the page must not still be covered
window.addEventListener("pageshow", function (e) {
    if (!e.persisted) return;
    isLeaving = false;
    dropFlip();
    try {
        sessionStorage.removeItem(storageKey);
    } catch (error) { }
});

// coming from another page: open once the page is drawn and the fonts are ready
if (htmlElement.classList.contains("is-arriving")) {
    try {
        sessionStorage.removeItem(storageKey);
    } catch (error) { }
    let isOpened = false;
    const open = function () {
        if (isOpened) return;
        isOpened = true;
        flipPage(false, uncoverTime).then(dropFlip);
        htmlElement.classList.remove("is-arriving");
        // the page starts to move when the cover is as good as gone, both at once would stutter
        setTimeout(showPage, uncoverTime * 0.75);
    };
    pageDrawn.then(function () {
        document.fonts.ready.then(open);
        setTimeout(open, maximumWaitTime);
    });
}
