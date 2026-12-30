/*the only file to edit when something moves*/
const site = {
    // the whitelist API (must be https, because GitHub Pages is)
    apiBase: "https://mc-api.errornoslash.be",

    // what players type into Minecraft
    javaAddress: "mc.errornoslash.be",
    bedrockAddress: "mc.errornoslash.be",
    bedrockPort: 19132,

    // the "ds/" logo and the footer link
    contactUrl: "https://contact.errornoslash.be",

    // how often the status refreshes (seconds)
    refreshSeconds: 30,

    // player heads, {name} is filled in, "" turns them off
    headsUrl: "https://mc-heads.net/avatar/{name}/32",
    // the whole skin in the player popup, the same way
    skinsUrl: "https://mc-heads.net/body/{name}/120",

    // a line about each server and archived world, by name
    serverInfo: {
        "ds network": "The address everyone joins: one network that holds the worlds below, for Java and Bedrock alike.",
        "survival": "The main world: plain survival with friends. Build, explore, and leave other people's things alone.",
        "survival-old": "The previous survival world, kept up so nothing built there gets lost.",
        "anarchy": "No rules: anything goes, griefing included. Don't bring anything you'd miss."
    },

    // the yellow-text-on-the-title-screen kind of line, one picked at random
    splashes: [
        "now with bedrock!",
        "whitelisted!",
        "ask nicely!",
        "ping --all!",
        "no griefers!",
        "made by hand!",
        "one proxy, many worlds!",
        "also try anarchy!",
        "touch grass (blocks)!",
        "/list says hi!"
    ]
};

// testing on your own computer: index.html?api=http://localhost:8080
const apiOverride = new URLSearchParams(location.search).get("api");
const isLocalhost = ["localhost", "127.0.0.1", ""].includes(location.hostname);
if (apiOverride && isLocalhost) site.apiBase = apiOverride.replace(/\/+$/, "");
