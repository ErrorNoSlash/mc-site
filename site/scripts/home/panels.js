/*what goes in the popups: servers, players, archived worlds and the form*/
const requestForm = document.querySelector("#request-form");

// the network in the status popup, its worlds are on the shelf under it (bookshelf.js)
function serverIcon(isNetwork) {
    // a grass block, or for the proxy a chest
    const rects = isNetwork
        ? [[0, 0, 8, 8, 1, "#3a2410"], [1, 1, 6, 6, 1, "#b0762a"], [0, 3, 8, 1, 1, "#3a2410"], [3, 2, 2, 3, 1, "#d8d8d8"]]
        : [[0, 0, 8, 8, 1, "#79553a"], [0, 0, 8, 2, 1, "#6fae3e"], [0, 2, 3, 1, 1, "#5a9032"], [5, 2, 3, 1, 1, "#5a9032"], [2, 5, 1, 1, 1, "#5c3f2a"], [6, 6, 1, 1, 1, "#94694a"]];
    const icon = pixelSvg(8, 8, rects);
    icon.classList.add("mc-icon");
    return icon;
}

function networkEntry(server) {
    const detail = server.online ? site.javaAddress + (server.motd ? " · " + server.motd : "") : "Can't connect to server";
    return h("button", { class: "mc-entry is-network", type: "button", "data-copy": site.javaAddress, title: "Copy the address" },
        serverIcon(true),
        h("span", { class: "mc-entry-text" },
            h("b", null, server.name),
            h("small", null, detail)
        ),
        h("span", { class: "mc-entry-state" }, server.online ? playersText(server) : "", pingBars(server.online, server.latencyMs))
    );
}

function fillStatusPanel(status) {
    if (!status) return;
    document.querySelector("#panel-servers").replaceChildren(networkEntry(status.network));
    fillShelf(document.querySelector("#shelf"), [...status.servers, ...(status.archived || [])]);

    const names = onlineNames(status);
    const count = status.network.online && status.network.players ? status.network.players.online : 0;
    document.querySelector("#panel-players").textContent = count === 0 ? "Nobody is online right now."
        : count + " online" + (names.length ? ": " + names.join(", ") + (count > names.length ? " and " + (count - names.length) + " more" : "") : "");
}

// a player in the hotbar, only what the server list shows anyone
function fillPlayerPanel(name) {
    const servers = lastStatus ? lastStatus.servers.filter(function (server) {
        return server.players && server.players.names.includes(name);
    }) : [];
    // floodgate puts a dot in front of Bedrock names
    const isBedrock = name.startsWith(".");

    document.querySelector("#panel-player-title").textContent = name;
    document.querySelector("#panel-player-body").replaceChildren(playerCard(name, null, [
        ["edition", isBedrock ? "Bedrock" : "Java"],
        ["status", "online now"],
        ["playing on", servers.length ? servers.map(function (server) { return server.name; }).join(", ") : lastStatus.network.name]
    ]));
    const buttons = [h("button", { class: "mc-button", type: "button", "data-popup": "status" }, "Server List")];
    if (!isBedrock) buttons.unshift(h("a", { class: "mc-button", href: "https://namemc.com/profile/" + encodeURIComponent(name), target: "_blank", rel: "noopener" }, "NameMC ", h("span", { class: "go-arrow", "aria-hidden": "true" }, "↗")));
    document.querySelector("#panel-player-buttons").replaceChildren(...buttons);
}

// archived worlds, the newest first
function sizeText(bytes) {
    const units = ["B", "KB", "MB", "GB", "TB"];
    let size = bytes;
    let unit = 0;
    while (size >= 1024 && unit < units.length - 1) {
        size /= 1024;
        unit++;
    }
    return (size >= 10 || unit === 0 ? Math.round(size) : size.toFixed(1)) + " " + units[unit];
}

// a small landscape, always the same for the same name
function worldThumb(name) {
    let seed = 0;
    for (const letter of name) seed = (seed * 31 + letter.charCodeAt(0)) >>> 0;
    function random() {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
    }
    const isTurned = random() > 0.5;
    const treeAt = 3 + Math.floor(random() * 3), sunAt = 12 + Math.floor(random() * 2), cloudAt = 7 + Math.floor(random() * 2);
    const rects = [[0, 0, 16, 16, 1, "#8db8ff"], [0, 0, 16, 4, 1, "#6c9cf5"], [sunAt, 2, 2, 2, 1, "#fff3a8"]];
    rects.push([cloudAt, 4, 4, 1, 1, "#ffffff"], [cloudAt + 1, 3, 2, 1, 1, "#ffffff"]);
    // hills: grass on top, dirt under it, the odd stone
    let ground = 9;
    const heights = [];
    for (let x = 0; x < 16; x++) {
        ground = Math.max(8, Math.min(10, ground + Math.round((random() - 0.5) * 2.2)));
        heights.push(ground);
        rects.push([x, ground, 1, 1, 1, "#7cc142"], [x, ground + 1, 1, 1, 1, "#5a9032"], [x, ground + 2, 1, 14 - ground, 1, "#79553a"]);
        if (random() > 0.7) rects.push([x, ground + 3 + Math.floor(random() * 3), 1, 1, 1, "#8c8c8c"]);
    }
    const base = heights[treeAt], [leaves, shade] = random() > 0.5 ? ["#3c8234", "#2f6b2a"] : ["#d97628", "#b95a18"];
    rects.push([treeAt, base - 2, 1, 2, 1, "#4a3018"], [treeAt - 1, base - 5, 3, 1, 1, leaves], [treeAt - 2, base - 4, 5, 1, 1, leaves], [treeAt - 2, base - 3, 5, 1, 1, shade]);
    const thumb = pixelSvg(16, 16, isTurned ? rects.map(function ([x, y, width, ...rest]) { return [16 - x - width, y, width, ...rest]; }) : rects);
    // always fills its frame
    thumb.setAttribute("preserveAspectRatio", "xMidYMid slice");
    thumb.classList.add("world-thumb");
    return thumb;
}

