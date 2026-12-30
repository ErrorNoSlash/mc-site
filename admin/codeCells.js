/*a code as a row of slots over one real field, after "One Time Code" by Originkit*/
const codeBox = document.querySelector(".code-cells");
const codeField = codeBox.querySelector("input");
const codeSlots = [...codeBox.querySelectorAll(".code-cell")];
const codeDone = codeBox.querySelector(".code-done");
// only on the login: a code there is only sent when the token is filled in too
const codeToken = codeField.form.elements.token || null;
const isLetterCode = "letters" in codeBox.dataset;
let codeSelection = [0, 0];
let codeTimer = null;

// what belongs in a code: digits, or letters and digits
function cleanCode(text) {
    return isLetterCode ? text.toUpperCase().replace(/[^A-Z0-9]/g, "") : text.replace(/\D/g, "");
}

// digits in their slots, and a mark on the slot that is next
function showCode() {
    const code = codeField.value, isTyping = document.activeElement === codeField && !codeBox.dataset.state;
    const [start, end] = codeSelection;
    const isPicked = end > start && end <= code.length;
    const next = isPicked ? start : Math.min(code.length, codeSlots.length - 1);
    codeSlots.forEach(function (slot, index) {
        const digit = code[index] || "";
        if (slot.textContent !== digit) {
            const letter = document.createElement("b");
            letter.textContent = digit;
            slot.replaceChildren(...(digit ? [letter] : []));
            if (digit) slot.animate([{ transform: "scale(1)" }, { transform: "scale(1.08)" }, { transform: "scale(1)" }], 220);
        }
        slot.classList.toggle("is-next", isTyping && index === next);
        slot.classList.toggle("is-picked", isTyping && isPicked && index === start);
    });
}

// the caret stands at the end or picks one digit, so the next key replaces it
function syncSelection() {
    if (document.activeElement !== codeField) return;
    const length = codeField.value.length, most = codeSlots.length;
    let start = codeField.selectionStart, end = codeField.selectionEnd;
    if (start === end && length > 0 && !(start === length && length < most)) {
        const [lastStart, lastEnd] = codeSelection;
        start = start >= most ? most - 1 : start > 0 && start < lastEnd && lastStart !== lastEnd ? start - 1 : start;
        end = Math.min(start + 1, length);
        codeField.setSelectionRange(start, end);
    }
    codeSelection = [start, end];
    showCode();
}

function toNextSlot() {
    const length = codeField.value.length;
    codeField.setSelectionRange(Math.min(length, codeSlots.length - 1), length);
    syncSelection();
}

// the last digit logs in by itself when the token is there too
function changeCode(text) {
    codeField.value = cleanCode(text).slice(0, codeSlots.length);
    codeField.setSelectionRange(codeField.value.length, codeField.value.length);
    syncSelection();
    clearTimeout(codeTimer);
    if (codeField.value.length < codeSlots.length) return;
    if (!codeToken || codeToken.value.trim()) codeTimer = setTimeout(function () { codeField.form.requestSubmit(); }, 160);
    else codeToken.focus();
}

codeField.addEventListener("beforeinput", function (e) {
    if (codeBox.dataset.state || e.data && !cleanCode(e.data)) e.preventDefault();
});
codeField.addEventListener("input", function () { changeCode(codeField.value); });
// "123 456" and "ABCD 2345" are codes too
codeField.addEventListener("paste", function (e) {
    e.preventDefault();
    const digits = cleanCode(e.clipboardData.getData("text"));
    if (!digits || codeBox.dataset.state) return;
    const value = codeField.value;
    changeCode(digits.length >= codeSlots.length ? digits : value.slice(0, codeField.selectionStart) + digits + value.slice(codeField.selectionEnd));
});
codeField.addEventListener("focus", toNextSlot);
codeField.addEventListener("click", toNextSlot);
codeField.addEventListener("blur", showCode);
document.addEventListener("selectionchange", syncSelection);
codeSlots.forEach(function (slot, index) { slot.style.setProperty("--i", index); });

function isCodeShown() { return codeBox.getClientRects().length > 0; }

// the slots breathe while the api looks
function checkCode() {
    clearTimeout(codeTimer);
    codeBox.dataset.state = "check";
    showCode();
}

function clearCode() {
    delete codeBox.dataset.state;
    codeField.value = "";
    codeSelection = [0, 0];
    showCode();
}

// wrong: a shiver through the row, then the digits fall out from right to left
async function rejectCode() {
    if (!isCodeShown()) return clearCode();
    codeBox.dataset.state = "no";
    const last = codeSlots.map(function (slot, index) {
        const steps = Array.from({ length: 20 }, function (nothing, step) {
            const time = step / 19;
            return { transform: `translateX(${(6 * Math.exp(-time * 3.3) * Math.sin(time * 39 + index * 0.55) * (step < 19)).toFixed(2)}px)` };
        });
        slot.animate(steps, 620);
        const digit = slot.firstChild;
        return digit && digit.animate([{ transform: "none", opacity: 1 }, { transform: "translateY(0.75rem)", opacity: 0 }], { duration: 200, delay: 380 + (codeSlots.length - 1 - index) * 45, fill: "forwards" }).finished;
    });
    await Promise.all(last);
    clearCode();
    // the token left its field too, so that comes first again
    (codeToken || codeField).focus();
}

// right: the slots slide together and become one green block
async function acceptCode() {
    if (!isCodeShown()) return clearCode();
    codeBox.dataset.state = "ok";
    const row = codeBox.getBoundingClientRect(), middle = row.left + row.width / 2;
    const moves = codeSlots.map(function (slot) {
        const box = slot.getBoundingClientRect();
        return slot.animate([{ transform: "none" }, { transform: `translateX(${middle - box.left - box.width / 2}px)` }], { duration: 300, easing: "cubic-bezier(0.5, 0, 0.3, 1)", fill: "forwards" });
    });
    const grow = codeDone.animate([
        { visibility: "visible", clipPath: "inset(0 42%)", transform: "none" },
        { visibility: "visible", clipPath: "inset(0 0%)", transform: "scale(1.06, 0.92)", offset: 0.6 },
        { visibility: "visible", clipPath: "inset(0 0%)", transform: "none" }
    ], { duration: 380, delay: 210, easing: "ease-out", fill: "forwards" });
    await grow.finished;
    await new Promise(function (resolve) { setTimeout(resolve, 420); });
    [...moves, grow].forEach(function (move) { move.cancel(); });
    clearCode();
}

// without an api call in between (the map): the slots breathe while the page loads, and a page
// that comes back with a wrong code shakes
codeBox.classList.add("is-live");
if (!codeToken) {
    codeField.form.addEventListener("submit", checkCode);
    window.addEventListener("pageshow", function () { codeBox.dataset.state === "no" ? rejectCode() : clearCode(); });
}
