// Browser JS — Freebise Pinterest-Style Wallpaper & Background Gallery
(function () {
  // Sync theme with user device preference automatically
  const colorSchemeQuery = window.matchMedia('(prefers-color-scheme: dark)');
  function syncDeviceTheme(e) {
    document.documentElement.classList.toggle('dark', e.matches);
  }
  syncDeviceTheme(colorSchemeQuery);
  colorSchemeQuery.addEventListener('change', syncDeviceTheme);

  // Tactile Sound Effects (keycap, pebble, tink) — pre-fetched immediately for zero-delay playback
  const soundFiles = {
    keycap: '/sounds/keycap.wav',
    pebble: '/sounds/pebble.wav',
    tink: '/sounds/tink.wav',
  };
  let audioCtx = null;
  const rawBuffers = {};
  const decodedBuffers = {};

  function getAudioCtx() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(function () {});
    }
    return audioCtx;
  }

  async function decodeBufferedSound(name) {
    const ctx = getAudioCtx();
    if (!ctx || decodedBuffers[name] || !rawBuffers[name]) return;
    try {
      decodedBuffers[name] = await ctx.decodeAudioData(rawBuffers[name].slice(0));
    } catch {
      // Fallback handled in playSound
    }
  }

  // Fetch raw WAV bytes right away on load so first interaction has zero network lag
  Object.keys(soundFiles).forEach(function (name) {
    fetch(soundFiles[name])
      .then(function (r) { return r.arrayBuffer(); })
      .then(function (buf) {
        rawBuffers[name] = buf;
        if (audioCtx) decodeBufferedSound(name);
      })
      .catch(function () {});
  });

  function warmAudio() {
    getAudioCtx();
    Object.keys(soundFiles).forEach(decodeBufferedSound);
  }
  window.addEventListener('pointerdown', warmAudio, { once: true, passive: true });
  window.addEventListener('keydown', warmAudio, { once: true, passive: true });

  function playSound(name) {
    const url = soundFiles[name];
    if (!url) return;
    const ctx = getAudioCtx();
    if (ctx && decodedBuffers[name]) {
      const src = ctx.createBufferSource();
      src.buffer = decodedBuffers[name];
      src.connect(ctx.destination);
      src.start(0);
      return;
    }
    decodeBufferedSound(name);
    try {
      const audio = new Audio(url);
      audio.volume = 0.7;
      audio.play().catch(function () {});
    } catch {
      // Ignore autoplay blocks
    }
  }

  const masonryGrid = document.getElementById('masonry-grid');
  const emptyState = document.getElementById('empty-state');
  const galleryCountLabel = document.getElementById('gallery-count-label');
  const siteViewsCount = document.getElementById('site-views-count');
  const siteWallpapersCount = document.getElementById('site-wallpapers-count');
  const gallerySearch = document.getElementById('gallery-search');
  const galleryTabs = document.querySelectorAll('.gallery-tab');
  const aspectPills = document.querySelectorAll('.aspect-pill');

  // Hero inline search UI elements
  const heroInner = document.getElementById('hero-inner');
  const heroTitle = document.getElementById('hero-title');
  const heroDefaultMeta = document.getElementById('hero-default-meta');
  const heroScrollBtn = document.getElementById('hero-scroll-btn');
  const heroSearchKbd = document.getElementById('hero-search-kbd');
  const heroSearchClearInline = document.getElementById('hero-search-clear-inline');
  const heroSearchResults = document.getElementById('hero-search-results');
  const heroSearchGrid = document.getElementById('hero-search-grid');
  const searchTabRelevant = document.getElementById('search-tab-relevant');
  const searchTabSimilar = document.getElementById('search-tab-similar');
  const searchRelevantCount = document.getElementById('search-relevant-count');
  const searchSimilarCount = document.getElementById('search-similar-count');
  const heroSearchClearBtn = document.getElementById('hero-search-clear-btn');

  const PAGE_SIZE = 8;
  let allWallpapers = [];
  let activeCategory = 'all';
  let activeAspect = 'all';
  let searchQuery = '';
  let searchTabMode = 'relevant';
  let visibleLimit = PAGE_SIZE;

  const loadMoreWrap = document.getElementById('load-more-wrap');
  const loadMoreBtn = document.getElementById('load-more-btn');

  function formatBytes(bytes) {
    if (!bytes) return '';
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  let currentPreviewItem = null;

  async function triggerDownload(w, btnEl) {
    if (!w) return;
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.classList.add('opacity-50');
    }
    try {
      const res = await fetch(`/api/wallpapers/${encodeURIComponent(w.id)}/download`);
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const slug = (w.title || 'freebise-wallpaper')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'freebise-wallpaper';
      const extMatch = (w.filename || w.url || '').match(/\.(png|jpe?g|webp|avif)(?:\?|$)/i);
      const ext = extMatch ? `.${extMatch[1].toLowerCase()}` : '.png';

      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `${slug}${ext}`;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 3000);
    } catch {
      window.location.assign(`/api/wallpapers/${encodeURIComponent(w.id)}/download`);
    } finally {
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.classList.remove('opacity-50');
      }
    }
  }

  // Pin Page Elements
  const heroSection = document.getElementById('top');
  const mainGallery = document.getElementById('gallery');
  const pinPage = document.getElementById('pin-page');
  const pinBackBtn = document.getElementById('pin-back-btn');
  const pinPageImg = document.getElementById('pin-page-img');
  const pinPageTitle = document.getElementById('pin-page-title');
  const pinPageDesc = document.getElementById('pin-page-desc');
  const pinPageTags = document.getElementById('pin-page-tags');
  const pinShareBtn = document.getElementById('pin-share-btn');
  const pinShareLabel = document.getElementById('pin-share-label');
  const pinDownloadBtn = document.getElementById('pin-download-btn');
  const pinInfoToggle = document.getElementById('pin-info-toggle');
  const pinInfoPanel = document.getElementById('pin-info-panel');
  const pinInfoRes = document.getElementById('pin-info-res');
  const pinInfoAspect = document.getElementById('pin-info-aspect');
  const pinInfoCat = document.getElementById('pin-info-cat');
  const pinInfoSize = document.getElementById('pin-info-size');
  const pinRelatedGrid = document.getElementById('pin-related-grid');

  async function shareWallpaper(w, labelEl) {
    if (!w) return;
    const shareUrl = `${window.location.origin}/pin/${encodeURIComponent(w.id)}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `${w.title} — Freebise`, url: shareUrl });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      if (labelEl) {
        const prev = labelEl.textContent;
        labelEl.textContent = 'Copied!';
        setTimeout(() => { labelEl.textContent = prev; }, 1500);
      }
    } catch {
      // Ignore
    }
  }

  function openPinPage(w, skipPush) {
    if (!w || !pinPage) return;
    currentPreviewItem = w;

    if (heroSection) heroSection.classList.add('hidden');
    if (mainGallery) mainGallery.classList.add('hidden');
    pinPage.classList.remove('hidden');
    pinPage.classList.add('flex');

    if (pinPageImg) {
      pinPageImg.src = w.url;
      pinPageImg.alt = w.title || 'Wallpaper';
    }
    if (pinPageTitle) pinPageTitle.textContent = w.title || 'Untitled Wallpaper';
    if (pinPageDesc) pinPageDesc.textContent = w.description || 'Curated high-resolution background ready to download free.';

    const resText = w.width && w.height ? `${w.width} × ${w.height}` : 'Original';
    if (pinInfoRes) pinInfoRes.textContent = resText;
    if (pinInfoAspect) pinInfoAspect.textContent = w.aspect || 'desktop';
    if (pinInfoCat) pinInfoCat.textContent = w.category || 'wallpaper';
    if (pinInfoSize) pinInfoSize.textContent = formatBytes(w.sizeBytes) || 'Original';

    if (pinPageTags) {
      pinPageTags.innerHTML = `
        <span class="px-3 py-1 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high text-xs capitalize text-light-on-surface dark:text-zinc-200">${escapeHtml(w.category || 'wallpaper')}</span>
        <span class="px-3 py-1 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high text-xs capitalize text-light-on-surface dark:text-zinc-200">${escapeHtml(w.aspect || 'desktop')}</span>
      `;
    }

    if (pinRelatedGrid) {
      pinRelatedGrid.innerHTML = '';
      const related = allWallpapers
        .filter((item) => item.id !== w.id)
        .sort((a, b) => {
          const aMatch = (a.category || '') === (w.category || '') ? 1 : 0;
          const bMatch = (b.category || '') === (w.category || '') ? 1 : 0;
          return bMatch - aMatch;
        })
        .slice(0, 12);
      related.forEach((item) => pinRelatedGrid.appendChild(buildPinCard(item)));
    }

    if (!skipPush) {
      history.pushState({ pinId: w.id }, '', `/pin/${encodeURIComponent(w.id)}`);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function closePinPage(skipPush) {
    if (!pinPage) return;
    pinPage.classList.add('hidden');
    pinPage.classList.remove('flex');
    if (heroSection) heroSection.classList.remove('hidden');
    if (mainGallery) mainGallery.classList.remove('hidden');
    if (!skipPush) {
      history.pushState({}, '', '/');
    }
  }

  if (pinBackBtn) {
    pinBackBtn.addEventListener('click', () => closePinPage(false));
  }
  if (pinShareBtn) {
    pinShareBtn.addEventListener('click', () => shareWallpaper(currentPreviewItem, pinShareLabel));
  }
  if (pinDownloadBtn) {
    pinDownloadBtn.addEventListener('click', () => triggerDownload(currentPreviewItem, pinDownloadBtn));
  }
  if (pinInfoToggle && pinInfoPanel) {
    pinInfoToggle.addEventListener('click', () => {
      const hidden = pinInfoPanel.classList.toggle('hidden');
      pinInfoToggle.setAttribute('aria-expanded', String(!hidden));
    });
  }

  window.addEventListener('popstate', () => {
    const m = window.location.pathname.match(/^\/pin\/([^/]+)/);
    if (m) {
      const id = decodeURIComponent(m[1]);
      const found = allWallpapers.find((w) => w.id === id);
      if (found) openPinPage(found, true);
    } else {
      closePinPage(true);
    }
  });

  function buildPinCard(w) {
    const card = document.createElement('article');
    card.className = 'break-inside-avoid mb-3 sm:mb-5 rounded-xl overflow-hidden bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant group cursor-pointer transition-transform duration-150 hover:-translate-y-0.5';

    const resText = w.width && w.height ? `${w.width} × ${w.height}` : 'Original';

    const aspectHints = {
      desktop: 'aspect-video',
      portrait: 'aspect-[4/5]',
      mobile: 'aspect-[9/16]',
      square: 'aspect-square',
      pfp: 'aspect-square',
    };
    const ratioClass = aspectHints[(w.aspect || '').toLowerCase()] || 'aspect-[4/3]';

    card.innerHTML = `
      <div class="pin-media-wrap relative overflow-hidden bg-light-surface-container-high dark:bg-dark-surface-container-high ${ratioClass}">
        <div class="img-skeleton absolute inset-0 animate-pulse bg-light-surface-container-highest dark:bg-dark-surface-container-highest"></div>
        <img src="${escapeHtml(w.url)}" alt="${escapeHtml(w.title)}" loading="lazy" class="relative z-10 w-full h-auto block opacity-0 transition-all duration-300 group-hover:scale-[1.03]">
        <div class="absolute inset-0 z-20 bg-gradient-to-t from-black/60 via-transparent to-black/30 opacity-0 group-hover:opacity-100 transition-opacity duration-150 flex items-start justify-between p-3">
          <span class="px-2.5 py-0.5 rounded-full bg-black/60 backdrop-blur-sm font-code text-code-md text-white">${escapeHtml(resText)}</span>
          <span class="px-2.5 py-0.5 rounded-full bg-black/60 backdrop-blur-sm font-label text-label-sm text-white capitalize">${escapeHtml(w.category || 'wallpaper')}</span>
        </div>
      </div>
      <div class="px-2.5 py-2 sm:px-3.5 sm:py-3 flex items-center justify-between gap-1">
        <h3 class="font-title text-[12px] sm:text-title-md text-light-on-surface dark:text-dark-on-surface truncate">${escapeHtml(w.title)}</h3>
        <div class="flex items-center gap-0.5 sm:gap-1 shrink-0">
          <button type="button" aria-label="Share ${escapeHtml(w.title)}" title="Share" class="pin-share-btn p-1.5 rounded-full text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="18" cy="5" r="3"></circle>
              <circle cx="6" cy="12" r="3"></circle>
              <circle cx="18" cy="19" r="3"></circle>
              <path d="M8.59 13.51l6.83 3.98M15.41 6.51l-6.82 3.98"></path>
            </svg>
          </button>
          <button type="button" aria-label="Download ${escapeHtml(w.title)}" title="Download" class="pin-download-btn p-1.5 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface hover:bg-light-primary hover:text-light-on-primary dark:hover:bg-dark-primary dark:hover:text-dark-on-primary transition-colors">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 4v11m0 0l-4-4m4 4l4-4"></path>
              <path d="M4 17v1a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-1"></path>
            </svg>
          </button>
          <button type="button" aria-label="Info for ${escapeHtml(w.title)}" title="Info" class="pin-info-btn p-1.5 rounded-full text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <circle cx="12" cy="5" r="2"></circle>
              <circle cx="12" cy="12" r="2"></circle>
              <circle cx="12" cy="19" r="2"></circle>
            </svg>
          </button>
        </div>
      </div>
    `;

    const mediaWrap = card.querySelector('.pin-media-wrap');
    const imgEl = card.querySelector('img');
    const skelEl = card.querySelector('.img-skeleton');
    if (imgEl) {
      const reveal = function () {
        imgEl.classList.remove('opacity-0');
        if (mediaWrap && ratioClass) mediaWrap.classList.remove(ratioClass);
        if (skelEl) skelEl.remove();
      };
      if (imgEl.complete) {
        reveal();
      } else {
        imgEl.addEventListener('load', reveal, { once: true });
        imgEl.addEventListener('error', reveal, { once: true });
      }
    }

    const shareBtn = card.querySelector('.pin-share-btn');
    if (shareBtn) {
      shareBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        shareWallpaper(w);
      });
    }

    const dlBtn = card.querySelector('.pin-download-btn');
    if (dlBtn) {
      dlBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        triggerDownload(w, dlBtn);
      });
    }

    card.addEventListener('click', function () {
      openPinPage(w, false);
    });

    return card;
  }

  function scoreWallpaper(w, query) {
    if (!query) return 0;
    const title = (w.title || '').toLowerCase();
    const desc = (w.description || '').toLowerCase();
    const cat = (w.category || '').toLowerCase();
    const asp = (w.aspect || '').toLowerCase();

    let score = 0;
    if (title === query) score += 120;
    else if (title.startsWith(query)) score += 75;
    else if (title.includes(query)) score += 45;

    if (cat === query || asp === query) score += 35;
    else if (cat.includes(query) || asp.includes(query)) score += 20;

    if (desc.includes(query)) score += 12;

    const tokens = query.split(/\s+/).filter(Boolean);
    if (tokens.length > 1) {
      let matchedTokens = 0;
      tokens.forEach((tok) => {
        let hit = false;
        if (title.startsWith(tok)) { score += 20; hit = true; }
        else if (title.includes(tok)) { score += 14; hit = true; }
        if (cat.includes(tok) || asp.includes(tok)) { score += 10; hit = true; }
        if (desc.includes(tok)) { score += 5; hit = true; }
        if (hit) matchedTokens += 1;
      });
      if (matchedTokens === tokens.length) score += 30;
    }

    return score;
  }

  function renderGallery() {
    if (!masonryGrid) return;

    let filtered = allWallpapers.filter((w) => {
      const cat = (w.category || '').toLowerCase();
      const asp = (w.aspect || '').toLowerCase();

      const matchCat = activeCategory === 'all' || cat === activeCategory;
      const matchAspect =
        activeAspect === 'all' ||
        asp === activeAspect ||
        (activeAspect === 'pfp' && (asp === 'square' || asp === 'portrait'));
      const matchSearch = !searchQuery || scoreWallpaper(w, searchQuery) > 0;

      return matchCat && matchAspect && matchSearch;
    });

    if (searchQuery) {
      filtered = filtered
        .map((w) => ({ w, s: scoreWallpaper(w, searchQuery) }))
        .sort((a, b) => b.s - a.s)
        .map((x) => x.w);
    }

    const toShow = filtered.slice(0, visibleLimit);
    masonryGrid.innerHTML = '';
    toShow.forEach((w) => {
      masonryGrid.appendChild(buildPinCard(w));
    });

    if (loadMoreWrap) {
      loadMoreWrap.classList.toggle('hidden', filtered.length <= visibleLimit);
    }
    if (emptyState) {
      emptyState.classList.toggle('hidden', filtered.length > 0);
    }
    if (galleryCountLabel) {
      galleryCountLabel.textContent = `${filtered.length} ${filtered.length === 1 ? 'background' : 'backgrounds'}`;
    }
    if (siteWallpapersCount) {
      siteWallpapersCount.textContent = allWallpapers.length.toLocaleString();
    }
  }

  async function recordAndShowViews() {
    try {
      const res = await fetch('/api/views', { method: 'POST' });
      if (!res.ok) return;
      const data = await res.json();
      if (siteViewsCount && typeof data.views === 'number') {
        siteViewsCount.textContent = data.views.toLocaleString();
      }
    } catch {
      // Ignore transient network errors
    }
  }

  function showGallerySkeletons() {
    if (!masonryGrid) return;
    const heights = ['aspect-video', 'aspect-[4/5]', 'aspect-[9/16]', 'aspect-square', 'aspect-[4/5]', 'aspect-video', 'aspect-square', 'aspect-[9/16]'];
    masonryGrid.innerHTML = heights
      .map(function (ratio) {
        return `<div class="break-inside-avoid mb-5 rounded-xl overflow-hidden bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 animate-pulse">
          <div class="w-full ${ratio} bg-light-surface-container-highest dark:bg-dark-surface-container-highest"></div>
          <div class="px-3.5 py-3 flex items-center justify-between gap-2">
            <div class="h-4 w-28 rounded bg-light-surface-container-highest dark:bg-dark-surface-container-highest"></div>
            <div class="w-8 h-8 rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest"></div>
          </div>
        </div>`;
      })
      .join('');
  }

  async function loadWallpapers() {
    showGallerySkeletons();
    try {
      const res = await fetch('/api/wallpapers');
      if (!res.ok) return;
      const data = await res.json();
      allWallpapers = Array.isArray(data.wallpapers) ? data.wallpapers : [];
      renderGallery();
      const pinMatch = window.location.pathname.match(/^\/pin\/([^/]+)/);
      if (pinMatch) {
        const targetPin = allWallpapers.find((w) => w.id === decodeURIComponent(pinMatch[1]));
        if (targetPin) openPinPage(targetPin, true);
      }
    } catch {
      if (galleryCountLabel) {
        galleryCountLabel.textContent = 'Could not load wallpapers';
      }
    }
  }

    if (loadMoreBtn) {
      loadMoreBtn.addEventListener('click', function () {
        visibleLimit += PAGE_SIZE;
        renderGallery();
      });
    }

  galleryTabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      activeCategory = tab.getAttribute('data-filter') || 'all';
      visibleLimit = PAGE_SIZE;
      galleryTabs.forEach(function (t) {
        t.setAttribute('aria-selected', 'false');
        t.classList.remove('bg-light-primary', 'dark:bg-dark-primary', 'text-light-on-primary', 'dark:text-dark-on-primary');
        t.classList.add('bg-light-surface-container-low', 'dark:bg-dark-surface-container-low', 'border', 'border-light-outline-variant', 'dark:border-dark-outline-variant', 'text-light-on-surface-variant', 'dark:text-dark-on-surface-variant');
      });
      tab.setAttribute('aria-selected', 'true');
      tab.classList.remove('bg-light-surface-container-low', 'dark:bg-dark-surface-container-low', 'border', 'border-light-outline-variant', 'dark:border-dark-outline-variant', 'text-light-on-surface-variant', 'dark:text-dark-on-surface-variant');
      tab.classList.add('bg-light-primary', 'dark:bg-dark-primary', 'text-light-on-primary', 'dark:text-dark-on-primary');
      renderGallery();
    });
  });

  aspectPills.forEach(function (pill) {
    pill.addEventListener('click', function () {
      activeAspect = pill.getAttribute('data-aspect') || 'all';
      visibleLimit = PAGE_SIZE;
      aspectPills.forEach(function (p) {
        p.classList.remove('bg-light-primary', 'dark:bg-dark-primary', 'text-light-on-primary', 'dark:text-dark-on-primary');
        p.classList.add('text-light-on-surface-variant', 'dark:text-dark-on-surface-variant');
      });
      pill.classList.remove('text-light-on-surface-variant', 'dark:text-dark-on-surface-variant');
      pill.classList.add('bg-light-primary', 'dark:bg-dark-primary', 'text-light-on-primary', 'dark:text-dark-on-primary');
      renderGallery();
    });
  });

  function buildSearchCard(w) {
    const card = document.createElement('article');
    card.className = 'rounded-xl overflow-hidden bg-[#14111B]/95 border border-white/10 hover:border-white/25 transition-all cursor-pointer group flex flex-col';
    const resText = w.width && w.height ? `${w.width} × ${w.height}` : 'Original';

    card.innerHTML = `
      <div class="relative h-36 w-full overflow-hidden bg-black/50">
        <img src="${escapeHtml(w.url)}" alt="${escapeHtml(w.title)}" loading="lazy" class="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]">
      </div>
      <div class="p-3.5 flex items-center justify-between gap-2">
        <div class="min-w-0">
          <h3 class="font-title text-[14px] font-medium text-white truncate">${escapeHtml(w.title)}</h3>
          <p class="font-body text-[12px] text-zinc-400 capitalize truncate">${escapeHtml(w.category || 'wallpaper')} · ${escapeHtml(resText)}</p>
        </div>
        <button type="button" aria-label="Download ${escapeHtml(w.title)}" class="pin-download-btn p-2 rounded-full bg-white/10 text-zinc-200 hover:bg-dark-primary hover:text-dark-on-primary transition-colors shrink-0">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 4v11m0 0l-4-4m4 4l4-4"></path>
            <path d="M4 17v1a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-1"></path>
          </svg>
        </button>
      </div>
    `;

    const dlBtn = card.querySelector('.pin-download-btn');
    if (dlBtn) {
      dlBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        triggerDownload(w, dlBtn);
      });
    }

    card.addEventListener('click', function () {
      openPinPage(w, false);
    });

    return card;
  }

  function updateSearchTabsUI() {
    if (!searchTabRelevant || !searchTabSimilar) return;
    if (searchTabMode === 'relevant') {
      searchTabRelevant.className = 'px-3 py-1 rounded-md bg-white/15 text-white font-label text-[12px] transition-colors';
      searchTabSimilar.className = 'px-3 py-1 rounded-md text-zinc-400 hover:text-white font-label text-[12px] transition-colors';
    } else {
      searchTabSimilar.className = 'px-3 py-1 rounded-md bg-white/15 text-white font-label text-[12px] transition-colors';
      searchTabRelevant.className = 'px-3 py-1 rounded-md text-zinc-400 hover:text-white font-label text-[12px] transition-colors';
    }
  }

  function renderHeroSearch() {
    const isSearching = searchQuery.length > 0;

    if (heroInner) {
      heroInner.classList.toggle('justify-center', !isSearching);
      heroInner.classList.toggle('justify-start', isSearching);
      heroInner.classList.toggle('pt-12', isSearching);
    }
    if (heroTitle) heroTitle.classList.toggle('hidden', isSearching);
    if (heroDefaultMeta) heroDefaultMeta.classList.toggle('hidden', isSearching);
    if (heroScrollBtn) heroScrollBtn.classList.toggle('hidden', isSearching);
    if (heroSearchKbd) heroSearchKbd.classList.toggle('hidden', isSearching);
    if (heroSearchClearInline) {
      heroSearchClearInline.classList.toggle('hidden', !isSearching);
      heroSearchClearInline.classList.toggle('inline-flex', isSearching);
    }
    if (heroSearchResults) {
      heroSearchResults.classList.toggle('hidden', !isSearching);
      heroSearchResults.classList.toggle('flex', isSearching);
    }

    if (!isSearching || !heroSearchGrid) return;

    const relevant = allWallpapers
      .map((w) => ({ w, s: scoreWallpaper(w, searchQuery) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .map((x) => x.w);

    const relevantIds = new Set(relevant.map((w) => w.id));
    const relevantCats = new Set(relevant.map((w) => (w.category || '').toLowerCase()));

    let similar = allWallpapers.filter(
      (w) => !relevantIds.has(w.id) && relevantCats.has((w.category || '').toLowerCase())
    );
    if (similar.length === 0) {
      similar = allWallpapers.filter((w) => !relevantIds.has(w.id));
    }

    if (searchRelevantCount) searchRelevantCount.textContent = String(relevant.length);
    if (searchSimilarCount) searchSimilarCount.textContent = String(similar.length);

    if (relevant.length === 0 && searchTabMode === 'relevant') {
      searchTabMode = 'similar';
    }
    updateSearchTabsUI();

    const listToShow = searchTabMode === 'relevant' ? relevant : similar;
    heroSearchGrid.innerHTML = '';
    listToShow.forEach((w) => {
      heroSearchGrid.appendChild(buildSearchCard(w));
    });
  }

  function clearSearch() {
    searchQuery = '';
    searchTabMode = 'relevant';
    if (gallerySearch) gallerySearch.value = '';
    renderHeroSearch();
    renderGallery();
  }

  const IGNORED_KEYS = new Set([
    'Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Tab', 'Escape', 'Enter',
    'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown',
  ]);

  if (gallerySearch) {
    gallerySearch.addEventListener('keydown', function (e) {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || IGNORED_KEYS.has(e.key)) return;
      if ((e.key === 'Backspace' || e.key === 'Delete') && gallerySearch.value.length === 0) return;
      playSound('keycap');
    });
    gallerySearch.addEventListener('input', function () {
      searchQuery = gallerySearch.value.trim().toLowerCase();
      searchTabMode = 'relevant';
      renderHeroSearch();
      renderGallery();
    });
  }

  // Wallpaper click sound (pebble) on cards & download buttons
  document.addEventListener('click', function (e) {
    if (e.target.closest('#masonry-grid article, #hero-search-grid article, .pin-download-btn, #preview-modal-download')) {
      playSound('pebble');
    } else if (e.target.closest('footer a')) {
      playSound('tink');
    }
  });

  if (heroSearchClearInline) heroSearchClearInline.addEventListener('click', clearSearch);
  if (heroSearchClearBtn) heroSearchClearBtn.addEventListener('click', clearSearch);

  if (searchTabRelevant) {
    searchTabRelevant.addEventListener('click', function () {
      searchTabMode = 'relevant';
      renderHeroSearch();
    });
  }
  if (searchTabSimilar) {
    searchTabSimilar.addEventListener('click', function () {
      searchTabMode = 'similar';
      renderHeroSearch();
    });
  }

  // Lightbox Modal
  const previewModal = document.getElementById('preview-modal');
  const previewModalTitle = document.getElementById('preview-modal-title');
  const previewModalMeta = document.getElementById('preview-modal-meta');
  const previewModalImg = document.getElementById('preview-modal-img');
  const previewModalDownload = document.getElementById('preview-modal-download');
  const closePreviewBtn = document.getElementById('close-preview-modal');

  function openPreviewModal(w) {
    if (!previewModal) return;
    currentPreviewItem = w;
    if (previewModalTitle) previewModalTitle.textContent = w.title || 'Wallpaper';
    if (previewModalMeta) {
      const resText = w.width && w.height ? `${w.width} × ${w.height}` : 'Original';
      const sizeText = formatBytes(w.sizeBytes);
      const descText = w.description ? ` · ${w.description}` : '';
      previewModalMeta.textContent = `${resText}${sizeText ? ` · ${sizeText}` : ''} · ${w.category}${descText}`;
    }
    if (previewModalImg) {
      previewModalImg.src = w.url;
      previewModalImg.alt = w.title || 'Wallpaper preview';
    }
    previewModal.classList.remove('hidden');
  }

  if (previewModalDownload) {
    previewModalDownload.addEventListener('click', function () {
      if (currentPreviewItem) {
        triggerDownload(currentPreviewItem, previewModalDownload);
      }
    });
  }

  function closePreviewModal() {
    if (!previewModal) return;
    previewModal.classList.add('hidden');
    if (previewModalImg) previewModalImg.src = '';
  }

  if (closePreviewBtn) closePreviewBtn.addEventListener('click', closePreviewModal);
  if (previewModal) {
    previewModal.addEventListener('click', function (e) {
      if (e.target === previewModal) closePreviewModal();
    });
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (previewModal && !previewModal.classList.contains('hidden')) {
        closePreviewModal();
      } else if (searchQuery) {
        clearSearch();
      }
    }
    if (e.key === '/' && gallerySearch && document.activeElement !== gallerySearch) {
      e.preventDefault();
      gallerySearch.focus();
    }
  });

  loadWallpapers();
  recordAndShowViews();
})();
