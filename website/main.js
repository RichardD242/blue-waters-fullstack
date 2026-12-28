// The download chooser: "Download" opens a small panel with the published versions from
// releases.json. Only files on this repository's GitHub releases are ever linked; without
// JavaScript (or if releases.json can't be read) the button simply leads to the releases page.
(function () {
  var REPO = "https://github.com/RichardD242/blue-waters-fullstack";
  var ASSET = new RegExp("^" + REPO.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "/releases/download/[^/]+/[^/]+$");
  var button = document.getElementById("download");
  var panel = document.getElementById("versions");
  if (!button || !panel) return;

  var mb = function (bytes) {
    return Math.round(bytes / 1024 / 1024) + " MB";
  };
  var el = function (tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };

  function render(releases) {
    var list = el("ul", "versions-list");
    releases.forEach(function (release) {
      release.files.forEach(function (file) {
        var item = el("li", "version");
        var head = el("div", "version-head");
        head.appendChild(el("span", "version-name", release.name));
        if (release.label) head.appendChild(el("span", "version-label", release.label));
        item.appendChild(head);
        item.appendChild(el("p", "version-meta", [file.os, file.arch, file.type, mb(file.size)].join(" · ")));
        var actions = el("div", "version-actions");
        var get = el("a", "version-get", "download");
        get.href = file.url;
        get.setAttribute("aria-label", "download " + release.name + ", " + file.os + " " + file.arch + " " + file.type + ", " + mb(file.size));
        actions.appendChild(get);
        if (release.notes) {
          var notes = el("a", "version-notes", "release notes");
          notes.href = release.notes;
          notes.rel = "noopener";
          actions.appendChild(notes);
        }
        item.appendChild(actions);
        if (file.sha256) {
          var sum = el("p", "version-sum", "sha-256 " + file.sha256.slice(0, 12) + "…");
          sum.title = file.sha256;
          item.appendChild(sum);
        }
        list.appendChild(item);
      });
    });
    panel.textContent = "";
    panel.appendChild(list);
  }

  function valid(release) {
    return (
      release &&
      typeof release.name === "string" &&
      Array.isArray(release.files) &&
      release.files.length > 0 &&
      release.files.every(function (f) {
        return typeof f.url === "string" && ASSET.test(f.url) && f.size > 0 && f.os && f.arch && f.type;
      })
    );
  }

  // where the panel starts, so that its height (style.css) can end inside the window.
  // a scrollbar takes its space from the panel's edge: the text stays where it is
  function place() {
    if (panel.hidden) return;
    panel.style.setProperty("--versions-top", panel.getBoundingClientRect().top + "px");
    panel.style.paddingRight = "";
    var edge = getComputedStyle(panel);
    var bar = panel.offsetWidth - panel.clientWidth - parseFloat(edge.borderLeftWidth) - parseFloat(edge.borderRightWidth);
    if (bar > 0) panel.style.paddingRight = Math.max(0, parseFloat(edge.paddingRight) - bar) + "px";
  }
  window.addEventListener("resize", place);

  function open() {
    panel.hidden = false;
    place();
    panel.scrollTop = 0;
    button.setAttribute("aria-expanded", "true");
    var first = panel.querySelector("a");
    if (first) first.focus();
  }

  function close(returnFocus) {
    if (panel.hidden) return;
    panel.hidden = true;
    button.setAttribute("aria-expanded", "false");
    if (returnFocus) button.focus();
  }

  fetch("releases.json", { cache: "no-cache" })
    .then(function (r) {
      return r.ok ? r.json() : null;
    })
    .then(function (data) {
      var releases = (data && Array.isArray(data.releases) ? data.releases : []).filter(valid);
      if (releases.length === 0) return; // keep the plain link to the releases page
      render(releases);
      button.setAttribute("aria-haspopup", "dialog");
      button.setAttribute("aria-expanded", "false");
      button.setAttribute("aria-controls", "versions");
      button.addEventListener("click", function (event) {
        event.preventDefault();
        if (panel.hidden) open();
        else close(false);
      });
      document.addEventListener("keydown", function (event) {
        if (event.key === "Escape") close(true);
      });
      document.addEventListener("click", function (event) {
        if (!panel.hidden && !panel.contains(event.target) && event.target !== button) close(false);
      });
      // leaving the panel with tab closes it
      panel.addEventListener("focusout", function (event) {
        if (event.relatedTarget && !panel.contains(event.relatedTarget) && event.relatedTarget !== button) close(false);
      });
    })
    .catch(function () {
      // stays a link to the releases page
    });
})();
