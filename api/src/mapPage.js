/*the login page of the map: a drawn world behind a window of the game*/

import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";

const mapColumns = 72, mapRows = 44;
const landColors = {
    deep: ["#2a4c9c", "#2f55aa"], water: ["#3763c4", "#3f6dd0"], sand: ["#d3c48b", "#c9b97e"], grass: ["#5c9a3a", "#66a842", "#549036"],
    trees: ["#2f6a26", "#28601f", "#357530"], stone: ["#8b8d90", "#7d7f83"], snow: ["#eef3f7", "#dfe7ee"],
};

function landAt(height) {
    if (height < -1.35) return "deep";
    if (height < -0.8) return "water";
    if (height < -0.55) return "sand";
    if (height < 0.5) return "grass";
    if (height < 1.45) return "trees";
    return height < 2 ? "stone" : "snow";
}

// a small world from above, every colour is one path
function drawWorld() {
    const paths = new Map();
    let seed = 11;
    function random() {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
    }
    for (let y = 0; y < mapRows; y++) {
        for (let x = 0; x < mapColumns; x++) {
            const height = Math.sin(x * 0.17 + 1.2) + Math.cos(y * 0.21 - 0.6) + Math.sin((x + y) * 0.13 + 2.1) * 0.7 + Math.sin(x * 0.45 - y * 0.38) * 0.35 + random() * 0.2;
            const colors = landColors[landAt(height)];
            const color = colors[Math.floor(random() * colors.length)];
            paths.set(color, (paths.get(color) || "") + `M${x} ${y}h1v1h-1z`);
        }
    }
    const shapes = [...paths].map(function ([color, path]) { return `<path fill="${color}" d="${path}"/>`; }).join("");
    return `<svg class="world" viewBox="0 0 ${mapColumns} ${mapRows}" preserveAspectRatio="xMidYMid slice" shape-rendering="crispEdges" aria-hidden="true">${shapes}</svg>`;
}

const world = drawWorld();

// the slots of the admin login's code
const codeStyle = fs.readFileSync(path.join(config.pageDir, "admin", "codeCells.css"), "utf8");
// the ground that lies over the page when you come from the site
const groundStyle = fs.readFileSync(path.join(config.pageDir, "site", "styles", "style.css"), "utf8").match(/\/\* PAGE TRANSITION[^]*?(?=\/\* PRELOADER)/)?.[0] || "";

