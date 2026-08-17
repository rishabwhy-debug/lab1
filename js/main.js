/* ==========================================================================
   Variation A — "Modern Library Explorer"
   Home page logic: faceted filtering (genre / rating / year / saved-only),
   text search, sorting, grid/list toggle, pagination ("Load more"), active
   filter chips, reading-list bookmarks (localStorage), and manual dark mode.
   Plain script, no modules — must run from file://.
   ========================================================================== */

(function () {
  "use strict";

  /* ------------------------------------------------------------------ */
  /* Constants                                                           */
  /* ------------------------------------------------------------------ */

  var PAGE_SIZE = 24;
  var SEARCH_DEBOUNCE_MS = 180;
  var THEME_KEY = "stackly-theme";
  var READING_LIST_KEY = "stackly-reading-list";
  var VIEW_MODE_KEY = "stackly-view-mode";

  var STAR_SVG =
    '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
    '<path d="M12 2.5l2.9 6.3 6.9.8-5.1 4.7 1.4 6.8-6.1-3.5-6.1 3.5 1.4-6.8-5.1-4.7 6.9-.8z"/>' +
    "</svg>";

  var BOOKMARK_SVG =
    '<svg class="icon-line" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">' +
    '<path d="M6 4h12v17l-6-4-6 4V4Z" stroke-linejoin="round"/></svg>' +
    '<svg class="icon-fill" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
    '<path d="M6 4h12v17l-6-4-6 4V4Z"/></svg>';

  /* ------------------------------------------------------------------ */
  /* DOM references                                                       */
  /* ------------------------------------------------------------------ */

  var grid = document.getElementById("bookGrid");
  var headerNote = document.getElementById("headerNote");
  var resultCount = document.getElementById("resultCount");
  var searchInput = document.getElementById("searchInput");
  var searchClear = document.getElementById("searchClear");
  var sortSelect = document.getElementById("sortSelect");
  var gridViewBtn = document.getElementById("gridViewBtn");
  var listViewBtn = document.getElementById("listViewBtn");
  var genreFacetList = document.getElementById("genreFacetList");
  var ratingFilter = document.getElementById("ratingFilter");
  var yearMinInput = document.getElementById("yearMinInput");
  var yearMaxInput = document.getElementById("yearMaxInput");
  var savedOnlyCheckbox = document.getElementById("savedOnlyCheckbox");
  var clearFiltersBtn = document.getElementById("clearFiltersBtn");
  var filterChips = document.getElementById("filterChips");
  var loadMoreBtn = document.getElementById("loadMoreBtn");
  var loadMoreStatus = document.getElementById("loadMoreStatus");
  var themeToggle = document.getElementById("themeToggle");
  var readingListBtn = document.getElementById("readingListBtn");
  var readingListCount = document.getElementById("readingListCount");
  var filterRail = document.getElementById("filterRail");
  var filterToggleBtn = document.getElementById("filterToggleBtn");
  var filterRailClose = document.getElementById("filterRailClose");
  var filterBackdrop = document.getElementById("filterBackdrop");

  /* ------------------------------------------------------------------ */
  /* State                                                                */
  /* ------------------------------------------------------------------ */

  var dataYearMin = 0;
  var dataYearMax = 0;

  var state = {
    search: "",
    genres: new Set(),
    minRating: 0,
    yearMin: null,
    yearMax: null,
    savedOnly: false,
    sortBy: "title-asc",
    viewMode: "grid"
  };

  var currentResults = [];
  var renderedCount = 0;
  var searchDebounceTimer = null;

  /* ------------------------------------------------------------------ */
  /* localStorage helpers                                                 */
  /* ------------------------------------------------------------------ */

  function safeGetItem(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }

  function safeSetItem(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (e) {
      /* localStorage unavailable (private mode, quota, etc.) — ignore */
    }
  }

  function getReadingList() {
    var raw = safeGetItem(READING_LIST_KEY);
    if (!raw) {
      return [];
    }
    try {
      var parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function setReadingList(ids) {
    safeSetItem(READING_LIST_KEY, JSON.stringify(ids));
  }

  function isSaved(id) {
    return getReadingList().indexOf(id) !== -1;
  }

  function toggleSaved(id) {
    var list = getReadingList();
    var index = list.indexOf(id);
    if (index === -1) {
      list.push(id);
    } else {
      list.splice(index, 1);
    }
    setReadingList(list);
    updateReadingListBadge();
    return index === -1; // true = now saved
  }

  function updateReadingListBadge() {
    var count = getReadingList().length;
    if (readingListCount) {
      readingListCount.textContent = String(count);
      readingListCount.setAttribute("data-count", String(count));
    }
    if (readingListBtn) {
      readingListBtn.setAttribute(
        "aria-label",
        "View reading list, " + count + " saved book" + (count === 1 ? "" : "s")
      );
    }
  }

  /* ------------------------------------------------------------------ */
  /* Theme (manual toggle, persisted, independent of OS setting)          */
  /* ------------------------------------------------------------------ */

  function applyTheme(theme) {
    if (theme === "dark") {
      document.documentElement.setAttribute("data-theme", "dark");
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
    if (themeToggle) {
      themeToggle.setAttribute("aria-pressed", theme === "dark" ? "true" : "false");
      themeToggle.setAttribute(
        "aria-label",
        theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
      );
    }
  }

  function initTheme() {
    var stored = safeGetItem(THEME_KEY);
    applyTheme(stored === "dark" ? "dark" : "light");
  }

  function bindThemeToggle() {
    if (!themeToggle) {
      return;
    }
    themeToggle.addEventListener("click", function () {
      var isDark = document.documentElement.getAttribute("data-theme") === "dark";
      var next = isDark ? "light" : "dark";
      applyTheme(next);
      safeSetItem(THEME_KEY, next);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Cover rendering (image layered over gradient, matches Lab1 pattern)  */
  /* ------------------------------------------------------------------ */

  function attachCoverImage(coverEl, book) {
    if (!book.cover) {
      return;
    }
    var img = document.createElement("img");
    img.className = "cover-img";
    img.src = book.cover;
    img.alt = "";
    img.loading = "lazy";
    img.addEventListener("error", function () {
      if (img.parentNode) {
        img.parentNode.removeChild(img);
      }
    });
    coverEl.insertBefore(img, coverEl.firstChild);
  }

  function buildCover(book) {
    var cover = document.createElement("div");
    cover.className = "book-cover";
    cover.style.setProperty("--cover-a", book.coverFrom);
    cover.style.setProperty("--cover-b", book.coverTo);

    var coverTitle = document.createElement("p");
    coverTitle.className = "cover-title";
    coverTitle.textContent = book.title;

    var coverAuthor = document.createElement("p");
    coverAuthor.className = "cover-author";
    coverAuthor.textContent = book.author;

    cover.appendChild(coverTitle);
    cover.appendChild(coverAuthor);
    attachCoverImage(cover, book);
    return cover;
  }

  /* ------------------------------------------------------------------ */
  /* Facet data derived from BOOKS                                        */
  /* ------------------------------------------------------------------ */

  function buildFacetData() {
    var genreCounts = {};
    var years = [];

    BOOKS.forEach(function (book) {
      genreCounts[book.genre] = (genreCounts[book.genre] || 0) + 1;
      if (book.year !== null && book.year !== undefined) {
        years.push(book.year);
      }
    });

    var genres = Object.keys(genreCounts).sort(function (a, b) {
      return a.localeCompare(b);
    });

    dataYearMin = years.length ? Math.min.apply(null, years) : 0;
    dataYearMax = years.length ? Math.max.apply(null, years) : 0;

    state.yearMin = dataYearMin;
    state.yearMax = dataYearMax;

    return { genres: genres, genreCounts: genreCounts };
  }

  function renderGenreFacets(facetData) {
    if (!genreFacetList) {
      return;
    }
    var fragment = document.createDocumentFragment();

    facetData.genres.forEach(function (genre) {
      var label = document.createElement("label");
      label.className = "facet-checkbox";

      var checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = genre;
      checkbox.addEventListener("change", function () {
        if (checkbox.checked) {
          state.genres.add(genre);
        } else {
          state.genres.delete(genre);
        }
        renderResults();
      });

      var text = document.createElement("span");
      text.className = "facet-label";
      text.textContent = genre;

      var count = document.createElement("span");
      count.className = "facet-count";
      count.textContent = String(facetData.genreCounts[genre]);

      label.appendChild(checkbox);
      label.appendChild(text);
      label.appendChild(count);
      fragment.appendChild(label);
    });

    genreFacetList.appendChild(fragment);
  }

  function renderRatingFacet() {
    if (!ratingFilter) {
      return;
    }
    var fragment = document.createDocumentFragment();

    [3, 4, 4.5].forEach(function (threshold) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "rating-filter-btn";
      btn.setAttribute("aria-pressed", "false");
      btn.setAttribute("aria-label", threshold + " stars and up");
      btn.innerHTML = STAR_SVG + "<span>" + threshold + "+</span>";

      btn.addEventListener("click", function () {
        var nowActive = state.minRating !== threshold;
        state.minRating = nowActive ? threshold : 0;
        // Reflect the single active choice across all buttons.
        Array.prototype.forEach.call(ratingFilter.children, function (child) {
          child.setAttribute("aria-pressed", child === btn && nowActive ? "true" : "false");
        });
        renderResults();
      });

      fragment.appendChild(btn);
    });

    ratingFilter.appendChild(fragment);
  }

  function initYearInputs() {
    if (!yearMinInput || !yearMaxInput) {
      return;
    }
    yearMinInput.min = dataYearMin;
    yearMinInput.max = dataYearMax;
    yearMinInput.placeholder = String(dataYearMin);
    yearMinInput.value = "";

    yearMaxInput.min = dataYearMin;
    yearMaxInput.max = dataYearMax;
    yearMaxInput.placeholder = String(dataYearMax);
    yearMaxInput.value = "";

    var applyYearChange = function () {
      var minVal = parseInt(yearMinInput.value, 10);
      var maxVal = parseInt(yearMaxInput.value, 10);
      state.yearMin = isNaN(minVal) ? dataYearMin : minVal;
      state.yearMax = isNaN(maxVal) ? dataYearMax : maxVal;
      renderResults();
    };

    yearMinInput.addEventListener("change", applyYearChange);
    yearMaxInput.addEventListener("change", applyYearChange);
  }

  /* ------------------------------------------------------------------ */
  /* Filtering, sorting                                                    */
  /* ------------------------------------------------------------------ */

  function matchesSearch(book, needle) {
    if (book.title.toLowerCase().indexOf(needle) !== -1) {
      return true;
    }
    if (book.author.toLowerCase().indexOf(needle) !== -1) {
      return true;
    }
    if (book.genre.toLowerCase().indexOf(needle) !== -1) {
      return true;
    }
    if (
      book.tags &&
      book.tags.some(function (tag) {
        return tag.toLowerCase().indexOf(needle) !== -1;
      })
    ) {
      return true;
    }
    return false;
  }

  function isYearFilterActive() {
    return state.yearMin > dataYearMin || state.yearMax < dataYearMax;
  }

  function matchesFilters(book) {
    if (state.search && !matchesSearch(book, state.search)) {
      return false;
    }
    if (state.genres.size > 0 && !state.genres.has(book.genre)) {
      return false;
    }
    if (state.minRating > 0 && (book.rating === null || book.rating === undefined || book.rating < state.minRating)) {
      return false;
    }
    if (isYearFilterActive()) {
      if (book.year === null || book.year === undefined) {
        return false;
      }
      if (book.year < state.yearMin || book.year > state.yearMax) {
        return false;
      }
    }
    if (state.savedOnly && !isSaved(book.id)) {
      return false;
    }
    return true;
  }

  function numOrNegInfinity(value) {
    return value === null || value === undefined ? -Infinity : value;
  }

  var sortComparators = {
    "title-asc": function (a, b) {
      return a.title.localeCompare(b.title);
    },
    "year-desc": function (a, b) {
      return numOrNegInfinity(b.year) - numOrNegInfinity(a.year);
    },
    "rating-desc": function (a, b) {
      return numOrNegInfinity(b.rating) - numOrNegInfinity(a.rating);
    },
    "pages-desc": function (a, b) {
      return numOrNegInfinity(b.pages) - numOrNegInfinity(a.pages);
    }
  };

  function computeResults() {
    var filtered = BOOKS.filter(matchesFilters);
    var comparator = sortComparators[state.sortBy] || sortComparators["title-asc"];
    filtered.sort(comparator);
    return filtered;
  }

  /* ------------------------------------------------------------------ */
  /* Card rendering                                                        */
  /* ------------------------------------------------------------------ */

  function createBookCard(book) {
    var item = document.createElement("li");
    item.className = "book-card";

    var link = document.createElement("a");
    link.className = "book-card-link";
    link.href = "book.html?id=" + encodeURIComponent(book.id);

    var label = book.title + " by " + book.author + ", " + book.genre;
    if (book.rating !== null && book.rating !== undefined) {
      label += ", rated " + book.rating + " out of 5";
    }
    link.setAttribute("aria-label", label);

    link.appendChild(buildCover(book));

    var body = document.createElement("div");
    body.className = "book-card-body";

    var title = document.createElement("h2");
    title.className = "book-title";
    title.textContent = book.title;

    var author = document.createElement("p");
    author.className = "book-author";
    author.textContent =
      book.year !== null && book.year !== undefined ? book.author + " · " + book.year : book.author;

    var meta = document.createElement("div");
    meta.className = "book-meta";

    var badge = document.createElement("span");
    badge.className = "badge";
    badge.textContent = book.genre;
    meta.appendChild(badge);

    if (book.rating !== null && book.rating !== undefined) {
      var rating = document.createElement("span");
      rating.className = "rating";
      rating.innerHTML = STAR_SVG;
      rating.appendChild(document.createTextNode(book.rating.toFixed(1)));
      meta.appendChild(rating);
    }

    body.appendChild(title);
    body.appendChild(author);
    body.appendChild(meta);

    link.appendChild(body);
    item.appendChild(link);

    // Bookmark toggle — a sibling of the <a>, not nested inside it, so both
    // remain independently focusable/clickable without invalid nesting.
    var bookmarkBtn = document.createElement("button");
    bookmarkBtn.type = "button";
    bookmarkBtn.className = "bookmark-btn";
    bookmarkBtn.innerHTML = BOOKMARK_SVG;
    var saved = isSaved(book.id);
    bookmarkBtn.setAttribute("aria-pressed", saved ? "true" : "false");
    bookmarkBtn.setAttribute(
      "aria-label",
      (saved ? "Remove " : "Add ") + book.title + (saved ? " from" : " to") + " reading list"
    );
    bookmarkBtn.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      var nowSaved = toggleSaved(book.id);
      bookmarkBtn.setAttribute("aria-pressed", nowSaved ? "true" : "false");
      bookmarkBtn.setAttribute(
        "aria-label",
        (nowSaved ? "Remove " : "Add ") + book.title + (nowSaved ? " from" : " to") + " reading list"
      );
      // If we're currently viewing "saved only", unsaving should drop the card.
      if (state.savedOnly && !nowSaved) {
        renderResults();
      }
    });

    item.appendChild(bookmarkBtn);

    return item;
  }

  function createEmptyState() {
    var item = document.createElement("li");
    item.className = "empty-state";
    item.innerHTML =
      "<strong>No matches</strong><p>Try clearing a filter or searching a different title, author, genre, or theme.</p>";
    return item;
  }

  /* ------------------------------------------------------------------ */
  /* Chips                                                                 */
  /* ------------------------------------------------------------------ */

  function chipRemoveIcon() {
    return (
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">' +
      '<line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>'
    );
  }

  function addChip(label, onRemove) {
    var chip = document.createElement("span");
    chip.className = "chip";

    var text = document.createElement("span");
    text.textContent = label;
    chip.appendChild(text);

    var removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.setAttribute("aria-label", "Remove filter: " + label);
    removeBtn.innerHTML = chipRemoveIcon();
    removeBtn.addEventListener("click", onRemove);
    chip.appendChild(removeBtn);

    filterChips.appendChild(chip);
  }

  function renderChips() {
    if (!filterChips) {
      return;
    }
    filterChips.replaceChildren();

    if (state.search) {
      addChip('Search: “' + state.search + '”', function () {
        searchInput.value = "";
        state.search = "";
        toggleClearButton();
        renderResults();
      });
    }

    state.genres.forEach(function (genre) {
      addChip(genre, function () {
        state.genres.delete(genre);
        var checkbox = genreFacetList.querySelector('input[value="' + cssEscape(genre) + '"]');
        if (checkbox) {
          checkbox.checked = false;
        }
        renderResults();
      });
    });

    if (state.minRating > 0) {
      addChip(state.minRating + "★ & up", function () {
        state.minRating = 0;
        Array.prototype.forEach.call(ratingFilter.children, function (child) {
          child.setAttribute("aria-pressed", "false");
        });
        renderResults();
      });
    }

    if (isYearFilterActive()) {
      addChip(state.yearMin + " – " + state.yearMax, function () {
        state.yearMin = dataYearMin;
        state.yearMax = dataYearMax;
        yearMinInput.value = "";
        yearMaxInput.value = "";
        renderResults();
      });
    }

    if (state.savedOnly) {
      addChip("Reading list only", function () {
        state.savedOnly = false;
        savedOnlyCheckbox.checked = false;
        renderResults();
      });
    }
  }

  // Minimal CSS.escape fallback (genre values are plain words, but this
  // keeps the attribute selector safe regardless).
  function cssEscape(value) {
    if (window.CSS && window.CSS.escape) {
      return window.CSS.escape(value);
    }
    return value.replace(/["\\]/g, "\\$&");
  }

  /* ------------------------------------------------------------------ */
  /* Rendering pipeline                                                    */
  /* ------------------------------------------------------------------ */

  function updateResultCount() {
    if (!resultCount) {
      return;
    }
    resultCount.replaceChildren();
    var mark = document.createElement("mark");
    mark.textContent = String(currentResults.length);
    resultCount.appendChild(mark);
    resultCount.appendChild(
      document.createTextNode(" book" + (currentResults.length === 1 ? "" : "s") + " found")
    );
  }

  function updateLoadMoreUI() {
    var hasMore = renderedCount < currentResults.length;
    loadMoreBtn.hidden = !hasMore;
    if (currentResults.length === 0) {
      loadMoreStatus.textContent = "";
    } else {
      loadMoreStatus.textContent = "Showing " + renderedCount + " of " + currentResults.length;
    }
  }

  function renderResults() {
    currentResults = computeResults();
    renderedCount = Math.min(PAGE_SIZE, currentResults.length);

    var fragment = document.createDocumentFragment();
    if (currentResults.length === 0) {
      fragment.appendChild(createEmptyState());
    } else {
      for (var i = 0; i < renderedCount; i++) {
        fragment.appendChild(createBookCard(currentResults[i]));
      }
    }
    grid.replaceChildren(fragment);

    renderChips();
    updateResultCount();
    updateLoadMoreUI();
  }

  function renderMore() {
    var nextCount = Math.min(renderedCount + PAGE_SIZE, currentResults.length);
    var fragment = document.createDocumentFragment();
    for (var i = renderedCount; i < nextCount; i++) {
      fragment.appendChild(createBookCard(currentResults[i]));
    }
    grid.appendChild(fragment);
    renderedCount = nextCount;
    updateLoadMoreUI();
  }

  /* ------------------------------------------------------------------ */
  /* View mode (grid / list)                                              */
  /* ------------------------------------------------------------------ */

  function applyViewMode(mode) {
    state.viewMode = mode;
    grid.classList.toggle("view-list", mode === "list");
    gridViewBtn.setAttribute("aria-pressed", mode === "grid" ? "true" : "false");
    listViewBtn.setAttribute("aria-pressed", mode === "list" ? "true" : "false");
    safeSetItem(VIEW_MODE_KEY, mode);
  }

  /* ------------------------------------------------------------------ */
  /* Search toolbar                                                       */
  /* ------------------------------------------------------------------ */

  function toggleClearButton() {
    if (!searchClear || !searchInput) {
      return;
    }
    searchClear.classList.toggle("is-visible", searchInput.value.length > 0);
  }

  function runSearch() {
    state.search = searchInput.value.trim().toLowerCase();
    renderResults();
  }

  /* ------------------------------------------------------------------ */
  /* Mobile filter drawer                                                 */
  /* ------------------------------------------------------------------ */

  function openFilterRail() {
    filterRail.classList.add("is-open");
    filterBackdrop.classList.add("is-open");
    filterToggleBtn.setAttribute("aria-expanded", "true");
    document.body.style.overflow = "hidden";
  }

  function closeFilterRail() {
    filterRail.classList.remove("is-open");
    filterBackdrop.classList.remove("is-open");
    filterToggleBtn.setAttribute("aria-expanded", "false");
    document.body.style.overflow = "";
  }

  /* ------------------------------------------------------------------ */
  /* Event bindings                                                        */
  /* ------------------------------------------------------------------ */

  function bindEvents() {
    if (searchInput) {
      searchInput.addEventListener("input", function () {
        toggleClearButton();
        if (searchDebounceTimer) {
          window.clearTimeout(searchDebounceTimer);
        }
        searchDebounceTimer = window.setTimeout(runSearch, SEARCH_DEBOUNCE_MS);
      });
      searchInput.addEventListener("keydown", function (event) {
        if (event.key === "Escape") {
          searchInput.value = "";
          toggleClearButton();
          runSearch();
          searchInput.focus();
        }
      });
    }

    if (searchClear) {
      searchClear.addEventListener("click", function () {
        searchInput.value = "";
        toggleClearButton();
        runSearch();
        searchInput.focus();
      });
    }

    if (sortSelect) {
      sortSelect.addEventListener("change", function () {
        state.sortBy = sortSelect.value;
        renderResults();
      });
    }

    if (gridViewBtn) {
      gridViewBtn.addEventListener("click", function () {
        applyViewMode("grid");
      });
    }
    if (listViewBtn) {
      listViewBtn.addEventListener("click", function () {
        applyViewMode("list");
      });
    }

    if (savedOnlyCheckbox) {
      savedOnlyCheckbox.addEventListener("change", function () {
        state.savedOnly = savedOnlyCheckbox.checked;
        renderResults();
      });
    }

    if (clearFiltersBtn) {
      clearFiltersBtn.addEventListener("click", function () {
        state.search = "";
        state.genres.clear();
        state.minRating = 0;
        state.yearMin = dataYearMin;
        state.yearMax = dataYearMax;
        state.savedOnly = false;

        searchInput.value = "";
        toggleClearButton();
        Array.prototype.forEach.call(genreFacetList.querySelectorAll("input"), function (cb) {
          cb.checked = false;
        });
        Array.prototype.forEach.call(ratingFilter.children, function (child) {
          child.setAttribute("aria-pressed", "false");
        });
        yearMinInput.value = "";
        yearMaxInput.value = "";
        savedOnlyCheckbox.checked = false;

        renderResults();
      });
    }

    if (loadMoreBtn) {
      loadMoreBtn.addEventListener("click", renderMore);
    }

    if (readingListBtn) {
      readingListBtn.addEventListener("click", function () {
        state.savedOnly = !state.savedOnly;
        savedOnlyCheckbox.checked = state.savedOnly;
        renderResults();
        if (state.savedOnly) {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      });
    }

    if (filterToggleBtn) {
      filterToggleBtn.addEventListener("click", openFilterRail);
    }
    if (filterRailClose) {
      filterRailClose.addEventListener("click", closeFilterRail);
    }
    if (filterBackdrop) {
      filterBackdrop.addEventListener("click", closeFilterRail);
    }
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && filterRail.classList.contains("is-open")) {
        closeFilterRail();
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* Boot                                                                  */
  /* ------------------------------------------------------------------ */

  function init() {
    initTheme();
    bindThemeToggle();
    updateReadingListBadge();

    if (typeof BOOKS === "undefined" || !BOOKS.length) {
      if (headerNote) {
        headerNote.textContent = "Catalogue unavailable";
      }
      grid.replaceChildren();
      var errorItem = document.createElement("li");
      errorItem.className = "empty-state";
      errorItem.innerHTML = "<strong>Could not load the catalogue.</strong>";
      grid.appendChild(errorItem);
      return;
    }

    if (headerNote) {
      headerNote.textContent = BOOKS.length + " titles in the collection";
    }

    var facetData = buildFacetData();
    renderGenreFacets(facetData);
    renderRatingFacet();
    initYearInputs();

    var storedView = safeGetItem(VIEW_MODE_KEY);
    applyViewMode(storedView === "list" ? "list" : "grid");

    // Deep link from the detail page's header reading-list button
    // (book.html links to index.html?saved=1).
    var params = new URLSearchParams(window.location.search);
    if (params.get("saved") === "1") {
      state.savedOnly = true;
      savedOnlyCheckbox.checked = true;
    }

    bindEvents();
    renderResults();
  }

  init();
})();
