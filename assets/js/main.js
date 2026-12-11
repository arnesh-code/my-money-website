/* ==========================================================================
   My Money — site behaviour
   · sticky header + mobile nav
   · scroll reveals + 3D pointer tilt
   · automatic release version detection (GitHub API, cached)
   · changelog renderer, screenshot gallery loader, contact form
   ========================================================================== */

const GH_REPO = 'arnesh-code/my-money-app';
const CACHE_KEY = 'mm:releases:v1';
const CACHE_TTL = 15 * 60 * 1000;

/* Snapshot used when the GitHub API is unreachable (rate limit / offline).
   Values mirror the real v1.0.2  release. */
const FALLBACK_RELEASES = [
  {
    tag_name: 'v1.0.2 ',
    name: 'My Money v1.0.2 ',
    published_at: '2026-12-09T14:08:18Z',
    html_url: `https://github.com/${GH_REPO}/releases/tag/v1.0.2 `,
    body: [
      '**My Money v1.0.2 **',
      '',
      'First public release of My Money!',
      '',
      '**Features**',
      '- Track daily income and expenses.',
      '- Manage monthly budgets.',
      '- Set category-based spending limits.',
      '- Analyse spending patterns.',
      '- Multiple currency support.',
      '- Secure email and Google authentication.',
      '- Cloud data synchronization.',
      '- Light and dark themes.',
      '- Simple and user-friendly interface.',
      '',
      '### Platform',
      '- Android',
      '- Version: 1.0.1',
    ].join('\n'),
    assets: [
      {
        name: 'app-release.apk',
        size: 54198664,
        browser_download_url: `https://github.com/${GH_REPO}/releases/download/v1.0.2/app-release.apk`,
      },
    ],
  },
];

/* ------------------------------------------------------------- utilities */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const isCoarse = window.matchMedia('(hover: none)').matches;

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function formatDate(iso, style = 'long') {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return style === 'short'
    ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

function formatSize(bytes) {
  if (!bytes && bytes !== 0) return '—';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/* ---------------------------------------------------------------- header */

function initHeader() {
  const head = $('.site-head');
  const toggle = $('.menu-toggle');
  const nav = $('.nav');

  const onScroll = () => {
    if (head) head.classList.toggle('is-stuck', window.scrollY > 12);
  };
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });

  if (toggle && nav) {
    toggle.addEventListener('click', () => {
      const open = toggle.getAttribute('aria-expanded') === 'true';
      toggle.setAttribute('aria-expanded', String(!open));
      toggle.setAttribute('aria-label', open ? 'Open menu' : 'Close menu');
      nav.classList.toggle('is-open', !open);
    });
    nav.addEventListener('click', (e) => {
      if (e.target.closest('a')) {
        toggle.setAttribute('aria-expanded', 'false');
        nav.classList.remove('is-open');
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        toggle.setAttribute('aria-expanded', 'false');
        nav.classList.remove('is-open');
      }
    });
  }

  // Active nav link
  const page = document.body.dataset.page;
  $$('[data-nav]').forEach((link) => {
    if (link.dataset.nav === page) link.classList.add('is-active');
  });
}

/* --------------------------------------------------------------- reveals */

function initReveal() {
  const items = $$('.reveal');
  if (!items.length) return;

  if (prefersReduced || !('IntersectionObserver' in window)) {
    items.forEach((el) => el.classList.add('is-in'));
    return;
  }

  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-in');
        io.unobserve(entry.target);
      });
    },
    { threshold: 0.12, rootMargin: '0px 0px -6% 0px' }
  );

  items.forEach((el) => io.observe(el));
}

/* ------------------------------------------------------------- 3D tilt */

function initTilt() {
  if (isCoarse || prefersReduced) return;

  $$('[data-tilt]').forEach((el) => {
    const max = parseFloat(el.dataset.tilt) || 9;

    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - 0.5;
      const py = (e.clientY - r.top) / r.height - 0.5;
      el.style.transform = `perspective(900px) rotateY(${px * max}deg) rotateX(${-py * max}deg) translateY(-6px)`;
    });

    el.addEventListener('pointerleave', () => {
      el.style.transform = '';
    });
  });
}

