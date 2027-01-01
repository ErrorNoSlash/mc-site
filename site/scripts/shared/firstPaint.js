/*runs before the page is drawn: https, no frames, preloader or transition*/

if (location.protocol === "http:" && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") {
    location.replace("https://" + location.host + location.pathname + location.search + location.hash);
}

// a page inside someone else's frame hides itself
if (window.top !== window.self) {
    document.documentElement.classList.add("is-framed");
    try {
        window.top.location = window.self.location.href;
    } catch (error) { }
}

try {
    const html = document.documentElement;
    const pageUrl = new URL(location.href);
    const navigation = performance.getEntriesByType("navigation")[0];

    const via = pageUrl.searchParams.get("via");

    if (via) {
        if (via === "curtain") html.classList.add("is-arriving");
        pageUrl.searchParams.delete("via");
        history.replaceState(history.state, "", pageUrl.pathname + pageUrl.search + pageUrl.hash);
    }
    // back from the world map or with the back button: the preloader once more, but quick
    if (via === "map" || navigation && navigation.type === "back_forward") html.dataset.time = 500;
    if (sessionStorage.getItem("worldSeen")) html.classList.add("has-loaded");
    if (sessionStorage.getItem("pageTransition")) html.classList.add("is-arriving");
    if (localStorage.getItem("worldSeen")) html.classList.add("has-loaded");
} catch (error) { }

// only the pages with a cover can show the preloader
if (document.documentElement.hasAttribute("data-cover")) {
    const list = document.documentElement.classList;
    if ((!list.contains("has-loaded") || document.documentElement.dataset.time) && !list.contains("is-arriving")) list.add("is-loading");
    if (list.contains("is-loading") || list.contains("is-arriving")) list.add("is-covered");
}

// the squares of the ds logo in the page transition, smaller towards the bottom
function logoSquares(columns, rows) {
    const blocks = ["1111...1111", "11.11.11...", "11..1.1111.", "11..1..1111", "11..1....11", "1111..1111."];
    const size = Math.max(Math.round(Math.min(columns * 0.25 / 11, rows * 0.26 / 6)), 1);
    const left = Math.round((columns - 11 * size) / 2), top = Math.round((rows - 6 * size) / 2);
    const squares = [];
    for (let row = 0; row < 6 * size; row++) {
        for (let column = 0; column < 11 * size; column++) {
            if (blocks[Math.floor(row / size)][Math.floor(column / size)] !== "1") continue;
            squares.push({ column: left + column, row: top + row, side: Math.floor((0.94 - 0.5 * row / (6 * size - 1)) * 8) / 8 });
        }
    }
    return squares;
}

// the css shows the logo until pageTransition.js takes over
if (document.documentElement.classList.contains("is-arriving")) {
    const columns = Math.ceil(window.innerWidth / 16), rows = Math.ceil(window.innerHeight / 16);
    const path = logoSquares(columns, rows).map(function (square) {
        const gap = (1 - square.side) / 2;
        return `M${(square.column + gap).toFixed(3)} ${(square.row + gap).toFixed(3)}h${square.side.toFixed(3)}v${square.side.toFixed(3)}h-${square.side.toFixed(3)}z`;
    }).join("");
    const picture = `%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${columns} ${rows}' preserveAspectRatio='none'%3E%3Cpath fill='%23fff' d='${path}'/%3E%3C/svg%3E`;
    document.documentElement.style.setProperty("--logo", `url("data:image/svg+xml,${picture}")`);
}

// iphones only show a pressed button when something listens for touches
document.addEventListener("touchstart", function () { }, { passive: true });