const css = `
@font-face {
    font-family: "Minecraft";
    src: url("/map/_font") format("woff2");
    font-weight: 400;
    font-display: swap;
}

@font-face {
    font-family: "Minecraft";
    src: url("/map/_font-bold") format("woff2");
    font-weight: 700;
    font-display: swap;
}

:root {
    --pixel: 2px;
    --bevel: inset 0 var(--pixel) 0 #697178, inset 0 calc(var(--pixel) * -1) 0 #252a36, inset var(--pixel) 0 0 #333843, inset calc(var(--pixel) * -1) 0 0 #333843, inset 0 calc(var(--pixel) * 2) 0 #697178, inset 0 calc(var(--pixel) * -2) 0 #252a36, inset calc(var(--pixel) * 2) 0 0 #333843, inset calc(var(--pixel) * -2) 0 0 #333843, inset 0 calc(var(--pixel) * 3) 0 #697178;
    --bevel-go: inset 0 var(--pixel) 0 #83c960, inset 0 calc(var(--pixel) * -1) 0 #2c5d1e, inset var(--pixel) 0 0 #3a7528, inset calc(var(--pixel) * -1) 0 0 #3a7528, inset 0 calc(var(--pixel) * 2) 0 #83c960, inset 0 calc(var(--pixel) * -2) 0 #2c5d1e, inset calc(var(--pixel) * 2) 0 0 #3a7528, inset calc(var(--pixel) * -2) 0 0 #3a7528, inset 0 calc(var(--pixel) * 3) 0 #83c960;
    --font-pixel: "Minecraft", ui-monospace, monospace;
    --font-mono: var(--font-pixel);
    --terrain: "Loading terrain...";
    --cover: #2b1f16;
    --foreground: #fff;
    --bad: #ff5555;
    --word-shadow: 0.125em 0.125em 0 rgb(0 0 0 / 0.55);
    --ease-out: cubic-bezier(0.2, 0.8, 0.2, 1);
    color-scheme: dark;
}

/* or a dark page fills the see-through frames of browser add-ons with white */
:root > * {
    color-scheme: only light;
}

input {
    color-scheme: dark;
}

* {
    box-sizing: border-box;
    margin: 0;
}

body {
    min-height: 100vh;
    min-height: 100dvh;
    display: grid;
    place-items: center;
    padding: 1rem 1rem max(1.75rem, env(safe-area-inset-bottom) + 0.5rem);
    overflow: hidden auto;
    background: #1a2b52;
    color: #fff;
    font: 1rem/1.6 "Minecraft", ui-monospace, monospace;
    text-shadow: 0.125em 0.125em 0 rgb(0 0 0 / 0.55);
}

/* the world drifts by, slowly */
.world {
    position: fixed;
    inset: -6%;
    z-index: -2;
    width: 112%;
    height: 112%;
    animation: drift 60s ease-in-out infinite alternate;
}

body::before {
    content: "";
    position: fixed;
    inset: 0;
    z-index: -1;
    background: radial-gradient(rgb(10 11 15 / 0.25), rgb(10 11 15 / 0.72));
}

/* the window */
main {
    width: min(100%, 27rem);
    border: 3px solid #000;
    background: #282b35;
    box-shadow: var(--bevel), 0 1.5rem 3rem rgb(0 0 0 / 0.45);
    text-align: center;
    animation: window-in 0.4s cubic-bezier(0.2, 0.8, 0.2, 1) backwards;
}

h1 {
    margin: 3px 3px 0;
    padding: 0.8rem 1rem 0.9rem;
    border-bottom: 2px solid #000;
    background: #1b1e26;
    box-shadow: 0 3px 0 #3c414d;
    font-size: 1.375rem;
    line-height: 1.2;
}

.inside {
    display: grid;
    gap: 1rem;
    padding: 1.5rem 1.25rem 1.25rem;

    & p b {
        color: #ffff55;
        font-weight: 400;
    }

    & code {
        padding: 0.1rem 0.35rem 0.2rem;
        background: #14161c;
        color: #ffaa00;
        font: inherit;
    }
}

.error {
    padding: 0.6rem 0.75rem 0.7rem;
    background: #14161c;
    color: #ff5555;
}

form {
    display: grid;
    gap: 0.6rem;
}

/* 16px or more stops phones from zooming in */
input,
button,
a {
    width: 100%;
    border: 2px solid #000;
    border-radius: 0;
    color: inherit;
    font: inherit;
    text-shadow: inherit;
}

input {
    height: 3.5rem;
    padding: 0 0 0.15rem 0.3em;
    background: #14161c;
    box-shadow: inset 3px 3px 0 #08090c, inset -3px -3px 0 #4a505c;
    font-size: 1.5rem;
    letter-spacing: 0.3em;
    text-align: center;
    text-transform: uppercase;

    &::placeholder {
        color: #5d626e;
        opacity: 1;
    }

    &:focus {
        outline: 3px solid #fff;
        outline-offset: 0;
    }
}

button,
a {
    display: block;
    padding: 0.7rem 1rem 0.85rem;
    background: #424751;
    box-shadow: var(--bevel);
    line-height: 1.2;
    text-decoration: none;
    cursor: pointer;
    transition: transform 0.3s cubic-bezier(0.3, 1.5, 0.5, 1);

    &:focus-visible {
        outline: 3px solid #fff;
    }

    &:active {
        transform: none;
    }
}

@media (hover: hover) and (pointer: fine) {
    :is(button, a):not(:active):hover {
        border-color: #fff;
        background: #4a8f34;
        box-shadow: var(--bevel-go);
        transform: translateY(-2px);
    }
}

@keyframes drift {
    from {
        transform: translate(-3%, -2%);
    }

    to {
        transform: translate(3%, 2%);
    }
}

/* the slots show once their script runs, without it there is one plain field */
.code-cells {
    --cells: 8;
    gap: 0.25rem;

    & .code-cell:nth-child(5) {
        margin-left: 0.35rem;
    }

    &:not(.is-live) {
        display: block;

        & .code-cell {
            display: none;
        }
    }
}

@keyframes blink {
    50% {
        opacity: 0;
    }
}

@keyframes breathe {
    50% {
        opacity: 0.35;
    }
}

@keyframes window-in {
    from {
        opacity: 0;
        transform: translateY(1rem);
    }
}
`;

export function mapPage(error) {
    return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="robots" content="noindex"><meta name="theme-color" content="#1a2b52">
<title>DS Network · Map</title><link rel="icon" href="/map/_icon" type="image/svg+xml"><style>${css}${codeStyle}${groundStyle}</style><script src="/map/_first"></script><script src="/map/_ground" defer></script><script src="/map/_code" defer></script></head><body><div class="page-transition" aria-hidden="true"></div>${world}<main>
<h1>World Map</h1><div class="inside">
<p><b>Players only.</b> Join the server and type <code>/map</code>, then click the link or enter the code here.</p>
${error ? `<p class="error" role="alert">${error}</p>` : ""}
<form method="post" action="/map/login"><span class="code-cells" data-letters${error ? ' data-state="no"' : ""}>${'<span class="code-cell"></span>'.repeat(8)}<input name="code" aria-label="Code, 8 letters and digits" maxlength="9" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" autofocus required></span><button>Open the map</button></form>
${config.siteUrl ? `<a href="${config.siteUrl}/?via=map" data-ground>Back to the site</a>` : ""}
</div></main></body></html>`;
}