function fillArchivePanel(worlds) {
    const newestFirst = [...(worlds || [])].sort(function (a, b) { return b.archivedAt.localeCompare(a.archivedAt); });
    fillShelf(document.querySelector("#archive-shelf"), newestFirst);
    // the line above the list: how many worlds, and how much space they take together
    const total = newestFirst.reduce(function (sum, world) { return sum + (typeof world.size === "number" ? world.size : 0); }, 0);
    document.querySelector("#panel-archive-count").textContent = newestFirst.length + (newestFirst.length === 1 ? " world" : " worlds")
        + (total ? " · " + sizeText(total) + " packed away" : "");
}

// a world, kept up to date while its popup is open
let openServerKey = null;

function serverFor(key) {
    if (!lastStatus) return null;
    if (key === "network") return lastStatus.network;
    return [...lastStatus.servers, ...(lastStatus.archived || [])].find(function (world) { return world.name === key; });
}

function fillServerPanel(key, isOpening) {
    const world = serverFor(key);
    if (!world || (isBookBusy() && !isOpening)) return;
    const isNetwork = key === "network";
    const book = openBookFor(world, isNetwork, isOpening);
    if (!book) return;
    document.querySelector("#panel-server-title").textContent = world.archivedAt ? "Archived World" : isNetwork ? "Network" : "World";
    document.querySelector("#panel-server-body").replaceChildren(book);
    document.querySelector("#panel-server-buttons").replaceChildren(
        isNetwork ? h("button", { class: "mc-button", type: "button", "data-copy": site.javaAddress }, "Copy Address")
            : world.archivedAt ? h("button", { class: "mc-button", type: "button", "data-popup": "archive" }, "Archived Worlds")
                : h("button", { class: "mc-button", type: "button", "data-popup": "status" }, "Server List"),
        world.archivedAt ? h("button", { class: "mc-button", type: "button", "data-close": "" }, "Done")
            : h("button", { class: "mc-button", type: "button", "data-popup": "join" }, "Join Server")
    );
}

// the form goes into the join popup, and the meadow rests behind a popup
document.addEventListener("popupchange", function (e) {
    const name = e.detail.name;
    if (name !== "server") openServerKey = null;
    if (name === "join") document.querySelector("#panel-form").append(requestForm);
    if (name === "status") fillStatusPanel(lastStatus);
    restMeadow(name !== "");
});
document.addEventListener("qrchange", function (e) { restMeadow(e.detail.isOpen); });

// the server and player popups have buttons that open one of the others
veil.addEventListener("click", function (e) {
    const server = e.target.closest("[data-server]:not(.book)");
    if (server) openServer(server.dataset.server);
});

document.querySelector("#panel-refresh").addEventListener("click", refresh);

// the join popup has its own "already asked?" button
const pageModeToggle = document.querySelector("#mode-toggle");
const panelCheck = document.querySelector("#panel-check");
panelCheck.addEventListener("click", function () {
    pageModeToggle.click();
    panelCheck.textContent = pageModeToggle.textContent.replace(/(^|\s)\S/g, function (letter) { return letter.toUpperCase(); });
});

// the popups follow the live status while they are open; the archived list always does
document.addEventListener("status", function (e) {
    fillArchivePanel(e.detail.archived);
    if (!document.querySelector("#panel-status").hidden) fillStatusPanel(e.detail);
    if (openServerKey && !document.querySelector("#panel-server").hidden) fillServerPanel(openServerKey);
});

// a server: fill its popup and show it
function openServer(key, opener) {
    openServerKey = key;
    fillServerPanel(key, true);
    showPopup("server", opener);
}

// a world opens its server, the archived row opens its list
function openRow(row) {
    if (row.hasAttribute("data-archive")) showPopup("archive", row);
    else openServer(row.dataset.server, row);
}

serverList.addEventListener("click", function (e) {
    const row = e.target.closest("[data-server], [data-archive]");
    if (row) openRow(row);
});

// a named head in the hotbar opens its player, by click, tap, Enter or Space
function openPlayer(slot) {
    hotbarTip.hidden = true;
    fillPlayerPanel(slot.dataset.name);
    showPopup("player", slot);
}

hotbar.addEventListener("click", function (e) {
    const slot = e.target.closest(".slot[data-name]:not(.is-hidden)");
    if (slot) openPlayer(slot);
});

hotbar.addEventListener("keydown", function (e) {
    const slot = e.target.closest(".slot[data-name]:not(.is-hidden)");
    if (!slot || (e.key !== "Enter" && e.key !== " ")) return;
    e.preventDefault();
    openPlayer(slot);
});

// the menu opens the form to ask, or to look an earlier question up
document.querySelectorAll(".menu [data-popup='join']").forEach(function (button) {
    button.addEventListener("click", function () {
        const isChecking = pageModeToggle.textContent !== "already asked?";
        if (isChecking !== button.hasAttribute("data-check")) panelCheck.click();
    });
});
