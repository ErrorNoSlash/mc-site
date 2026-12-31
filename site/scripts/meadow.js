/*the meadow behind the box, after "Still Sunset Meadow" by Originkit*/
const meadowBox = document.querySelector(".meadow");
const meadowSheet = meadowBox.parentElement;
const meadowHour = 18; // sunset, the light of the original
const meadowHorizon = 0.33;
const meadowRound = 240; // seconds for one turn of the camera
const meadowMaxPixels = 2200000;
const meadowWind = 2;
const meadowSpeed = 2;
const meadowCloudSpeed = 0.0022;
const meadowSunAt = -0.21; // left of the middle, it goes along with the camera so its light is always there
const meadowHaze = 0.0085;
const meadowBlur = 0.45;
const meadowSpringRows = 28;
const meadowFloats = 14;

const meadowSky = {
    day: { top: hexColor("#6A97F5"), horizon: hexColor("#C4DAF2"), glow: hexColor("#FFF4DC"), light: [1.1, 1.1, 1.08], cloud: [1.04, 1.04, 1.04] },
    gold: { top: hexColor("#E2A8AE"), horizon: hexColor("#F8A68E"), glow: hexColor("#FFCB8C"), light: [1, 1, 1], cloud: [1, 1, 1] },
    night: { top: hexColor("#060A20"), horizon: hexColor("#1A2350"), glow: hexColor("#9DB0F0"), light: [0.22, 0.27, 0.46], cloud: [0.3, 0.34, 0.5] }
};

let restMeadow = function () { };
// under this many frames a second it gets less sharp, far under it stands still
const meadowMinFrames = 26;
const meadowStillFrames = 9;
const meadowSharpness = [1, 0.75, 0.55, 0.4];
const meadowSettleTime = 2500; // a page that just started is always slow
let meadowTries = 3;
const meadowStep = 30; // milliseconds between two pictures on a phone
const meadowOnPhone = isTouchScreen();
const meadowWorker = new Worker(new URL("meadowWorker.js", document.currentScript.src));
let meadowJob = 0;

// without webgl the sky colours of the stylesheet stay
function plantMeadow() {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: true, powerPreference: "high-performance" });
    if (gl) startMeadow(canvas, gl);
}

// phones take the graphics card away sometimes, a new meadow grows once you look again
function replantMeadow() {
    if (!meadowTries--) return;
    if (!document.hidden) return setTimeout(plantMeadow, 400);
    document.addEventListener("visibilitychange", function () { setTimeout(plantMeadow, 400); }, { once: true });
}

