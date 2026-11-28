/*copy buttons: <button data-copy="the text">. the same file on all three sites, for any copy button on
  the page, also ones added later (popups). is-copied lets the css show that it worked, and data-copied
  (or data-copy-failed, when this browser won't copy here) swaps the button's text for a moment*/
const copyResetTime = 1800;

document.addEventListener("click", function (e) {
    const button = e.target.closest("[data-copy]");
    if (!button || button.copyTimer) return;
    const label = button.textContent;

    // shows on the button whether it worked, then puts it back (its own text only when it was swapped)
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
