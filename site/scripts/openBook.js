/*one world as an open book: its cover turns, the world on the left page and what is known on the right*/
const wideView = "0 2 16 9"; // the wide piece of a world's picture
let bookPages = "";

// on a phone the book lies on its side: its back on top, the cover opens up
function isBookLying() { return window.matchMedia("(max-width: 560px)").matches; }

// a wide piece of the landscape, on a phone all of it
function pagePicture(world, isNetwork) {
    const picture = isNetwork ? serverIcon(true) : worldThumb(world.name);
    if (!isNetwork && !isBookLying()) picture.setAttribute("viewBox", wideView);
    picture.classList.add("page-picture", isNetwork ? "is-icon" : "is-wide");
    return picture;
}

function worldFacts(world, isNetwork) {
    const day = function (date) { return new Date(date).toLocaleDateString([], { day: "numeric", month: "long", year: "numeric" }); };
    if (world.archivedAt) return [["status", "archived"], ["since", day(world.archivedAt)], typeof world.size === "number" ? ["size", sizeText(world.size)] : null];
    const names = (world.players && world.players.names) || [];
    const heads = names.map(function (name) {
        return headButton(name, null, function () {
            fillPlayerPanel(name);
            showPopup("player");
        });
    });
    return [
        ["status", world.online ? "online" : world.off ? "turned off" : "down"],
        !world.online && world.off && world.off.reason ? ["why", world.off.reason] : null,
        !world.online && world.off ? ["since", day(world.off.since)] : null,
        isNetwork ? ["address", h("button", { class: "copy-text", type: "button", "data-copy": site.javaAddress, title: "Copy" }, site.javaAddress)] : null,
        world.online && world.version && !isNetwork ? ["version", world.version] : null,
        world.online && world.players ? ["players", playersText(world)] : null,
        world.online && typeof world.latencyMs === "number" ? ["ping", world.latencyMs + " ms"] : null,
        heads.length ? ["on now", h("span", { class: "info-heads" }, ...heads)] : null
    ];
}

// on a lying book the words stand on their side first, enchantBook turns them
function pageOf(side, ...words) {
    const text = h("div", { class: "page-text" }, ...words);
    const page = h("div", { class: "page " + side }, text);
    if (!isBookLying()) return page;
    const asPrinted = text.cloneNode(true);
    asPrinted.inert = true;
    asPrinted.querySelectorAll(".is-wide").forEach(function (picture) { picture.setAttribute("viewBox", wideView); });
    page.append(h("div", { class: "page-side", "aria-hidden": "true" }, asPrinted));
    return page;
}

// isOpening turns the cover, a refresh of the same world only changes the words
function openBookFor(world, isNetwork, isOpening) {
    const text = JSON.stringify([world.name, bookLines(world), world.latencyMs]);
    if (!isOpening && text === bookPages) return null;
    bookPages = text;
    const about = site.serverInfo[world.name.toLowerCase()] || (world.archivedAt ? "Nobody plays here any more, but everything built in it is still there." : "");
    const facts = worldFacts(world, isNetwork).filter(Boolean).flatMap(function (fact) { return [h("dt", null, fact[0]), h("dd", null, fact[1])]; });
    return h("div", { class: "open-book" + (isOpening ? " is-opening is-standing is-printed" : ""), "data-name": world.name, style: "--spine: " + bookColor(world.name) },
        pageOf("is-right", h("dl", { class: "page-facts" + (world.online ? " is-up" : "") }, ...facts)),
        h("div", { class: "leaf" },
            pageOf("is-left", pagePicture(world, isNetwork), h("h3", null, world.name), h("p", null, about)),
            h("div", { class: "leaf-cover", "aria-hidden": "true" }, bookFront(world, isNetwork ? serverIcon(true) : undefined))
        )
    );
}

// the words fly up as runes and come back the way you hold your phone
function enchantBook(book) {
    if (!book.querySelector(".page-side")) return;
    book.classList.remove("is-printed");
    enchant(book);
}
veil.addEventListener("animationend", function (e) {
    if (e.animationName === "turn-cover") enchantBook(e.target.closest(".open-book"));
});

// PICKING A BOOK: it flies to the middle and opens there, on a phone it turns on its side first
const flyTime = 520;
const turnTime = 340; // extra on a phone
const shutTime = 400;
const flightSteps = 30;
let bookFlight = null; // the cover in the air and what moves with it
let shutTimer = 0;

function isBookBusy() { return Boolean(bookFlight || shutTimer); }

// where the shut book lies in its window: half as big as the open one, in the middle
function shutBox(book) {
    const box = book.getBoundingClientRect();
    return isBookLying() ? new DOMRect(box.left, box.top + box.height / 4, box.width, box.height / 2)
        : new DOMRect(box.left + box.width / 4, box.top, box.width / 2, box.height);
}

function endFlight() {
    if (!bookFlight) return;
    const { moves, cover, coming, leaving, book } = bookFlight;
    bookFlight = null;
    moves.forEach(function (move) { move.cancel(); });
    cover.remove();
    coming.classList.remove("is-coming");
    leaving.classList.remove("is-leaving");
    leaving.hidden = leaving !== popupPanel(popupName);
    book.style.visibility = "";
}