/* ------------------------------------------------------- dark band switch */

function initDarkBands() {
  const bands = $$('[data-dark-band]');
  const backdrop = $('.backdrop-dark');
  if (!bands.length || !backdrop) return;

  const apply = () => {
    const mid = window.innerHeight * 0.55;
    let on = false;
    bands.forEach((b) => {
      const r = b.getBoundingClientRect();
      if (r.top < mid && r.bottom > window.innerHeight * 0.25) on = true;
    });
    backdrop.classList.toggle('is-on', on);
    document.body.dataset.theme = on ? 'dark' : 'light';
  };

  apply();
  window.addEventListener('scroll', apply, { passive: true });
  window.addEventListener('resize', apply, { passive: true });
}

/* ----------------------------------------------- GitHub release detection */

async function fetchReleases() {
  const cached = readCache();
  if (cached) return cached;

  const res = await fetch(`https://api.github.com/repos/${GH_REPO}/releases?per_page=10`, {
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data) || !data.length) throw new Error('No releases');

  writeCache(data);
  return data;
}

function readCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || Date.now() - parsed.ts > CACHE_TTL) return null;
    return parsed.releases;
  } catch {
    return null;
  }
}

function writeCache(releases) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), releases }));
  } catch {
    /* private mode — ignore */
  }
}

function applyReleaseData(releases, isLive) {
  const latest = releases[0];
  const version = (latest.tag_name || '').replace(/^v/i, '');
  const asset = (latest.assets || []).find((a) => /\.apk$/i.test(a.name)) || latest.assets?.[0];
  const apkUrl = asset?.browser_download_url || latest.html_url;
  const url = latest.html_url;

  $$('[data-version]').forEach((el) => { el.textContent = version; });
  $$('[data-tag]').forEach((el) => { el.textContent = latest.tag_name || ''; });
  $$('[data-apk-size]').forEach((el) => { el.textContent = formatSize(asset?.size); });
  $$('[data-published]').forEach((el) => { el.textContent = formatDate(latest.published_at, 'short'); });
  $$('[data-release-url]').forEach((el) => {
    el.setAttribute('href', url);
    if (el.tagName === 'A' && !el.dataset.keepText) el.setAttribute('aria-label', `View release ${latest.tag_name} on GitHub`);
  });
  $$('[data-download]').forEach((el) => {
    el.setAttribute('href', apkUrl);
    if (el.dataset.downloadLabel !== undefined) {
      const label = el.querySelector('[data-dl-label]');
      if (label) label.textContent = `Download for Android · v${version}`;
    }
  });

  const badge = $('[data-version-badge]');
  if (badge) {
    badge.classList.remove('is-syncing', 'is-offline');
    const dot = badge.querySelector('.dot');
    const text = badge.querySelector('[data-badge-text]');
    if (text) {
      text.textContent = isLive
        ? `v${version} · updated ${formatDate(latest.published_at, 'short')}`
        : `v${version} · offline snapshot`;
    }
    if (!isLive) badge.classList.add('is-offline');
    if (dot) dot.style.background = '';
  }

  document.documentElement.dataset.latestVersion = version;
  return latest;
}

function initVersion() {
  const badge = $('[data-version-badge]');
  if (badge) badge.classList.add('is-syncing');

  fetchReleases()
    .then((releases) => applyReleaseData(releases, true))
    .catch(() => applyReleaseData(FALLBACK_RELEASES, false))
    .finally(() => {
      if (badge) badge.classList.remove('is-syncing');
      renderChangelog();
    });
}

/* -------------------------------------------------------------- changelog */

