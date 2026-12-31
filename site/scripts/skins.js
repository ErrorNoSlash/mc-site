/*the skins of players, from the API: a head and the whole body, drawn from the front*/
const skinPictures = new Map(); // address → a promise of { head, body }

// part, x and y in the skin, size, x and y in the picture; the second layer lies over the first
function skinParts(isOld, arm) {
    const parts = [
        [8, 8, 8, 8, 4, 0], [20, 20, 8, 12, 4, 8],
        [44, 20, arm, 12, 4 - arm, 8], isOld ? [44, 20, arm, 12, 12, 8] : [36, 52, arm, 12, 12, 8],
        [4, 20, 4, 12, 4, 20], isOld ? [4, 20, 4, 12, 8, 20] : [20, 52, 4, 12, 8, 20],
        [40, 8, 8, 8, 4, 0]
    ];
    if (isOld) return parts;
    return parts.concat([[20, 36, 8, 12, 4, 8], [44, 36, arm, 12, 4 - arm, 8], [52, 52, arm, 12, 12, 8], [4, 36, 4, 12, 4, 20], [4, 52, 4, 12, 8, 20]]);
}

function drawSkin(skin, width, height, parts) {
    const canvas = document.createElement("canvas"), context = canvas.getContext("2d");
    canvas.width = width;
    canvas.height = height;
    parts.forEach(function ([fromX, fromY, wide, tall, x, y]) { context.drawImage(skin, fromX, fromY, wide, tall, x, y, wide, tall); });
    return canvas;
}

// thin arms leave the fourth column of an arm empty
function armWidth(skin) {
    const pixel = drawSkin(skin, 1, 1, [[47, 24, 1, 1, 0, 0]]).getContext("2d").getImageData(0, 0, 1, 1);
    return pixel.data[3] ? 4 : 3;
}

function loadSkin(address) {
    if (skinPictures.has(address)) return skinPictures.get(address);
    const pictures = new Promise(function (resolve, reject) {
        const skin = new Image();
        skin.crossOrigin = "anonymous";
        skin.onerror = reject;
        skin.onload = function () {
            resolve({
                "head": drawSkin(skin, 8, 8, [[8, 8, 8, 8, 0, 0], [40, 8, 8, 8, 0, 0]]).toDataURL(),
                "player-skin": drawSkin(skin, 16, 32, skinParts(skin.height === 32, armWidth(skin))).toDataURL()
            });
        };
        skin.src = address;
    });
    skinPictures.set(address, pictures);
    // asked again the next time, the player may have just joined
    pictures.catch(function () { skinPictures.delete(address); });
    return pictures;
}

function skinAddress(name, uuid) {
    const player = site.skinsBy === "uuid" ? uuid : name;
    return player ? site.apiBase + site.skinsPath + encodeURIComponent(player) : "";
}

// face stays until the skin is there, and when there is none
function skinPicture(face, className, name, uuid) {
    const address = skinAddress(name, uuid);
    if (!address) return face;
    const box = h("span", { class: "skin-box" }, face);
    loadSkin(address).then(function (pictures) {
        box.replaceChildren(h("img", { class: className, src: pictures[className], alt: className === "head" ? "" : name + "'s skin" }));
    }, function () { });
    return box;
}
