async function loadJSON(url) {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`Failed to load ${url}: ${res.status}`);
  return await res.json();
}

function escapeHTML(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function escapeAttr(s) {
  // For attribute contexts; escapeHTML already covers basic needs.
  return escapeHTML(s);
}

function norm(s) {
  return String(s || "").toLowerCase().trim();
}

function safeHttpsUrl(rawUrl) {
  try {
    const url = new URL(String(rawUrl || ""));
    return url.protocol === "https:" ? url.href : "";
  } catch (e) {
    return "";
  }
}

function buildNewsText(item) {
  const rawText = String(item.text || "");
  const label = String(item.link?.label || "");
  const href = safeHttpsUrl(item.link?.url);
  const labelIndex = label ? rawText.indexOf(label) : -1;

  if (!href || labelIndex < 0) return escapeHTML(rawText);

  const before = rawText.slice(0, labelIndex);
  const after = rawText.slice(labelIndex + label.length);
  const linkedLabel = `<a class="news-link" href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer">${escapeHTML(label)}</a>`;
  return `${escapeHTML(before)}${linkedLabel}${escapeHTML(after)}`;
}

function buildNewsItem(item) {
  const date = escapeHTML(item.date || "");
  const icon = escapeHTML(item.icon || "");
  const text = buildNewsText(item);

  const prefix = icon ? `${icon} ` : "";
  return `<li><span class="date">${date}</span><span class="text">${prefix}${text}</span></li>`;
}

async function initNews() {
  const listEl = document.getElementById("news-list");
  if (!listEl) return;

  try {
    const data = await loadJSON("./data/news.json");
    const items = Array.isArray(data) ? data : data.items || [];
    if (!items.length) {
      listEl.innerHTML = `<li class="muted small">No news yet.</li>`;
      return;
    }
    // Keep JSON order so users can manually reorder.
    listEl.innerHTML = items.map(buildNewsItem).join("");
  } catch (e) {
    listEl.innerHTML = `<li class="muted small">Failed to load news.</li>`;
  }
}

function isFirstAuthor(pub) {
  if (typeof pub.first_author === "boolean") return pub.first_author;
  const authors = String(pub.authors || "");
  const first = authors.split(",")[0]?.trim().toLowerCase();
  return (
    first === "t ju" ||
    first === "tianjie ju" ||
    first === "ju t" ||
    (first && first.includes("t ju")) ||
    (first && first.includes("tianjie ju"))
  );
}

function statusRank(pub) {
  if (typeof pub.status_rank === "number") return pub.status_rank;
  const v = norm(pub.venue);
  if (v.includes("accepted") || v.includes("to appear")) return 2;
  if (v.includes("arxiv")) return 0;
  return v ? 1 : 0;
}

function isPinned(pub) {
  return pub && pub.pinned === true;
}

function orderHint(pub) {
  const v = Number(pub?.order_hint || 0);
  return Number.isFinite(v) ? v : 0;
}

function normalizeAuthors(authors) {
  let s = String(authors || "");
  // Normalize Tianjie Ju name variants
  s = s.replaceAll("鞠天杰", "Tianjie Ju");
  s = s.replaceAll("T Ju", "Tianjie Ju");
  s = s.replaceAll("Ju T", "Tianjie Ju");
  // Normalize comma spacing
  s = s.replace(/\s+,/g, ",");
  s = s.replace(/,\s*/g, ", ");
  return s.trim();
}

function normalizeVenue(venue) {
  let v = String(venue || "").trim();
  // Remove trailing ", 2025" etc to avoid duplication with the year tag
  v = v.replace(/,\s*(19|20)\d{2}\s*$/g, "");
  return v.trim();
}

function highlightMe(escapedAuthors) {
  // escapedAuthors is already HTML-escaped, so replacement is safe.
  return escapedAuthors.replaceAll(
    "Tianjie Ju",
    '<span class="author-me">Tianjie Ju</span>',
  );
}

function parseGitHubRepo(rawUrl) {
  try {
    const url = new URL(String(rawUrl));
    if (url.protocol !== "https:" || url.hostname.toLowerCase() !== "github.com") return null;

    const parts = url.pathname.split("/").filter(Boolean);
    if (parts.length < 2) return null;

    const owner = decodeURIComponent(parts[0]);
    const repo = decodeURIComponent(parts[1]).replace(/\.git$/i, "");
    const validSegment = /^[A-Za-z0-9_.-]+$/;
    if (!owner || !repo || !validSegment.test(owner) || !validSegment.test(repo)) return null;

    return { owner, repo };
  } catch (e) {
    return null;
  }
}

function buildGitHubStarBadge({ owner, repo }) {
  const badgePath = `${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const badgeUrl = `https://img.shields.io/github/stars/${badgePath}?style=flat&label=&color=ece7dd`;
  const description = `Live GitHub star count for ${owner}/${repo}`;

  return `<img
    class="github-star-badge"
    src="${escapeAttr(badgeUrl)}"
    alt="${escapeAttr(description)}"
    title="${escapeAttr(description)}"
    loading="lazy"
    decoding="async"
    referrerpolicy="no-referrer"
  />`;
}

function initGitHubStarBadges(root = document) {
  root.querySelectorAll(".github-star-badge").forEach((badge) => {
    if (badge.dataset.errorFallbackReady === "true") return;
    badge.dataset.errorFallbackReady = "true";
    badge.addEventListener(
      "error",
      () => {
        // Keep the GitHub link usable if the external badge service is unavailable.
        badge.hidden = true;
      },
      { once: true },
    );
    // Also handle a cached failure that completed before listener setup.
    if (badge.complete && badge.naturalWidth === 0) badge.hidden = true;
  });
}

function buildPubCard(pub) {
  const title = escapeHTML(pub.title || "Untitled");
  const authors = highlightMe(escapeHTML(normalizeAuthors(pub.authors || "")));
  const venue = escapeHTML(normalizeVenue(pub.venue || ""));
  const year = escapeHTML(pub.year || "");
  const kind = escapeHTML(pub.kind || "");
  const yearAfterProject = !venue && year && Boolean(pub.links?.project);
  const image = pub.image;
  const figure = image ? `
    <a class="pub-figure" href="${escapeAttr(image.src)}" data-publication-figure
       data-title="${title}" aria-label="Enlarge overview figure: ${title}">
      <img src="${escapeAttr(image.src)}" alt="${escapeAttr(image.alt)}"
           width="${Number(image.width)}" height="${Number(image.height)}"
           loading="lazy" decoding="async" />
    </a>` : "";

  const tags = [];
  if (kind) tags.push(`<span class="tag">${kind}</span>`);
  if (venue) tags.push(`<span class="tag">${venue}</span>`);
  // Entries without a formal venue still show their publication year.
  if (!venue && year && !yearAfterProject) tags.push(`<span class="tag">${year}</span>`);

  const links = [];
  if (pub.links?.paper) {
    links.push(
      `<a class="chip" href="${escapeHTML(pub.links.paper)}" target="_blank" rel="noreferrer">
        <span class="btn-icon" aria-hidden="true" data-icon="link"></span> Paper
      </a>`,
    );
  }
  if (pub.links?.huggingface) {
    links.push(
      `<a class="chip" href="${escapeAttr(pub.links.huggingface)}" target="_blank" rel="noreferrer">
        <span aria-hidden="true">🤗</span> Hugging Face
      </a>`,
    );
  }
  if (pub.links?.pdf) {
    links.push(
      `<a class="chip" href="${escapeHTML(pub.links.pdf)}" target="_blank" rel="noreferrer">
        <span class="btn-icon" aria-hidden="true" data-icon="pdf"></span> PDF
      </a>`,
    );
  }
  if (pub.links?.code) {
    const githubRepo = parseGitHubRepo(pub.links.code);
    if (githubRepo) {
      links.push(
        `<a class="chip chip-github" href="${escapeAttr(pub.links.code)}" target="_blank" rel="noreferrer">
          <span class="github-chip-label">
            <span class="btn-icon" aria-hidden="true" data-icon="github"></span>
            <span>GitHub</span>
          </span>
          ${buildGitHubStarBadge(githubRepo)}
        </a>`,
      );
    } else {
      links.push(
        `<a class="chip" href="${escapeAttr(pub.links.code)}" target="_blank" rel="noreferrer">
          <span class="btn-icon" aria-hidden="true" data-icon="code"></span> Code
        </a>`,
      );
    }
  }
  if (pub.links?.project) {
    links.push(
      `<a class="chip" href="${escapeHTML(pub.links.project)}" target="_blank" rel="noreferrer">
        <span class="btn-icon" aria-hidden="true" data-icon="link"></span> Project Page
      </a>`,
    );
  }
  if (yearAfterProject) links.push(`<span class="tag">${year}</span>`);

  return `
    <article class="pub-card">
      ${figure}
      <div class="pub-content">
        <div class="pub-top">
          <h4 class="pub-title">${title}</h4>
          <div class="pub-meta">
            <span>${authors}</span>
          </div>
        </div>
        <div class="pub-bottom">
          ${tags.length ? `<div class="pub-tags">${tags.join("")}</div>` : ""}
          ${links.length ? `<div class="pub-links">${links.join("")}</div>` : ""}
        </div>
      </div>
    </article>
  `;
}

function matchQuery(pub, q) {
  if (!q) return true;
  const hay = [pub.title, pub.authors, pub.venue, pub.kind, pub.year].map(norm).join(" ");
  return hay.includes(q);
}

function buildPublicationGroups(pubs) {
  const byYear = new Map();
  // Append in JSON order so the hand-curated order within each year is preserved.
  for (const pub of pubs) {
    const year = Number(pub.year);
    const key = Number.isInteger(year) && year > 0 ? year : 0;
    if (!byYear.has(key)) byYear.set(key, []);
    byYear.get(key).push(pub);
  }

  return [...byYear]
    .sort(([a], [b]) => b - a)
    .map(([year, items]) => `
      <section class="publication-year" aria-labelledby="pub-year-${year}">
        <h3 class="publication-year-title" id="pub-year-${year}">${year || "Undated"}</h3>
        ${items.map(buildPubCard).join("")}
      </section>
    `)
    .join("");
}

async function initPublications() {
  const grid = document.getElementById("pub-grid");
  const countEl = document.getElementById("pub-count");
  const queryEl = document.getElementById("pub-query");
  if (!grid || !countEl || !queryEl) return;

  let pubs = [];
  try {
    const data = await loadJSON("./data/publications.json");
    pubs = Array.isArray(data) ? data : data.items || [];
  } catch (e) {
    grid.innerHTML = `<div class="card muted">Failed to load publications. Please check <code>data/publications.json</code>.</div>`;
    countEl.textContent = "0 publications";
    return;
  }
  function render() {
    const q = norm(queryEl.value);
    const filtered = pubs.filter((p) => matchQuery(p, q));
    countEl.textContent = `${filtered.length} publication${filtered.length === 1 ? "" : "s"}`;
    grid.innerHTML = buildPublicationGroups(filtered);

    window.__icons?.initIcons?.();
    initGitHubStarBadges(grid);
  }

  queryEl.addEventListener("input", render);
  render();
}

function initPublicationFigures() {
  const grid = document.getElementById("pub-grid");
  const dialog = document.getElementById("publication-figure-dialog");
  if (!grid || !dialog) return;

  const image = dialog.querySelector(".figure-dialog-image");
  const title = document.getElementById("publication-figure-title");
  grid.addEventListener("click", (event) => {
    const link = event.target.closest("[data-publication-figure]");
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    image.src = link.href;
    image.alt = link.querySelector("img").alt;
    title.textContent = link.dataset.title;
    dialog.showModal();
  });

  dialog.querySelector(".figure-dialog-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
  });
}

function initFooterYear() {
  const el = document.getElementById("year");
  if (!el) return;
  el.textContent = String(new Date().getFullYear());
}

function initHeaderOffset() {
  const header = document.querySelector(".site-header");
  if (!header) return;
  const update = () => {
    document.documentElement.style.setProperty("--header-offset", `${header.offsetHeight + 16}px`);
  };
  update();
  new ResizeObserver(update).observe(header);
}

function init() {
  window.__icons?.initIcons?.();
  initHeaderOffset();
  initNews();
  initPublications();
  initPublicationFigures();
  initFooterYear();
}

document.addEventListener("DOMContentLoaded", init);
