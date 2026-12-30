/*cuts the labels of the fields into letters and measures them*/
function setFieldLabel(label, text) {
    label.replaceChildren(...[...text].map(function (letter, index) {
        const span = document.createElement("span");
        span.textContent = letter;
        span.style.setProperty("--i", index);
        return span;
    }));
}

// a label in a closed popup has no width yet, so it is measured again when it gets one
const labelSizes = new ResizeObserver(function (changes) {
    changes.forEach(function (change) {
        change.target.parentElement.style.setProperty("--label-width", change.target.offsetWidth + "px");
    });
});

document.querySelectorAll(".label-field label").forEach(function (label) {
    setFieldLabel(label, label.textContent);
    labelSizes.observe(label);
});
