/*the worlds as books on a shelf, the picked one turns its cover, after "Bookshelf Cover Flip" by Originkit*/
const shelf = document.querySelector("#shelf");
const bookColors = ["#7a2b24", "#2c5a34", "#2b4578", "#6b4a1f", "#5b2f66", "#1f5f63"];
let openBookName = "";

// what is on a cover under the name
function bookLines(world) {
    if (world.archivedAt) return ["archived", new Date(world.archivedAt).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" })];
    if (!world.online) return world.off ? ["turned off", world.off.reason || ""] : ["down", "not answering"];
    const names = (world.players && world.players.names) || [];
    return [playersText(world) + " playing", names.length ? names.join(", ") : world.version || ""];
}

function makeBook(world, index) {
    const [state, detail] = bookLines(world);
    const kind = world.archivedAt ? " is-archived" : world.online ? " is-up" : "";
    return h("button", Object.assign({
        class: "book" + kind, type: "button", "data-name": world.name, style: "--spine: " + bookColors[index % bookColors.length],
        "aria-label": world.name + ", " + state
    }, world.archivedAt ? { "data-archive": "" } : { "data-server": String(index) }),
        h("span", { class: "book-turn" },
            h("span", { class: "book-spine" }, h("b", null, world.name), h("i", { class: "gem" })),
            h("span", { class: "book-cover" }, worldThumb(world.name), h("b", null, world.name), h("span", null, state), h("small", null, detail))
        )
    );
}

function openBook(book) {
    openBookName = book.dataset.name;
    [...shelf.children].forEach(function (other) { other.classList.toggle("is-open", other === book); });
}

// drawn again only when something on it changed, the open book stays open
function fillShelf(status) {
    const worlds = [...status.servers, ...(status.archived || [])];
    if (!isNew("shelf", worlds.map(function (world) { return [world.name, bookLines(world)]; }))) return;
    shelf.replaceChildren(...worlds.map(makeBook));
    const books = [...shelf.children];
    // at first the busiest world
    const busiest = worlds.reduce(function (best, world, index) {
        const count = function (item) { return item.online && item.players ? item.players.online : -1; };
        return count(world) > count(worlds[best]) ? index : best;
    }, 0);
    const book = books.find(function (item) { return item.dataset.name === openBookName; }) || books[busiest];
    if (book) openBook(book);
}

shelf.addEventListener("pointerover", function (e) {
    const book = e.target.closest(".book");
    if (book && e.pointerType === "mouse") openBook(book);
});
shelf.addEventListener("focusin", function (e) {
    if (e.target.matches(".book:focus-visible")) openBook(e.target);
});

// a finger opens the cover first, the open book leads to its world
shelf.addEventListener("click", function (e) {
    const book = e.target.closest(".book");
    if (!book) return;
    if (book.classList.contains("is-open")) return openRow(book);
    openBook(book);
});
