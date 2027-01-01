/*the worlds as books on a shelf, the picked one turns its cover, after "Bookshelf Cover Flip" by Originkit*/
const bookColors = ["#7a2b24", "#2c5a34", "#2b4578", "#6b4a1f", "#5b2f66", "#1f5f63"];
const openBooks = new Map(); // the open book of every shelf

// the same book has the same colour everywhere
function bookColor(name) {
    const worlds = lastStatus ? [...lastStatus.servers, ...(lastStatus.archived || [])] : [];
    return bookColors[Math.max(0, worlds.findIndex(function (world) { return world.name === name; })) % bookColors.length];
}

// what is on a cover under the name
function bookLines(world) {
    const word = worldWord(world);
    if (world.archivedAt) return [word, new Date(world.archivedAt).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" })];
    if (!world.online) return [word, world.off ? world.off.reason || "" : world.asleep ? "join to wake it" : "not answering"];
    const names = (world.players && world.players.names) || [];
    return [playersText(world) + " playing", names.length ? names.join(", ") : world.version || ""];
}

// the front of a book, the same on the shelf, in the air and in its window
function bookFront(world, picture = worldThumb(world.name)) {
    const [state, detail] = bookLines(world);
    return h("span", { class: "book-front", style: "--letters: " + world.name.length }, picture, h("b", null, world.name), h("span", null, state), h("small", null, detail));
}

function makeBook(world) {
    const [state] = bookLines(world);
    const kind = world.archivedAt ? " is-archived" : world.online ? " is-up" : world.asleep ? " is-asleep" : "";
    return h("button", { class: "book" + kind, type: "button", "data-name": world.name, "data-server": world.name, style: "--spine: " + bookColor(world.name), "aria-label": world.name + ", " + state },
        h("span", { class: "book-turn" },
            h("span", { class: "book-spine" }, h("b", null, world.name), h("i", { class: "gem" })),
            h("span", { class: "book-cover" }, bookFront(world))
        )
    );
}

function openBook(book) {
    openBooks.set(book.parentElement, book.dataset.name);
    [...book.parentElement.children].forEach(function (other) { other.classList.toggle("is-open", other === book); });
}

// drawn again only when something on it changed, the open book stays open
function fillShelf(shelf, worlds) {
    if (!isNew(shelf.id, worlds.map(function (world) { return [world.name, bookLines(world)]; }))) return;
    shelf.replaceChildren(...worlds.map(makeBook));
    const books = [...shelf.children];
    // at first the busiest world
    const busiest = worlds.reduce(function (best, world, index) {
        const count = function (item) { return item.online && item.players ? item.players.online : -1; };
        return count(world) > count(worlds[best]) ? index : best;
    }, 0);
    const book = books.find(function (item) { return item.dataset.name === openBooks.get(shelf); }) || books[busiest];
    if (book) openBook(book);
}

veil.addEventListener("pointerover", function (e) {
    const book = e.target.closest(".book");
    if (book && e.pointerType === "mouse") openBook(book);
});
veil.addEventListener("focusin", function (e) {
    if (e.target.matches(".book:focus-visible")) openBook(e.target);
});

// a finger opens the cover first, the open book leads to its world
veil.addEventListener("click", function (e) {
    const book = e.target.closest(".book");
    if (!book) return;
    if (book.classList.contains("is-open")) return pickBook(book);
    openBook(book);
});
