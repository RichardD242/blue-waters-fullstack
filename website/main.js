// turns the download button on, but only for a real file on this repository's GitHub releases
(function () {
  var RELEASES = "https://github.com/RichardD242/blue-waters-fullstack/releases/";
  var url = String((window.FJORD_RANGER && window.FJORD_RANGER.downloadUrl) || "").trim();
  var button = document.getElementById("download");
  if (!button || url.indexOf(RELEASES) !== 0 || !/^(download\/[^/]+|latest\/download)\/[^/]+$/.test(url.slice(RELEASES.length))) return;
  button.href = url;
  button.removeAttribute("aria-disabled");
  button.removeAttribute("role");
  button.removeAttribute("title");
})();

