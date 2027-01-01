/*copies the text of a [data-copy] button*/
const copyResetTime = 1800;

document.addEventListener("click", function (e) {
    const button = e.target.closest("[data-copy]");
    if (!button || button.copyTimer) return;
    const label = button.textContent;

    function showResult(worked) {
        const text = worked ? button.dataset.copied : button.dataset.copyFailed;
        if (text) button.textContent = text;
        button.classList.toggle("is-copied", worked);
        button.copyTimer = setTimeout(function () {
            if (text) button.textContent = label;
            button.classList.remove("is-copied");
            button.copyTimer = null;
        }, copyResetTime);
    }

    if (!navigator.clipboard) return showResult(false);
    navigator.clipboard.writeText(button.dataset.copy).then(function () { showResult(true); }, function () { showResult(false); });
});
