// Plain messages for the ?connect= values set by the Worker (src/worker.ts redirectHome) and the app.
(function () {
  var m = {
    signin: "Connect Hevy to see your own numbers, or try the sample lifter.",
    expired: "Your Hevy session ended. Connect again to carry on.",
    declined: "Hevy access was not granted, so nothing was read. You can still explore with the sample lifter.",
    state: "That sign in link expired. Press Connect Hevy to try again.",
    token: "Hevy did not accept the sign in. Please try again in a minute.",
    disconnected: "Disconnected. The session cookie and this app's data in your browser are deleted.",
    unavailable: "Hevy did not answer just now. You are still connected; try again in a minute."
  };
  var k = new URLSearchParams(location.search).get("connect");
  var el = document.getElementById("notice");
  if (k && m[k] && el) { el.textContent = m[k]; el.hidden = false; }
})();
