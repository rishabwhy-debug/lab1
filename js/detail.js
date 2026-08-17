/* ==========================================================================
   Variation A — "Modern Library Explorer"
   Detail page logic: reads ?id= from the URL, renders the full book record
   (about, quote, publication table, themes, rating), an add/remove reading
   list button, prev/next navigation, a "more in this genre" strip, and
   drives the shared header controls (dark mode toggle, reading list badge).
   Plain script, no modules — must run from file://.
   ========================================================================== */

(function () {
  "use strict";

  /* ------------------------------------------------------------------ */
  /* Constants                                                            */
  /* ------------------------------------------------------------------ */

  var THEME_KEY = "stackly-theme";
  var READING_LIST_KEY = "stackly-reading-list";
  var RELATED_LIMIT = 8;

  var BOOKMARK_SVG =
    '<svg class="icon-line" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">' +
    '<path d="M6 4h12v17l-6-4-6 4V4Z" stroke-linejoin="round"/></svg>' +
    '<svg class="icon-fill" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
    '<path d="M6 4h12v17l-6-4-6 4V4Z"/></svg>';

  var STAR_SVG =
    '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
    '<path d="M12 2.5l2.95 6.28 6.93.72-5.17 4.73 1.44 6.83L12 17.77l-6.15 3.29 1.44-6.83-5.17-4.73 6.93-.72L12 2.5z"/></svg>';

  /* ------------------------------------------------------------------ */
  /* DOM references                                                        */
  /* ------------------------------------------------------------------ */

  var detailRoot = document.getElementById("bookDetail");
  var headerNote = document.getElementById("headerNote");
  var themeToggle = document.getElementById("themeToggle");
  var readingListBtn = document.getElementById("readingListBtn");
  var readingListCount = document.getElementById("readingListCount");
  var relatedSection = document.getElementById("relatedSection");
  var relatedTitle = document.getElementById("relatedTitle");
  var relatedStrip = document.getElementById("relatedStrip");

  /* ------------------------------------------------------------------ */
  /* localStorage helpers (mirrors js/main.js — duplicated intentionally  */
  /* since this project has no shared module file)                        */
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
      /* ignore */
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
    return index === -1;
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
  /* Theme                                                                 */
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

  function bindReadingListHeaderBtn() {
    if (!readingListBtn) {
      return;
    }
    // From the detail page, the header bookmark badge jumps to the
    // catalogue pre-filtered to "reading list only".
    readingListBtn.addEventListener("click", function () {
      window.location.href = "index.html?saved=1";
    });
  }

  /* ------------------------------------------------------------------ */
  /* Resolve the requested book                                           */
  /* ------------------------------------------------------------------ */

  var params = new URLSearchParams(window.location.search);
  var requestedId = params.get("id");

  var book = null;
  if (typeof BOOKS !== "undefined" && requestedId) {
    book = BOOKS.find(function (b) {
      return b.id === requestedId;
    }) || null;
  }

  /* ------------------------------------------------------------------ */
  /* Shared helpers                                                        */
  /* ------------------------------------------------------------------ */

  function isPresent(value) {
    return value !== null && value !== undefined && value !== "";
  }

  function getNeighbours(currentBook) {
    if (typeof BOOKS === "undefined" || BOOKS.length <= 1) {
      return null;
    }
    var index = BOOKS.findIndex(function (b) {
      return b.id === currentBook.id;
    });
    if (index === -1) {
      return null;
    }
    return {
      prev: BOOKS[(index - 1 + BOOKS.length) % BOOKS.length],
      next: BOOKS[(index + 1) % BOOKS.length]
    };
  }

  function attachCoverImage(coverEl, forBook) {
    if (!forBook.cover) {
      return;
    }
    var img = document.createElement("img");
    img.className = "cover-img";
    img.src = forBook.cover;
    img.alt = "Cover of " + forBook.title;
    img.loading = "lazy";
    img.addEventListener("error", function () {
      img.remove();
    });
    coverEl.appendChild(img);
  }

  function buildCoverEl(forBook, extraClass) {
    var cover = document.createElement("div");
    cover.className = "book-cover" + (extraClass ? " " + extraClass : "");
    cover.style.setProperty("--cover-a", forBook.coverFrom);
    cover.style.setProperty("--cover-b", forBook.coverTo);

    attachCoverImage(cover, forBook);

    var coverTitle = document.createElement("p");
    coverTitle.className = "cover-title";
    coverTitle.textContent = forBook.title;

    var coverAuthor = document.createElement("p");
    coverAuthor.className = "cover-author";
    coverAuthor.textContent = forBook.author;

    cover.appendChild(coverTitle);
    cover.appendChild(coverAuthor);
    return cover;
  }

  /* ------------------------------------------------------------------ */
  /* Rendering — not found                                                 */
  /* ------------------------------------------------------------------ */

  function renderNotFound() {
    document.title = "Book not found — Stackly";
    if (headerNote) {
      headerNote.textContent = "Not found";
    }
    detailRoot.innerHTML =
      '<section class="not-found">' +
      "<h1>Book not found</h1>" +
      "<p>We couldn't find a book matching that link. It may have been moved or the address mistyped.</p>" +
      '<a class="btn btn-primary" href="index.html">Browse the collection</a>' +
      "</section>";
  }

  /* ------------------------------------------------------------------ */
  /* Rendering — main detail                                               */
  /* ------------------------------------------------------------------ */

  function renderDetail(theBook) {
    document.title = theBook.title + " — Stackly";
    if (headerNote) {
      headerNote.textContent = theBook.genre;
    }

    var fragment = document.createDocumentFragment();

    var layout = document.createElement("div");
    layout.className = "detail-layout";
    layout.appendChild(buildCoverColumn(theBook));
    layout.appendChild(buildInfoColumn(theBook));
    fragment.appendChild(layout);

    var neighbours = getNeighbours(theBook);
    if (neighbours) {
      fragment.appendChild(buildPager(neighbours));
    }

    detailRoot.appendChild(fragment);

    if (neighbours) {
      bindKeyboardNav(neighbours);
    }

    renderRelated(theBook);
  }

  function buildCoverColumn(theBook) {
    var coverCol = document.createElement("div");
    coverCol.className = "detail-cover-col";

    coverCol.appendChild(buildCoverEl(theBook, "detail-cover"));

    if (typeof theBook.rating === "number") {
      var rating = document.createElement("span");
      rating.className = "rating detail-rating";
      rating.innerHTML = STAR_SVG;
      rating.appendChild(document.createTextNode(" " + theBook.rating.toFixed(1) + " / 5"));
      coverCol.appendChild(rating);
    }

    coverCol.appendChild(buildReadingListButton(theBook));

    return coverCol;
  }

  function buildReadingListButton(theBook) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn-accent btn-block";

    function refresh() {
      var saved = isSaved(theBook.id);
      btn.setAttribute("aria-pressed", saved ? "true" : "false");
      btn.innerHTML =
        BOOKMARK_SVG + "<span>" + (saved ? "Saved to reading list" : "Add to reading list") + "</span>";
    }

    btn.addEventListener("click", function () {
      toggleSaved(theBook.id);
      refresh();
    });

    refresh();
    return btn;
  }

  function buildInfoColumn(theBook) {
    var info = document.createElement("div");
    info.className = "detail-info";

    var eyebrow = document.createElement("p");
    eyebrow.className = "eyebrow";
    eyebrow.textContent = theBook.genre;
    info.appendChild(eyebrow);

    var title = document.createElement("h1");
    title.className = "detail-title";
    title.textContent = theBook.title;
    info.appendChild(title);

    if (isPresent(theBook.subtitle)) {
      var subtitle = document.createElement("p");
      subtitle.className = "detail-subtitle";
      subtitle.textContent = theBook.subtitle;
      info.appendChild(subtitle);
    }

    var author = document.createElement("p");
    author.className = "detail-author";
    author.appendChild(document.createTextNode("by "));
    var strong = document.createElement("strong");
    strong.textContent = theBook.author;
    author.appendChild(strong);
    if (isPresent(theBook.year)) {
      author.appendChild(document.createTextNode(" · " + theBook.year));
    }
    info.appendChild(author);

    info.appendChild(buildAboutSection(theBook));

    if (theBook.quote && isPresent(theBook.quote.text)) {
      info.appendChild(buildQuoteSection(theBook));
    }

    info.appendChild(buildMetaSection(theBook));

    if (theBook.tags && theBook.tags.length > 0) {
      info.appendChild(buildTagsSection(theBook));
    }

    return info;
  }

  function buildAboutSection(theBook) {
    var section = document.createElement("section");
    section.className = "detail-section";

    var heading = document.createElement("h2");
    heading.className = "section-title";
    heading.textContent = "About this book";
    section.appendChild(heading);

    (theBook.blurb || []).forEach(function (paragraph) {
      var p = document.createElement("p");
      p.className = "blurb";
      p.textContent = paragraph;
      section.appendChild(p);
    });

    return section;
  }

  function buildQuoteSection(theBook) {
    var section = document.createElement("section");
    section.className = "detail-section";

    var heading = document.createElement("h2");
    heading.className = "section-title";
    heading.textContent = "From the book";
    section.appendChild(heading);

    var quote = document.createElement("blockquote");
    quote.className = "pull-quote";
    quote.appendChild(document.createTextNode("“" + theBook.quote.text + "”"));

    if (isPresent(theBook.quote.source)) {
      var cite = document.createElement("cite");
      cite.textContent = "— " + theBook.quote.source;
      quote.appendChild(cite);
    }

    section.appendChild(quote);
    return section;
  }

  function buildMetaSection(theBook) {
    var section = document.createElement("section");
    section.className = "detail-section";

    var heading = document.createElement("h2");
    heading.className = "section-title";
    heading.textContent = "Publication details";
    section.appendChild(heading);

    var metaGrid = document.createElement("div");
    metaGrid.className = "meta-grid";

    var fields = [
      ["Published", isPresent(theBook.year) ? String(theBook.year) : null],
      ["Pages", isPresent(theBook.pages) ? theBook.pages.toLocaleString() : null],
      ["Genre", theBook.genre],
      ["Publisher", isPresent(theBook.publisher) ? theBook.publisher : null],
      ["Language", theBook.language],
      ["ISBN", isPresent(theBook.isbn) ? theBook.isbn : null],
      ["Rating", typeof theBook.rating === "number" ? theBook.rating.toFixed(1) + " / 5" : null]
    ];

    fields.forEach(function (field) {
      if (!isPresent(field[1])) {
        return;
      }
      var item = document.createElement("div");
      item.className = "meta-item";

      var label = document.createElement("span");
      label.className = "meta-label";
      label.textContent = field[0];

      var value = document.createElement("p");
      value.className = "meta-value";
      value.textContent = field[1];

      item.appendChild(label);
      item.appendChild(value);
      metaGrid.appendChild(item);
    });

    section.appendChild(metaGrid);
    return section;
  }

  function buildTagsSection(theBook) {
    var section = document.createElement("section");
    section.className = "detail-section";

    var heading = document.createElement("h2");
    heading.className = "section-title";
    heading.textContent = "Themes";
    section.appendChild(heading);

    var list = document.createElement("ul");
    list.className = "tag-list";

    theBook.tags.forEach(function (tag) {
      var li = document.createElement("li");
      li.className = "tag";
      li.textContent = tag;
      list.appendChild(li);
    });

    section.appendChild(list);
    return section;
  }

  /* ------------------------------------------------------------------ */
  /* Related books ("more in this genre")                                 */
  /* ------------------------------------------------------------------ */

  function renderRelated(theBook) {
    if (!relatedSection || !relatedStrip || typeof BOOKS === "undefined") {
      return;
    }

    var related = BOOKS.filter(function (b) {
      return b.genre === theBook.genre && b.id !== theBook.id;
    }).slice(0, RELATED_LIMIT);

    if (!related.length) {
      relatedSection.hidden = true;
      return;
    }

    relatedTitle.textContent = "More in " + theBook.genre;

    var fragment = document.createDocumentFragment();
    related.forEach(function (relatedBook) {
      fragment.appendChild(buildRelatedCard(relatedBook));
    });

    relatedStrip.replaceChildren(fragment);
    relatedSection.hidden = false;
  }

  function buildRelatedCard(relatedBook) {
    var item = document.createElement("li");
    item.className = "book-card";

    var link = document.createElement("a");
    link.className = "book-card-link";
    link.href = "book.html?id=" + encodeURIComponent(relatedBook.id);
    link.setAttribute("aria-label", relatedBook.title + " by " + relatedBook.author);

    link.appendChild(buildCoverEl(relatedBook));

    var body = document.createElement("div");
    body.className = "book-card-body";

    var title = document.createElement("h3");
    title.className = "book-title";
    title.textContent = relatedBook.title;

    var author = document.createElement("p");
    author.className = "book-author";
    author.textContent = relatedBook.author;

    body.appendChild(title);
    body.appendChild(author);
    link.appendChild(body);
    item.appendChild(link);

    return item;
  }

  /* ------------------------------------------------------------------ */
  /* Previous / next pager                                                 */
  /* ------------------------------------------------------------------ */

  function buildPager(neighbours) {
    var nav = document.createElement("nav");
    nav.className = "pager";
    nav.setAttribute("aria-label", "Book navigation");

    nav.appendChild(buildPagerLink("prev", neighbours.prev));
    nav.appendChild(buildPagerLink("next", neighbours.next));

    return nav;
  }

  function buildPagerLink(direction, neighbour) {
    var isPrev = direction === "prev";

    var link = document.createElement("a");
    link.className = "pager-link " + (isPrev ? "pager-prev" : "pager-next");
    link.href = "book.html?id=" + encodeURIComponent(neighbour.id);
    link.setAttribute("aria-label", (isPrev ? "Previous" : "Next") + " book: " + neighbour.title);

    link.innerHTML = isPrev
      ? '<svg aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">' +
        '<path d="M19 12H5M5 12L12 19M5 12L12 5" stroke-linecap="round" stroke-linejoin="round"/></svg>'
      : '<svg aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">' +
        '<path d="M5 12H19M19 12L12 5M19 12L12 19" stroke-linecap="round" stroke-linejoin="round"/></svg>';

    var text = document.createElement("span");
    text.className = "pager-text";

    var label = document.createElement("span");
    label.className = "pager-label";
    label.textContent = isPrev ? "Previous" : "Next";

    var pagerTitle = document.createElement("span");
    pagerTitle.className = "pager-title";
    pagerTitle.textContent = neighbour.title;

    text.appendChild(label);
    text.appendChild(pagerTitle);
    link.appendChild(text);

    return link;
  }

  function bindKeyboardNav(neighbours) {
    document.addEventListener("keydown", function (event) {
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
        return;
      }
      var target = event.target;
      var tag = target && target.tagName;
      if ((target && target.isContentEditable) || tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
        return;
      }
      if (event.key === "ArrowLeft") {
        window.location.href = "book.html?id=" + encodeURIComponent(neighbours.prev.id);
      } else if (event.key === "ArrowRight") {
        window.location.href = "book.html?id=" + encodeURIComponent(neighbours.next.id);
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* Boot                                                                  */
  /* ------------------------------------------------------------------ */

  initTheme();
  bindThemeToggle();
  bindReadingListHeaderBtn();
  updateReadingListBadge();

  if (!book) {
    renderNotFound();
  } else {
    renderDetail(book);
  }
})();
