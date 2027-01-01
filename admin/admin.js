/*the admin page: login, what needs you, players, worlds, history and the kick message*/

// the api serves this page itself
site.apiBase = location.origin;
site.skinsPath = "/api/admin/skins/";
site.skinsBy = "uuid";

// where older versions of this page kept the token: cleared on every visit
const oldTokenKey = "whitelistAdminToken";

const loginScreen = document.querySelector("#login-screen");
const pageTabs = document.querySelectorAll(".page-tabs [data-show]");
const loginForm = document.querySelector("#login-form");
const loginOutput = document.querySelector("#login-output");
const adminView = document.querySelector("#admin-view");
const logoutButton = document.querySelector("#logout");
const securityLine = document.querySelector("#security-line");
const addForm = document.querySelector("#add-form");
const filterButtons = document.querySelectorAll(".filters [data-filter]");
const searchBox = document.querySelector("#player-search");
// which players the table shows: all, online, java, bedrock, or the blacklist
let playerFilter = "all";
const notice = document.querySelector("#notice");
const enforceButton = document.querySelector("#enforce");
const messageForm = document.querySelector("#message-form");
const messageBox = messageForm.elements.message;
const messagePreview = document.querySelector("#message-preview");

const playerPanel = document.querySelector("#panel-player");
const confirmTitle = document.querySelector("#confirm-title");
const confirmText = document.querySelector("#confirm-text");
const confirmYes = document.querySelector("#confirm-yes");

let isLoggedIn = false;
let overview = null;
// a login ends after a while without clicks, or at its end time (the API decides)
const loggedOutText = "logged out: unused for a while, or the login reached its end. log in again";
const switchPause = 700; // long enough to read what happened
let renderedKey = "";
let messageDirty = false;
let noticeTimer = null;
let answerConfirm = null;

// login

function forgetOldToken() {
    try {
        sessionStorage.removeItem(oldTokenKey);
        localStorage.removeItem(oldTokenKey);
    } catch (storageOff) { }
}

// admin calls carry the session cookie
function adminApi(path, options = {}) {
    return api(path, { ...options, credentials: "include" });
}

// the reason a call was turned away, in words for the login screen
function loginProblem(error) {
    if (error.status === 403 && error.data && error.data.reason === "network") return "the admin only works from home or over the VPN";
    if (error.status === 429) return "too many wrong tries, wait a while";
    return error.message;
}

// the login form asks for the authenticator code only when 2FA is set up on the API
async function askLoginOptions() {
    let needsCode = true;
    try {
        needsCode = (await adminApi("/api/admin/login")).code;
    } catch (error) {
        // can't tell: keep the field, the API ignores a code it doesn't need
    }
    document.querySelector("#login-code").hidden = !needsCode;
    document.querySelector("#login-code-text").hidden = !needsCode;
    loginForm.elements.code.required = needsCode;
}

// the ground of the main page covers the switch between the login and the admin, and says what happened
async function switchView(words, isIn, change) {
    document.body.classList.toggle("is-entering", isIn);
    document.body.style.setProperty("--terrain", `"${words}"`);
    await flipPage(true, coverTime);
    await Promise.all([change(), new Promise(function (resolve) { setTimeout(resolve, switchPause); })]);
    await flipPage(false, uncoverTime);
    dropFlip();
}

function showLogin(message, tone = "error") {
    adminView.hidden = true;
    loginScreen.hidden = false;
    askLoginOptions();
    logoutButton.hidden = true;
    securityLine.hidden = true;
    if (message) {
        loginOutput.dataset.tone = tone;
        loginOutput.replaceChildren(h("span", null, "> " + message));
    }
}

function flash(message, isError) {
    notice.textContent = (isError ? "! " : "> ") + message;
    notice.hidden = false;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(function () { notice.hidden = true; }, isError ? 7000 : 3000);
}

// a confirm popup closed another way counts as "no"
document.addEventListener("popupchange", function (e) {
    if (e.detail.name === "confirm" || !answerConfirm) return;
    const resolve = answerConfirm;
    answerConfirm = null;
    resolve(false);
});

// asks first, true for the yes button
function askConfirm(title, text, yesLabel) {
    confirmTitle.textContent = title;
    confirmText.textContent = text;
    confirmYes.textContent = yesLabel;
    showPopup("confirm");

    return new Promise(function (resolve) {
        answerConfirm = resolve;
    });
}

function closeConfirm(answer) {
    if (!answerConfirm) return;
    const resolve = answerConfirm;
    answerConfirm = null;
    showPopup("");
    resolve(answer);
}

// runs an admin action, shows what happened and reloads the lists
async function act(promise, success) {
    let ok = false;
    try {
        await promise;
        ok = true;
        if (success) flash(success);
    } catch (error) {
        if (error.status === 401) {
            isLoggedIn = false;
            showLogin(loggedOutText);
            return false;
        }
        flash(error.message, true);
    }
    await load();
    return ok;
}

// rows

function timeAgo(iso) {
    const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
    if (seconds < 5) return "just now";
    if (seconds < 60) return seconds + " sec ago";
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return minutes + " min ago";
    const hours = Math.round(minutes / 60);
    if (hours < 48) return hours + " hr ago";
    return Math.round(hours / 24) + " days ago";
}

// a head that opens its player (headButton is in common.js)
function entryHead(entry) {
    return headButton(entry.name, entry.uuid, function () {
        showPlayer(entry.edition, entry.name, entry.uuid);
    });
}

function editionTag(edition) {
    return h("span", { class: "tag" }, edition);
}

