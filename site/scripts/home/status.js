/*live status: the logo, the worlds, who is online and the tab title*/
const serverList = document.querySelector("#server-list");
const titleRow = document.querySelector(".logo");
const titleMeta = document.querySelector("#title-meta");
const menuPlayers = document.querySelector("#menu-players");
const titleHeading = document.querySelector(".logo h1");

// the word never changes, only what screen readers hear
setTitleWord("MINECRAFT", "DS Network, a Minecraft server");

function setTitleState(state) {
    titleHeading.setAttribute("aria-label", "DS Network, a Minecraft server: " + state);
}
let lastStatus = null;

// the addresses come from config.js
function fillAddresses() {
    const java = document.querySelector("#java-address");
    const bedrock = document.querySelector("#bedrock-address");
    java.textContent = site.javaAddress;
    java.setAttribute("data-copy", site.javaAddress);
    java.setAttribute("aria-label", "Copy Java address " + site.javaAddress);
    bedrock.textContent = site.bedrockAddress;
    document.querySelector("#bedrock-port").textContent = site.bedrockPort;
    bedrock.setAttribute("data-copy", site.bedrockAddress);
    bedrock.setAttribute("aria-label", "Copy Bedrock address " + site.bedrockAddress + ", port " + site.bedrockPort);
    // the same address for both shows once
    java.closest(".addresses").toggleAttribute("data-same", site.javaAddress === site.bedrockAddress);
}

fillAddresses();

function playersText(server) {
    if (!server.online || !server.players) return "";
    return server.players.online + "/" + server.players.max;
}

function worldState(server) {
    return server.name + " · " + [worldWord(server), server.asleep ? "· join to wake it" : playersText(server)].filter(Boolean).join(" ");
}

// one world in the menu, with a gem that shows if it is up; it opens its popup (panels.js)
function worldButton(server) {
    const state = worldState(server);
    return h("button", { class: "mc-button world" + (server.online ? "" : server.asleep ? " is-asleep" : " is-down"), type: "button", "data-server": server.name, "data-name": state, "aria-label": state },
        worldThumb(server.name), h("i", { class: "gem" }));
}

// who is online as a hotbar, padded with empty slots
const hotbar = document.querySelector("#hotbar");
const hotbarScroll = document.querySelector("#hotbar-scroll");
// nine slots, like the game's hotbar
const hotbarSlots = 9;

function emptySlots(count) {
    return Array.from({ length: count }, function () { return h("li", { class: "slot is-empty", role: "none" }); });
}

// the names of everyone online, on the network or any server, each once
function onlineNames(status) {
    const names = [];
    for (const server of [status.network, ...status.servers]) {
        for (const name of (server.players && server.players.names) || []) {
            if (!names.includes(name)) names.push(name);
        }
    }
    return names;
}

// the experience bar: loose blocks
const xpBlocks = 20;
const xpTrack = document.querySelector("#xp-track");
for (let index = 0; index < xpBlocks; index++) xpTrack.append(h("i", { style: "--i: " + index }));

function onlineCount(status) {
    return status.network.online && status.network.players ? status.network.players.online : 0;
}

function renderHotbar(status) {
    const count = onlineCount(status);
    const names = onlineNames(status);

    const players = Math.max(count, names.length);
    const slots = [];
    for (let index = 0; index < players; index++) {
        const name = names[index];
        slots.push(name
            ? h("li", { class: "slot", role: "button", "data-name": name, tabindex: "0", "aria-label": name }, playerHead(name))
            : h("li", { class: "slot is-hidden", role: "img", "data-name": "hidden player", "aria-label": "hidden player" }, plainHead()));
    }
    slots.push(...emptySlots(Math.max(0, hotbarSlots - players)));
    hotbar.style.setProperty("--slots", slots.length);
    hotbar.replaceChildren(...slots);
    hotbar.setAttribute("aria-label", players + " players online");
    document.querySelector("#hotbar-count").textContent = count;
    const most = status.network.players && status.network.players.max;
    // whole blocks only, one as soon as somebody is on
    const full = count && most ? Math.max(1, Math.min(xpBlocks, Math.round(count / most * xpBlocks))) : 0;
    [...xpTrack.children].forEach(function (block, index) { block.classList.toggle("is-full", index < full); });
}

