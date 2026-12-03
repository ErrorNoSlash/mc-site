/*what goes in the popups, drawn like the game's menu screens: contact links, the server list, a server,
  a player, the archived worlds and the request form. ds/, status? and join? open theirs (data-popup in
  the html); a server in either server list opens that server, a head in the hotbar (or in a server popup)
  that player, and the archived worlds row their list. opening and closing is popup.js*/
const requestForm = document.querySelector("#request-form");
const requestFormHome = requestForm.parentElement;

/* the server list in the status popup, like the multiplayer screen */
function serverIcon(isNetwork) {
    // a grass block, or for the proxy a little stack of them
    const rects = isNetwork
        ? [[0, 0, 8, 8, 0.25], [0, 0, 8, 2, 0.9], [0, 2, 8, 1, 0.55], [1, 4, 1, 1, 0.6], [5, 5, 1, 1, 0.6], [3, 6, 1, 1, 0.6], [6, 3, 1, 1, 0.6]]
        : [[0, 0, 8, 8, 0.25], [0, 0, 8, 2, 0.75], [0, 2, 3, 1, 0.5], [5, 2, 3, 1, 0.5], [2, 5, 1, 1, 0.6], [6, 6, 1, 1, 0.6]];
    const icon = pixelSvg(8, 8, rects);
    icon.classList.add("mc-icon");
    return icon;
}

function serverEntry(server, isNetwork, index) {
    const detail = !server.online ? (server.off ? offText(server.off) : "Can't connect to server")
        : isNetwork ? site.javaAddress + (server.motd ? " · " + server.motd : "")
            : (server.version || "") + (server.players && server.players.names.length ? " · " + server.players.names.join(", ") : "");

    return h("button", isNetwork
        ? { class: "mc-entry is-network", type: "button", "data-copy": site.javaAddress, title: "Copy the address" }
        : { class: "mc-entry" + (server.online ? "" : server.off ? " is-off" : " is-offline"), type: "button", "data-server": String(index), title: "About " + server.name },
        serverIcon(isNetwork),
        h("span", { class: "mc-entry-text" },
            h("b", null, server.name),
            h("small", null, detail)
        ),
        h("span", { class: "mc-entry-state" }, server.online ? playersText(server) : "", pingBars(server.online, server.latencyMs))
    );
}

function fillStatusPanel(status) {
    if (!status) return;
    document.querySelector("#panel-servers").replaceChildren(
        serverEntry(status.network, true),
        ...status.servers.map(function (server, index) { return serverEntry(server, false, index); })
    );

    const names = onlineNames(status);
    const count = status.network.online && status.network.players ? status.network.players.online : 0;
    document.querySelector("#panel-players").textContent = count === 0 ? "Nobody is online right now."
        : count + " online" + (names.length ? ": " + names.join(", ") + (count > names.length ? " and " + (count - names.length) + " more" : "") : "");
}

/* a player in the hotbar: their skin and what the server list says about them. only what anyone
   can already see in the game's server list; nothing from the whitelist */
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

/* archived worlds, like the game's world list: the name, when it was archived and how big the
   archive is (from the status), and its line from config.js. newest first */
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

/*a world's picture, like the thumbnails in the game's world list: a little 16×16 landscape (sky, a
  sun, hills with grass on top, dirt, the odd stone and tree), always the same for the same name*/
function worldThumb(name) {
    let seed = 0;
    for (const letter of name) seed = (seed * 31 + letter.charCodeAt(0)) >>> 0;
    function random() {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
    }
    // sky: lighter towards the top, a square sun, a cloud
    const rects = [[0, 0, 16, 16, 0.16], [0, 0, 16, 3, 0.26], [0, 3, 16, 2, 0.21]];
    rects.push([2 + Math.floor(random() * 4), 2, 2, 2, 0.95]);
    const cloudX = 8 + Math.floor(random() * 4);
    rects.push([cloudX, 3, 4, 1, 0.5], [cloudX + 1, 2, 2, 1, 0.5]);
    // hills: one column at a time, grass on top, dirt under it, the odd stone
    let ground = 9 + Math.floor(random() * 2);
    const treeAt = 2 + Math.floor(random() * 11);
    const heights = [];
    for (let x = 0; x < 16; x++) {
        ground = Math.max(7, Math.min(12, ground + Math.round((random() - 0.5) * 2.4)));
        heights.push(ground);
        rects.push([x, ground, 1, 1, 0.95]);
        rects.push([x, ground + 1, 1, 1, 0.7]);
        rects.push([x, ground + 2, 1, 16 - ground - 2, 0.5]);
        if (random() > 0.7) rects.push([x, ground + 3 + Math.floor(random() * 3), 1, 1, 0.3]);
    }
    // a tree: trunk and a round-ish crown
    const base = heights[treeAt];
    rects.push([treeAt, base - 3, 1, 3, 0.6]);
    rects.push([treeAt - 1, base - 6, 3, 3, 0.85], [treeAt - 2, base - 5, 5, 1, 0.85]);
    const thumb = pixelSvg(16, 16, rects);
    thumb.classList.add("world-thumb");
    return thumb;
}

