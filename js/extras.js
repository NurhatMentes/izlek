// İzleme Takip — Sonra izle kuyruğu, sayılar, kaydırdıkça yükleme, notlar, detayda gezinme, sezon taraması, yıllık özet görseli.
// Dosyalar index.html içindeki sırayla, aynı global kapsamda yüklenir.

// =====================================================================
// Öneriden listeye ekleme (öneriler, temalar, sonra izle kuyruğu, Ne izlesem?)
// =====================================================================
function addRecToList(rec, tags = []) {
    if (rec.kind === 'series') addSeries(rec.title); else addMovie(rec.title);
    if (tags.length) {
        const prefix = rec.kind === 'series' ? 'series' : 'movie';
        setTagsInContainer(prefix + 'TagsContainer', prefix + 'TagsInput', tags);
    }
    // Ekleme penceresini TMDB bilgileriyle otomatik doldur
    applyAutoFillResult(rec.kind, { source: 'tmdb', id: rec.id, title: rec.title });
}

// =====================================================================
// Sonra izle kuyruğu
// =====================================================================
const QUEUE_KEY = 'watchQueue';
const QUEUE_AT_KEY = 'watchQueueAt'; // son değişiklik zamanı (senkronda hangisi yeni, ona bakılır)
const QUEUE_MAX = 200;

function getQueue() {
    const list = safeParse(QUEUE_KEY, []);
    return Array.isArray(list) ? list.filter(r => r && r.id && (r.kind === 'series' || r.kind === 'movie') && r.title) : [];
}

function getQueueState() {
    return { items: getQueue(), at: Number(localStorage.getItem(QUEUE_AT_KEY)) || 0 };
}

// Uzaktaki kuyruk daha yeniyse onu al; alındıysa true
function applyRemoteQueue(remote) {
    if (!remote || !Array.isArray(remote.items)) return false;
    const local = getQueueState();
    const remoteAt = Number(remote.at) || 0;
    if (remoteAt <= local.at) return false;
    const same = JSON.stringify(local.items.map(r => r.kind + ':' + r.id)) === JSON.stringify(remote.items.map(r => r && r.kind + ':' + r.id));
    // Senkrondan gelen yazım tekrar gönderimi tetiklemesin
    saveQueue(remote.items, { at: remoteAt, silent: true });
    return !same;
}

function saveQueue(list, options = {}) {
    const clean = (Array.isArray(list) ? list : [])
        .filter(r => r && r.id && (r.kind === 'series' || r.kind === 'movie') && r.title)
        .slice(0, QUEUE_MAX)
        .map(r => ({
            kind: r.kind, id: r.id, title: String(r.title), originalTitle: r.originalTitle || '', year: r.year || '',
            poster: r.poster || '', overview: String(r.overview || '').slice(0, 600), vote: r.vote || null,
            addedAt: r.addedAt || new Date().toISOString()
        }));
    const at = options.at || Date.now();
    try {
        if (options.silent) {
            __origSetItem(QUEUE_AT_KEY, String(at));
            __origSetItem(QUEUE_KEY, JSON.stringify(clean));
        } else {
            __origSetItem(QUEUE_AT_KEY, String(at));
            localStorage.setItem(QUEUE_KEY, JSON.stringify(clean));
        }
    } catch (_) {}
}

function isQueued(rec) {
    return getQueue().some(r => r.kind === rec.kind && Number(r.id) === Number(rec.id));
}

// true: eklendi, false: çıkarıldı
function toggleQueue(rec) {
    const list = getQueue();
    const index = list.findIndex(r => r.kind === rec.kind && Number(r.id) === Number(rec.id));
    if (index >= 0) list.splice(index, 1);
    else list.push({ ...rec, addedAt: new Date().toISOString() });
    saveQueue(list);
    renderQueue();
    return index < 0;
}