// the name tooltip, outside the scroll box so it isn't cut off
const hotbarTip = h("div", { class: "hotbar-tip", "aria-hidden": "true" });
hotbarTip.hidden = true;
document.body.append(hotbarTip);

function showTip(slot) {
    if (!slot || !slot.dataset.name) {
        hotbarTip.hidden = true;
        return;
    }
    const box = slot.getBoundingClientRect();
    hotbarTip.textContent = slot.dataset.name;
    hotbarTip.style.left = box.left + box.width / 2 + "px";
    hotbarTip.style.top = box.top + "px";
    hotbarTip.hidden = false;
}
[hotbar, serverList].forEach(function (list) {
    list.addEventListener("pointerover", function (e) { showTip(e.target.closest("[data-name]")); });
    list.addEventListener("focusin", function (e) { showTip(e.target.closest("[data-name]")); });
    list.addEventListener("pointerleave", function () { hotbarTip.hidden = true; });
    list.addEventListener("focusout", function () { hotbarTip.hidden = true; });
    list.addEventListener("click", function () { hotbarTip.hidden = true; });
});
hotbarScroll.addEventListener("scroll", function () { hotbarTip.hidden = true; }, { passive: true });

// a mouse wheel scrolls the hotbar sideways when it's full
hotbarScroll.addEventListener("wheel", function (e) {
    if (hotbarScroll.scrollWidth <= hotbarScroll.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    hotbarScroll.scrollLeft += e.deltaY;
    e.preventDefault();
}, { passive: false });

const drawnLists = new Map();

function isNew(name, data) {
    const text = JSON.stringify(data);
    if (drawnLists.get(name) === text) return false;
    drawnLists.set(name, text);
    return true;
}

function render(status) {
    const network = status.network;
    titleRow.dataset.state = network.online ? "online" : "offline";
    setTitleState(network.online ? "online" : "offline");

    titleMeta.textContent = network.online ? "online (" + playersText(network) + ")" : "down";
    menuPlayers.replaceChildren(network.online ? playersText(network) : "down", pingBars(network.online, network.latencyMs));

    // only drawn again when it changed, so what you point at stays
    if (isNew("hotbar", [status.network.players, onlineNames(status)])) renderHotbar(status);
    if (isNew("worlds", [status.servers.map(worldState), status.archived])) {
        serverList.replaceChildren(...status.servers.map(worldButton), ...archiveButton(status.archived));
    }

    document.title = "DS Network · " + (network.online ? "online " + playersText(network) : "offline");
    lastStatus = status;
    document.dispatchEvent(new CustomEvent("status", { detail: status }));
}

// the chest behind the worlds: the archived ones, when there are any
function archiveButton(worlds) {
    if (!worlds || worlds.length === 0) return [];
    const chest = chestIcon();
    return [h("button", { class: "mc-button world", type: "button", "data-archive": "", "data-name": "archived worlds · " + worlds.length, "aria-label": "Archived worlds" }, chest)];
}

// empty slots until the first answer
hotbar.style.setProperty("--slots", hotbarSlots);
hotbar.replaceChildren(...emptySlots(hotbarSlots));

function renderUnreachable(error) {
    titleRow.dataset.state = "unknown";
    setTitleState("status unknown");
    titleMeta.textContent = "no answer";
    if (!lastStatus) {
        serverList.replaceChildren(h("p", { class: "menu-note" }, error.message));
    }
}

async function refresh() {
    try {
        render(await api("/api/status"));
    } catch (error) {
        renderUnreachable(error);
    }
}

// the worlds are drawn with panels.js, so once every script is there
document.addEventListener("DOMContentLoaded", refresh);
setInterval(function () {
    if (!document.hidden) refresh();
}, site.refreshSeconds * 1000);
document.addEventListener("visibilitychange", function () {
    if (!document.hidden) refresh();
});
