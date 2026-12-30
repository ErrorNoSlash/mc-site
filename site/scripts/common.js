/*shared by both pages: talking to the API, building elements safely, the big title*/

/*calls the API and returns the JSON, or throws an Error with the API's own message*/
/* the last answer to each GET, with its fingerprint: asking again with it gets an empty
   "nothing changed" (304) when it is still the same, so the same data isn't downloaded twice */
const lastAnswers = new Map();

async function api(path, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (options.body !== undefined) headers["Content-Type"] = "application/json";
    const isGet = !options.method || options.method === "GET";
    const last = isGet ? lastAnswers.get(path) : null;
    if (last) headers["If-None-Match"] = last.etag;

    let response;
    try {
        response = await fetch(site.apiBase + path, {
            ...options,
            headers,
            body: options.body === undefined ? undefined : JSON.stringify(options.body)
        });
    } catch (networkError) {
        const error = new Error("can't reach the server API right now");
        error.status = 0;
        throw error;
    }

    if (response.status === 304 && last) return JSON.parse(last.text);

    const text = await response.text();
    let data = {};
    try {
        data = JSON.parse(text);
    } catch (notJson) { }

    const etag = response.headers.get("ETag");
    if (isGet && response.ok && etag) lastAnswers.set(path, { etag: etag, text: text });

    if (!response.ok) {
        const error = new Error(data.error || "something went wrong (" + response.status + ")");
        error.status = response.status;
        error.data = data;
        throw error;
    }
    return data;
}

