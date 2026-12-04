/*small cards that pop up over the page: the light mode question (theme.js) and "nothing opened?"
  (mailHint.js). the same file on all three sites; the css gives each site its own look.
  Escape closes the one that is showing, and the focus goes back to what it came from*/
const cards = [];

// builds a card once and keeps it in the page: a heading, a line of text and its answers (cardAnswer)
function makeCard(name, role, head, body, answers) {
    const card = document.createElement("div");
    card.className = "prompt-card prompt-card-" + name;
    card.id = name + "-card";
    card.setAttribute("role", role);
    card.setAttribute("aria-label", head);
    card.setAttribute("aria-describedby", card.id + "-body");
    card.innerHTML = `<strong></strong><span id="${card.id}-body"></span><div class="prompt-card-answers"></div>`;
    card.querySelector("strong").textContent = head;
    card.querySelector("span").textContent = body;
    card.querySelector("div").append(...answers);
    document.body.append(card);
    cards.push(card);
    return card;
}

// an answer: a button that does something here, or a link (action is an address); the suggested one is filled
function cardAnswer(text, action, filled) {
    const answer = document.createElement(typeof action === "string" ? "a" : "button");
    answer.className = filled ? "pill is-filled" : "pill";
    answer.textContent = text;
    if (typeof action === "string") answer.href = action;
    else answer.addEventListener("click", action);
    return answer;
}

// slides it in; with focusFrom (what it came from) the suggested answer takes the focus
function showCard(card, focusFrom) {
    card.focusFrom = focusFrom || null;
    card.style.transition = "";
    requestAnimationFrame(function () {
        card.classList.add("is-shown");
        if (focusFrom) card.querySelector(".is-filled").focus({ preventScroll: true });
    });
}

// slides it out, true when it was showing; giveFocusBack: the focus goes back to what it came from;
// atOnce: gone without sliding (the theme switch takes a picture of the page right after)
function hideCard(card, giveFocusBack, atOnce) {
    if (!card || !card.classList.contains("is-shown")) return false;
    if (atOnce) card.style.transition = "none";
    card.classList.remove("is-shown");
    if (giveFocusBack && card.focusFrom) card.focusFrom.focus();
    return true;
}

/* Escape closes the card that is showing */
document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") cards.forEach(function (card) { hideCard(card, true); });
});
