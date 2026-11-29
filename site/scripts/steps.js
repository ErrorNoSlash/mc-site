/*the three "how to join" steps: ask and wait open the join popup in the right mode (send a request,
  or look up an earlier one), play copies the java address (copy.js does the copying)*/
const stepCopy = document.querySelector("#step-copy");
stepCopy.setAttribute("data-copy", site.javaAddress);
stepCopy.setAttribute("aria-label", "Step 3, play: copy the address " + site.javaAddress);

// the popup's own "Already Asked?" button flips the form and keeps its label right (panels.js)
function setChecking(wanted) {
    const checking = document.querySelector("#mode-toggle").textContent !== "already asked?";
    if (checking !== wanted) document.querySelector("#panel-check").click();
}

document.querySelectorAll(".step[data-popup]").forEach(function (step) {
    step.addEventListener("click", function () {
        setChecking(step.hasAttribute("data-check"));
    });
});
