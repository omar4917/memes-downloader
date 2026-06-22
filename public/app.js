/* ═══════════════════════════════════════════════════════════════════════════
   MEME GRAB — Frontend Application Logic
   ═══════════════════════════════════════════════════════════════════════════ */

(function () {
  'use strict';

  // ── State ───────────────────────────────────────────────────────────────
  const state = {
    clips: [],
    selected: new Set(),
    mode: 'trending', // 'trending' | 'search'
    query: '',
    pos: 0,
    limit: 30,
    totalCount: 0,
    loading: false,
    config: { downloadFolder: '', idmPath: null, idmFound: false, useWatermark: false },
    existingDownloads: new Set(),
  };

  // ── DOM refs ────────────────────────────────────────────────────────────
  const $grid = document.getElementById('clips-grid');
  const $searchInput = document.getElementById('search-input');
  const $searchBtn = document.getElementById('search-btn');
  const $resultsCount = document.getElementById('results-count');
  const $selectAllBtn = document.getElementById('select-all-btn');
  const $loadMoreBtn = document.getElementById('load-more-btn');
  const $loadingSpinner = document.getElementById('loading-spinner');
  const $batchDrawer = document.getElementById('batch-drawer');
  const $batchCount = document.getElementById('batch-count');
  const $batchIdmBtn = document.getElementById('batch-idm-btn');
  const $batchDirectBtn = document.getElementById('batch-direct-btn');
  const $batchClearBtn = document.getElementById('batch-clear-btn');
  const $settingsOverlay = document.getElementById('settings-overlay');
  const $settingsBtn = document.getElementById('settings-btn');
  const $closeSettingsBtn = document.getElementById('close-settings-btn');
  const $idmPathInput = document.getElementById('idm-path-input');
  const $idmStatus = document.getElementById('idm-status');
  const $downloadFolderInput = document.getElementById('download-folder-input');
  const $browseFolderBtn = document.getElementById('browse-folder-btn');
  const $watermarkToggle = document.getElementById('watermark-toggle');
  const $saveSettingsBtn = document.getElementById('save-settings-btn');
  const $toastContainer = document.getElementById('toast-container');

  // ── Helpers ─────────────────────────────────────────────────────────────
  function sanitizeFilename(str) {
    return str
      .replace(/[<>:"/\\|?*]+/g, '')
      .replace(/\s+/g, '_')
      .replace(/_+/g, '_')
      .substring(0, 120);
  }

  function getClipFilename(clip) {
    return sanitizeFilename(`${clip.from || 'clip'}_${clip.title || clip.id}`) + '.mp4';
  }

  function formatDuration(sec) {
    const s = parseFloat(sec) || 0;
    if (s < 60) return `${Math.round(s)}s`;
    const m = Math.floor(s / 60);
    const rem = Math.round(s % 60);
    return `${m}m ${rem}s`;
  }

  function getVideoUrl(clip) {
    const mp4 = clip.media?.mp4;
    if (!mp4) return null;
    return state.config.useWatermark ? (mp4.watermark || mp4.url) : (mp4.url || mp4.watermark);
  }

  function getPreviewUrl(clip) {
    return clip.media?.preview?.webp
      || clip.media?.preview?.url
      || clip.media?.preview_small?.url
      || '';
  }

  // ── Toast ───────────────────────────────────────────────────────────────
  function showToast(msg, type = 'info') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    $toastContainer.appendChild(el);
    setTimeout(() => {
      el.classList.add('fade-out');
      setTimeout(() => el.remove(), 320);
    }, 3500);
  }

  // ── API calls ───────────────────────────────────────────────────────────
  async function fetchConfig() {
    try {
      const res = await fetch('/api/config');
      state.config = await res.json();
    } catch (e) {
      console.error('Config fetch error', e);
    }
  }

  async function fetchExistingDownloads() {
    try {
      const res = await fetch('/api/downloads/existing');
      const data = await res.json();
      state.existingDownloads = new Set(data.files || []);
    } catch (e) {
      console.error('Existing downloads fetch error', e);
    }
  }

  async function fetchClips(append = false) {
    if (state.loading) return;
    state.loading = true;

    if (!append) {
      state.pos = 0;
      state.clips = [];
      state.selected.clear();
      updateBatchDrawer();
      showSkeletons();
    }

    $loadMoreBtn.style.display = 'none';
    $loadingSpinner.style.display = 'flex';

    try {
      await fetchExistingDownloads();

      const endpoint = state.mode === 'trending' ? '/api/trending' : '/api/search';
      const params = new URLSearchParams({ limit: state.limit, pos: state.pos });
      if (state.mode === 'search') params.set('q', state.query);

      const res = await fetch(`${endpoint}?${params}`);
      const json = await res.json();

      const newClips = json.data || [];
      state.totalCount = json.pagination?.total_count || newClips.length;

      if (append) {
        state.clips.push(...newClips);
      } else {
        state.clips = newClips;
      }

      state.pos += newClips.length;

      renderClips(append);
      updateResultsCount();

      if (state.pos < state.totalCount && newClips.length > 0) {
        $loadMoreBtn.style.display = 'inline-flex';
      }
    } catch (err) {
      console.error('Fetch error', err);
      showToast('Failed to load clips. Try again.', 'error');
      if (!append) $grid.innerHTML = '';
    } finally {
      state.loading = false;
      $loadingSpinner.style.display = 'none';
    }
  }

  // ── Render ──────────────────────────────────────────────────────────────
  function showSkeletons() {
    let html = '';
    for (let i = 0; i < 12; i++) {
      html += `
        <div class="skeleton-card">
          <div class="skeleton-thumb"></div>
          <div class="skeleton-info">
            <div class="skeleton-line"></div>
            <div class="skeleton-line"></div>
          </div>
        </div>`;
    }
    $grid.innerHTML = html;
  }

  function renderClips(append) {
    const start = append ? state.clips.length - (state.pos - (state.pos - state.limit)) : 0;
    const clipsToRender = append ? state.clips.slice(state.clips.length - (state.pos - (state.pos - state.limit))) : state.clips;

    if (!append) $grid.innerHTML = '';

    clipsToRender.forEach((clip, idx) => {
      const globalIdx = append ? (state.clips.length - clipsToRender.length + idx) : idx;
      const card = createCard(clip, globalIdx);
      $grid.appendChild(card);
    });
  }

  function createCard(clip, index) {
    const card = document.createElement('div');
    card.className = 'clip-card';
    if (state.selected.has(clip.id)) card.classList.add('selected');
    card.dataset.id = clip.id;
    card.style.animationDelay = `${(index % 30) * 0.04}s`;

    const preview = getPreviewUrl(clip);
    const videoUrl = getVideoUrl(clip);
    const dur = formatDuration(clip.duration);
    const source = clip.from || '';
    const tags = (clip.tags || []).slice(0, 3);
    const filename = getClipFilename(clip);
    const isDownloaded = state.existingDownloads.has(filename);

    card.innerHTML = `
      <div class="card-thumbnail">
        <img src="${preview}" alt="${clip.title || 'Meme clip'}" loading="lazy" />
        ${videoUrl ? `<video src="${videoUrl}" muted loop playsinline preload="none"></video>` : ''}
        <span class="duration-badge">${dur}</span>
        ${isDownloaded ? `<div class="in-folder-badge">✓ Saved</div>` : ''}
        <div class="select-check">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="20 6 9 17 4 12"/>
          </svg>
        </div>
      </div>
      <div class="card-info">
        <div class="card-title">${escHtml(clip.title || 'Untitled')}</div>
        ${source ? `<div class="card-source">${escHtml(source)}</div>` : ''}
        ${tags.length ? `<div class="card-tags">${tags.map(t => `<span class="card-tag">#${escHtml(t)}</span>`).join('')}</div>` : ''}
      </div>
    `;

    // Hover video play
    const video = card.querySelector('video');
    if (video) {
      card.addEventListener('mouseenter', () => {
        video.currentTime = 0;
        video.play().catch(() => {});
      });
      card.addEventListener('mouseleave', () => {
        video.pause();
      });
    }

    // Selection toggle on click
    card.addEventListener('click', (e) => {
      toggleSelection(clip.id, card);
    });

    return card;
  }

  function escHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  // ── Selection ───────────────────────────────────────────────────────────
  function toggleSelection(id, cardEl) {
    if (state.selected.has(id)) {
      state.selected.delete(id);
      cardEl.classList.remove('selected');
    } else {
      state.selected.add(id);
      cardEl.classList.add('selected');
    }
    updateBatchDrawer();
  }

  function selectAll() {
    const allSelected = state.clips.length > 0 && state.selected.size === state.clips.length;
    if (allSelected) {
      state.selected.clear();
      document.querySelectorAll('.clip-card').forEach(c => c.classList.remove('selected'));
      $selectAllBtn.textContent = 'Select All';
    } else {
      state.clips.forEach(c => state.selected.add(c.id));
      document.querySelectorAll('.clip-card').forEach(c => c.classList.add('selected'));
      $selectAllBtn.textContent = 'Deselect All';
    }
    updateBatchDrawer();
  }

  function updateBatchDrawer() {
    const count = state.selected.size;
    $batchCount.textContent = count;
    if (count > 0) {
      $batchDrawer.classList.remove('hidden');
    } else {
      $batchDrawer.classList.add('hidden');
    }
  }

  function updateResultsCount() {
    const mode = state.mode === 'trending' ? '🔥 Trending' : `"${state.query}"`;
    $resultsCount.textContent = `${mode} — ${state.totalCount.toLocaleString()} clips found, showing ${state.clips.length}`;
  }

  // ── Download actions ────────────────────────────────────────────────────
  function getSelectedClipPayloads() {
    return state.clips
      .filter(c => state.selected.has(c.id))
      .map(c => ({
        url: getVideoUrl(c),
        filename: getClipFilename(c),
      }))
      .filter(c => c.url);
  }

  async function sendToIdm() {
    const clips = getSelectedClipPayloads();
    if (!clips.length) return showToast('No clips selected.', 'error');

    showToast(`Queueing ${clips.length} clips in IDM...`, 'info');

    try {
      const res = await fetch('/api/download/idm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clips }),
      });
      const json = await res.json();

      if (json.error) {
        showToast(json.error, 'error');
        return;
      }

      const queued = json.results.filter(r => r.status === 'queued').length;
      const failed = json.results.filter(r => r.status === 'error').length;
      const skipped = json.results.filter(r => r.status === 'already_exists').length;

      if (queued) showToast(`✅ ${queued} clips queued in IDM! Folder: ${json.downloadFolder}`, 'success');
      if (skipped) showToast(`ℹ️ ${skipped} duplicates skipped (already in folder).`, 'info');
      if (failed) showToast(`⚠️ ${failed} clips failed to queue.`, 'error');

      await fetchExistingDownloads();
      renderClips();
    } catch (err) {
      showToast('Failed to communicate with IDM.', 'error');
    }
  }

  async function directDownload() {
    const clips = getSelectedClipPayloads();
    if (!clips.length) return showToast('No clips selected.', 'error');

    showToast(`Downloading ${clips.length} clips directly...`, 'info');

    try {
      const res = await fetch('/api/download/direct', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clips }),
      });
      const json = await res.json();

      const downloaded = json.results.filter(r => r.status === 'downloaded').length;
      const failed = json.results.filter(r => r.status === 'error').length;
      const skipped = json.results.filter(r => r.status === 'already_exists').length;

      if (downloaded) showToast(`✅ ${downloaded} clips saved to ${json.downloadFolder}`, 'success');
      if (skipped) showToast(`ℹ️ ${skipped} duplicates skipped (already in folder).`, 'info');
      if (failed) showToast(`⚠️ ${failed} clips failed to download.`, 'error');

      await fetchExistingDownloads();
      renderClips();
    } catch (err) {
      showToast('Download failed.', 'error');
    }
  }

  // ── Settings ────────────────────────────────────────────────────────────
  function openSettings() {
    $idmPathInput.value = state.config.idmPath || '';
    $downloadFolderInput.value = state.config.downloadFolder || '';
    $watermarkToggle.checked = state.config.useWatermark || false;

    if (state.config.idmFound) {
      $idmStatus.textContent = '✓ Found';
      $idmStatus.className = 'status-badge found';
    } else {
      $idmStatus.textContent = '✗ Not Found';
      $idmStatus.className = 'status-badge not-found';
    }

    $settingsOverlay.classList.remove('hidden');
  }

  function closeSettings() {
    $settingsOverlay.classList.add('hidden');
  }

  async function selectFolder() {
    try {
      const res = await fetch('/api/select-folder');
      const data = await res.json();
      if (data.folder) {
        $downloadFolderInput.value = data.folder;
        showToast('Selected folder: ' + data.folder, 'success');
      }
    } catch (e) {
      console.error('Select folder error', e);
      showToast('Failed to select folder.', 'error');
    }
  }

  async function saveSettings() {
    const body = {};
    if ($idmPathInput.value.trim()) body.idmPath = $idmPathInput.value.trim();
    if ($downloadFolderInput.value.trim()) body.downloadFolder = $downloadFolderInput.value.trim();
    body.useWatermark = $watermarkToggle.checked;

    try {
      await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      await fetchConfig();
      await fetchExistingDownloads();
      renderClips();
      showToast('Settings saved!', 'success');
      closeSettings();
    } catch (e) {
      showToast('Failed to save settings.', 'error');
    }
  }

  // ── Category tabs ───────────────────────────────────────────────────────
  function handleCategoryClick(e) {
    const tab = e.target.closest('.cat-tab');
    if (!tab) return;

    document.querySelectorAll('.cat-tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');

    state.mode = tab.dataset.mode;
    state.query = tab.dataset.query || '';
    $searchInput.value = state.query;
    fetchClips();
  }

  // ── Search ──────────────────────────────────────────────────────────────
  function handleSearch() {
    const q = $searchInput.value.trim();
    if (!q) {
      state.mode = 'trending';
      state.query = '';
      // activate trending tab
      document.querySelectorAll('.cat-tab').forEach(t => t.classList.remove('active'));
      document.querySelector('.cat-tab[data-mode="trending"]').classList.add('active');
    } else {
      state.mode = 'search';
      state.query = q;
      // deactivate all tabs, see if any matches
      document.querySelectorAll('.cat-tab').forEach(t => {
        t.classList.remove('active');
        if (t.dataset.mode === 'search' && t.dataset.query.toLowerCase() === q.toLowerCase()) {
          t.classList.add('active');
        }
      });
    }
    fetchClips();
  }

  // ── Event bindings ──────────────────────────────────────────────────────
  $searchBtn.addEventListener('click', handleSearch);
  $searchInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') handleSearch(); });
  $selectAllBtn.addEventListener('click', selectAll);
  $loadMoreBtn.addEventListener('click', () => fetchClips(true));

  document.getElementById('category-bar').addEventListener('click', handleCategoryClick);

  $batchIdmBtn.addEventListener('click', sendToIdm);
  $batchDirectBtn.addEventListener('click', directDownload);
  $batchClearBtn.addEventListener('click', () => {
    state.selected.clear();
    document.querySelectorAll('.clip-card').forEach(c => c.classList.remove('selected'));
    $selectAllBtn.textContent = 'Select All';
    updateBatchDrawer();
  });

  $settingsBtn.addEventListener('click', openSettings);
  $closeSettingsBtn.addEventListener('click', closeSettings);
  $settingsOverlay.addEventListener('click', (e) => { if (e.target === $settingsOverlay) closeSettings(); });
  $saveSettingsBtn.addEventListener('click', saveSettings);
  $browseFolderBtn.addEventListener('click', selectFolder);

  // ── Init ────────────────────────────────────────────────────────────────
  async function init() {
    await fetchConfig();
    fetchClips();
  }

  init();

})();
