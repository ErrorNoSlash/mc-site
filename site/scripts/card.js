/*the small cards: the light mode question and the mail hint*/
const cards = [];

// builds a card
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

// a button or link in a card
function cardAnswer(text, action, filled) {
    const answer = document.createElement(typeof action === "string" ? "a" : "button");
    answer.className = filled ? "pill is-filled" : "pill";
    answer.textContent = text;
    if (typeof action === "string") answer.href = action;
    else answer.addEventListener("click", action);
    return answer;
}

// shows a card
function showCard(card, focusFrom) {
    card.focusFrom = focusFrom || null;
    card.style.transition = "";
    requestAnimationFrame(function () {
        card.classList.add("is-shown");
        if (focusFrom) card.querySelector(".is-filled").focus({ preventScroll: true });
    });
}

// hides it, true when it was open
function hideCard(card, giveFocusBack, atOnce) {
    if (!card || !card.classList.contains("is-shown")) return false;
    if (atOnce) card.style.transition = "none";
    card.classList.remove("is-shown");
    // the bar sticks to the top, a plain focus would scroll the page to where it started
    if (giveFocusBack && card.focusFrom) card.focusFrom.focus({ preventScroll: true });
    return true;
}

document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") cards.forEach(function (card) { hideCard(card, true); });
});