/*h("a", { href: "#", class: "x" }, "text", otherNode): text is always set as text, never as HTML*/
function h(tag, attributes, ...children) {
    const element = document.createElement(tag);
    for (const [name, value] of Object.entries(attributes || {})) {
        if (value === false || value == null) continue;
        if (name.startsWith("on")) element.addEventListener(name.slice(2), value);
        else if (value === true) element.setAttribute(name, "");
        else element.setAttribute(name, value);
    }
    for (const child of children.flat()) {
        if (child == null || child === false) continue;
        element.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
    return element;
}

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

/*big title: every letter its own <span>, so the CSS spreads them across the row*/
function setTitleWord(word, label) {
    document.querySelectorAll(".logo h1").forEach(function (element) {
        element.replaceChildren(...[...word].map(function (letter) {
            return h("span", null, letter);
        }));
    });
    const heading = document.querySelector(".logo h1");
    if (heading) heading.setAttribute("aria-label", label || word);
}

/*footer year + contact links*/
document.querySelectorAll("[data-year]").forEach(function (element) {
    element.textContent = new Date().getFullYear();
});
document.querySelectorAll("[data-contact-link]").forEach(function (element) {
    element.href = site.contactUrl;
});

/* minecraft bits */

const svgNamespace = "http://www.w3.org/2000/svg";

/*a tiny pixel drawing: rects is a list of [x, y, width, height, opacity?, color?]*/
function pixelSvg(width, height, rects, label) {
    const svg = document.createElementNS(svgNamespace, "svg");
    svg.setAttribute("viewBox", "0 0 " + width + " " + height);
    svg.setAttribute("shape-rendering", "crispEdges");
    svg.setAttribute("class", "pixel");
    if (label) {
        svg.setAttribute("role", "img");
        svg.setAttribute("aria-label", label);
    } else {
        svg.setAttribute("aria-hidden", "true");
    }
    for (const [x, y, w, hgt, opacity, color] of rects) {
        const rect = document.createElementNS(svgNamespace, "rect");
        rect.setAttribute("x", x);
        rect.setAttribute("y", y);
        rect.setAttribute("width", w);
        rect.setAttribute("height", hgt);
        rect.setAttribute("fill", color || "currentColor");
        if (opacity != null) rect.setAttribute("opacity", opacity);
        svg.append(rect);
    }
    return svg;
}

/*a server turned off on purpose (mc-off on the server): "turned off: the reason · since 27 Nov".
  everything else that isn't answering is down*/
function offText(off) {
    const since = new Date(off.since).toLocaleDateString([], { day: "numeric", month: "short" });
    return "turned off" + (off.reason ? ": " + off.reason : "") + " · since " + since;
}

/*the five connection bars from the multiplayer screen*/
function pingBars(online, latencyMs) {
    if (!online) return pingOff();
    let level = 0;
    if (online) level = latencyMs < 150 ? 5 : latencyMs < 300 ? 4 : latencyMs < 600 ? 3 : latencyMs < 1000 ? 2 : 1;
    const bars = [2, 4, 6, 8, 10].map(function (height, index) {
        return [index * 2, 10 - height, 1, height, index < level ? 1 : 0.22];
    });
    const icon = pixelSvg(9, 10, bars, online ? level + " of 5 bars, " + latencyMs + " ms" : "not answering");
    icon.classList.add("ping-bars");
    return icon;
}

/*not answering: signal bars with a line through them, in place of the ping bars.
  icon: "cell-signal-slash" (bold) from Phosphor Icons, https://phosphoricons.com,
  MIT License, Copyright (c) 2023 Phosphor Icons*/
const signalSlashPath = "M92,152v48a12,12,0,0,1-24,0V152a12,12,0,0,1,24,0ZM40,180a12,12,0,0,0-12,12v8a12,12,0,0,0,24,0v-8A12,12,0,0,0,40,180Zm176.88,27.93-160-176A12,12,0,1,0,39.12,48.07L108,123.84V200a12,12,0,0,0,24,0V150.24l16,17.6V200a12,12,0,0,0,24,0v-5.76l27.12,29.83a12,12,0,0,0,17.76-16.14ZM160,115.74a12,12,0,0,0,12-12V72a12,12,0,0,0-24,0v31.74A12,12,0,0,0,160,115.74Zm40,44a12,12,0,0,0,12-12V32a12,12,0,0,0-24,0V147.74A12,12,0,0,0,200,159.74Z";

function pingOff() {
    const icon = document.createElementNS(svgNamespace, "svg");
    icon.setAttribute("viewBox", "0 0 256 256");
    icon.setAttribute("fill", "currentColor");
    icon.setAttribute("role", "img");
    icon.setAttribute("aria-label", "not answering");
    const shape = document.createElementNS(svgNamespace, "path");
    shape.setAttribute("d", signalSlashPath);
    icon.appendChild(shape);
    icon.classList.add("ping-bars", "ping-off");
    return icon;
}

/*a plain 8×8 head for Bedrock players, hidden players and names the skin service doesn't know*/
function plainHead() {
    const face = pixelSvg(8, 8, [
        [0, 0, 8, 8, 0.18],
        [0, 0, 8, 2, 0.35],
        [1, 4, 2, 1], [5, 4, 2, 1],
        [3, 6, 2, 1, 0.6]
    ]);
    face.classList.add("head");
    return face;
}

function playerHead(name, uuid) {
    const isJavaName = /^\w{3,16}$/.test(name || "");
    if (!site.headsUrl || (!isJavaName && !uuid)) return plainHead();
    const image = h("img", {
        class: "head",
        src: site.headsUrl.replace("{name}", encodeURIComponent(uuid || name)),
        alt: "",
        loading: "lazy",
        width: "32",
        height: "32",
        referrerpolicy: "no-referrer"
    });
    image.addEventListener("error", function () { image.replaceWith(plainHead()); }, { once: true });
    return image;
}

/*a head that opens that player's popup (open does the opening), on both pages*/
function headButton(name, uuid, open) {
    return h("button", { class: "head-button", type: "button", title: "About " + name, "aria-label": "About " + name, onclick: open },
        playerHead(name, uuid));
}

/*a player's whole skin, for the player popup; Bedrock players and unknown names get a big plain head*/
function playerSkin(name, uuid) {
    const isJavaName = /^\w{3,16}$/.test(name || "");
    if (!site.skinsUrl || (!isJavaName && !uuid)) {
        const face = plainHead();
        face.classList.add("player-skin");
        return face;
    }
    const image = h("img", {
        class: "player-skin",
        src: site.skinsUrl.replace("{name}", encodeURIComponent(uuid || name)),
        alt: name + "'s skin",
        referrerpolicy: "no-referrer"
    });
    image.addEventListener("error", function () {
        const face = plainHead();
        face.classList.add("player-skin");
        image.replaceWith(face);
    }, { once: true });
    return image;
}

/*the inside of a player or server popup: a picture next to label / value lines.
  facts are [label, value] pairs; an empty one is left out*/
function infoCard(picture, facts) {
    const lines = facts.filter(Boolean).flatMap(function (fact) {
        return [h("dt", null, fact[0]), h("dd", null, fact[1])];
    });
    return h("div", { class: "info-card" },
        picture,
        h("dl", { class: "info-facts" }, ...lines)
    );
}

/*a player popup's inside, on both pages: their skin next to what is known about them*/
function playerCard(name, uuid, facts) {
    return infoCard(playerSkin(name, uuid), facts);
}

/*splash text: a random line, another one on click*/
document.querySelectorAll(".splash").forEach(function (splash) {
    const lines = site.splashes || [];
    if (!lines.length) return;
    if (splash.hasAttribute("data-fixed")) return;
    let index = Math.floor(Math.random() * lines.length);
    // long lines are smaller, like in the game
    function showLine() {
        splash.textContent = lines[index];
        splash.style.setProperty("--fit", Math.min(1, 16 / lines[index].length));
    }
    showLine();
    splash.addEventListener("click", function () {
        index = (index + 1) % lines.length;
        showLine();
        // restart the little pop
        splash.classList.remove("is-new");
        void splash.offsetWidth;
        splash.classList.add("is-new");
    });
});

/*phones have no hover: a tap gives the same small effect for a moment*/
const pressable = ".pill, .nav-logo, .splash, .address, .slot, .choice, .submit, .mc-button, .mc-close, .mc-entry, .admin-row, .contact-link, .icon-link";
document.addEventListener("touchstart", function (e) {
    const target = e.target.closest(pressable);
    if (!target) return;
    target.classList.add("is-pressed");
    setTimeout(function () { target.classList.remove("is-pressed"); }, 450);
}, { passive: true });
