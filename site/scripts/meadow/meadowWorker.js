/*draws the meadow beside the page, so a press never waits for it (meadow.js)*/
self.window = self; // helpers.js looks at it
importScripts("../shared/helpers.js", "meadowShaders.js", "meadowWorld.js", "meadowScene.js");

let tellScene = null;

function startScene(canvas, isPhone) {
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: !isPhone, powerPreference: "high-performance" });
    if (!gl) return self.postMessage("drawn");
    tellScene = startMeadow(canvas, gl, isPhone, function () { self.postMessage("drawn"); });
    canvas.addEventListener("webglcontextlost", function () { self.postMessage("lost"); });
}

self.addEventListener("message", function (e) {
    const { canvas, isPhone, ...news } = e.data;
    if (canvas) startScene(canvas, isPhone);
    if (tellScene) tellScene(news);
});
