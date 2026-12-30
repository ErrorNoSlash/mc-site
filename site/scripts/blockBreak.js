/*a click on the meadow breaks off a few small blocks*/
const breakPieces = 12;
const breakColors = ["#8e3e12", "#bc561a", "#dc7a2e", "#54240c", "#6e5a22"];

document.querySelector(".sheet").addEventListener("pointerdown", function (e) {
    if (e.target.closest("a, button, .menu, .hud-bars, .splash")) return;
    for (let index = 0; index < breakPieces; index++) {
        const piece = document.createElement("i");
        const angle = Math.random() * Math.PI * 2, reach = 20 + Math.random() * 50, side = 4 + Math.random() * 7;
        const x = Math.cos(angle) * reach, y = Math.sin(angle) * reach - 30;
        piece.className = "piece";
        piece.style.cssText = `left: ${e.clientX}px; top: ${e.clientY}px; width: ${side}px; height: ${side}px; background: ${breakColors[index % breakColors.length]}`;
        document.body.append(piece);
        piece.animate([
            { transform: "translate(-50%, -50%)" },
            { transform: `translate(${x}px, ${y}px)`, offset: 0.4, easing: "cubic-bezier(0.4, 0, 1, 1)" },
            { transform: `translate(${x * 1.4}px, ${y + 140}px) scale(0.3)` }
        ], { duration: 650 + Math.random() * 250, easing: "cubic-bezier(0, 0.6, 0.4, 1)" }).onfinish = function () { piece.remove(); };
    }
});