function moveQueueItem(key, dir) {
    const list = getQueue();
    const index = list.findIndex(r => recKey(r.kind, r.id) === key);
    const target = index + dir;
    if (index < 0 || target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    saveQueue(list);
    renderQueue();
}

function renderQueue() {
    const el = document.getElementById('queueList');
    const countEl = document.getElementById('queueCount');
    if (!el) return;
    let list = getQueue();
    // Listene eklediğin yapım kuyruktan kendiliğinden düşer
    const remaining = list.filter(r => !isInMyList(r.kind, r));
    if (remaining.length !== list.length) {
        saveQueue(remaining);
        list = remaining;
    }
    if (countEl) countEl.textContent = list.length ? String(list.length) : '';
    if (!list.length) {
        el.innerHTML = '<p class="queue-empty"><i class="fas fa-bookmark mr-1"></i>Kuyruk boş. Önerilerdeki <i class="fas fa-bookmark"></i> ile beğendiklerini buraya at; listene eklediğinde kuyruktan kendiliğinden düşer.</p>';
        return;
    }
    el.innerHTML = list.map((rec, i) => {
        const key = recKey(rec.kind, rec.id);
        recsIndex.set(key, rec);
        const poster = safeUrl(rec.poster);
        return `
            <div class="queue-item" data-queue-key="${esc(key)}">
                <span class="queue-rank">${i + 1}</span>
                <div class="queue-poster">${poster ? `<img src="${esc(poster)}" alt="" loading="lazy" onerror="handleImageError(this)">` : '<i class="fas fa-image"></i>'}</div>
                <div class="queue-body">
                    <div class="queue-title">${esc(rec.title)}${rec.year ? ` <span class="rec-year">(${esc(rec.year)})</span>` : ''}</div>
                    <div class="queue-meta">${rec.kind === 'series' ? 'Dizi' : 'Film'}${rec.vote ? ` · <i class="fas fa-star text-yellow-500"></i> ${esc(rec.vote)}` : ''}</div>
                </div>
                <div class="queue-actions">
                    <button type="button" class="queue-btn" data-queue-move="-1" title="Yukarı taşı" aria-label="Yukarı taşı"${i === 0 ? ' disabled' : ''}><i class="fas fa-arrow-up"></i></button>
                    <button type="button" class="queue-btn" data-queue-move="1" title="Aşağı taşı" aria-label="Aşağı taşı"${i === list.length - 1 ? ' disabled' : ''}><i class="fas fa-arrow-down"></i></button>
                    <button type="button" class="queue-btn" data-rec-trailer="${esc(key)}" title="Fragmanı izle" aria-label="Fragmanı izle"><i class="fab fa-youtube"></i></button>
                    <button type="button" class="btn btn-primary btn-sm" data-rec-add="${esc(key)}"><i class="fas fa-plus mr-1"></i>Listeme ekle</button>
                    <button type="button" class="queue-btn" data-queue-remove title="Kuyruktan çıkar" aria-label="Kuyruktan çıkar"><i class="fas fa-xmark"></i></button>
                </div>
            </div>`;
    }).join('');
}

function setupQueue() {
    const el = document.getElementById('queueList');
    if (!el) return;
    el.addEventListener('click', e => {
        const target = e.target;
        if (!(target instanceof Element)) return;
        const row = target.closest('[data-queue-key]');
        if (!row) return;
        const key = row.getAttribute('data-queue-key');
        const moveBtn = target.closest('[data-queue-move]');
        if (moveBtn) { moveQueueItem(key, Number(moveBtn.getAttribute('data-queue-move'))); return; }
        if (target.closest('[data-queue-remove]')) {
            const rec = recsIndex.get(key);
            if (rec) toggleQueue(rec);
        }
    });
    renderQueue();
}

// =====================================================================
// Durum düğmelerinde sayılar, "bitmeye en yakın" sıralaması
// =====================================================================
function nearEndComparator(a, b) {
    const rank = s => {
        const t = getSeriesTotals(s);
        if (t.status === 'completed') return [3, 0];
        if (t.status === 'dropped') return [4, 0];
        const left = Math.max(0, t.total - t.watched);
        return [t.watched > 0 ? 0 : (t.status === 'planning' ? 2 : 1), left];
    };
    const ra = rank(a), rb = rank(b);
    return (ra[0] - rb[0]) || (ra[1] - rb[1]) || (a.name || '').localeCompare(b.name || '', 'tr');
}

function updateFilterCounts() {
    const set = (selector, counts) => {
        document.querySelectorAll(selector).forEach(btn => {
            const key = btn.getAttribute('data-filter');
            if (!(key in counts)) return;
            let badge = btn.querySelector('.filter-count');
            if (!badge) {
                badge = document.createElement('span');
                badge.className = 'filter-count';
                btn.appendChild(badge);
            }
            badge.textContent = String(counts[key]);
        });
    };
    const series = { all: seriesData.length, completed: 0, watching: 0, planning: 0, paused: 0, dropped: 0 };
    seriesData.forEach(s => {
        const st = getSeriesStatus(s);
        if (st in series) series[st]++;
    });
    const watchedMovies = moviesData.filter(m => m.watched).length;
    set('#seriesContent .filter-button', series);
    set('#moviesContent .filter-button', { all: moviesData.length, watched: watchedMovies, 'not-watched': moviesData.length - watchedMovies });
}

// =====================================================================
// Büyük listeler: kartlar kaydırdıkça parça parça çizilir
// =====================================================================
const LIST_CHUNK = 36;
const listShown = { series: 0, movies: 0 };
const listObservers = {};

function clearListSentinel(kind) {
    if (listObservers[kind]) {
        listObservers[kind].disconnect();
        listObservers[kind] = null;
    }
    const old = document.querySelector(`.list-sentinel[data-list="${kind}"]`);
    if (old) old.remove();
}

// Masonry düzeninde sütun sayısı (CSS kırılımlarıyla aynı)
function masonryColumnCount(kind, container) {
    if (layoutMode !== 'masonry') return 1;
    const view = kind === 'series' ? seriesView : moviesView;
    const width = window.innerWidth || 1280;
    if (view === '4') {
        const inner = container.clientWidth || width;
        // Küçük kartlarda en fazla 5 sütun
        return Math.min(5, Math.max(2, Math.floor((inner + 16) / (215 + 16))));
    }
    let n = Number(view) || 3;
    if (width <= 640) n = 1;
    else if (width <= 1024) n = Math.min(n, 2);
    return n;
}

// Kartları sütunlara soldan sağa sırayla dağıtır: sıralama satır satır okunur
// (CSS sütunları önce ilk sütunu yukarıdan aşağı doldurur, sıra alt alta görünür)
function appendCards(container, cards) {
    const cols = Array.from(container.children).filter(el => el.classList.contains('masonry-col'));
    if (!cols.length) {
        container.insertAdjacentHTML('beforeend', cards.join(''));
        return;
    }
    let index = Number(container.getAttribute('data-placed')) || 0;
    const buckets = cols.map(() => []);
    cards.forEach(html => { buckets[index % cols.length].push(html); index++; });
    buckets.forEach((list, i) => { if (list.length) cols[i].insertAdjacentHTML('beforeend', list.join('')); });
    container.setAttribute('data-placed', String(index));
}

function renderCardList(kind, container, items, renderFn) {
    clearListSentinel(kind);
    const canObserve = typeof window.IntersectionObserver === 'function';
    // Yeniden çizimde (bölüm işaretleme gibi) o ana kadar açılan kartlar korunur
    let shown = canObserve ? Math.min(items.length, Math.max(LIST_CHUNK, listShown[kind] || 0)) : items.length;
    const columns = masonryColumnCount(kind, container);
    container.classList.toggle('masonry-flow', columns > 1);
    container.setAttribute('data-columns', String(columns));
    container.setAttribute('data-placed', '0');
    container.innerHTML = columns > 1 ? '<div class="masonry-col"></div>'.repeat(columns) : '';
    appendCards(container, items.slice(0, shown).map(renderFn));
    listShown[kind] = shown;
    if (shown >= items.length) return;

    const sentinel = document.createElement('div');
    sentinel.className = 'list-sentinel';
    sentinel.setAttribute('data-list', kind);
    sentinel.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';
    container.insertAdjacentElement('afterend', sentinel);
    const observer = new IntersectionObserver(entries => {
        if (!entries.some(e => e.isIntersecting)) return;
        const next = items.slice(shown, shown + LIST_CHUNK);
        appendCards(container, next.map(renderFn));
        shown += next.length;
        listShown[kind] = shown;
        if (shown >= items.length) clearListSentinel(kind);
    }, { rootMargin: '900px 0px' });
    observer.observe(sentinel);
    listObservers[kind] = observer;
}

// =====================================================================
// Nerede kaldım notu (dizi detayında)
// =====================================================================
function renderWhereNote(series) {
    return `
        <label class="where-note">
            <span class="where-note-label"><i class="fas fa-location-dot"></i> Nerede kaldım?</span>
            <textarea class="where-note-input form-control" rows="2" maxlength="300" data-series-id="${esc(series.id)}"
                placeholder="Örn. 4. bölümde, kilisedeki sahnede kaldım">${esc(series.progressNote || '')}</textarea>
        </label>`;
}

function saveWhereNote(input) {
    const series = findSeries(input.getAttribute('data-series-id'));
    if (!series) return;
    const value = input.value.trim().slice(0, 300);
    if (value === (series.progressNote || '')) return;
    series.progressNote = value;
    series.updatedAt = new Date().toISOString();
    localStorage.setItem('seriesData', JSON.stringify(seriesData));
    // Detayı yeniden çizmeden (yazarken odak kaybolmasın) yalnızca liste güncellenir
    renderSeriesList();
    showToast(value ? 'Not kaydedildi.' : 'Not silindi.');
}

// =====================================================================
// Detay penceresinde önceki / sonraki
// =====================================================================
function cardDetailOrder() {
    if (!cardDetail) return [];
    const filtered = cardDetail.kind === 'series' ? filteredSeriesData : filteredMoviesData;
    const all = cardDetail.kind === 'series' ? seriesData : moviesData;
    const inFiltered = filtered.some(x => String(x.id) === String(cardDetail.id));
    return inFiltered ? filtered : all;
}

function updateCardDetailNav() {
    const prev = document.getElementById('cardDetailPrev');
    const next = document.getElementById('cardDetailNext');
    const pos = document.getElementById('cardDetailPos');
    if (!prev || !next || !pos || !cardDetail) return;
    const order = cardDetailOrder();
    const index = order.findIndex(x => String(x.id) === String(cardDetail.id));
    pos.textContent = index >= 0 ? `${index + 1} / ${order.length}` : '';
    prev.disabled = index <= 0;
    next.disabled = index < 0 || index >= order.length - 1;
}

function stepCardDetail(dir) {
    if (!cardDetail) return;
    const order = cardDetailOrder();
    const index = order.findIndex(x => String(x.id) === String(cardDetail.id));
    const target = order[index + dir];
    if (index < 0 || !target) return;
    cardDetail = { kind: cardDetail.kind, id: target.id };
    renderCardDetail();
    const body = document.querySelector('#cardDetailModal .modal-content');
    if (body) body.scrollTop = 0;
}

function setupCardDetailNav() {
    const prev = document.getElementById('cardDetailPrev');
    const next = document.getElementById('cardDetailNext');
    if (prev) prev.addEventListener('click', () => stepCardDetail(-1));
    if (next) next.addEventListener('click', () => stepCardDetail(1));
    document.addEventListener('keydown', e => {
        if (!cardDetail || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
        const modal = document.getElementById('cardDetailModal');
        if (!modal || !modal.classList.contains('active')) return;
        if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
        e.preventDefault();
        stepCardDetail(e.key === 'ArrowLeft' ? -1 : 1);
    });
}

// =====================================================================
// Tüm dizilerde yeni sezon kontrolü (elle ve haftada bir kendiliğinden)
// =====================================================================
const SEASON_SCAN_KEY = 'seasonScan';
const SEASON_AUTO_KEY = 'seasonAutoScan';
const SEASON_SCAN_INTERVAL = 7 * 24 * 60 * 60 * 1000;
let seasonScanRunning = false;

function getSeasonScan() {
    const data = safeParse(SEASON_SCAN_KEY, null);
    return data && typeof data === 'object' ? data : null;
}

function isSeasonAutoScanOn() {
    return localStorage.getItem(SEASON_AUTO_KEY) !== 'off';
}

function seasonScanCandidates() {
    return seriesData.filter(s => getSeriesStatus(s) !== 'dropped');
}

async function scanAllSeasons({ auto = false, onProgress } = {}) {
    if (seasonScanRunning) return null;
    seasonScanRunning = true;
    const list = seasonScanCandidates();
    const results = [];
    let done = 0;
    let failed = 0;
    try {
        // Kaynağı yormamak için aynı anda üç dizi
        const queue = list.slice();
        const worker = async () => {
            while (queue.length) {
                const series = queue.shift();
                try {
                    const result = await runSeasonCheck(series);
                    if (result.notFound) failed++;
                    else if (result.available.length || result.upcoming || result.grown) {
                        results.push({ id: series.id, name: series.name, parts: seasonCheckSummary(result) });
                    }
                } catch (_) {
                    failed++;
                }
                done++;
                if (onProgress) onProgress(done, list.length);
            }
        };
        await Promise.all([worker(), worker(), worker()]);
        localStorage.setItem('seriesData', JSON.stringify(seriesData));
        const scan = { at: new Date().toISOString(), auto, checked: list.length, failed, results };
        try { localStorage.setItem(SEASON_SCAN_KEY, JSON.stringify(scan)); } catch (_) {}
        refreshAll();
        return scan;
    } finally {
        seasonScanRunning = false;
    }
}

function renderSeasonScanResults() {
    const body = document.getElementById('seasonScanResults');
    if (!body) return;
    const scan = getSeasonScan();
    if (!scan) {
        body.innerHTML = '<p class="text-sm opacity-70">Henüz tarama yapılmadı.</p>';
        return;
    }
    const rows = (scan.results || []).map(r => {
        const series = findSeries(r.id);
        if (!series) return '';
        const { available, upcoming } = getSeasonCheckState(series);
        const poster = safeUrl(series.imageUrl);
        return `
            <div class="scan-row">
                <div class="scan-poster">${poster ? `<img src="${esc(poster)}" alt="" loading="lazy" onerror="handleImageError(this)">` : '<i class="fas fa-tv"></i>'}</div>
                <div class="scan-body">
                    <button type="button" class="scan-name" data-scan-open="${esc(series.id)}">${esc(series.name)}</button>
                    <div class="scan-text">${esc(r.parts.join(' · '))}</div>
                    ${upcoming ? `<div class="scan-when"><i class="fas fa-hourglass-half"></i> Sezon ${esc(upcoming.season)}: ${esc(formatDate(upcoming.releaseDate))}</div>` : ''}
                </div>
                ${available.length
                    ? `<button type="button" class="btn btn-primary btn-sm add-found-seasons" data-series-id="${esc(series.id)}"><i class="fas fa-plus mr-1"></i>Ekle</button>`
                    : (r.parts.some(p => p.includes('çıkmış')) ? '<span class="scan-added"><i class="fas fa-check"></i> Eklendi</span>' : '')}
            </div>`;
    }).join('');
    const when = new Date(scan.at).toLocaleString('tr-TR', { day: '2-digit', month: 'long', hour: '2-digit', minute: '2-digit' });
    body.innerHTML = `
        <p class="scan-meta">${esc(when)} · ${esc(scan.checked)} dizi tarandı${scan.auto ? ' (haftalık otomatik)' : ''}${scan.failed ? ` · ${esc(scan.failed)} dizi kaynakta bulunamadı` : ''}</p>
        ${rows || '<p class="text-sm opacity-70"><i class="fas fa-circle-check mr-1 text-emerald-500"></i>Hiçbir dizide yeni sezon ya da açıklanmış tarih yok.</p>'}`;
}

function openSeasonScanModal() {
    const modal = document.getElementById('seasonScanModal');
    if (!modal) return;
    renderSeasonScanResults();
    updateSeasonAutoUi();
    openModal(modal);
}

async function startSeasonScan() {
    const btn = document.getElementById('seasonScanStart');
    const progress = document.getElementById('seasonScanProgress');
    if (!hasTmdbKey() && !seriesData.some(s => s.tvmazeId)) {
        showToast('Yeni sezon kontrolü için Ayarlar\'dan TMDB anahtarı ekle.');
        return;
    }
    if (btn) btn.disabled = true;
    const setProgress = (done, total) => {
        if (!progress) return;
        progress.classList.remove('hidden');
        progress.innerHTML = `<div class="scan-progress-text">${done}/${total} dizi kontrol edildi</div>
            <div class="progress-bar"><div class="progress-fill progress-fill-themed" style="width:${total ? Math.round(done / total * 100) : 0}%"></div></div>`;
    };
    setProgress(0, seasonScanCandidates().length);
    try {
        const scan = await scanAllSeasons({ onProgress: setProgress });
        if (scan) renderSeasonScanResults();
    } finally {
        if (btn) btn.disabled = false;
        if (progress) progress.classList.add('hidden');
    }
}

function updateSeasonAutoUi() {
    const box = document.getElementById('seasonAutoScan');
    if (box) box.checked = isSeasonAutoScanOn();
}

// Haftada bir, uygulama açıldıktan kısa süre sonra arka planda çalışır
function scheduleAutoSeasonScan() {
    if (!isSeasonAutoScanOn() || !hasTmdbKey() || !seasonScanCandidates().length) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const last = getSeasonScan();
    if (last && Date.now() - new Date(last.at).getTime() < SEASON_SCAN_INTERVAL) return;
    setTimeout(async () => {
        if (!isSeasonAutoScanOn() || seasonScanRunning) return;
        try {
            const scan = await scanAllSeasons({ auto: true });
            const found = scan ? scan.results.filter(r => r.parts.some(p => p.includes('çıkmış') || p.includes('geliyor'))) : [];
            if (found.length) {
                showToast(`Haftalık kontrol: ${found.length} dizide yeni sezon haberi var.`, { actionLabel: 'Göster', onAction: openSeasonScanModal, duration: 12000 });
            }
        } catch (_) {}
    }, 8000);
}

function setupSeasonScan() {
    const openBtn = document.getElementById('openSeasonScan');
    const modal = document.getElementById('seasonScanModal');
    if (openBtn) openBtn.addEventListener('click', openSeasonScanModal);
    const closeBtn = document.getElementById('closeSeasonScanModal');
    if (closeBtn) closeBtn.addEventListener('click', () => closeModal(modal));
    const startBtn = document.getElementById('seasonScanStart');
    if (startBtn) startBtn.addEventListener('click', startSeasonScan);
    const auto = document.getElementById('seasonAutoScan');
    if (auto) auto.addEventListener('change', () => {
        localStorage.setItem(SEASON_AUTO_KEY, auto.checked ? 'on' : 'off');
        showToast(auto.checked ? 'Yeni sezonlar haftada bir kendiliğinden kontrol edilecek.' : 'Haftalık otomatik kontrol kapatıldı.');
    });
    if (modal) modal.addEventListener('click', e => {
        const target = e.target;
        if (!(target instanceof Element)) return;
        const openCard = target.closest('[data-scan-open]');
        if (openCard) {
            closeModal(modal);
            openCardDetail('series', openCard.getAttribute('data-scan-open'));
        }
    });
    scheduleAutoSeasonScan();
}

// =====================================================================
// Yıllık özeti görsel olarak indir
// =====================================================================
function drawYearSummaryCard(summary) {
    const W = 1080, H = 1350;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext && canvas.getContext('2d');
    if (!ctx) return null;
    const css = getComputedStyle(document.body);
    const primary = css.getPropertyValue('--primary').trim() || '#6366f1';
    const secondary = css.getPropertyValue('--secondary').trim() || '#a855f7';
    const font = (weight, size) => `${weight} ${size}px Inter, "Segoe UI", system-ui, sans-serif`;

    // Arka plan: koyu zemin, tema renklerinde iki ışık
    ctx.fillStyle = '#0b1020';
    ctx.fillRect(0, 0, W, H);
    const glow = (x, y, r, color) => {
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, color);
        g.addColorStop(1, 'rgba(11,16,32,0)');
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
        ctx.globalAlpha = 1;
    };
    glow(180, 160, 620, primary);
    glow(940, 1200, 700, secondary);

    // Film şeridi delikleri: sol ve sağ kenar
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    for (let y = 40; y < H; y += 64) {
        ctx.fillRect(24, y, 26, 34);
        ctx.fillRect(W - 50, y, 26, 34);
    }

    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = font(600, 34);
    ctx.fillText('İZLEME TAKİP · YILLIK ÖZET', 96, 140);
    ctx.fillStyle = '#ffffff';
    ctx.font = font(800, 220);
    ctx.fillText(String(summary.year), 88, 360);

    const hours = Math.round(summary.minutes / 60);
    ctx.font = font(800, 104);
    ctx.fillText(`${hours} saat`, 96, 520);
    ctx.font = font(500, 38);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillText('ekran başında geçti', 100, 575);

    const stats = [
        [summary.episodes, 'bölüm'],
        [summary.movies, 'film'],
        [summary.titles, 'farklı yapım']
    ];
    stats.forEach(([value, label], i) => {
        const x = 96 + i * 300;
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        roundRect(ctx, x, 640, 270, 170, 28);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = font(800, 72);
        ctx.fillText(String(value), x + 32, 730);
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.font = font(500, 32);
        ctx.fillText(label, x + 34, 780);
    });

    // Aylara göre izlenen bölüm/film: her zaman dolu bir grafik
    const months = yearMonthCounts(summary.year);
    const peak = Math.max(1, ...months);
    const chartX = 96, chartY = 880, chartW = W - 192, chartH = 150;
    const barW = chartW / 12;
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = font(700, 30);
    ctx.fillText('AYLARA GÖRE', chartX, chartY - 24);
    const bars = ctx.createLinearGradient(0, chartY, 0, chartY + chartH);
    bars.addColorStop(0, secondary);
    bars.addColorStop(1, primary);
    months.forEach((value, i) => {
        const h = value ? Math.max(8, (value / peak) * chartH) : 4;
        ctx.fillStyle = value ? bars : 'rgba(255,255,255,0.12)';
        roundRect(ctx, chartX + i * barW + 8, chartY + chartH - h, barW - 16, h, 8);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.font = font(600, 22);
        const label = ['O', 'Ş', 'M', 'N', 'M', 'H', 'T', 'A', 'E', 'E', 'K', 'A'][i];
        ctx.fillText(label, chartX + i * barW + barW / 2 - ctx.measureText(label).width / 2, chartY + chartH + 34);
    });

    const favorites = summary.topRated.map(({ item }) => `${item.name}  ♥ ${item.myRating}`);
    const most = yearTopTitles(summary.year).map(r => `${r.name} · ${r.count}`);
    const left = favorites.length ? ['Yılın favorileri', favorites] : ['En çok izlediklerin', most];
    const right = favorites.length ? ['En çok izlediklerin', most] : ['Türler', summary.categories.map(c => c.name)];
    const listColumn = ([title, rows], x) => {
        if (!rows.length) return;
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.font = font(700, 28);
        ctx.fillText(title.toLocaleUpperCase('tr-TR'), x, 1110);
        rows.slice(0, 3).forEach((row, i) => {
            ctx.fillStyle = '#ffffff';
            ctx.font = font(600, 34);
            ctx.fillText(fitText(ctx, row, 410), x, 1158 + i * 44);
        });
    };
    listColumn(left, 96);
    listColumn(right, 580);

    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = font(500, 26);
    ctx.fillText('nurhatmentes.github.io/Series-Film-Checklist', 96, H - 34);
    return canvas;
}

// Yılın aylarına göre izleme adedi (günlükten)
function yearMonthCounts(year) {
    const months = new Array(12).fill(0);
    getWatchLog().forEach(e => {
        const d = new Date(e.t);
        if (d.getFullYear() === year && e.n > 0) months[d.getMonth()] += e.n;
    });
    return months;
}

function yearTopTitles(year) {
    const counts = new Map();
    getWatchLog().forEach(e => {
        if (new Date(e.t).getFullYear() !== year || !(e.n > 0)) return;
        const item = e.k === 'series' ? findSeries(e.id) : moviesData.find(m => String(m.id) === String(e.id));
        if (!item) return;
        counts.set(item.name, (counts.get(item.name) || 0) + e.n);
    });
    return Array.from(counts.entries()).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 3);
}

