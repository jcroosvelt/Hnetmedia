/* ══════════════════════════════════════════════
   HNet Media — search.js
   Recherche réellement fonctionnelle, exécutée
   côté client sur l'index généré à partir du
   contenu réel (content/search-index.json).
   Aucun résultat fictif : si l'index est vide,
   un état vide honnête est affiché.
   ══════════════════════════════════════════════ */
(function () {
  "use strict";
  var resultsEl = document.getElementById("searchResults");
  var countEl = document.getElementById("searchResultCount");
  var qInput = document.getElementById("searchQ");
  var catSelect = document.getElementById("filterCategory");
  var tagSelect = document.getElementById("filterTag");
  var sortSelect = document.getElementById("filterSort");
  if (!resultsEl) return;

  // Langue de la page : le français est à la racine, l'anglais sous /en (index et liens correspondants).
  var EN = document.documentElement.lang === "en";
  var PRE = EN ? "/en" : "";
  var TXT = EN ? {
    none: "No results", noneHint: "Try other keywords, or come back later: new articles are added regularly.",
    one: " result", many: " results", newsroom: "Newsroom", cats: "All sections", tags: "All tags",
    unavailable: "Search unavailable", unavailableHint: "The search index could not be loaded. If you are viewing this site locally, run it through an HTTP server (see README)."
  } : {
    none: "Aucun résultat", noneHint: "Essayez d'autres mots-clés, ou revenez plus tard : de nouveaux articles sont ajoutés régulièrement.",
    one: " résultat", many: " résultats", newsroom: "Rédaction", cats: "Toutes les rubriques", tags: "Tous les tags",
    unavailable: "Recherche indisponible", unavailableHint: "L'index de recherche n'a pas pu être chargé. Si vous consultez ce site en local, lancez-le via un serveur HTTP (voir README)."
  };

  function stripAccents(s) {
    return (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  }

  function esc(s) {
    return String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function getParam(name) {
    return new URLSearchParams(location.search).get(name) || "";
  }

  function render(list) {
    if (!list.length) {
      resultsEl.innerHTML =
        '<div class="empty-state"><div class="es-icon">🔍</div>' +
        "<h3>" + TXT.none + "</h3>" +
        "<p>" + TXT.noneHint + "</p></div>";
      countEl.textContent = "";
      return;
    }
    countEl.textContent = list.length + (list.length > 1 ? TXT.many : TXT.one);
    resultsEl.innerHTML = list
      .map(function (a) {
        return (
          '<a class="news-card reveal in" href="' + PRE + '/article/' + esc(a.slug) + '">' +
          '<div class="nc-img">' + (/^(\/media\/|https:\/\/)/.test(a.image || "")
            ? '<img class="nc-img-bg" src="' + esc(a.image) + '" alt="" loading="lazy">'
            : '<div class="nc-img-bg nc-logo"></div>') +
          '<span class="' + esc(a.tagClass || "tag") + ' nc-badge">' + esc(a.categoryLabel) + "</span></div>" +
          '<h3 class="nc-title">' + esc(a.title) + "</h3>" +
          '<p class="nc-excerpt">' + esc(a.excerpt) + "</p>" +
          '<div class="nc-foot"><span class="nc-author">' + esc(a.authorName || TXT.newsroom) + "</span><span>·</span><span>" + esc(a.publishedLabel || "") + "</span></div>" +
          "</a>"
        );
      })
      .join("");
  }

  function applyFilters(all) {
    var q = stripAccents(qInput.value);
    var cat = catSelect.value;
    var tag = tagSelect.value;
    var list = all.filter(function (a) {
      var hay = stripAccents(a.title + " " + a.excerpt + " " + (a.tags || []).join(" "));
      var matchesQ = !q || hay.indexOf(q) !== -1;
      var matchesCat = !cat || a.category === cat;
      var matchesTag = !tag || (a.tags || []).indexOf(tag) !== -1;
      return matchesQ && matchesCat && matchesTag;
    });
    if (sortSelect.value === "date-asc") list.sort(function (a, b) { return (a.publishedAt || "").localeCompare(b.publishedAt || ""); });
    else list.sort(function (a, b) { return (b.publishedAt || "").localeCompare(a.publishedAt || ""); });
    render(list);
  }

  fetch(PRE + "/content/search-index.json")
    .then(function (r) { return r.json(); })
    .then(function (all) {
      qInput.value = getParam("q");
      var labels = {};
      all.forEach(function (a) { labels[a.category] = a.categoryLabel || a.category; });
      Object.keys(labels).forEach(function (c) {
        var opt = document.createElement("option");
        opt.value = c;
        opt.textContent = labels[c];
        catSelect.appendChild(opt);
      });
      var tags = Array.from(new Set(all.flatMap(function (a) { return a.tags || []; })));
      tags.forEach(function (t) {
        var opt = document.createElement("option");
        opt.value = t;
        opt.textContent = t;
        tagSelect.appendChild(opt);
      });
      [qInput, catSelect, tagSelect, sortSelect].forEach(function (el) {
        el.addEventListener("input", function () { applyFilters(all); });
      });
      applyFilters(all);
    })
    .catch(function () {
      resultsEl.innerHTML =
        '<div class="empty-state"><div class="es-icon">⚠️</div><h3>' + TXT.unavailable + "</h3>" +
        "<p>" + TXT.unavailableHint + "</p></div>";
    });
})();
