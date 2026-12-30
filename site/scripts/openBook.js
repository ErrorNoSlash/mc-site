/*one world as an open book: its cover turns, the world on the left page and what is known on the right*/
let bookPages = "";

// a wide piece of the landscape
function pagePicture(world, isNetwork) {
    const picture = isNetwork ? serverIcon(true) : worldThumb(world.name);
    if (!isNetwork) picture.setAttribute("viewBox", "0 3 16 9");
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
    return h("div", { class: "open-book" + (isOpening ? " is-opening" : ""), style: "--spine: " + bookColor(world.name) },
        h("div", { class: "page is-right" }, h("dl", { class: "page-facts" + (world.online ? " is-up" : "") }, ...facts)),
        h("div", { class: "leaf" },
            h("div", { class: "page is-left" }, pagePicture(world, isNetwork), h("h3", null, world.name), h("p", null, about)),
            h("div", { class: "leaf-cover", "aria-hidden": "true" }, pagePicture(world, isNetwork), h("b", null, world.name))
        )
    );
}
