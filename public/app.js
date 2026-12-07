// Browser JS — Freebise Pinterest-Style Wallpaper & Background Gallery
(function () {
  // Sync theme with user device preference automatically
  const colorSchemeQuery = window.matchMedia('(prefers-color-scheme: dark)');
  function syncDeviceTheme(e) {
    document.documentElement.classList.toggle('dark', e.matches);
  }
  syncDeviceTheme(colorSchemeQuery);
  colorSchemeQuery.addEventListener('change', syncDeviceTheme);

  const masonryGrid = document.getElementById('masonry-grid');
  const emptyState = document.getElementById('empty-state');
  const galleryCountLabel = document.getElementById('gallery-count-label');
  const siteViewsCount = document.getElementById('site-views-count');
  const siteWallpapersCount = document.getElementById('site-wallpapers-count');
  const gallerySearch = document.getElementById('gallery-search');
  const galleryTabs = document.querySelectorAll('.gallery-tab');
  const aspectPills = document.querySelectorAll('.aspect-pill');

  let allWallpapers = [];
  let activeCategory = 'all';
  let activeAspect = 'all';
  let searchQuery = '';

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

  function buildPinCard(w) {
    const card = document.createElement('article');
    card.className = 'break-inside-avoid mb-5 rounded-xl overflow-hidden bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant group cursor-pointer transition-transform duration-150 hover:-translate-y-0.5';

    const resText = w.width && w.height ? `${w.width} × ${w.height}` : 'Original';

    card.innerHTML = `
      <div class="relative overflow-hidden bg-dark-surface-container-lowest">
        <img src="${escapeHtml(w.url)}" alt="${escapeHtml(w.title)}" loading="lazy" class="w-full h-auto block object-cover transition-transform duration-300 group-hover:scale-[1.03]">
        <div class="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/30 opacity-0 group-hover:opacity-100 transition-opacity duration-150 flex items-start justify-between p-3">
          <span class="px-2.5 py-0.5 rounded-full bg-black/60 backdrop-blur-sm font-code text-code-md text-white">${escapeHtml(resText)}</span>
          <span class="px-2.5 py-0.5 rounded-full bg-black/60 backdrop-blur-sm font-label text-label-sm text-white capitalize">${escapeHtml(w.category || 'wallpaper')}</span>
        </div>
      </div>
      <div class="px-3.5 py-3 flex items-center justify-between gap-2">
        <h3 class="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">${escapeHtml(w.title)}</h3>
        <a href="/api/wallpapers/${encodeURIComponent(w.id)}/download" aria-label="Download ${escapeHtml(w.title)}" class="pin-download-btn p-2 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface hover:bg-light-primary hover:text-light-on-primary dark:hover:bg-dark-primary dark:hover:text-dark-on-primary transition-colors shrink-0">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 4v11m0 0l-4-4m4 4l4-4"></path>
            <path d="M4 17v1a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-1"></path>
          </svg>
        </a>
      </div>
    `;

    card.addEventListener('click', function (e) {
      if (e.target.closest('.pin-download-btn')) {
        return;
      }
      openPreviewModal(w);
    });

    return card;
  }

  function renderGallery() {
    if (!masonryGrid) return;

    const filtered = allWallpapers.filter((w) => {
      const cat = (w.category || '').toLowerCase();
      const asp = (w.aspect || '').toLowerCase();
      const title = (w.title || '').toLowerCase();

      const matchCat = activeCategory === 'all' || cat === activeCategory;
      const matchAspect =
        activeAspect === 'all' ||
        asp === activeAspect ||
        (activeAspect === 'pfp' && (asp === 'square' || asp === 'portrait'));
      const matchSearch =
        !searchQuery ||
        title.includes(searchQuery) ||
        cat.includes(searchQuery) ||
        asp.includes(searchQuery);

      return matchCat && matchAspect && matchSearch;
    });

    masonryGrid.innerHTML = '';
    filtered.forEach((w) => {
      masonryGrid.appendChild(buildPinCard(w));
    });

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

  async function loadWallpapers() {
    try {
      const res = await fetch('/api/wallpapers');
      if (!res.ok) return;
      const data = await res.json();
      allWallpapers = Array.isArray(data.wallpapers) ? data.wallpapers : [];
      renderGallery();
    } catch {
      if (galleryCountLabel) {
        galleryCountLabel.textContent = 'Could not load wallpapers';
      }
    }
  }

  galleryTabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      activeCategory = tab.getAttribute('data-filter') || 'all';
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
      aspectPills.forEach(function (p) {
        p.classList.remove('bg-light-primary', 'dark:bg-dark-primary', 'text-light-on-primary', 'dark:text-dark-on-primary');
        p.classList.add('text-light-on-surface-variant', 'dark:text-dark-on-surface-variant');
      });
      pill.classList.remove('text-light-on-surface-variant', 'dark:text-dark-on-surface-variant');
      pill.classList.add('bg-light-primary', 'dark:bg-dark-primary', 'text-light-on-primary', 'dark:text-dark-on-primary');
      renderGallery();
    });
  });

  if (gallerySearch) {
    gallerySearch.addEventListener('input', function () {
      searchQuery = gallerySearch.value.trim().toLowerCase();
      renderGallery();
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
    if (previewModalTitle) previewModalTitle.textContent = w.title || 'Wallpaper';
    if (previewModalMeta) {
      const resText = w.width && w.height ? `${w.width} × ${w.height}` : 'Original';
      const sizeText = formatBytes(w.sizeBytes);
      previewModalMeta.textContent = `${resText}${sizeText ? ` · ${sizeText}` : ''} · ${w.category}`;
    }
    if (previewModalImg) {
      previewModalImg.src = w.url;
      previewModalImg.alt = w.title || 'Wallpaper preview';
    }
    if (previewModalDownload) {
      previewModalDownload.href = `/api/wallpapers/${encodeURIComponent(w.id)}/download`;
    }
    previewModal.classList.remove('hidden');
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
    if (e.key === 'Escape') closePreviewModal();
    if (e.key === '/' && gallerySearch && document.activeElement !== gallerySearch) {
      e.preventDefault();
      gallerySearch.focus();
    }
  });

  loadWallpapers();
  recordAndShowViews();
})();