function archiveEntry(world) {
    const archivedOn = new Date(world.archivedAt).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
    const about = site.serverInfo[world.name.toLowerCase()];
    return h("div", { class: "mc-entry is-archived" },
        worldThumb(world.name),
        h("span", { class: "mc-entry-text" },
            h("b", null, world.name),
            h("small", { class: "world-date" }, "archived " + archivedOn),
            about ? h("small", { class: "world-about" }, about) : null
        ),
        typeof world.size === "number" ? h("span", { class: "world-size" }, sizeText(world.size)) : null
    );
}

function fillArchivePanel(worlds) {
    const newestFirst = [...(worlds || [])].sort(function (a, b) { return b.archivedAt.localeCompare(a.archivedAt); });
    document.querySelector("#panel-archive-list").replaceChildren(...newestFirst.map(archiveEntry));
    // the line above the list: how many worlds, and how much space they take together
    const total = newestFirst.reduce(function (sum, world) { return sum + (typeof world.size === "number" ? world.size : 0); }, 0);
    document.querySelector("#panel-archive-count").textContent = newestFirst.length + (newestFirst.length === 1 ? " world" : " worlds")
        + (total ? " · " + sizeText(total) + " packed away" : "");
}

/* a server: a line about it from config.js and what the status says, with who's on as heads that
   open their player. the popup follows the live status while it is open */
let openServerKey = null;

function serverFor(key) {
    if (!lastStatus) return null;
    return key === "network" ? lastStatus.network : lastStatus.servers[Number(key)];
}

function fillServerPanel(key) {
    const server = serverFor(key);
    if (!server) return;
    const isNetwork = key === "network";
    const about = site.serverInfo[server.name.toLowerCase()];
    const names = (server.players && server.players.names) || [];

    const heads = names.map(function (name) {
        return headButton(name, null, function () {
            fillPlayerPanel(name);
            showPopup("player");
        });
    });

    const picture = serverIcon(isNetwork);
    picture.classList.add("info-picture");
    document.querySelector("#panel-server-title").textContent = server.name;
    const body = [];
    if (about) body.push(h("p", { class: "info-about" }, about));
    body.push(infoCard(picture, [
        ["status", server.online ? "online" : server.off ? "turned off" : "down"],
        !server.online && server.off && server.off.reason ? ["why", server.off.reason] : null,
        !server.online && server.off ? ["since", new Date(server.off.since).toLocaleDateString([], { day: "numeric", month: "long", year: "numeric" })] : null,
        isNetwork ? ["address", h("button", { class: "copy-text", type: "button", "data-copy": site.javaAddress, title: "Copy" }, site.javaAddress)] : null,
        server.online && server.version && !isNetwork ? ["version", server.version] : null,
        server.online && server.players ? ["players", playersText(server)] : null,
        server.online && typeof server.latencyMs === "number" ? ["ping", server.latencyMs + " ms"] : null,
        heads.length ? ["on now", h("span", { class: "info-heads" }, ...heads)] : null
    ]));
    document.querySelector("#panel-server-body").replaceChildren(...body);
    document.querySelector("#panel-server-buttons").replaceChildren(
        isNetwork
            ? h("button", { class: "mc-button", type: "button", "data-copy": site.javaAddress }, "Copy Address")
            : h("button", { class: "mc-button", type: "button", "data-popup": "status" }, "Server List"),
        h("button", { class: "mc-button", type: "button", "data-popup": "join" }, "Join Server")
    );
}

/* what changes with the open popup: the request form lives in the page and visits the join popup while
   that is open, the server list is filled fresh, and the panorama rests behind any popup */
document.addEventListener("popupchange", function (e) {
    const name = e.detail.name;
    if (name !== "server") openServerKey = null;
    if (name === "join") document.querySelector("#panel-form").append(requestForm);
    else if (requestForm.parentElement !== requestFormHome) requestFormHome.append(requestForm);
    if (name === "status") fillStatusPanel(lastStatus);
    panorama.classList.toggle("is-paused", name !== "" || !panoramaOnScreen);
});

/* the server and player popups have buttons that open one of the others */
veil.addEventListener("click", function (e) {
    const server = e.target.closest("[data-server]");
    if (server) openServer(server.dataset.server);
});

document.querySelector("#panel-refresh").addEventListener("click", refresh);

// "already asked?" sits above the form on the page, so the join popup gets its own button for it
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

/* a server: fill its popup and show it */
function openServer(key, opener) {
    openServerKey = key;
    fillServerPanel(key);
    showPopup("server", opener);
}

/* a server row on the page opens its server, the archived worlds row their list; by click, tap,
   Enter or Space */
function openRow(row) {
    if (row.hasAttribute("data-archive")) showPopup("archive", row);
    else openServer(row.dataset.server, row);
}

serverList.addEventListener("click", function (e) {
    const row = e.target.closest("[data-server], [data-archive]");
    if (row) openRow(row);
});

serverList.addEventListener("keydown", function (e) {
    const row = e.target.closest("[data-server], [data-archive]");
    if (!row || (e.key !== "Enter" && e.key !== " ")) return;
    e.preventDefault();
    openRow(row);
});

/* a named head in the hotbar opens its player, by click, tap, Enter or Space */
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

// the title may shrink, the intro row under it may not: tell the CSS how tall that row is
const heroBlock = document.querySelector(".hero");
const leadRow = document.querySelector(".lead");
function measureLead() {
    heroBlock.style.setProperty("--lead-height", leadRow.offsetHeight + "px");
}
if ("ResizeObserver" in window) new ResizeObserver(measureLead).observe(leadRow);
measureLead();