// a line icon from the sprite in index.html
function icon(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "icon");
    svg.setAttribute("aria-hidden", "true");
    const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    use.setAttribute("href", "#i-" + name);
    svg.append(use);
    return svg;
}

// a button that is only an icon, its words in the tooltip and for screen readers
function iconButton(name, label, onclick) {
    return h("button", { class: "icon-button", type: "button", title: label, "aria-label": label, onclick: onclick }, icon(name));
}

// the players listed by name, so a note or a Bedrock name can be matched against them
function listedNames() {
    return overview.whitelist.players.map(function (player) { return player.name; });
}

// a card in "needs you", the safe button first
function needCard(entry, kind, sub, extra, buttons) {
    return h("article", { class: "need-card is-" + kind.replace(/\W+/g, "-") },
        entryHead(entry),
        h("div", { class: "need-text" },
            h("div", { class: "need-name" }, h("b", null, entry.name), editionTag(entry.edition), h("span", { class: "need-kind" }, kind)),
            h("small", null, sub),
            extra
        ),
        h("div", { class: "actions" }, ...buttons)
    );
}

// a waiting request with what helps to decide
function requestCard(request) {
    const sub = ["asked " + timeAgo(request.createdAt)];
    const earlier = overview.requests.filter(function (item) {
        return item.id !== request.id && item.edition === request.edition && item.name.toLowerCase() === request.name.toLowerCase();
    });
    sub.push(earlier.length ? "asked " + (earlier.length + 1) + " times" : "first request");

    const note = (request.note || "").toLowerCase();
    // the java and bedrock name of one person count once
    const bare = function (name) { return name.replace(/^\./, "").toLowerCase(); };
    const named = listedNames()
        .sort(function (a, b) { return Number(a.startsWith(".")) - Number(b.startsWith(".")); })
        .filter(function (name, index, all) { return note.includes(bare(name)) && all.findIndex(function (other) { return bare(other) === bare(name); }) === index; });
    const joined = overview.seen.some(function (entry) { return entry.edition === request.edition && entry.name.toLowerCase() === request.name.toLowerCase(); });
    const facts = [
        request.edition === "bedrock" ? ["gamertag", "“" + request.enteredName + "”"] : ["account", request.uuid ? "real, Mojang" : "not checked"],
        named.length ? ["knows", named.join(", ") + " (listed)"] : null,
        ["joined before", joined ? "yes" : "no"]
    ].filter(Boolean);

    return needCard(request, "request", sub.join(" · "), [
        request.note ? h("span", { class: "note" }, request.note) : null,
        h("span", { class: "facts" }, ...facts.map(function (fact) { return h("span", null, fact[0] + " ", h("b", null, fact[1])); }))
    ], [
        h("button", {
            class: "pill is-main", type: "button",
            onclick: function () { approve(request); }
        }, icon("check"), "approve"),
        h("button", {
            class: "pill", type: "button",
            onclick: function () { act(adminApi("/api/admin/requests/" + request.id + "/deny", { method: "POST" }), request.name + " denied"); }
        }, "deny"),
        iconButton("ban", "Deny and blacklist " + request.name, function () { block(request.name, { requestId: request.id }); })
    ]);
}

// asks first, then blacklists and kicks them
async function block(name, body) {
    const sure = await askConfirm("Blacklist " + name + "?",
        "They come off the whitelist, any request is declined, and they can't join or ask again (whitelist on or off). If they're online they get kicked.",
        "Blacklist");
    if (!sure) return false;
    return act(adminApi("/api/admin/blocked", { method: "POST", body: body }), name + " is blacklisted");
}

function approve(request) {
    act(adminApi("/api/admin/requests/" + request.id + "/approve", { method: "POST" }), request.name + " is whitelisted");
}

function unblock(player) {
    return act(adminApi("/api/admin/blocked/" + encodeURIComponent(player.key), { method: "DELETE" }), player.name + " is off the blacklist");
}

// takes a player off the whitelist (gooeyDelete.js asked already)
function removePlayer(player) {
    showPopup("");
    act(adminApi("/api/admin/players/" + encodeURIComponent(player.key), { method: "DELETE" }), player.name + " removed");
}

// "1 login", "3 logins"
function loginCount(logins) {
    return logins + (logins === 1 ? " login" : " logins");
}

// what the seen list knows about a listed player: when they last played and how often
function seenFor(player) {
    return overview.seen.find(function (entry) {
        if (player.edition === "java") return entry.uuid === player.uuid;
        return entry.edition === "bedrock" && entry.name.toLowerCase() === player.name.toLowerCase();
    });
}

// the world everyone is in, by lower-case name; in no world means the lobby
function whereIsEveryone() {
    const where = new Map();
    const status = overview.status;
    if (!status || !status.network || !status.network.online) return where;
    for (const server of status.servers) {
        for (const name of (server.players && server.players.names) || []) where.set(name.toLowerCase(), server.name);
    }
    for (const name of (status.network.players && status.network.players.names) || []) {
        if (!where.has(name.toLowerCase())) where.set(name.toLowerCase(), "lobby");
    }
    return where;
}

// a table row: the head and name, then the columns the header names
function tableRow(entry, cells, actions) {
    return h("div", { class: "player-row", role: "row" },
        // head + name, like a player in the tab list
        h("div", { class: "who", role: "cell" }, entryHead(entry), h("div", null, h("b", null, entry.name), editionTag(entry.edition))),
        ...cells.map(function (cell) { return h("div", { class: "cell-" + cell[0], role: "cell" }, cell[1]); }),
        h("div", { class: "row-actions", role: "cell" }, ...actions)
    );
}

