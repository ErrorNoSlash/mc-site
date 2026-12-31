/*builds the meadow beside the page, so nothing has to wait for it (meadow.js)*/
self.window = self; // helpers.js looks at it
importScripts("helpers.js", "meadowWorld.js");

self.addEventListener("message", function (e) {
    const { job, part, focal, height, horizon } = e.data;
    const groups = {};
    Object.entries(buildMeadow(focal, height, horizon, part)).forEach(function ([name, blocks]) { groups[name] = new Float32Array(blocks); });
    self.postMessage({ job: job, part: part, groups: groups }, Object.values(groups).map(function (blocks) { return blocks.buffer; }));
});
