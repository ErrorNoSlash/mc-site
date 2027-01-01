/*offers mail.html when no mail app opens*/
const mailHintText = {
    head: "Nothing opened?",
    body: "This device may not have a mail app set up.",
    go: "Other ways to mail me",
    close: "Close"
};
const mailHintPage = new URL("../../mail.html", document.currentScript.src).href;
let mailHint = null;
let mailHintTimer = 0;
let stopWatchingMail = function () { };

function showMailHint() {
    mailHint = mailHint || makeCard("mail", "status", mailHintText.head, mailHintText.body, [
        cardAnswer(mailHintText.close, function () { hideCard(mailHint); }),
        cardAnswer(mailHintText.go, mailHintPage, true)
    ]);
    showCard(mailHint);
}

// the page loses focus when a mail app opens
function watchMailOpen() {
    stopWatchingMail();
    hideCard(mailHint);
    function opened() {
        clearTimeout(mailHintTimer);
        window.removeEventListener("blur", opened);
        document.removeEventListener("visibilitychange", hidden);
    }
    function hidden() { if (document.hidden) opened(); }
    stopWatchingMail = opened;
    window.addEventListener("blur", opened);
    document.addEventListener("visibilitychange", hidden);
    mailHintTimer = setTimeout(function () {
        opened();
        if (document.hasFocus() && !document.hidden) showMailHint();
    }, 1600);
}

document.addEventListener("click", function (e) {
    const link = e.target.closest && e.target.closest('a[href^="mailto:"]');
    if (link && !e.defaultPrevented) watchMailOpen();
});