// a listed player: where, since when and how often
function listedRow(player, where) {
    const seen = seenFor(player);
    const world = where.get(player.name.toLowerCase());
    const place = world
        ? h("span", { class: "is-online" }, h("i", { class: "dot" }), world)
        : h("span", null, h("i", { class: "dot" }), seen ? timeAgo(seen.lastSeen) : "hasn't joined yet");
    return tableRow(player, [
        ["where", place],
        ["listed", h("span", { title: new Date(player.addedAt).toLocaleString() }, timeAgo(player.addedAt))],
        ["logins", seen ? String(seen.logins) : "0"]
    ], [
        gooeyDelete("Remove " + player.name + (overview.whitelist.enforced ? " (kicked if they're online)" : ""), "Remove", function () { removePlayer(player); })
    ]);
}

// a blacklisted player: since when, why, and the way back
function blockedRow(player) {
    return tableRow(player, [
        ["where", h("span", null, "blacklisted " + timeAgo(player.blockedAt))],
        ["listed", h("span", null, player.reason || "")],
        ["logins", ""]
    ], [
        iconButton("unlock", "Take " + player.name + " off the blacklist", function () { unblock(player); })
    ]);
}

// the table's header line, the same columns as the rows
function tableHead(isBlacklist) {
    return h("div", { class: "player-row is-head", role: "row" },
        ...["player", isBlacklist ? "since" : "last seen", isBlacklist ? "why" : "listed", isBlacklist ? "" : "logins", ""].map(function (name) {
            return h("div", { role: "columnheader" }, name);
        })
    );
}

// the players the filter and the search leave, sorted by name (online ones first)
function shownPlayers(where) {
    const search = searchBox.value.trim().toLowerCase();
    const source = playerFilter === "blacklist" ? (overview.whitelist.blocked || []) : overview.whitelist.players;
    return source.filter(function (player) {
        if (search && !player.name.toLowerCase().includes(search)) return false;
        if (playerFilter === "online") return where.has(player.name.toLowerCase());
        if (playerFilter === "java" || playerFilter === "bedrock") return player.edition === playerFilter;
        return true;
    }).sort(function (a, b) {
        const online = Number(where.has(b.name.toLowerCase())) - Number(where.has(a.name.toLowerCase()));
        return online || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
    });
}

// the table for the filter that is on
function renderPlayers() {
    const where = whereIsEveryone();
    const isBlacklist = playerFilter === "blacklist";
    const players = shownPlayers(where);
    const empty = searchBox.value.trim() ? "nobody by that name here."
        : isBlacklist ? "nobody is blacklisted." : playerFilter === "online" ? "nobody listed is online." : "nobody yet. add yourself first!";
    document.querySelector("#player-table").replaceChildren(
        tableHead(isBlacklist),
        ...(players.length ? players.map(function (player) { return isBlacklist ? blockedRow(player) : listedRow(player, where); }) : [h("div", { class: "empty" }, empty)])
    );
}

function addSeen(entry) {
    return adminApi("/api/admin/players", {
        method: "POST",
        body: { fromSeen: true, edition: entry.edition, name: entry.name, uuid: entry.uuid }
    });
}

// on the "seen, not listed" list
function stillUnlisted(entry) {
    return !entry.listed && !entry.blocked && !entry.deleted;
}

// takes someone off the seen list until they try again
function deleteSeen(entry) {
    return act(adminApi("/api/admin/seen/" + encodeURIComponent(entry.uuid), { method: "DELETE" }), entry.name + " deleted until they try again");
}

// someone who joined without being listed: add, delete or block
function seenCard(entry) {
    const tries = entry.turnedAway ? entry.logins + (entry.logins === 1 ? " try" : " tries") : loginCount(entry.logins);
    const sub = [tries, "last " + timeAgo(entry.lastSeen)];
    const bare = entry.name.replace(/^\./, "").toLowerCase();
    const twin = overview.whitelist.players.find(function (player) {
        return player.edition !== entry.edition && player.name.replace(/^\./, "").toLowerCase() === bare;
    });
    if (twin) sub.push("maybe " + twin.name + "'s " + entry.edition + " account");
    return needCard(entry, entry.turnedAway ? "turned away" : "joined, not listed", sub.join(" · "), null, [
        h("button", {
            class: "pill is-main", type: "button",
            onclick: function () { act(addSeen(entry), entry.name + " whitelisted"); }
        }, icon("plus"), "add"),
        iconButton("ban", "Blacklist " + entry.name, function () { block(entry.name, { fromSeen: true, edition: entry.edition, name: entry.name, uuid: entry.uuid }); }),
        gooeyDelete("Delete " + entry.name + " from this list until they try again", "Delete", function () { deleteSeen(entry); })
    ]);
}

// history

