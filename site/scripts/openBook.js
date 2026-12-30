/*one world as an open book: its cover turns, the world on the left page and what is known on the right*/
let bookPages = "";

// a wide piece of the landscape
function pagePicture(world, isNetwork) {
    const picture = isNetwork ? serverIcon(true) : worldThumb(world.name);
    if (!isNetwork) picture.setAttribute("viewBox", "0 3.5 16 9");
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

// isNew turns the cover, a refresh of the same world only changes the words
function openBookFor(world, isNetwork, isOpening) {
    const text = JSON.stringify([world.name, bookLines(world), world.latencyMs]);
    if (!isOpening && text === bookPages) return null;
    bookPages = text;
    const about = site.serverInfo[world.name.toLowerCase()] || (world.archivedAt ? "Nobody plays here any more, but everything built in it is still there." : "");
    const facts = worldFacts(world, isNetwork).filter(Boolean).flatMap(function (fact) { return [h("dt", null, fact[0]), h("dd", null, fact[1])]; });
    return h("div", { class: "open-book" + (isOpening ? " is-opening" : ""), "data-name": world.name, style: "--spine: " + bookColor(world.name) },
        h("div", { class: "page is-right" }, h("dl", { class: "page-facts" + (world.online ? " is-up" : "") }, ...facts)),
        h("div", { class: "leaf" },
            h("div", { class: "page is-left" }, pagePicture(world, isNetwork), h("h3", null, world.name), h("p", null, about)),
            h("div", { class: "leaf-cover", "aria-hidden": "true" }, pagePicture(world, isNetwork), h("b", null, world.name))
        )
    );
}

/*PICKING A BOOK: it leaves the shelf, flies to the middle and opens there; closing shuts the cover first*/
const flyTime = 520;
const shutTime = 400;
let bookFlight = null; // the cover in the air
let shutTimer = 0;

function isBookBusy() { return Boolean(bookFlight || shutTimer); }

// where the shut book lies in its window: half as big as the open one, in the middle
function shutBox(book) {
    const box = book.getBoundingClientRect();
    const isTall = window.matchMedia("(max-width: 560px)").matches;
    return isTall ? new DOMRect(box.left, box.top + box.height / 4, box.width, box.height / 2)
        : new DOMRect(box.left + box.width / 4, box.top, box.width / 2, box.height);
}

function endFlight() {
    if (!bookFlight) return;
    bookFlight.loop.stop();
    bookFlight.cover.remove();
    bookFlight.coming.style.opacity = "";
    bookFlight.coming.classList.remove("is-coming");
    bookFlight.leaving.classList.remove("is-leaving");
    bookFlight.leaving.hidden = bookFlight.leaving !== popupPanel(popupName);
    bookFlight.book.style.visibility = "";
    bookFlight = null;
}

// big is 0 on the shelf and 1 in the window
function flyBook(book, onShelf, leaving, isPicked, done) {
    const world = serverFor(book.dataset.server), coming = popupPanel(popupName);
    const picture = worldThumb(world.name);
    picture.setAttribute("preserveAspectRatio", "xMidYMid slice");
    const cover = h("div", { class: "book-flight" + (book.classList.contains("is-up") ? "" : " is-faded"), "aria-hidden": "true", style: "--spine: " + bookColor(world.name) },
        picture, h("b", null, world.name), h("span", null, bookLines(world)[0]));
    veil.append(cover);

    function draw(big) {
        const inWindow = shutBox(document.querySelector("#panel-server .open-book"));
        const lift = Math.sin(big * Math.PI);
        cover.style.setProperty("--big", big);
        cover.style.setProperty("--lift", lift);
        cover.style.width = between(onShelf.width, inWindow.width, big) + "px";
        cover.style.height = between(onShelf.height, inWindow.height, big) + "px";
        cover.style.transform = `translate(${between(onShelf.left, inWindow.left, big)}px, ${between(onShelf.top, inWindow.top, big) - lift * onShelf.height * 0.22}px) rotate(${lift * -5}deg)`;
    }

    // the window it leaves only goes once the other one is there
    coming.getAnimations().forEach(function (fade) { fade.cancel(); });
    coming.style.opacity = 0;
    coming.classList.add("is-coming");
    leaving.hidden = false;
    leaving.classList.add("is-leaving");
    book.style.visibility = "hidden";
    draw(isPicked ? 0 : 1);
    const loop = playFor(flyTime, function (part) {
        coming.style.opacity = clamp(part * 2.6);
        leaving.style.setProperty("--left", clamp(2.3 - part * 3.2));
        draw(isPicked ? easeInOut(part) : 1 - easeInOut(part));
    }, function () {
        endFlight();
        done();
    });
    bookFlight = { loop: loop, cover: cover, coming: coming, leaving: leaving, book: book };
}

function pickBook(book) {
    if (isBookBusy()) return;
    const shelfPanel = book.closest(".panel");
    book.getAnimations().forEach(function (turn) { turn.finish(); });
    const onShelf = book.getBoundingClientRect();
    openServerKey = book.dataset.server;
    fillServerPanel(openServerKey, true);
    const open = document.querySelector("#panel-server .open-book");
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
    open.classList.remove("is-opening");
    open.classList.add("is-shutting");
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