// the middle and the size of a standing book
function standingBox(box, isTurned) {
    return { x: box.left + box.width / 2, y: box.top + box.height / 2, width: isTurned ? box.height : box.width, height: isTurned ? box.width : box.height };
}

// the whole flight, so the browser can play it on its own; big is 0 on the shelf and 1 in the window
function flightFrames(from, to, isLying, isFaded) {
    return Array.from({ length: flightSteps + 1 }, function (nothing, index) {
        const big = easeInOut(index / flightSteps), lift = Math.sin(big * Math.PI);
        const scale = between(from.height, to.height, big) / to.height;
        // the cover is a bit wider in the window
        const cut = Math.max(0, (to.width - between(from.width, to.width, big) / scale) / 2);
        // first it comes off the shelf, then it turns
        const turn = isLying ? easeInOut(clamp((big - 0.25) / 0.75)) * 90 : 0;
        const x = between(from.x, to.x, big) - to.width / 2, y = between(from.y, to.y, big) - to.height / 2 - lift * from.height * 0.22;
        const frame = { transform: `translate(${x}px, ${y}px) rotate(${turn - lift * 5}deg) scale(${scale})`, clipPath: `inset(0 ${cut}px)` };
        if (isFaded) frame.filter = `saturate(${between(0.45, 1, big)}) brightness(${between(0.8, 1, big)})`;
        return frame;
    });
}

function flyBook(book, onShelf, leaving, isPicked, done) {
    const world = serverFor(book.dataset.server), coming = popupPanel(popupName), isLying = isBookLying();
    const from = standingBox(onShelf, false), to = standingBox(shutBox(document.querySelector("#panel-server .open-book")), isLying);
    const cover = h("div", { class: "book-flight", "aria-hidden": "true", style: `--spine: ${bookColor(world.name)}; width: ${to.width}px; height: ${to.height}px` }, bookFront(world));
    veil.append(cover);

    // the window it leaves only goes once the other one is there
    coming.getAnimations().forEach(function (fade) { fade.cancel(); });
    coming.classList.add("is-coming");
    leaving.hidden = false;
    leaving.classList.add("is-leaving");
    book.style.visibility = "hidden";
    const timing = { duration: flyTime + (isLying ? turnTime : 0), fill: "both" };
    const flight = cover.animate(flightFrames(from, to, isLying, !book.classList.contains("is-up")), { ...timing, direction: isPicked ? "normal" : "reverse" });
    flight.onfinish = function () {
        endFlight();
        done();
    };
    bookFlight = {
        moves: [
            flight,
            coming.animate([{ opacity: 0 }, { opacity: 1, offset: 0.4 }, { opacity: 1 }], timing),
            leaving.animate([{ opacity: 1 }, { opacity: 1, offset: 0.4 }, { opacity: 0, offset: 0.7 }, { opacity: 0 }], timing)
        ],
        cover: cover, coming: coming, leaving: leaving, book: book
    };
}

function pickBook(book) {
    if (isBookBusy()) return;
    const shelfPanel = book.closest(".panel");
    book.getAnimations().forEach(function (turn) { turn.finish(); });
    const onShelf = book.getBoundingClientRect();
    openServerKey = book.dataset.server;
    fillServerPanel(openServerKey, true);
    const open = document.querySelector("#panel-server .open-book");
    open.classList.remove("is-standing");
    open.classList.replace("is-opening", "is-waiting");
    morphPressed = null;
    showPopup("server", book);
    flyBook(book, onShelf, shelfPanel, true, function () { open.classList.replace("is-waiting", "is-opening"); });
    open.style.setProperty("--wait", "0s");
}

// the cover shuts, then the window closes or the book goes back to its shelf
document.addEventListener("popupleave", function (e) {
    const { name, next, go } = e.detail;
    const isDone = isBookBusy();
    clearTimeout(shutTimer);
    shutTimer = 0;
    endFlight();
    if (name !== "server" || isDone || !["", "status", "archive"].includes(next)) return;
    e.preventDefault();
    const open = document.querySelector("#panel-server .open-book");
    // from where it is, also halfway through opening
    const leaf = open.querySelector(".leaf");
    const aside = getComputedStyle(open).transform, turned = getComputedStyle(leaf).transform;
    open.style.setProperty("--from-aside", aside);
    leaf.style.setProperty("--from-turned", turned);
    open.classList.remove("is-opening", "is-standing");
    open.classList.add("is-shutting", "is-printed");
    const pressed = morphPressed;
    shutTimer = setTimeout(function () {
        morphPressed = next ? null : pressed;
        go();
        const shelf = next && popupPanel(next).querySelector(".shelf");
        const book = shelf && [...shelf.children].find(function (item) { return item.dataset.server === open.dataset.name; });
        if (!book) return;
        openBook(book);
        book.scrollIntoView({ block: "nearest", inline: "nearest" });
        flyBook(book, book.getBoundingClientRect(), popupPanel("server"), false, function () { });
        open.classList.add("is-waiting");
    }, shutTime);
});