const historyText = {
    "added": function (entry) { return [h("b", null, entry.name), " added ", h("small", null, entry.source === "seen" ? "from the seen list" : "by hand")]; },
    "removed": function (entry) { return [h("b", null, entry.name), " removed"]; },
    "requested": function (entry) { return [h("b", null, entry.name), " asked to join"]; },
    "approved": function (entry) { return [h("b", null, entry.name), " approved ", h("small", null, entry.via === "ntfy" ? "from a notification" : "")]; },
    "denied": function (entry) { return [h("b", null, entry.name), " denied ", h("small", null, entry.via === "removed" ? "taken off the list" : entry.via === "blocked" ? "blacklisted" : entry.via === "ntfy" ? "from a notification" : "")]; },
    "forgotten": function (entry) { return [h("b", null, entry.name), "'s request forgotten"]; },
    "blocked": function (entry) { return [h("b", null, entry.name), " blacklisted ", h("small", null, entry.reason || "")]; },
    "unblocked": function (entry) { return [h("b", null, entry.name), " taken off the blacklist"]; },
    "seen deleted": function (entry) { return [h("b", null, entry.name), " deleted ", h("small", null, "from the seen list, until they try again")]; },
    "turned on": function () { return ["whitelist turned ", h("b", null, "ON")]; },
    "turned off": function () { return ["whitelist turned ", h("b", null, "OFF")]; },
    "message changed": function () { return ["kick message changed"]; },
    "message reset": function () { return ["kick message back to the default"]; }
};

// a denied request can still be approved or forgotten
function deniedActions(entry) {
    const request = overview.requests.find(function (item) { return item.id === entry.requestId; });
    if (!request || request.status !== "denied") return null;
    return h("span", { class: "actions" },
        h("button", {
            class: "pill small", type: "button",
            onclick: function () { approve(request); }
        }, "approve"),
        gooeyDelete("Forget this request, so they can ask again", "Forget", function () { act(adminApi("/api/admin/requests/" + request.id, { method: "DELETE" }), "request deleted"); })
    );
}

// an icon per kind of change, so the history can be skimmed
const historyIcons = {
    "added": "plus", "removed": "minus", "requested": "mail", "approved": "check", "denied": "x", "forgotten": "trash",
    "blocked": "ban", "unblocked": "unlock", "seen deleted": "trash", "turned on": "power", "turned off": "power",
    "message changed": "pen", "message reset": "pen"
};

// one line, only the newest one about a request gets its buttons
function historyRow(entry, isNewestForRequest) {
    const text = historyText[entry.action] ? historyText[entry.action](entry) : [entry.action];
    const time = new Date(entry.at);
    return h("li", null,
        h("time", { datetime: entry.at, title: time.toLocaleString() }, time.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })),
        icon(historyIcons[entry.action] || "door"),
        h("span", null, ...text),
        entry.action === "denied" && isNewestForRequest ? deniedActions(entry) : null
    );
}

// the player popup

// everything the lists already know about one player
function playerInfo(edition, name, uuid) {
    const lowerName = name.toLowerCase();
    function isThem(item) {
        if (item.edition !== edition) return false;
        if (edition === "java" && uuid && item.uuid) return item.uuid === uuid;
        return String(item.name).toLowerCase() === lowerName;
    }
    return {
        listed: overview.whitelist.players.find(isThem),
        blocked: (overview.whitelist.blocked || []).find(isThem),
        seen: overview.seen.find(isThem),
        // newest first, so this is their latest request
        request: overview.requests.find(isThem),
        history: (overview.activity || []).filter(function (entry) { return entry.name && isThem(entry); })
    };
}