function renderNotes(body) {
  if (!body) return '<p>No release notes provided.</p>';
  const lines = escapeHtml(body).split(/\r?\n/);
  let html = '';
  let inList = false;

  const closeList = () => {
    if (inList) { html += '</ul>'; inList = false; }
  };

  lines.forEach((raw) => {
    const line = raw.trim();
    if (!line) { closeList(); return; }

    if (/^#{1,6}\s+/.test(line)) {
      closeList();
      html += `<h4>${line.replace(/^#{1,6}\s+/, '')}</h4>`;
      return;
    }
    if (/^[-*+]\s+/.test(line)) {
      if (!inList) { html += '<ul>'; inList = true; }
      html += `<li>${line.replace(/^[-*+]\s+/, '')}</li>`;
      return;
    }
    closeList();
    const withBold = line.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    html += `<p>${withBold}</p>`;
  });
  closeList();
  return html;
}

function renderChangelog() {
  const host = $('[data-changelog]');
  if (!host) return;

  const releases = readCache() || FALLBACK_RELEASES;
  const limit = parseInt(host.dataset.changelog, 10) || 8;

  host.innerHTML = releases.slice(0, limit).map((r, i) => {
    const version = (r.tag_name || '').replace(/^v/i, '');
    const asset = (r.assets || []).find((a) => /\.apk$/i.test(a.name)) || r.assets?.[0];
    return `
      <article class="release reveal" style="--d:${Math.min(i * 0.06, 0.3)}s">
        <div class="release-head">
          <h3>${escapeHtml(r.name || `My Money v${version}`)}</h3>
          ${i === 0 ? '<span class="release-tag">Latest</span>' : ''}
          <span class="release-date">${formatDate(r.published_at, 'short')}</span>
        </div>
        <div class="release-body">${renderNotes(r.body)}</div>
        <div class="release-actions btn-row">
          <a class="btn btn--ghost btn--sm" href="${escapeHtml(r.html_url)}" target="_blank" rel="noopener">Release notes on GitHub</a>
          ${asset ? `<a class="btn btn--primary btn--sm" href="${escapeHtml(asset.browser_download_url)}">Download APK · ${formatSize(asset.size)}</a>` : ''}
        </div>
      </article>`;
  }).join('');

  // Newly injected nodes need observing
  initReveal();
}

/* ------------------------------------------------------------- gallery */

/* Real screenshots are wired directly into each page's <img src> and bundled
   at build time, so no runtime probing is needed. */

/* --------------------------------------------------------------- contact */

function initContactForm() {
  const form = $('#contact-form');
  if (!form) return;
  const status = $('.form-status', form);

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = new FormData(form);
    const name = (data.get('name') || '').toString().trim();
    const email = (data.get('email') || '').toString().trim();
    const topic = (data.get('topic') || 'General').toString();
    const message = (data.get('message') || '').toString().trim();

    if (!name || !email || !message) {
      if (status) status.textContent = 'Please fill in your name, email and message.';
      return;
    }

    const subject = encodeURIComponent(`[My Money website] ${topic} — ${name}`);
    const body = encodeURIComponent(`${message}\n\n—\n${name}\n${email}`);
    const href = `mailto:karunagaranarnesh@gmail.com?subject=${subject}&body=${body}`;

    if (status) status.textContent = 'Opening your email app…';
    window.location.href = href;
  });
}

/* ------------------------------------------------------------------ misc */

function initYear() {
  $$('[data-year]').forEach((el) => { el.textContent = String(new Date().getFullYear()); });
}

function initCopy() {
  $$('[data-copy]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const text = btn.dataset.copy;
      try {
        await navigator.clipboard.writeText(text);
        const original = btn.textContent;
        btn.textContent = 'Copied!';
        setTimeout(() => { btn.textContent = original; }, 1600);
      } catch {
        window.location.href = `mailto:${text}`;
      }
    });
  });
}

/* ------------------------------------------------------------------ boot */

document.addEventListener('DOMContentLoaded', () => {
  initHeader();
  initReveal();
  initTilt();
  initDarkBands();
  initVersion();
  initContactForm();
  initYear();
  initCopy();
});