function startMeadow(meadowCanvas, gl) {
    const vertexStart = "precision highp float;\nattribute vec3 position;\nattribute vec3 normal;\nuniform mat4 viewMatrix;\nuniform mat4 projectionMatrix;\n";
    const attributeNames = ["position", "normal", "aCenter", "aSize", "aColor", "aBend"];

    function makeProgram(vertex, fragment) {
        const program = gl.createProgram();
        [[gl.VERTEX_SHADER, vertexStart + vertex], [gl.FRAGMENT_SHADER, "precision highp float;\n" + fragment]].forEach(function (part) {
            const shader = gl.createShader(part[0]);
            gl.shaderSource(shader, part[1]);
            gl.compileShader(shader);
            gl.attachShader(program, shader);
        });
        attributeNames.forEach(function (name, index) { gl.bindAttribLocation(program, index, name); });
        gl.linkProgram(program);
        const places = {};
        for (let index = 0; index < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); index++) {
            const info = gl.getActiveUniform(program, index);
            places[info.name] = { place: gl.getUniformLocation(program, info.name), type: info.type };
        }
        return { program: program, places: places };
    }

    // picks a program and gives it its values
    function useProgram(made, values) {
        gl.useProgram(made.program);
        let unit = 0;
        Object.entries(made.places).forEach(function ([name, spot]) {
            const value = name in values ? values[name] : shared[name];
            if (spot.type === gl.FLOAT) gl.uniform1f(spot.place, value);
            else if (spot.type === gl.FLOAT_VEC2) gl.uniform2fv(spot.place, value);
            else if (spot.type === gl.FLOAT_VEC3) gl.uniform3fv(spot.place, value);
            else if (spot.type === gl.FLOAT_MAT4) gl.uniformMatrix4fv(spot.place, false, value);
            else {
                gl.activeTexture(gl.TEXTURE0 + unit);
                gl.bindTexture(gl.TEXTURE_2D, value);
                gl.uniform1i(spot.place, unit);
                unit += 1;
            }
        });
    }

    function makeBuffer(kind, data) {
        const buffer = gl.createBuffer();
        gl.bindBuffer(kind, buffer);
        gl.bufferData(kind, data, gl.STATIC_DRAW);
        return buffer;
    }

    // a block has six sides, the camera only ever sees four
    const sides = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1]];
    const corners = [];
    sides.forEach(function (side) {
        const across = side[0] ? [0, 0, -side[0]] : [side[1] + side[2] ? 1 : 0, 0, 0];
        const up = side[1] ? [0, 0, -side[1]] : [0, 1, 0];
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (corner) {
            corners.push(...[0, 1, 2].map(function (axis) { return (side[axis] + across[axis] * corner[0] + up[axis] * corner[1]) / 2; }), ...side);
        });
    });
    const cornerBuffer = makeBuffer(gl.ARRAY_BUFFER, new Float32Array(corners));

    function sideIndexes(picked) {
        return makeBuffer(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(picked.flatMap(function (side) {
            return [0, 1, 2, 0, 2, 3].map(function (corner) { return side * 4 + corner; });
        })));
    }
    const groundedSides = sideIndexes([0, 1, 2, 4]), cloudSides = sideIndexes([0, 1, 3, 4]), treeSides = sideIndexes([0, 1, 2, 3, 4]);

    function setAttribute(index, size, stride, offset, isPerBlock) {
        gl.enableVertexAttribArray(index);
        gl.vertexAttribPointer(index, size, gl.FLOAT, false, stride * 4, offset * 4);
        gl.vertexAttribDivisor(index, isPerBlock ? 1 : 0);
    }

    function makeBlocks(data, indexes) {
        const shape = gl.createVertexArray();
        gl.bindVertexArray(shape);
        gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuffer);
        setAttribute(0, 3, 6, 0);
        setAttribute(1, 3, 6, 3);
        const buffer = makeBuffer(gl.ARRAY_BUFFER, data);
        setAttribute(2, 3, meadowFloats, 0, true);
        setAttribute(3, 3, meadowFloats, 3, true);
        setAttribute(4, 4, meadowFloats, 6, true);
        setAttribute(5, 4, meadowFloats, 10, true);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexes);
        gl.bindVertexArray(null);
        return { shape: shape, buffer: buffer, count: data.length / meadowFloats, points: indexes === treeSides ? 30 : 24 };
    }

    function makeFlat(points) {
        const shape = gl.createVertexArray();
        gl.bindVertexArray(shape);
        makeBuffer(gl.ARRAY_BUFFER, new Float32Array(points));
        setAttribute(0, 3, 3, 0);
        gl.bindVertexArray(null);
        return { shape: shape, count: points.length / 3 };
    }
    const screenShape = makeFlat([-1, -1, 0, 3, -1, 0, -1, 3, 0]);
    const groundShape = makeFlat([-4000, 0, 50, 4000, 0, 50, 4000, 0, -7950, -4000, 0, 50, 4000, 0, -7950, -4000, 0, -7950]);

    function drawBlocks(blocks) {
        gl.bindVertexArray(blocks.shape);
        gl.drawElementsInstanced(gl.TRIANGLES, blocks.points, gl.UNSIGNED_SHORT, 0, blocks.count);
    }

    function drawFlat(flat) {
        gl.bindVertexArray(flat.shape);
        gl.drawArrays(gl.TRIANGLES, 0, flat.count);
    }

    function makeTexture() {
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(function (setting) {
            gl.texParameteri(gl.TEXTURE_2D, setting[0], setting[1]);
        });
        return texture;
    }

    // a picture to draw a layer in before it is blurred
    function makeLayer() {
        const layer = { texture: makeTexture(), frame: gl.createFramebuffer(), depth: gl.createRenderbuffer(), width: 0, height: 0 };
        layer.resize = function (width, height) {
            layer.width = width;
            layer.height = height;
            gl.bindTexture(gl.TEXTURE_2D, layer.texture);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
            gl.bindRenderbuffer(gl.RENDERBUFFER, layer.depth);
            gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height);
            gl.bindFramebuffer(gl.FRAMEBUFFER, layer.frame);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, layer.texture, 0);
            gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, layer.depth);
        };
        return layer;
    }

    function drawInto(layer) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, layer ? layer.frame : null);
        gl.viewport(0, 0, layer ? layer.width : meadowCanvas.width, layer ? layer.height : meadowCanvas.height);
    }

    const programs = {
        block: makeProgram(voxelVertex, voxelFragment), ground: makeProgram(groundVertex, groundFragment), sky: makeProgram(screenVertex, skyFragment),
        blur: makeProgram(screenVertex, blurFragment), copy: makeProgram(screenVertex, copyFragment), post: makeProgram(screenVertex, postFragment)
    };
    const softLayer = makeLayer(), softHelp = makeLayer(), nearLayer = makeLayer(), nearHelp = makeLayer();
    const springTexture = makeTexture();
    // a drawn picture with sharp pixels
    function makePicture(height, pixels) {
        const texture = makeTexture();
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 16, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        return texture;
    }
    const shared = {
        uTime: 0, uClock: 0, uWind: meadowWind, uPush: springTexture, uBark: makePicture(64, drawBark()), uLeaves: makePicture(16, drawLeaves()), uBarkMid: hexColor("#5A442C"), uHazeK: meadowHaze, uHy: meadowHorizon,
        uRim: hexColor("#F4B040"), uDirt: hexColor("#74491E"), uDirt2: hexColor("#4E3212"), uTurf: hexColor("#4C7A34"), uTurf2: hexColor("#6C9A44"),
        uTile: meadowBlock * 1.6, uGDark: hexColor("#54240C"), uGMid: hexColor("#8A3E14"), uGFar: hexColor("#A65420"), uDapple: hexColor("#6E5A22"),
        uSun: hexColor("#FFF7E8"), uSunSize: 0.065,
        viewMatrix: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -meadowEye, 0, 1])
    };
    let parts = [], turn = 0, cloudTurn = 0, focal = 1, builtSize = "";
    let sharpness = 0, lastFrame = 0, awakeSince = 0, slowChecks = 0, frameTimes = [], frameSum = 0, isTooSlow = false;
    let growing = { job: 0, parts: [] };
    let isResting = false, isOnScreen = true, isShown = false, isGone = false;

    // everything that depends on the hour
    function setHour(hour) {
        const aspect = shared.uAspect;
        const turn = (hour - 6) / 24 * Math.PI * 2, up = Math.sin(turn);
        function between(from, to, value) {
            const amount = clamp((value - from) / (to - from));
            return amount * amount * (3 - 2 * amount);
        }
        const day = between(0.12, 0.5, up), gold = (1 - day) * between(-0.2, 0, up), night = 1 - day - gold;
        function blend(ofDay, ofGold, ofNight) {
            return ofDay.map(function (value, index) { return value * day + ofGold[index] * gold + ofNight[index] * night; });
        }
        const sky = {};
        Object.keys(meadowSky.day).forEach(function (part) { sky[part] = blend(meadowSky.day[part], meadowSky.gold[part], meadowSky.night[part]); });

        const low = meadowHorizon - 0.041 * meadowHorizon / meadowTableHorizon - 0.0325;
        const reach = aspect / 2 - 0.03, arc = low - 0.13;
        const sun = [aspect / 2 + Math.cos(turn) * reach, low - up * arc], moon = [aspect / 2 - Math.cos(turn) * reach, low + up * arc];
        const lamp = up > -0.3 ? sun : moon, sunUp = between(-0.12, 0.02, up), moonUp = between(0.06, 0.22, -up);
        Object.assign(shared, {
            uTop: sky.top, uHor: sky.horizon, uGlow: sky.glow, uLight: sky.light, uCloudLight: sky.cloud,
            uHazeA: blend(mixColors(meadowSky.day.horizon, [0.86, 0.9, 0.95], 0.3), mixColors(meadowSky.gold.horizon, hexColor("#E2A832"), 0.7), shadeColor(meadowSky.night.horizon, 0.9)),
            uHazeB: blend(mixColors(meadowSky.day.glow, meadowSky.day.horizon, 0.5), mixColors(meadowSky.gold.glow, hexColor("#F7944A"), 0.55), shadeColor(meadowSky.night.glow, 0.35)),
            uKeyDir: clamp((lamp[0] - aspect / 2) / (aspect / 2), -1, 1), uSunNdc: [lamp[0] / aspect * 2 - 1, 1 - 2 * lamp[1]],
            uSunPos: sun, uMoonPos: moon, uSunK: sunUp * (1 - 0.4 * day), uMoonK: moonUp, uGold: gold, uNight: night,
            uRimK: sunUp * (1 - 0.5 * day) + 0.15 * moonUp * between(0.3, 0.5, -up), uCloudWhite: day * 0.8 + night * 0.6
        });
        shared.glowSize = sunUp * (1 - 0.6 * day);
    }

    function pickHour() {
        setHour(meadowHour);
        meadowLoop.wake();
    }

    // the grass under the mouse: a grid of springs
    const mouse = { x: 0, y: 0, slowX: 0, slowY: 0, speed: 0, isInside: false, isDown: false, inside: 0, press: 0 };
    let springColumns = 0, springLean = null, springSpeed = null, areSpringsStill = false;

    function makeSprings() {
        springColumns = Math.round(clamp(meadowSpringRows * shared.uAspect, 8, 96));
        springLean = new Float32Array(springColumns * meadowSpringRows);
        springSpeed = new Float32Array(springLean.length);
        areSpringsStill = false;
    }

    function moveSprings(seconds) {
        const before = mouse.slowX;
        mouse.slowX += (mouse.x - mouse.slowX) * (1 - Math.exp(-seconds / 0.06));
        mouse.slowY += (mouse.y - mouse.slowY) * (1 - Math.exp(-seconds / 0.06));
        mouse.speed += ((mouse.slowX - before) / Math.max(seconds, 0.001) - mouse.speed) * (1 - Math.exp(-seconds / 0.08));
        mouse.inside += ((mouse.isInside ? 1 : 0) - mouse.inside) * (1 - Math.exp(-seconds / 0.35));
        mouse.press += ((mouse.isDown && mouse.isInside ? 1 : 0) - mouse.press) * (1 - Math.exp(-seconds / 0.15));
        const strength = mouse.inside * 2;
        if (areSpringsStill && strength < 0.001) return;

        const aspect = shared.uAspect, reach = 0.22 + 0.12 * mouse.press, part = 0.2 * (1 + 0.8 * mouse.press);
        const sweep = clamp(mouse.speed * aspect * 0.035, -0.22, 0.22), beat = 1.4 * Math.PI * 2;
        const steps = Math.max(1, Math.ceil(seconds * 120)), step = seconds / steps;
        let energy = 0;
        for (let row = 0; row < meadowSpringRows; row++) {
            const up = (row + 0.5) / meadowSpringRows * 2 - 1 - mouse.slowY;
            for (let column = 0; column < springColumns; column++) {
                const index = row * springColumns + column;
                const across = ((column + 0.5) / springColumns * 2 - 1 - mouse.slowX) * aspect;
                const force = strength < 0.001 ? 0 : Math.exp(-(across * across + up * up) / (reach * reach)) * strength;
                const wanted = force * (part * across / Math.sqrt(across * across + 0.004) + sweep);
                let lean = springLean[index], speed = springSpeed[index];
                for (let count = 0; count < steps; count++) {
                    speed += (beat * beat * (wanted - lean) - 0.44 * beat * speed) * step;
                    lean += speed * step;
                }
                springLean[index] = lean;
                springSpeed[index] = speed;
                energy += Math.abs(lean) + Math.abs(speed);
            }
        }
        areSpringsStill = energy < 1e-4 * springLean.length;
        gl.bindTexture(gl.TEXTURE_2D, springTexture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, springColumns, meadowSpringRows, 0, gl.RED, gl.FLOAT, springLean);
    }

    function makePart(groups) {
        return {
            far: makeBlocks(groups.far, groundedSides), soft: makeBlocks(groups.soft, groundedSides), near: makeBlocks(groups.near, groundedSides),
            clouds: makeBlocks(groups.clouds, cloudSides), trees: makeBlocks(groups.trees, treeSides)
        };
    }
    function dropPart(part) {
        Object.values(part).forEach(function (group) { gl.deleteBuffer(group.buffer); gl.deleteVertexArray(group.shape); });
    }
    // draws one kind of block of every part in view
    function drawParts(name, from) {
        // a crown at the side sticks out of its part, so a part stays a bit longer
        const half = Math.atan(shared.uAspect / 2 / focal) + Math.PI / meadowParts + 0.5;
        const made = programs.block.places;
        parts.forEach(function (part, index) {
            let angle = (index * 2 * Math.PI / meadowParts - from) % (2 * Math.PI);
            if (angle > Math.PI) angle -= 2 * Math.PI;
            if (angle < -Math.PI) angle += 2 * Math.PI;
            if (Math.abs(angle) > half) return;
            gl.uniform2f(made.uTurn.place, Math.cos(angle), Math.sin(angle));
            gl.uniform1f(made.uKeyDir.place, Math.sin(meadowSunAt - angle));
            drawBlocks(part[name]);
        });
    }

    // the world turns past the sun
    function placeSun() {
        const aspect = shared.uAspect;
        // in narrow windows it stays in the picture
        const across = Math.max(aspect / 2 + focal * Math.tan(meadowSunAt), aspect * 0.16);
        shared.uSunPos = [across, shared.uSunPos[1]];
        shared.uSunNdc = [across / aspect * 2 - 1, 1 - 2 * shared.uSunPos[1]];
        shared.uPan = turn * focal;
        shared.uTurn = [Math.cos(turn), Math.sin(turn)];
    }

    // how many pixels are drawn
    function sizeMeadow() {
        const width = meadowBox.clientWidth, height = meadowBox.clientHeight;
        const ratio = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(meadowMaxPixels / (width * height))) * meadowSharpness[sharpness];
        meadowCanvas.width = Math.round(width * ratio);
        meadowCanvas.height = Math.round(height * ratio);
        [[softLayer, meadowOnPhone ? 2 : 1], [softHelp, meadowOnPhone ? 2 : 1], [nearLayer, 2], [nearHelp, 2]].forEach(function ([layer, part]) {
            layer.resize(Math.ceil(meadowCanvas.width / part), Math.ceil(meadowCanvas.height / part));
        });
    }

    // looks at the middle one of the last frames, so one hiccup changes nothing
    function checkSpeed(now, time) {
        // it just woke up or something else is loading, that says nothing about the phone
        if (time > 500 || parts.filter(Boolean).length < meadowParts) awakeSince = now;
        if (now - awakeSince < meadowSettleTime) return;
        frameTimes.push(time);
        frameSum += time;
        if (frameTimes.length < 5 || (frameTimes.length < 40 && frameSum < 1500)) return;
        const middle = frameTimes.sort(function (one, two) { return one - two; })[Math.floor(frameTimes.length / 2)];
        frameTimes = [];
        frameSum = 0;
        slowChecks = middle > 1000 / meadowMinFrames ? slowChecks + 1 : 0;
        // once can be a coincidence
        if (slowChecks < 2) return;
        slowChecks = 0;
        if (sharpness < meadowSharpness.length - 1) sharpness++;
        else if (middle > 1000 / meadowStillFrames) {
            isTooSlow = true;
            sharpness = 0;
        } else return;
        sizeMeadow();
    }

    // asks for a meadow of this size, the old one stays until the new one is there
    function resizeMeadow() {
        // a keyboard under a popup changes the size for a moment only
        if (isGone || (isResting && parts.length)) return;
        const width = meadowBox.clientWidth, height = meadowBox.clientHeight;
        if (width < 2 || height < 2 || builtSize === width + "x" + height) return;
        builtSize = width + "x" + height;
        // one that never got to be seen
        if (growing.parts !== parts) growing.parts.forEach(dropPart);
        const aspect = width / height;
        growing = { job: meadowJob += 1, parts: [], aspect: aspect, focal: 0.5 / Math.tan(meadowView(aspect) / 2) };
        // what the camera sees first
        for (let index = 0; index < meadowParts; index++) {
            meadowWorker.postMessage({ job: growing.job, part: (index + meadowParts - 1) % meadowParts, focal: growing.focal, height: height, horizon: meadowHorizon });
        }
    }

    function growPart(part, groups) {
        growing.parts[part] = makePart(groups);
        if (growing.parts.filter(Boolean).length === 3) showMeadow(growing);
    }

    // a camera that looks straight ahead, shifted so the horizon sits where it should
    function showMeadow(grown) {
        const aspect = grown.aspect, near = 0.05, far = 8000, tall = near / grown.focal, top = tall * meadowHorizon;
        shared.uAspect = aspect;
        shared.projectionMatrix = new Float32Array([2 * near / (tall * aspect), 0, 0, 0, 0, 2 * near / tall, 0, 0, 0, (2 * top - tall) / tall, -(far + near) / (far - near), -1, 0, 0, -2 * far * near / (far - near), 0]);
        focal = grown.focal;
        parts.forEach(dropPart);
        parts = grown.parts;
        sizeMeadow();
        makeSprings();
        pickHour();
    }

    // draws a group on its own and blurs it
    function blurGroup(group, layer, help, blur) {
        gl.enable(gl.DEPTH_TEST);
        drawInto(layer);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        useProgram(programs.block, {});
        drawParts(group, turn);
        gl.disable(gl.DEPTH_TEST);
        drawInto(help);
        useProgram(programs.blur, { tMap: layer.texture, uStep: [blur / 6 / layer.width, 0] });
        drawFlat(screenShape);
        drawInto(layer);
        useProgram(programs.blur, { tMap: help.texture, uStep: [0, blur / 6 / layer.height] });
        drawFlat(screenShape);
    }

    function layOver(layer) {
        useProgram(programs.copy, { tMap: layer.texture });
        drawFlat(screenShape);
    }

    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const meadowLoop = makeLoop(function (now) {
        if (!parts.length || gl.isContextLost()) return false;
        const time = now - lastFrame;
        if (meadowOnPhone && time < meadowStep) return true;
        lastFrame = now;
        checkSpeed(now, time);
        const seconds = Math.min(time / 1000, 0.05);
        moveSprings(seconds);
        shared.uTime += seconds * meadowSpeed;
        shared.uClock += seconds;
        turn += seconds / meadowRound * 2 * Math.PI;
        cloudTurn += seconds * meadowCloudSpeed;
        placeSun();
        shared.uGlowK = (0.9 + 0.1 * Math.cos(shared.uTime * 0.8)) * shared.glowSize;

        // the blurred groups first: going back and forth between pictures is slow on a phone
        const blur = meadowBlur * meadowCanvas.height;
        gl.disable(gl.BLEND);
        blurGroup("soft", softLayer, softHelp, blur * 0.005);
        blurGroup("near", nearLayer, nearHelp, blur * 0.011);
        drawInto(null);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        useProgram(programs.sky, {});
        drawFlat(screenShape);
        gl.enable(gl.DEPTH_TEST);
        useProgram(programs.ground, {});
        drawFlat(groundShape);
        useProgram(programs.block, {});
        drawParts("far", turn);
        drawParts("trees", turn);
        drawParts("clouds", turn - cloudTurn);
        gl.disable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        layOver(softLayer);
        layOver(nearLayer);
        useProgram(programs.post, {});
        drawFlat(screenShape);
        return isShown && isOnScreen && !isResting && !isTooSlow;
    });

    onMouse(meadowSheet, "pointermove", function (e) {
        const box = meadowBox.getBoundingClientRect();
        mouse.x = (e.clientX - box.left) / box.width * 2 - 1;
        mouse.y = 1 - (e.clientY - box.top) / box.height * 2;
        // grass that still leans moves along instead of jumping
        if (mouse.inside < 0.01) {
            mouse.slowX = mouse.x;
            mouse.slowY = mouse.y;
        }
        mouse.isInside = true;
    });
    onMouse(meadowSheet, "pointerdown", function () { mouse.isDown = true; });
    onMouse(meadowSheet, "pointerleave", function () { mouse.isInside = false; });
    window.addEventListener("pointerup", function () { mouse.isDown = false; });
    // until the new one is there you see the sky of the stylesheet
    meadowCanvas.addEventListener("webglcontextlost", function () {
        isGone = true;
        parts = [];
        meadowCanvas.remove();
        replantMeadow();
    });

    // it stands still behind a popup
    restMeadow = function (isBehind) {
        isResting = isBehind;
        if (!isBehind) resizeMeadow();
        meadowLoop.wake();
    };
    watchView(meadowBox, function (isVisible) {
        isOnScreen = isVisible;
        if (isVisible) meadowLoop.wake();
    });

    // one still picture until the preloader is done
    (typeof pageShown === "undefined" ? Promise.resolve() : pageShown).then(function () {
        isShown = true;
        meadowLoop.wake();
    });

    meadowWorker.addEventListener("message", function (e) {
        if (!isGone && e.data.job === growing.job) growPart(e.data.part, e.data.groups);
    });
    meadowBox.append(meadowCanvas);
    let resizeTimer = 0;
    new ResizeObserver(function () {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(resizeMeadow, builtSize ? 160 : 0);
    }).observe(meadowBox);
}

plantMeadow();