function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

function fitText(ctx, text, maxWidth) {
    let t = String(text);
    if (ctx.measureText(t).width <= maxWidth) return t;
    while (t.length > 1 && ctx.measureText(t + '…').width > maxWidth) t = t.slice(0, -1);
    return t + '…';
}

function downloadYearSummaryImage() {
    const select = document.getElementById('yearSummarySelect');
    const year = Number(select && select.value) || new Date().getFullYear();
    const summary = buildYearSummary(year);
    if (!summary.titles && !summary.episodes && !summary.movies) {
        showToast(`${year} yılında işaretlenmiş izleme yok.`);
        return;
    }
    const canvas = drawYearSummaryCard(summary);
    if (!canvas) {
        showToast('Bu tarayıcı görsel oluşturmayı desteklemiyor.');
        return;
    }
    canvas.toBlob(blob => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `izleme-ozeti-${year}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
}

// =====================================================================
// Pencere genişliği sütun sayısını değiştirirse listeler yeniden dağıtılır
function setupMasonryResize() {
    let timer = null;
    window.addEventListener('resize', () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
            const check = (kind, el, render) => {
                if (el && Number(el.getAttribute('data-columns') || 1) !== masonryColumnCount(kind, el)) render();
            };
            check('series', seriesList, renderSeriesList);
            check('movies', moviesList, renderMoviesList);
        }, 150);
    });
}

function setupExtras() {
    setupMasonryResize();
    setupCardDetailNav();
    setupQueue();
    setupSeasonScan();
    const shareBtn = document.getElementById('yearSummaryShare');
    if (shareBtn) shareBtn.addEventListener('click', downloadYearSummaryImage);
    document.addEventListener('change', e => {
        if (e.target instanceof Element && e.target.classList.contains('where-note-input')) saveWhereNote(e.target);
    });
    updateFilterCounts();
}
