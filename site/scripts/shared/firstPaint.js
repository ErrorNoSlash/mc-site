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

// only the pages with a cover can show the preloader, without it the ground hides the meadow until that is drawn
if (document.documentElement.hasAttribute("data-cover")) {
    const list = document.documentElement.classList;
    const isFirst = !list.contains("has-loaded") || document.documentElement.dataset.time;
    if (!list.contains("is-arriving")) list.add(isFirst ? "is-loading" : "is-arriving");
    list.add("is-covered");
}

// a block is 16 by 16 whole pixels of the screen, so there are no lines between the blocks
function blockSide() {
    const ratio = window.devicePixelRatio || 1;
    return Math.max(Math.round(Math.min(window.innerWidth, window.innerHeight) * ratio / 8 / 16), 1) * 16 / ratio;
}

// the same dirt on every page, or it would change halfway; the top of the ground has grass
const dirtColors = ["#2b1f16", "#32241a", "#3a2a1e", "#241a13", "#40332a"];
const grassColors = ["#3f7a2c", "#4a8a33", "#356a26", "#437f2f"];
function drawBlock(hasGrass) {
    const block = document.createElement("canvas"), context = block.getContext("2d");
    block.width = 16;
    block.height = 16;
    for (let index = 0; index < 256; index++) {
        const x = index % 16, y = Math.floor(index / 16), chance = Math.abs(Math.sin(index * 12.9898 + 4.1) * 43758.5453) % 1;
        const colors = hasGrass && y < 3 + x * 7 % 5 % 3 ? grassColors : dirtColors;
        context.fillStyle = colors[Math.floor(chance * colors.length)];
        context.fillRect(x, y, 1, 1);
    }
    return `url(${block.toDataURL()})`;
}

const groundBlock = blockSide();
document.documentElement.style.cssText = `--block: ${groundBlock}px; --dirt: ${drawBlock(false)}; --grass: ${drawBlock(true)}`;

// iphones only show a pressed button when something listens for touches
document.addEventListener("touchstart", function () { }, { passive: true });