function dateText(iso) {
    return new Date(iso).toLocaleString([], { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}

// how they got on the list ("request <id>" for an approved request)
const listedHow = { seen: "from the seen list", admin: "by hand", request: "approved request" };

function showPlayer(edition, name, uuid) {
    const info = playerInfo(edition, name, uuid);
    const listed = info.listed;
    const seen = info.seen;
    const request = info.request;
    const blocked = info.blocked;
    uuid = uuid || (listed && listed.uuid) || (seen && seen.uuid) || null;

    playerPanel.querySelector("#panel-player-title").textContent = name;
    const card = playerCard(name, uuid, [
        ["edition", edition === "java" ? "Java" : "Bedrock"],
        uuid ? ["uuid", h("button", { class: "copy-text", type: "button", "data-copy": uuid, title: "Copy" }, uuid)] : null,
        ["whitelist", blocked ? "blacklisted " + timeAgo(blocked.blockedAt) + (blocked.reason ? " · " + blocked.reason : "")
            : listed ? "listed " + timeAgo(listed.addedAt) + " · " + (listedHow[String(listed.source).split(" ")[0]] || listed.source) : "not listed"],
        ["first seen", seen ? dateText(seen.firstSeen) : "hasn't joined yet"],
        seen ? ["last seen", timeAgo(seen.lastSeen) + (seen.turnedAway ? " · turned away" : "")] : null,
        seen ? ["logins", String(seen.logins)] : null,
        request ? ["request", request.status + " · asked " + timeAgo(request.createdAt)] : null,
        request && request.note ? ["their note", "“" + request.note + "”"] : null
    ]);
    // their part of the history, newest first
    const body = [card];
    if (info.history.length) {
        body.push(h("ol", { class: "player-history" }, ...info.history.slice(0, 8).map(function (entry) { return historyRow(entry, false); })));
    }
    playerPanel.querySelector("#panel-player-body").replaceChildren(...body);

    // what can be done with them, depending on where they stand
    let action = null;
    if (blocked) {
        action = h("button", {
            class: "mc-button", type: "button",
            onclick: function () {
                showPopup("");
                unblock(blocked);
            }
        }, "Unblock");
    } else if (listed) {
        action = gooeyDelete("Remove " + name + " from the whitelist", "Remove", function () { removePlayer(listed); });
    } else if (request && request.status === "pending") {
        action = h("button", {
            class: "mc-button", type: "button",
            onclick: function () {
                showPopup("");
                approve(request);
            }
        }, "Approve");
    } else if (seen) {
        action = h("button", {
            class: "mc-button", type: "button",
            onclick: function () {
                showPopup("");
                act(addSeen(seen), name + " whitelisted");
            }
        }, "Add To Whitelist");
    }
    const buttons = [];
    if (edition === "java") buttons.push(nameMcButton(uuid || name));
    if (action && !listed) buttons.push(action);
    if (!blocked) {
        buttons.push(h("button", {
            class: "mc-button", type: "button",
            onclick: function () {
                showPopup("");
                block(name, listed ? { key: listed.key } : request ? { requestId: request.id }
                    : seen ? { fromSeen: true, edition: edition, name: seen.name, uuid: seen.uuid } : { edition: edition, name: name });
            }
        }, "Blacklist"));
    }
    // last, so its two answers open over the other buttons
    if (action && listed) buttons.push(action);
    playerPanel.querySelector("#panel-player-buttons").replaceChildren(...buttons);

    showPopup("player");
}

// "today", "yesterday" or the date
function dayName(at) {
    const day = new Date(at), yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    if (day.toDateString() === new Date().toDateString()) return "today";
    if (day.toDateString() === yesterday.toDateString()) return "yesterday";
    return day.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
}

// the lines, with the day above the first one of each day
function historyRows(activity) {
    const requestsShown = new Set();
    let lastDay = "";
    return activity.flatMap(function (entry) {
        const isNewest = Boolean(entry.requestId) && !requestsShown.has(entry.requestId);
        if (entry.requestId) requestsShown.add(entry.requestId);
        const row = historyRow(entry, isNewest), day = dayName(entry.at);
        if (day === lastDay) return [row];
        lastDay = day;
        return [h("li", { class: "day" }, day), row];
    });
}

// KICK MESSAGE PREVIEW: the MiniMessage tags the plugin knows

const minecraftColors = {
    black: "#000000", dark_blue: "#0000aa", dark_green: "#00aa00", dark_aqua: "#00aaaa",
    dark_red: "#aa0000", dark_purple: "#aa00aa", gold: "#ffaa00", gray: "#aaaaaa",
    dark_gray: "#555555", blue: "#5555ff", green: "#55ff55", aqua: "#55ffff",
    red: "#ff5555", light_purple: "#ff55ff", yellow: "#ffff55", white: "#ffffff"
};
const minecraftStyles = {
    bold: "font-weight:700", b: "font-weight:700",
    italic: "font-style:italic", i: "font-style:italic", em: "font-style:italic",
    underlined: "text-decoration:underline", u: "text-decoration:underline",
    strikethrough: "text-decoration:line-through", st: "text-decoration:line-through"
};

// one tag as a bit of css, or nothing when the preview doesn't know it
function tagStyle(tag) {
    const name = tag.replace(/^color:/, "");
    if (minecraftColors[name]) return "color:" + minecraftColors[name];
    if (/^#[0-9a-f]{6}$/i.test(name)) return "color:" + name;
    return minecraftStyles[tag] || null;
}

function renderMessagePreview() {
    const text = messageBox.value
        .replaceAll("{name}", "Steve")
        .replaceAll("{site}", (overview && overview.siteHost) || "join.errornoslash.be");
    const parts = [];
    let styles = [];
    let last = 0;

    // plain text between the tags gets the styles that are open at that point
    function addText(piece) {
        const css = styles.map(function (open) { return open.css; }).join(";");
        if (piece) parts.push(h("span", { style: css || null }, piece));
    }

    for (const match of text.matchAll(/<(\/?)([\w#:]+)>/g)) {
        addText(text.slice(last, match.index));
        last = match.index + match[0].length;
        const [, closing, tag] = match;
        const name = tag.toLowerCase();
        const style = tagStyle(name);
        if (name === "newline" || name === "br") parts.push(h("br"));
        else if (name === "reset") styles = [];
        else if (closing) styles = styles.filter(function (open) { return open.tag !== name; });
        else if (style) styles.push({ tag: name, css: style });
        else addText(match[0]);
    }
    addText(text.slice(last));
    messagePreview.replaceChildren(...parts);
}

function fill(id, rows, emptyText) {
    const list = document.querySelector("#" + id);
    const empty = h(list.tagName === "OL" ? "li" : "div", { class: "empty" }, emptyText);
    list.replaceChildren(...(rows.length ? rows : [empty]));
}

// render

// a world: up, asleep, turned off or not answering
function worldCard(server) {
    const names = (server.players && server.players.names) || [];
    const state = server.online ? "up" : server.off ? "off" : server.asleep ? "asleep" : "down";
    const label = server.online ? (server.version || "up")
        : server.off ? "off since " + new Date(server.off.since).toLocaleDateString([], { day: "numeric", month: "short" }) + (server.off.reason ? " · " + server.off.reason : "")
            : server.asleep ? "asleep, wakes up when someone joins" : "not answering";
    return h("div", { class: "world is-" + state },
        h("div", { class: "world-top" },
            h("i", { class: "dot" }),
            h("b", { class: "world-name" }, server.name),
            h("span", { class: "world-state" }, label),
            server.online ? h("span", { class: "world-numbers" }, server.players.online + " / " + server.players.max + " · " + server.latencyMs + " ms") : null
        ),
        server.online ? h("div", { class: "world-players" },
            ...(names.length ? names.map(function (name) { return h("span", { class: "chip" }, name); }) : [h("span", { class: "world-empty" }, "nobody playing")])
        ) : null
    );
}

// the worlds, then the lobby: whoever is on the network but in no world's list
function renderWorlds() {
    const status = overview.status;
    const list = document.querySelector("#world-list");
    if (!status || !status.network) return list.replaceChildren(h("div", { class: "empty" }, "can't reach the servers right now."));
    const where = whereIsEveryone();
    const lobby = [...where].filter(function (pair) { return pair[1] === "lobby"; }).map(function (pair) {
        return status.network.players.names.find(function (name) { return name.toLowerCase() === pair[0]; });
    });
    const worlds = status.servers.map(worldCard);
    if (status.network.online) {
        worlds.push(h("div", { class: "world is-up is-lobby" },
            h("div", { class: "world-top" }, h("i", { class: "dot" }), h("b", { class: "world-name" }, "lobby"), h("span", { class: "world-state" }, "picks a world")),
            h("div", { class: "world-players" }, ...(lobby.length ? lobby.map(function (name) { return h("span", { class: "chip" }, name); }) : [h("span", { class: "world-empty" }, "nobody waiting")]))
        ));
    }
    list.replaceChildren(...worlds);
    document.querySelector("#worlds-updated").textContent = "live · " + timeAgo(status.updatedAt);
}

// a number at the top and the short line under it
function setStat(id, value, hint) {
    document.querySelector("#stat-" + id).textContent = value;
    document.querySelector("#hint-" + id).textContent = hint;
}

// only redraws when something changed, or once a minute for the "min ago" texts
function render(data) {
    document.querySelector("#refreshed").textContent = "refreshed " + new Date().toLocaleTimeString();
    const key = JSON.stringify(data) + Math.floor(Date.now() / 60000);
    // someone is about to answer a delete: the row stays where it is
    if (key === renderedKey || isDeleteOpen()) return;
    renderedKey = key;
    overview = data;
    const pending = data.requests.filter(function (request) { return request.status === "pending"; });
    // only people you might still add
    const unlisted = data.seen.filter(stillUnlisted).sort(function (a, b) { return b.lastSeen.localeCompare(a.lastSeen); });
    const players = data.whitelist.players;
    const where = whereIsEveryone();
    const network = data.status && data.status.network;
    const servers = data.status ? data.status.servers : [];
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;

    // the numbers
    const needs = pending.length + unlisted.length;
    const needsParts = [pending.length ? pending.length + (pending.length === 1 ? " request" : " requests") : null,
        unlisted.length ? unlisted.length + " not listed" : null].filter(Boolean);
    setStat("needs", needs, needsParts.join(" · ") || "all clear");
    document.querySelector(".stat.is-needs").classList.toggle("has-some", needs > 0);
    const onlineNames = network && network.online ? network.players.names : [];
    setStat("online", network && network.online ? network.players.online : "-",
        !network ? "" : !network.online ? "the proxy isn't answering" : onlineNames.slice(0, 3).join(", ") + (onlineNames.length > 3 ? " +" + (onlineNames.length - 3) : "") || "nobody right now");
    const playedThisWeek = players.filter(function (player) { const seen = seenFor(player); return seen && Date.parse(seen.lastSeen) > weekAgo; }).length;
    setStat("listed", players.length, playedThisWeek + " played this week");
    const up = servers.filter(function (server) { return server.online; });
    const notUp = servers.filter(function (server) { return !server.online; });
    setStat("worlds", data.status ? up.length + "/" + servers.length : "-",
        !data.status ? "" : notUp.length ? notUp.map(function (server) { return server.name + " is " + worldWord(server); }).join(" · ") : "all up");
    document.querySelector("#tab-needs").textContent = needs ? needs : "";
    document.querySelector("#hint-network").textContent = !network ? "" : network.online ? "network up · " + network.version : "the proxy isn't answering";
    document.title = (needs ? "(" + needs + ") " : "") + "DS Network · admin";

    const on = data.whitelist.enforced;
    enforceButton.setAttribute("aria-pressed", String(on));
    document.querySelector("#enforce-label").textContent = on ? "ON" : "OFF";
    document.querySelector("#enforce-hint").textContent = on ? "only listed players can join" : "anyone can join · click to turn on";

    // what needs you: the requests first, then who was turned away (newest first)
    document.querySelector("#ntfy-state").textContent = data.ntfy ? "ntfy on" : "ntfy off";
    document.querySelector("#ntfy-test").hidden = !data.ntfy;
    document.querySelector("#add-all-seen").hidden = unlisted.length < 2;
    fill("needs-list", [...pending.map(requestCard), ...unlisted.map(seenCard)], "nothing needs you · requests and players turned away also ping your phone");

    // the players
    document.querySelector("#count-all").textContent = players.length;
    document.querySelector("#count-online").textContent = players.filter(function (player) { return where.has(player.name.toLowerCase()); }).length;
    document.querySelector("#count-java").textContent = players.filter(function (player) { return player.edition === "java"; }).length;
    document.querySelector("#count-bedrock").textContent = players.filter(function (player) { return player.edition === "bedrock"; }).length;
    document.querySelector("#count-blocked").textContent = (data.whitelist.blocked || []).length;
    renderPlayers();

    // the worlds and the history
    renderWorlds();
    fill("recent-list", historyRows((data.activity || []).slice(0, 12)), "nothing has changed yet.");
    fill("history-list", historyRows(data.activity || []), "nothing has changed yet.");

    if (!messageDirty && document.activeElement !== messageBox) {
        messageBox.value = data.whitelist.message || data.whitelist.defaultMessage;
        renderMessagePreview();
    }

    renderSecurity(data.security);
}

// the footer's line: the login before this one, and how many are open
function renderSecurity(security) {
    if (!security) return;
    const before = security.previousLogin;
    const devices = security.sessions + (security.sessions === 1 ? " login open" : " logins open");
    document.querySelector("#security-text").textContent =
        (before ? "login before this: " + timeAgo(before.at) + " from " + before.from + " (" + before.ip + ")" : "first login") + " · " + devices
        + (security.twoFactor ? " · 2FA on" : " · 2FA off");
}

function forgetLogin() {
    isLoggedIn = false;
    overview = null;
    renderedKey = "";
}

// loads everything, auto refreshes don't keep an unused login alive
async function load(auto) {
    try {
        render(await adminApi("/api/admin/overview" + (auto ? "?auto=1" : "")));
        isLoggedIn = true;
        loginScreen.hidden = true;
        adminView.hidden = false;
        logoutButton.hidden = false;
        securityLine.hidden = false;
    } catch (error) {
        if (error.status === 401) {
            const wasLoggedIn = isLoggedIn;
            forgetLogin();
            return showLogin(wasLoggedIn ? loggedOutText : "");
        }
        if (adminView.hidden) showLogin(loginProblem(error));
        else flash(error.message, true);
    }
}

// events

loginForm.addEventListener("submit", async function (e) {
    e.preventDefault();
    const token = loginForm.elements.token.value.trim();
    const remember = loginForm.elements.remember.checked;
    const code = loginForm.elements.code.value.trim();
    checkCode();
    // only the cookie that the api answers with stays
    loginForm.elements.token.value = "";
    loginForm.elements.code.value = "";
    loginOutput.dataset.tone = "wait";
    loginOutput.replaceChildren(h("span", null, "> checking..."));
    try {
        await adminApi("/api/admin/login", { method: "POST", body: { token: token, code: code, remember: remember } });
    } catch (error) {
        loginOutput.dataset.tone = "error";
        rejectCode();
        loginOutput.replaceChildren(h("span", null, "> " + (error.status === 401 ? error.message.toLowerCase().replace(/\.$/, "") : loginProblem(error))));
        return;
    }
    loginOutput.dataset.tone = "ok";
    loginOutput.replaceChildren(h("span", null, "> logged in"));
    await acceptCode();
    loginForm.reset();
    await switchView("Logged in", true, function () {
        loginOutput.replaceChildren();
        return load();
    });
});

logoutButton.addEventListener("click", async function () {
    try {
        await adminApi("/api/admin/logout", { method: "POST", body: {} });
    } catch (error) { }
    forgetLogin();
    switchView("Logged out", false, function () { showLogin("logged out", "ok"); });
});

// ends every login, on every device: for a login you don't remember
document.querySelector("#logout-everywhere").addEventListener("click", async function () {
    const open = overview && overview.security ? overview.security.sessions : 0;
    const text = (open > 1 ? open + " logins are open. " : "") + "Every device is logged out, this one too, and needs the token again.";
    if (!await askConfirm("Log out everywhere?", text, "Log out all")) return;
    try {
        await adminApi("/api/admin/logout-everywhere", { method: "POST", body: {} });
    } catch (error) {
        if (error.status !== 401) return flash(error.message, true);
    }
    forgetLogin();
    switchView("Logged out", false, function () { showLogin("logged out everywhere", "ok"); });
});

// the switch asks first, both ways
enforceButton.addEventListener("click", async function () {
    if (!overview) return;
    const turnOn = !overview.whitelist.enforced;

    if (turnOn) {
        const unlisted = overview.seen.filter(function (entry) { return !entry.listed; });
        let warning = "Only listed players can join, and anyone online who isn't listed gets kicked.";
        if (overview.whitelist.players.length === 0) {
            warning = "Nobody is on the whitelist yet, so everyone (you too) will be turned away.";
        } else if (unlisted.length) {
            const names = unlisted.slice(0, 8).map(function (entry) { return entry.name; }).join(", ");
            warning += "\n\n" + unlisted.length + " player(s) who joined before aren't listed: " + names + (unlisted.length > 8 ? ", ..." : "");
        }
        if (!await askConfirm("Turn the whitelist on?", warning, "Turn on")) return;
    } else if (!await askConfirm("Turn the whitelist off?", "Anyone can join the server again until you turn it back on.", "Turn off")) {
        return;
    }

    act(adminApi("/api/admin/settings", { method: "PUT", body: { enforced: turnOn } }), "whitelist " + (turnOn ? "on" : "off"));
});

// adds to the list that is showing, the whitelist or the blacklist
addForm.addEventListener("submit", async function (e) {
    e.preventDefault();
    const name = addForm.elements.name.value.trim();
    const edition = addForm.elements.edition.value;
    const ok = playerFilter === "blacklist"
        ? await block(name, { edition: edition, name: name, reason: addForm.elements.reason.value.trim() })
        : await act(adminApi("/api/admin/players", { method: "POST", body: { edition: edition, name: name } }), name + " added");
    if (ok) {
        addForm.elements.name.value = "";
        addForm.elements.reason.value = "";
    }
});

// java / bedrock: the pills in the form set the hidden edition field
document.querySelectorAll(".edition-switch [data-edition]").forEach(function (pill, index, all) {
    pill.addEventListener("click", function () {
        addForm.elements.edition.value = pill.dataset.edition;
        all.forEach(function (other) { other.setAttribute("aria-pressed", String(other === pill)); });
    });
});

// the filters above the table, the last one is the blacklist
filterButtons.forEach(function (button) {
    button.addEventListener("click", function () {
        playerFilter = button.dataset.filter;
        const isBlacklist = playerFilter === "blacklist";
        filterButtons.forEach(function (other) { other.setAttribute("aria-pressed", String(other === button)); });
        document.querySelector("#listed-head").textContent = isBlacklist ? "Blacklist" : "Whitelist";
        document.querySelector("#reason-field").hidden = !isBlacklist;
        document.querySelector("#add-button").textContent = isBlacklist ? "block" : "add";
        if (overview) renderPlayers();
    });
});

// the search narrows the table as you type, from any page
searchBox.addEventListener("input", function () {
    if (adminView.dataset.page !== "overview") openPage("overview");
    if (overview) renderPlayers();
});

// "/" jumps to the search, unless you're typing somewhere
document.addEventListener("keydown", function (e) {
    if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || adminView.hidden) return;
    if (e.target.closest("input, textarea, [contenteditable]")) return;
    e.preventDefault();
    openSearch(true);
});

// the search: one button that stretches into a field, empty it closes again
const searchFrame = document.querySelector("#search-box");
const searchButton = document.querySelector("#search-button");
const searchSize = 36;
let isSearchOpen = false;
let openWidth = 320;

// as wide as there is room for, at most 20rem (16 units are 1rem)
function searchWidth() {
    const row = searchFrame.parentElement, rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    return Math.min(320, (row.clientWidth - 2 * row.firstElementChild.offsetLeft) / rem * 16);
}

const searchGoo = makeGoo([...searchFrame.querySelectorAll("path")], { size: searchSize, corner: searchSize / 2, gap: 12, left: searchSize - openWidth, right: 0 }, function (part) {
    searchButton.style.transform = `translateX(${((searchSize - openWidth) / 16 * part).toFixed(3)}rem)`;
    searchBox.style.opacity = clamp((part - 0.72) / 0.26);
});

function fitSearch() {
    openWidth = searchWidth();
    searchFrame.style.setProperty("--search-width", openWidth / 16 + "rem");
    searchGoo.resize({ left: searchSize - openWidth });
}

function openSearch(isOpen) {
    if (isSearchOpen === isOpen) return isOpen && searchBox.focus({ preventScroll: true });
    isSearchOpen = isOpen;
    fitSearch();
    searchFrame.classList.toggle("is-open", isOpen);
    searchBox.tabIndex = isOpen ? 0 : -1;
    searchButton.setAttribute("aria-expanded", String(isOpen));
    searchButton.setAttribute("aria-label", isOpen ? "Close the search" : "Find a player");
    searchGoo.open(isOpen);
    if (isOpen) return searchBox.focus({ preventScroll: true });
    searchBox.blur();
    if (!searchBox.value) return;
    searchBox.value = "";
    if (overview) renderPlayers();
}

searchButton.addEventListener("pointerdown", function (e) { if (isSearchOpen) e.preventDefault(); });
searchButton.addEventListener("click", function () { openSearch(!isSearchOpen); });
searchBox.addEventListener("blur", function () { if (!searchBox.value.trim()) openSearch(false); });
searchBox.addEventListener("keydown", function (e) {
    if (e.key === "Escape") openSearch(false);
    else if (e.key === "Enter") searchBox.blur();
});
onNewWidth(fitSearch);

document.querySelector("#add-all-seen").addEventListener("click", async function () {
    const unlisted = overview.seen.filter(stillUnlisted);
    if (!await askConfirm("Add all " + unlisted.length + " players?", "Everyone who joined before but isn't listed goes on the whitelist.", "Add all")) return;
    act(Promise.all(unlisted.map(addSeen)), unlisted.length + " players whitelisted");
});

document.querySelector("#ntfy-test").addEventListener("click", function () {
    act(adminApi("/api/admin/test-notification", { method: "POST" }), "test notification sent, check your phone");
});

// the preview follows every key
messageBox.addEventListener("input", function () {
    messageDirty = true;
    renderMessagePreview();
});

messageForm.addEventListener("submit", function (e) {
    e.preventDefault();
    const message = messageBox.value.trim() === overview.whitelist.defaultMessage ? "" : messageBox.value;
    messageDirty = false;
    act(adminApi("/api/admin/settings", { method: "PUT", body: { message: message } }), "kick message saved");
});

document.querySelector("#message-reset").addEventListener("click", function () {
    messageBox.value = overview.whitelist.defaultMessage;
    messageDirty = false;
    renderMessagePreview();
    act(adminApi("/api/admin/settings", { method: "PUT", body: { message: "" } }), "back to the default message");
});

// the pages under the menu
function openPage(page) {
    adminView.dataset.page = page;
    pageTabs.forEach(function (tab) {
        tab.setAttribute("aria-pressed", String(tab.dataset.show === page));
    });
}

document.querySelectorAll("[data-show]").forEach(function (button) {
    button.addEventListener("click", function () { openPage(button.dataset.show); });
});

// the confirm question's answers (closing is popup.js)
veil.addEventListener("click", function (e) {
    const answer = e.target.closest("[data-answer]");
    if (answer) closeConfirm(answer.dataset.answer === "yes");
});

// start

setTitleWord("ADMIN");
forgetOldToken();
load();
setInterval(function () {
    if (isLoggedIn && !document.hidden && !adminView.hidden) load(true);
}, 20000);

// back on the tab: a login may have run out meanwhile
document.addEventListener("visibilitychange", function () {
    if (isLoggedIn && !document.hidden) load(true);
});
