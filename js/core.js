// İzlek — Ortak yardımcılar, veri modeli, görünüm, pencereler ve kayıt işlemleri.
// Dosyalar index.html içindeki sırayla, aynı global kapsamda yüklenir.

// --- P2P Sync State ---
let pushDebounceTimer = null;
let peerPushDebounceTimer = null;
let connectTimeoutTimer = null;
// --- Genel yardımcılar ---
const DATA_KEYS = ['seriesData', 'moviesData', 'categoriesData', 'tagsData', 'deletedItems', 'watchQueue', 'watchJournal', 'discoverSets'];
const DEFAULT_CATEGORIES = [
    { id: 1, name: 'Aksiyon', color: '#ef4444' },
    { id: 2, name: 'Komedi', color: '#f59e0b' },
    { id: 3, name: 'Dram', color: '#10b981' },
    { id: 4, name: 'Bilim Kurgu', color: '#6366f1' },
    { id: 5, name: 'Fantastik', color: '#8b5cf6' }
];

function safeParse(key, fallback) {
    try {
        const raw = localStorage.getItem(key);
        if (!raw) return fallback;
        const value = JSON.parse(raw);
        return value == null ? fallback : value;
    } catch (_) {
        return fallback;
    }
}

// HTML içine yazılan kullanıcı verisini kaçışla (XSS önlemi)
function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

function safeUrl(url) {
    const trimmed = String(url || '').trim();
    return /^https?:\/\//i.test(trimmed) ? trimmed : '';
}

function safeColor(color) {
    return /^#[0-9a-f]{3,8}$/i.test(color || '') ? color : '#6366f1';
}

// Türkçe harflere duyarlı küçük harfe çevirme (İ/I sorunu)
function trLower(value) {
    return String(value || '').toLocaleLowerCase('tr');
}

// Cihazlar arası çakışmayan sayısal ID üretimi
let lastGeneratedId = 0;
function newId() {
    const candidate = Date.now() * 1000 + Math.floor(Math.random() * 1000);
    lastGeneratedId = Math.max(candidate, lastGeneratedId + 1);
    return lastGeneratedId;
}

function getTimestamp(value) {
    if (!value) return 0;
    const timestamp = new Date(value).getTime();
    return Number.isFinite(timestamp) ? timestamp : 0;
}

function toInt(value, fallback = 0) {
    const n = parseInt(value, 10);
    return Number.isFinite(n) ? n : fallback;
}

function parseRatingInput(inputId) {
    const raw = document.getElementById(inputId).value;
    if (raw === '') return null;
    const value = parseFloat(raw);
    return Number.isFinite(value) ? Math.min(10, Math.max(0, value)) : null;
}

function isEmptyValue(value) {
    return value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);
}

function normalizeIdList(list) {
    if (!Array.isArray(list)) return [];
    return Array.from(new Set(list.map(v => Number(v)).filter(Number.isFinite)));
}

function normalizeTagList(list) {
    if (!Array.isArray(list)) return [];
    return Array.from(new Set(list.filter(t => typeof t === 'string').map(t => t.trim()).filter(Boolean)));
}

function normalizeSeason(season) {
    const totalEpisodes = Math.max(0, toInt(season.totalEpisodes));
    const watchedEpisodes = Math.min(Math.max(0, toInt(season.watchedEpisodes)), totalEpisodes || Infinity);
    return {
        id: season.id != null ? season.id : newId(),
        season: Math.max(0, toInt(season.season)),
        totalEpisodes,
        watchedEpisodes,
        releaseDate: season.releaseDate || null,
        updatedAt: season.updatedAt || null,
        lastWatchedAt: watchedEpisodes > 0 ? (season.lastWatchedAt || null) : null
    };
}

function normalizeCount(value) {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? Math.min(Math.round(n), 999) : 0;
}

// { flatrate: [ad], rent: [ad], buy: [ad] } — her biri en çok 8 ad
const PROVIDER_KINDS = ['flatrate', 'rent', 'buy'];
function normalizeProviders(value) {
    if (!value || typeof value !== 'object') return null;
    const result = {};
    PROVIDER_KINDS.forEach(kind => {
        const list = Array.isArray(value[kind])
            ? Array.from(new Set(value[kind].map(x => String(x || '').trim()).filter(Boolean))).slice(0, 8)
            : [];
        if (list.length) result[kind] = list;
    });
    return Object.keys(result).length ? result : null;
}

function hasProviders(item) {
    return !!(item && item.providers && PROVIDER_KINDS.some(k => (item.providers[k] || []).length));
}

// Süre dakika cinsinden; saçma değerler (0, negatif, 12 saatten uzun) yok sayılır
function normalizeRuntime(value) {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 && n <= 720 ? Math.round(n) : null;
}

// Bir sonraki yayın: { season, episode, name, date }
function normalizeNextEpisode(value) {
    if (!value || !value.date || !(Number(value.season) > 0) || !(Number(value.episode) > 0)) return null;
    return { season: Number(value.season), episode: Number(value.episode), name: String(value.name || ''), date: String(value.date).slice(0, 10) };
}

function normalizeSeriesItem(item) {
    const seasons = (Array.isArray(item.seasons) ? item.seasons : [])
        .filter(s => s && typeof s === 'object')
        .map(normalizeSeason)
        .sort((a, b) => a.season - b.season);
    const lastWatched = seasons.reduce((max, s) => Math.max(max, getTimestamp(s.lastWatchedAt)), 0);
    return {
        ...item,
        id: item.id != null ? item.id : newId(),
        name: String(item.name || '').trim(),
        platform: item.platform || 'Diğer',
        categories: normalizeIdList(item.categories),
        tags: normalizeTagList(item.tags),
        trailerUrl: item.trailerUrl || '',
        imdbRating: item.imdbRating != null && item.imdbRating !== '' ? Number(item.imdbRating) : null,
        myRating: item.myRating != null && item.myRating !== '' ? Number(item.myRating) : null,
        notes: item.notes || '',
        userStatus: item.userStatus === 'paused' || item.userStatus === 'dropped' ? item.userStatus : null,
        description: item.description || '',
        imageUrl: item.imageUrl || '',
        releaseDate: item.releaseDate || null,
        runtime: normalizeRuntime(item.runtime),
        rewatchCount: normalizeCount(item.rewatchCount),
        pinned: !!item.pinned,
        progressNote: String(item.progressNote || '').slice(0, 300),
        nextEpisode: normalizeNextEpisode(item.nextEpisode),
        newSeasons: [...new Set((Array.isArray(item.newSeasons) ? item.newSeasons : []).map(Number).filter(n => Number.isInteger(n) && n > 0))],
        providers: normalizeProviders(item.providers),
        providersAt: item.providersAt || null,
        createdAt: item.createdAt || item.updatedAt || null,
        updatedAt: item.updatedAt || item.createdAt || null,
        lastWatchedAt: lastWatched > 0 ? new Date(lastWatched).toISOString() : null,
        seasons
    };
}

// Eski format: her sezon ayrı bir kayıt (aynı isimle). Bunları tek diziye birleştir.
function mergeLegacySeriesRows(name, rows) {
    const byNewest = [...rows].sort((a, b) => getTimestamp(b.updatedAt) - getTimestamp(a.updatedAt));
    const pick = field => {
        const row = byNewest.find(r => !isEmptyValue(r[field]));
        return row ? row[field] : undefined;
    };
    const created = rows.map(r => getTimestamp(r.createdAt)).filter(Boolean);
    const updated = rows.map(r => getTimestamp(r.updatedAt)).filter(Boolean);
    return normalizeSeriesItem({
        id: rows[0].id,
        name,
        platform: pick('platform'),
        categories: pick('categories'),
        tags: pick('tags'),
        trailerUrl: pick('trailerUrl'),
        imdbRating: pick('imdbRating'),
        description: pick('description'),
        imageUrl: pick('imageUrl'),
        releaseDate: pick('releaseDate'),
        createdAt: created.length ? new Date(Math.min(...created)).toISOString() : (updated.length ? new Date(Math.min(...updated)).toISOString() : null),
        updatedAt: updated.length ? new Date(Math.max(...updated)).toISOString() : null,
        seasons: rows.map(r => ({
            id: r.id,
            season: r.season,
            totalEpisodes: r.totalEpisodes,
            watchedEpisodes: r.watchedEpisodes,
            releaseDate: r.releaseDate || null,
            updatedAt: r.updatedAt || null,
            lastWatchedAt: r.lastWatchedAt || null
        }))
    });
}

function hasLegacySeries(list) {
    return Array.isArray(list) && list.some(item => item && !Array.isArray(item.seasons));
}

function normalizeSeriesList(list) {
    if (!Array.isArray(list)) return [];
    const result = [];
    const legacyGroups = new Map();
    list.forEach(item => {
        if (!item || typeof item !== 'object') return;
        if (Array.isArray(item.seasons)) {
            result.push(normalizeSeriesItem(item));
            return;
        }
        const key = String(item.name || '').trim();
        if (!legacyGroups.has(key)) {
            legacyGroups.set(key, []);
            result.push({ __legacyKey: key });
        }
        legacyGroups.get(key).push(item);
    });
    return result.map(entry => entry.__legacyKey !== undefined
        ? mergeLegacySeriesRows(entry.__legacyKey, legacyGroups.get(entry.__legacyKey))
        : entry);
}

function normalizeMovie(movie) {
    return {
        ...movie,
        id: movie.id != null ? movie.id : newId(),
        name: String(movie.name || '').trim(),
        watched: !!movie.watched,
        platform: movie.platform || 'Diğer',
        categories: normalizeIdList(movie.categories),
        tags: normalizeTagList(movie.tags),
        trailerUrl: movie.trailerUrl || '',
        imdbRating: movie.imdbRating != null && movie.imdbRating !== '' ? Number(movie.imdbRating) : null,
        myRating: movie.myRating != null && movie.myRating !== '' ? Number(movie.myRating) : null,
        notes: movie.notes || '',
        description: movie.description || '',
        imageUrl: movie.imageUrl || '',
        releaseDate: movie.releaseDate || null,
        runtime: normalizeRuntime(movie.runtime),
        rewatchCount: normalizeCount(movie.rewatchCount),
        pinned: !!movie.pinned,
        providers: normalizeProviders(movie.providers),
        providersAt: movie.providersAt || null,
        createdAt: movie.createdAt || movie.updatedAt || null,
        updatedAt: movie.updatedAt || movie.createdAt || null,
        lastWatchedAt: movie.watched ? (movie.lastWatchedAt || null) : null
    };
}

function normalizeMoviesList(list) {
    return Array.isArray(list) ? list.filter(m => m && typeof m === 'object').map(normalizeMovie) : [];
}

function normalizeCategoriesList(list) {
    if (!Array.isArray(list)) return null;
    return list
        .filter(c => c && typeof c === 'object' && c.id != null && String(c.name || '').trim())
        .map(c => ({ ...c, id: Number(c.id), name: String(c.name).trim(), color: safeColor(c.color) }));
}

function normalizeTagsData(list) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    return list
        .filter(t => t && typeof t === 'object' && typeof t.name === 'string' && t.name.trim())
        .map(t => ({ ...t, id: t.id != null ? Number(t.id) : newId(), name: t.name.trim() }))
        .filter(t => {
            if (seen.has(t.name)) return false;
            seen.add(t.name);
            return true;
        });
}

function normalizeDeleted(value) {
    const base = { series: {}, movies: {}, categories: {}, tags: {}, journal: {}, sets: {} };
    if (!value || typeof value !== 'object') return base;
    Object.keys(base).forEach(k => {
        if (value[k] && typeof value[k] === 'object') base[k] = { ...value[k] };
    });
    return base;
}

// Data storage
const rawSeriesData = safeParse('seriesData', []);
if (hasLegacySeries(rawSeriesData) && !localStorage.getItem('seriesData_v1_backup')) {
    // Geçişten önce eski veriyi bir kez yedekle
    try { localStorage.setItem('seriesData_v1_backup', JSON.stringify(rawSeriesData)); } catch (_) {}
}
let seriesData = normalizeSeriesList(rawSeriesData);
let moviesData = normalizeMoviesList(safeParse('moviesData', []));
let categoriesData = normalizeCategoriesList(safeParse('categoriesData', null)) || DEFAULT_CATEGORIES.map(c => ({ ...c }));
let tagsData = normalizeTagsData(safeParse('tagsData', []));
let deletedItems = normalizeDeleted(safeParse('deletedItems', null));
try {
    localStorage.setItem('seriesData', JSON.stringify(seriesData));
    localStorage.setItem('moviesData', JSON.stringify(moviesData));
} catch (_) {}

function markDeleted(kind, id) {
    if (!deletedItems[kind]) deletedItems[kind] = {};
    deletedItems[kind][String(id)] = Date.now();
    localStorage.setItem('deletedItems', JSON.stringify(deletedItems));
}

let filteredSeriesData = [...seriesData];
let filteredMoviesData = [...moviesData];
let currentSeriesFilter = 'all';
let currentMoviesFilter = 'all';
let currentSeriesCategory = null;
let currentMoviesCategory = null;
let currentTrailersFilter = 'all';
let currentTrailersSort = 'alphabetical';
let trailersSearchQuery = '';
let seriesView = ['1', '2', '3', '4'].includes(localStorage.getItem('seriesView')) ? localStorage.getItem('seriesView') : '3';
// Görsel oranı: Tailwind aspect-ratio class
let posterAspect = localStorage.getItem('posterAspect') || 'original';
// Eski sürümde oran ayarı hiç uygulanmıyordu; kullanıcının alıştığı görünümü korumak için bir kez "Orijinal"e çek
if (!localStorage.getItem('posterAspectFixed')) {
    posterAspect = 'original';
    try {
        localStorage.setItem('posterAspect', posterAspect);
        localStorage.setItem('posterAspectFixed', '1');
    } catch (_) {}
}
// Kart yerleşimi modu: 'grid' veya 'masonry'
let layoutMode = localStorage.getItem('layoutMode') || 'masonry';
let trailerPlayer = null;
let trailerStartTimeout = null;
let trailerHasStarted = false;
let trailersPreviewPlayer = null;
let trailersPreviewVideoId = null;
let trailersPreviewStartTimer = null;
let selectedBulkKeys = new Set();
let bulkAddCategoryIds = new Set();
let bulkRemoveCategoryIds = new Set();
let bulkAddTagNames = new Set();
let bulkRemoveTagNames = new Set();

// --- Sync helpers (P2P) ---

function getAllDataPayload() {
    return {
        series: seriesData,
        movies: moviesData,
        categories: categoriesData,
        tags: tagsData,
        deleted: deletedItems,
        queue: getQueueState(),
        ...getPersonalState(),
        dataVersion: 2,
        updatedAt: Date.now(),
        origin: window.location.origin
    };
}

function getLastWatchedTimestamp(item) {
    return getTimestamp(item && item.lastWatchedAt);
}

function getSeriesLastWatchedTimestamp(series) {
    if (!series) return 0;
    const seasons = Array.isArray(series.seasons) ? series.seasons : [];
    return seasons.reduce((latest, season) => Math.max(latest, getLastWatchedTimestamp(season)), getLastWatchedTimestamp(series));
}

function findSeries(id) {
    return seriesData.find(item => String(item.id) === String(id));
}

function refreshSeriesLastWatched(series) {
    const latest = series.seasons.reduce((max, s) => Math.max(max, getLastWatchedTimestamp(s)), 0);
    series.lastWatchedAt = latest > 0 ? new Date(latest).toISOString() : null;
}

function updateSeriesWatchProgress(seriesId, seasonId, delta) {
    const series = findSeries(seriesId);
    if (!series) return false;
    const season = series.seasons.find(s => String(s.id) === String(seasonId));
    if (!season) return false;

    const now = new Date().toISOString();
    if (delta > 0) {
        if (season.watchedEpisodes >= season.totalEpisodes) return false;
        season.watchedEpisodes += 1;
        season.lastWatchedAt = now;
    } else if (delta < 0) {
        if (season.watchedEpisodes <= 0) return false;
        season.watchedEpisodes -= 1;
        if (season.watchedEpisodes === 0) season.lastWatchedAt = null;
    } else {
        return false;
    }
    season.updatedAt = now;
    series.updatedAt = now;
    refreshSeriesLastWatched(series);
    localStorage.setItem('seriesData', JSON.stringify(seriesData));
    logWatch({ k: 'series', id: series.id, s: season.id, n: delta, m: delta * episodeMinutes(series) });
    return true;
}

function handleSharedStorageUpdate(key, nextValue) {
    if (key === 'seriesData') {
        seriesData = normalizeSeriesList(nextValue);
    } else if (key === 'moviesData') {
        moviesData = normalizeMoviesList(nextValue);
    } else if (key === 'categoriesData') {
        categoriesData = normalizeCategoriesList(nextValue) || categoriesData;
    } else if (key === 'tagsData') {
        tagsData = normalizeTagsData(nextValue);
    } else if (key === 'deletedItems') {
        deletedItems = normalizeDeleted(nextValue);
    }
    // watchQueue: kuyruk doğrudan depodan okunur, yeniden çizim yeter
    refreshAll();
}

function schedulePeerPush() {
    if (!rtcChannel || rtcChannel.readyState !== 'open') return;
    clearTimeout(peerPushDebounceTimer);
    peerPushDebounceTimer = setTimeout(async () => {
        try {
            if (await sendSyncPayload(rtcChannel)) {
                updatePairingStatus('Bağlı - veriler gönderildi (' + new Date().toLocaleTimeString('tr-TR') + ')', 'success');
            }
        } catch (err) {
            updatePairingStatus('Veri gönderilemedi: ' + err.message, 'error');
        }
    }, 600);
}

// İki listeyi ID bazında birleştir: daha yeni updatedAt kazanır, silinenler (tombstone) elenir
function mergeById(localList, remoteList, localDeleted, remoteDeleted, normalize) {
    const map = new Map();
    const put = item => {
        if (!item || item.id == null) return;
        const key = String(item.id);
        const existing = map.get(key);
        // normalize verilmişse iki sürüm alan alan birleşir, yoksa yeni olan bütünüyle kazanır
        if (existing && normalize) {
            map.set(key, normalize(mergeRecords(existing, item)));
            return;
        }
        if (!existing || getTimestamp(item.updatedAt) > getTimestamp(existing.updatedAt)) {
            map.set(key, item);
        }
    };
    (localList || []).forEach(put);
    (remoteList || []).forEach(put);

    const deleted = { ...(localDeleted || {}) };
    Object.entries(remoteDeleted || {}).forEach(([key, ts]) => {
        if (!deleted[key] || ts > deleted[key]) deleted[key] = ts;
    });

    const items = Array.from(map.values()).filter(item => {
        const ts = deleted[String(item.id)];
        return !ts || getTimestamp(item.updatedAt) > ts;
    });
    return { items, deleted };
}

// Diğer cihazdan (P2P) gelen veriyi birleştir
function applyRemoteData(data) {
    receivePeerPayload(data);
}

// =====================================================================
// İnternetten gelen bilgilerin önbelleği (silinse de yeniden getirilebilir)
// =====================================================================
const API_CACHE_PATTERN = /^(recsCache|recsDeep|themeCache|themeTitles2?|episodes|extras|collection|person|explore|differences):|^(tasteFacts|keywordIds)$/;

function readApiCache(key) {
    const value = safeParse(key, null);
    return value && value.at && value.data !== undefined ? value : null;
}

// Aynı türden en çok max kayıt tutulur; taşınca en eskiler gider
function writeApiCache(key, data, prefix, max) {
    try {
        const keys = Object.keys(localStorage).filter(k => k.startsWith(prefix) && k !== key);
        if (keys.length >= max) {
            keys.map(k => ({ k, at: (readApiCache(k) || {}).at || 0 })).sort((a, b) => a.at - b.at)
                .slice(0, keys.length - max + 1).forEach(({ k }) => localStorage.removeItem(k));
        }
        __origSetItem(key, JSON.stringify({ at: Date.now(), data }));
    } catch (_) { /* yer yoksa önbelleğe alınmaz */ }
}

function purgeApiCaches() {
    const keys = Object.keys(localStorage).filter(k => API_CACHE_PATTERN.test(k));
    keys.forEach(k => localStorage.removeItem(k));
    return keys.length;
}

// Her kayıttan sonra senkronu tetikle. Yama prototipe yapılır: Firefox, "localStorage.setItem = ..."
// atamasını bir kayıt sayar ve yok sayar (o yazımın bıraktığı "setItem" kaydı da temizlenir).
const __nativeSetItem = Storage.prototype.setItem;
const __origSetItem = __nativeSetItem.bind(localStorage);
localStorage.removeItem('setItem');
Storage.prototype.setItem = function(key, value) {
    if (this !== localStorage) {
        __nativeSetItem.call(this, key, value);
        return;
    }
    // Dizi ve filmlerde hangi alanın ne zaman değiştiği işaretlenir (cihazlar arası birleştirme için)
    if (key === 'seriesData') {
        stampChanges(seriesData, normalizeSeriesList(safeParse(key, [])));
        value = JSON.stringify(seriesData);
    } else if (key === 'moviesData') {
        stampChanges(moviesData, normalizeMoviesList(safeParse(key, [])));
        value = JSON.stringify(moviesData);
    }
    try {
        try {
            __origSetItem(key, value);
        } catch (quotaError) {
            // Yer kalmadıysa önce önbellek feda edilir, kullanıcının verisi değil
            if (!purgeApiCaches()) throw quotaError;
            __origSetItem(key, value);
        }
    } catch (err) {
        alert('Veriler kaydedilemedi (tarayıcı depolama alanı dolu olabilir): ' + err.message);
        return;
    }
    if (DATA_KEYS.includes(key)) {
        schedulePeerPush();
        if (typeof scheduleCloudSync === 'function') scheduleCloudSync();
    }
};

window.addEventListener('storage', function(event) {
    if (!event.key || !DATA_KEYS.includes(event.key)) {
        return;
    }

    try {
        const parsedValue = event.newValue ? JSON.parse(event.newValue) : null;
        handleSharedStorageUpdate(event.key, parsedValue);
    } catch (_) {}
});
let moviesView = ['1', '2', '3', '4'].includes(localStorage.getItem('moviesView')) ? localStorage.getItem('moviesView') : '3';

// Image loading error handling
function handleImageError(img) {
    if (!img || img.hasAttribute('data-image-failed')) {
        return;
    }

    // YouTube thumbnail fallback strategy (hqdefault -> mqdefault)
    if (img.src && img.src.includes('i.ytimg.com/vi/')) {
        if (!img.hasAttribute('data-fallback-tried') && img.src.includes('hqdefault.jpg')) {
            img.setAttribute('data-fallback-tried', 'true');
            img.src = img.src.replace('hqdefault.jpg', 'mqdefault.jpg');
            return;
        }
    }

    if (img.src && img.src.indexOf('http://') === 0 && !img.hasAttribute('data-https-tried')) {
        img.setAttribute('data-https-tried', 'true');
        img.src = 'https://' + img.src.substring('http://'.length);
        return;
    }

    img.setAttribute('data-image-failed', 'true');
    // Formdaki önizleme yerinde kalır: bağlantı değişince yeniden denenir
    if (img.classList.contains('image-preview')) {
        markPreviewBroken(img, true);
        return;
    }
    // Yalnızca görselin kendisi değişir; yanındaki rozet, düğme ve alanlara dokunulmaz
    const placeholder = document.createElement('div');
    const isOriginal = !!img.closest('.poster-original');
    placeholder.className = `image-missing w-full ${isOriginal ? 'aspect-[2/3]' : 'h-full'} bg-slate-200 dark:bg-slate-700 flex items-center justify-center`;
    placeholder.innerHTML = '<i class="fas fa-image text-slate-500 dark:text-slate-300 text-3xl"></i>';
    img.replaceWith(placeholder);
}

function markPreviewBroken(preview, broken) {
    preview.style.display = broken ? 'none' : '';
    if (!broken) ['data-image-failed', 'data-fallback-tried', 'data-https-tried'].forEach(name => preview.removeAttribute(name));
    const note = preview.parentElement && preview.parentElement.querySelector('.image-broken-note');
    if (note) note.classList.toggle('hidden', !broken);
}

// Yüklenemeyen görseller tek yerden ele alınır (satır içi onerror güvenlik kuralına takılır).
// "error" olayı yukarı çıkmaz, bu yüzden yakalama aşamasında dinlenir.
function setupImageErrorHandling() {
    if (setupImageErrorHandling.__done) return;
    setupImageErrorHandling.__done = true;
    document.addEventListener('error', e => {
        const img = e.target;
        if (!(img instanceof HTMLImageElement)) return;
        if (img.hasAttribute('data-drop-on-error')) img.remove();
        else handleImageError(img);
    }, true);
}

// Check for saved theme
// =====================================================================
// Görünüm: açık/koyu tema + renk teması
// =====================================================================
const ACCENTS = [
    { id: 'mor', name: 'Mor', colors: ['#6366f1', '#8b5cf6'] },
    { id: 'okyanus', name: 'Okyanus', colors: ['#0284c7', '#0891b2'] },
    { id: 'gunbatimi', name: 'Gün Batımı', colors: ['#ea580c', '#db2777'] },
    { id: 'orman', name: 'Orman', colors: ['#059669', '#65a30d'] },
    { id: 'gece', name: 'Gece Yarısı', colors: ['#475569', '#64748b'] },
    { id: 'kiraz', name: 'Kiraz', colors: ['#e11d48', '#9f1239'] }
];
const DEFAULT_ACCENT = 'mor';

function currentAccent() {
    let saved = '';
    try { saved = localStorage.getItem('accent') || ''; } catch (_) {}
    return ACCENTS.some(a => a.id === saved) ? saved : DEFAULT_ACCENT;
}

function applyAccent(id) {
    const accent = ACCENTS.some(a => a.id === id) ? id : DEFAULT_ACCENT;
    document.body.setAttribute('data-accent', accent);
    document.documentElement.setAttribute('data-accent-boot', accent);
    try { localStorage.setItem('accent', accent); } catch (_) {}
    // Tarayıcı arayüzü (adres çubuğu, görev listesi) sayfa rengine uysun
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', getComputedStyle(document.body).getPropertyValue('--page-2').trim() || '#6366f1');
    renderAppearance();
}

function setDarkMode(isDark) {
    document.body.classList.toggle('dark-theme', isDark);
    // Tailwind'in koyu tema sınıfı <html> üzerinde duruyor
    document.documentElement.classList.toggle('dark', isDark);
    const icon = document.querySelector('#themeToggle i');
    if (icon) icon.className = isDark ? 'fas fa-sun' : 'fas fa-moon';
    try { localStorage.setItem('theme', isDark ? 'dark' : 'light'); } catch (_) {}
    applyAccent(currentAccent());
}

function renderAppearance() {
    const grid = document.getElementById('accentOptions');
    const isDark = document.body.classList.contains('dark-theme');
    document.querySelectorAll('.mode-option').forEach(btn => {
        btn.classList.toggle('active', (btn.getAttribute('data-mode') === 'dark') === isDark);
    });
    if (!grid) return;
    const active = currentAccent();
    grid.innerHTML = ACCENTS.map(a => `
        <button type="button" class="accent-option${a.id === active ? ' active' : ''}" data-accent-id="${esc(a.id)}" aria-pressed="${a.id === active ? 'true' : 'false'}">
            <span class="accent-swatch" style="background: linear-gradient(135deg, ${esc(a.colors[0])} 0%, ${esc(a.colors[1])} 100%)"></span>
            <span class="accent-name">${esc(a.name)}</span>
        </button>`).join('');
}

function setupAppearance() {
    const modal = document.getElementById('appearanceModal');
    const openBtn = document.getElementById('openAppearance');
    if (openBtn && modal) {
        openBtn.addEventListener('click', () => { renderAppearance(); openModal(modal); });
        const closeBtn = document.getElementById('closeAppearanceModal');
        if (closeBtn) closeBtn.addEventListener('click', () => closeModal(modal));
        modal.addEventListener('click', e => {
            const target = e.target;
            if (!(target instanceof Element)) return;
            const accentBtn = target.closest('[data-accent-id]');
            if (accentBtn) { applyAccent(accentBtn.getAttribute('data-accent-id')); return; }
            const modeBtn = target.closest('[data-mode]');
            if (modeBtn) setDarkMode(modeBtn.getAttribute('data-mode') === 'dark');
        });
    }
    applyAccent(currentAccent());
}

const savedTheme = localStorage.getItem('theme') || 'light';
if (savedTheme === 'dark') {
    document.body.classList.add('dark-theme');
    document.querySelector('#themeToggle i').className = 'fas fa-sun';
}

// Theme toggle
document.getElementById('themeToggle').addEventListener('click', function () {
    setDarkMode(!document.body.classList.contains('dark-theme'));
});

// DOM Elements
const seriesTab = document.getElementById('seriesTab');
const moviesTab = document.getElementById('moviesTab');
const upcomingTab = document.getElementById('upcomingTab');
const categoriesTab = document.getElementById('categoriesTab');
const tagsTab = document.getElementById('tagsTab');
const trailersTab = document.getElementById('trailersTab');
const seriesContent = document.getElementById('seriesContent');
const moviesContent = document.getElementById('moviesContent');
const upcomingContent = document.getElementById('upcomingContent');
const categoriesContent = document.getElementById('categoriesContent');
const tagsContent = document.getElementById('tagsContent');
const trailersContent = document.getElementById('trailersContent');
const seriesList = document.getElementById('seriesList');
const moviesList = document.getElementById('moviesList');
const categoriesList = document.getElementById('categoriesList');
const seriesEmpty = document.getElementById('seriesEmpty');
const moviesEmpty = document.getElementById('moviesEmpty');
const trailersList = document.getElementById('trailersList');
const trailersEmpty = document.getElementById('trailersEmpty');
const trailersCount = document.getElementById('trailersCount');
const trailersPreviewInfo = document.getElementById('trailersPreviewInfo');
const trailersSearch = document.getElementById('trailersSearch');
const trailersFilterAll = document.getElementById('trailersFilterAll');
const trailersFilterSeries = document.getElementById('trailersFilterSeries');
const trailersFilterMovies = document.getElementById('trailersFilterMovies');
const trailersSortSelect = document.getElementById('trailersSortSelect');
const totalStats = document.getElementById('totalStats');

// Upcoming releases DOM elements
const upcomingList = document.getElementById('upcomingList');
const upcomingCount = document.getElementById('upcomingCount');
const upcomingEmpty = document.getElementById('upcomingEmpty');
const upcomingFilterAll = document.getElementById('upcomingFilterAll');
const upcomingFilterSeries = document.getElementById('upcomingFilterSeries');
const upcomingFilterMovies = document.getElementById('upcomingFilterMovies');
const thisWeekCount = document.getElementById('thisWeekCount');
const thisMonthCount = document.getElementById('thisMonthCount');
const futureCount = document.getElementById('futureCount');
// Sync UI elements
const openSyncModalBtn = document.getElementById('openSyncModal');
const syncModalEl = document.getElementById('syncModal');
const closeSyncModalBtn = document.getElementById('closeSyncModal');
const firebaseConfigInput = document.getElementById('firebaseConfigInput');
const connectSyncBtn = document.getElementById('connectSyncBtn');
const syncNowBtn = document.getElementById('syncNowBtn');
const disconnectSyncBtn = document.getElementById('disconnectSyncBtn');
const syncStatusEl = document.getElementById('syncStatus');
// Basitleştirilmiş WebRTC pairing elements
const pairingCode = document.getElementById('pairingCode');
const generateCodeBtn = document.getElementById('generateCodeBtn');
const showQrBtn = document.getElementById('showQrBtn');
const scanQrBtn = document.getElementById('scanQrBtn');
const connectBtn = document.getElementById('connectBtn');
const pairingStatus = document.getElementById('pairingStatus');
const pairingInstructions = document.getElementById('pairingInstructions');
const codeLabel = document.getElementById('codeLabel');
const qrContainer = document.getElementById('qrContainer');
const connectTimeoutInput = document.getElementById('connectTimeoutInput');
const seriesStats = document.getElementById('seriesStats');
const moviesStats = document.getElementById('moviesStats');
const moviesStatusSummary = document.getElementById('moviesStatusSummary');
const seriesStatusSummary = document.getElementById('seriesStatusSummary');
const addSeriesBtn = document.getElementById('addSeriesBtn');
const addSeriesBtnEmpty = document.getElementById('addSeriesBtnEmpty');
const addMovieBtn = document.getElementById('addMovieBtn');
const addMovieBtnEmpty = document.getElementById('addMovieBtnEmpty');
const addCategoryBtn = document.getElementById('addCategoryBtn');
const seriesModal = document.getElementById('seriesModal');
const movieModal = document.getElementById('movieModal');
const searchSeries = document.getElementById('searchSeries');
const searchMovies = document.getElementById('searchMovies');
const seriesTagCloud = document.getElementById('seriesTagCloud');
const moviesTagCloud = document.getElementById('moviesTagCloud');

let connectTimeoutMs = parseInt(localStorage.getItem('connectTimeoutMs') || '12000', 10);
if (connectTimeoutInput) {
    let seconds = Math.round(connectTimeoutMs / 1000);
    if (!Number.isFinite(seconds) || seconds <= 0) seconds = 12;
    if (seconds < 5) seconds = 5;
    if (seconds > 60) seconds = 60;
    connectTimeoutMs = seconds * 1000;
    connectTimeoutInput.value = seconds;
    connectTimeoutInput.addEventListener('change', function () {
        let value = parseInt(this.value, 10);
        if (!Number.isFinite(value) || value <= 0) value = 12;
        if (value < 5) value = 5;
        if (value > 60) value = 60;
        this.value = value;
        connectTimeoutMs = value * 1000;
        localStorage.setItem('connectTimeoutMs', String(connectTimeoutMs));
    });
}

// Initialize the app
function initApp() {
    // Initialize tag inputs
    initTagInput('seriesTagsInput', 'seriesTagsContainer');
    initTagInput('movieTagsInput', 'movieTagsContainer');

    // Event delegation for edit and delete buttons
    setupEventDelegation();
    setupBulkEditing();
    setupModalClosing();
    setupPickForMe();
    setupCardDetail();
    setupPosterPreview();
    setupAppearance();
    setupUpcomingCalendar();
    setupCalendarSubscription();
    setupPlatformFilters();
    setupMaintenance();
    setupBackupReminder();
    const yearSelect = document.getElementById('yearSummarySelect');
    if (yearSelect) yearSelect.addEventListener('change', renderYearSummary);

    refreshAll();
}

// Tüm görünümleri mevcut veriye göre yeniden çiz (tekrar tekrar çağrılabilir)
function refreshAll() {
    refreshPlatformFilters();
    if (typeof renderBackupReminder === 'function') renderBackupReminder();
    filterSeries();
    filterMovies();
    if (typeof renderQueue === 'function') renderQueue();
    renderCategoriesList();
    renderCategoryFilters();
    renderTagsList();
    updateSeriesCategorySelector();
    updateMovieCategorySelector();
    updateTotalStats();
    updateSeriesTagCloud();
    updateMoviesTagCloud();
    if (upcomingContent && !upcomingContent.classList.contains('hidden')) renderUpcomingReleases();
    if (trailersContent && !trailersContent.classList.contains('hidden')) renderTrailersTab();
    const journalContent = document.getElementById('journalContent');
    if (journalContent && !journalContent.classList.contains('hidden')) renderJournal();
    const statsContent = document.getElementById('statsContent');
    if (statsContent && !statsContent.classList.contains('hidden')) renderStats();
    // Öneriler açıksa, listeye eklenenleri öneri listesinden düş
    const discoverContent = document.getElementById('discoverContent');
    if (discoverContent && !discoverContent.classList.contains('hidden')) {
        const cached = safeParse('discoverCache', null);
        if (cached && Array.isArray(cached.results)) renderDiscoverList(cached.results);
    }
}

// --- Bildirim (toast) ---
function showToast(message, options = {}) {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = 'toast';
    const text = document.createElement('span');
    text.textContent = message;
    toast.appendChild(text);
    let timer = null;
    const dismiss = () => {
        clearTimeout(timer);
        toast.remove();
    };
    if (options.actionLabel && options.onAction) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = options.actionLabel;
        btn.addEventListener('click', () => {
            dismiss();
            options.onAction();
        });
        toast.appendChild(btn);
    }
    container.appendChild(toast);
    timer = setTimeout(dismiss, options.duration || 4000);
}

// Silinen kaydı geri getir
function restoreDeleted(kind, item, index) {
    const list = kind === 'series' ? seriesData : moviesData;
    if (list.some(x => String(x.id) === String(item.id))) return;
    item.updatedAt = new Date().toISOString();
    list.splice(Math.min(index, list.length), 0, item);
    if (deletedItems[kind]) delete deletedItems[kind][String(item.id)];
    localStorage.setItem('deletedItems', JSON.stringify(deletedItems));
    localStorage.setItem(kind === 'series' ? 'seriesData' : 'moviesData', JSON.stringify(list));
    refreshAll();
    showToast(`"${item.name}" geri getirildi.`);
}

function removeSeries(id) {
    const index = seriesData.findIndex(s => String(s.id) === String(id));
    if (index === -1) return;
    const series = seriesData[index];
    seriesData = seriesData.filter(s => String(s.id) !== String(id));
    selectedBulkKeys.delete('series:' + id);
    markDeleted('series', id);
    localStorage.setItem('seriesData', JSON.stringify(seriesData));
    refreshAll();
    showToast(`"${series.name}" silindi.`, {
        actionLabel: 'Geri Al',
        onAction: () => restoreDeleted('series', series, index),
        duration: 8000
    });
}

function removeMovie(id) {
    const index = moviesData.findIndex(m => String(m.id) === String(id));
    if (index === -1) return;
    const movie = moviesData[index];
    moviesData = moviesData.filter(m => String(m.id) !== String(id));
    selectedBulkKeys.delete('movie:' + id);
    markDeleted('movies', id);
    localStorage.setItem('moviesData', JSON.stringify(moviesData));
    refreshAll();
    showToast(`"${movie.name}" silindi.`, {
        actionLabel: 'Geri Al',
        onAction: () => restoreDeleted('movies', movie, index),
        duration: 8000
    });
}

// Event delegation setup (initApp içinde yalnızca bir kez çağrılır)
function setupEventDelegation() {
    if (setupEventDelegation.__done) return;
    setupEventDelegation.__done = true;

    document.addEventListener('click', function(e) {
        const target = e.target;
        if (!(target instanceof Element)) return;

        const seriesCard = target.closest('.series-card');
        const movieCard = target.closest('.movie-card');

        const openCardBtn = target.closest('[data-open-card]');
        if (openCardBtn && (seriesCard || movieCard)) {
            openCardDetail(seriesCard ? 'series' : 'movie', openCardBtn.getAttribute('data-open-card'));
            return;
        }

        const pinnedWatchBtn = target.closest('.pinned-watch');
        if (pinnedWatchBtn) {
            if (setMovieWatched(pinnedWatchBtn.getAttribute('data-id'), true)) {
                refreshAll();
                showToast('İzlendi olarak işaretlendi.');
            }
            return;
        }

        const pinBtn = target.closest('.pin-icon');
        if (pinBtn && (seriesCard || movieCard)) {
            togglePin(seriesCard ? 'series' : 'movie', pinBtn.getAttribute('data-id'));
            return;
        }

        const descBtn = target.closest('.desc-toggle');
        if (descBtn) {
            const key = descBtn.getAttribute('data-desc-key');
            const open = !openDescKeys.has(key);
            if (open) openDescKeys.add(key); else openDescKeys.delete(key);
            // Aynı kart hem listede hem büyütülmüş pencerede olabilir
            document.querySelectorAll('.desc-toggle').forEach(btn => {
                if (btn.getAttribute('data-desc-key') !== key) return;
                btn.classList.toggle('is-open', open);
                btn.setAttribute('aria-expanded', String(open));
                btn.nextElementSibling.classList.toggle('show', open);
            });
            return;
        }

        const seasonCheckBtn = target.closest('.season-check-icon');
        if (seasonCheckBtn) { checkNewSeason(seasonCheckBtn.getAttribute('data-id'), seasonCheckBtn); return; }
        const addFoundBtn = target.closest('.add-found-seasons');
        if (addFoundBtn) { addFoundSeasons(addFoundBtn.getAttribute('data-series-id')); return; }

        const rewatchBtn = target.closest('.start-rewatch');
        if (rewatchBtn) { startSeriesRewatch(rewatchBtn.getAttribute('data-series-id')); return; }

        const movieRewatchBtn = target.closest('.movie-rewatch');
        if (movieRewatchBtn) { markMovieRewatch(movieRewatchBtn.getAttribute('data-id')); return; }

        const inDetail = !!target.closest('#cardDetailModal');

        const editBtn = target.closest('.edit-icon');
        if (editBtn && (seriesCard || movieCard)) {
            const id = editBtn.getAttribute('data-id');
            if (inDetail) closeCardDetail();
            if (seriesCard) editSeries(id); else editMovie(id);
            return;
        }

        const deleteBtn = target.closest('.delete-icon');
        if (deleteBtn && (seriesCard || movieCard)) {
            const id = deleteBtn.getAttribute('data-id');
            if (inDetail) closeCardDetail();
            if (seriesCard) removeSeries(id); else removeMovie(id);
            return;
        }

        const seasonSetBtn = target.closest('.complete-season, .reset-season, .undo-episode');
        if (seasonSetBtn && seriesCard) {
            e.stopPropagation();
            const seriesId = seasonSetBtn.getAttribute('data-series-id');
            const seasonId = seasonSetBtn.getAttribute('data-season-id');
            const series = findSeries(seriesId);
            const season = series && series.seasons.find(x => String(x.id) === String(seasonId));
            if (!season) return;
            const before = season.watchedEpisodes;
            const target_ = seasonSetBtn.classList.contains('complete-season') ? Math.max(before, airedEpisodeCount(series, season))
                : seasonSetBtn.classList.contains('reset-season') ? 0
                : before - 1;
            if (setSeasonWatched(seriesId, seasonId, target_)) {
                if (seasonSetBtn.closest('.season-item')) openSeasonIds.add(String(seasonId));
                filterSeries();
                updateTotalStats();
                const diff = Math.abs(season.watchedEpisodes - before);
                showToast(
                    season.watchedEpisodes > before
                        ? `S${season.season}: ${diff} bölüm izlendi olarak işaretlendi.`
                        : `S${season.season}: ${diff} bölüm geri alındı.`,
                    { actionLabel: 'Geri Al', onAction: () => {
                        if (setSeasonWatched(seriesId, seasonId, before)) { filterSeries(); updateTotalStats(); }
                    }, duration: 7000 }
                );
            }
            return;
        }

        const episodeBtn = target.closest('.increase-episode, .decrease-episode');
        if (episodeBtn && seriesCard) {
            e.stopPropagation();
            const delta = episodeBtn.classList.contains('increase-episode') ? 1 : -1;
            const seasonId = episodeBtn.getAttribute('data-season-id');
            if (updateSeriesWatchProgress(episodeBtn.getAttribute('data-series-id'), seasonId, delta)) {
                if (episodeBtn.closest('.season-item')) openSeasonIds.add(String(seasonId));
                filterSeries();
                updateTotalStats();
            }
            return;
        }

        const pip = target.closest('[data-season-pip]');
        if (pip && seriesCard) {
            e.stopPropagation();
            const seasonId = String(pip.getAttribute('data-season-pip'));
            // Göstergeye basınca o sezon açılsın ve görünür olsun
            openSeasonIds.add(seasonId);
            const group = pip.closest('.season-group');
            if (group) seasonGroupState.set(group.getAttribute('data-group-key'), true);
            filterSeries();
            const opened = document.querySelector(`.season-item[data-season-id="${CSS.escape(seasonId)}"]`);
            if (opened && opened.scrollIntoView) opened.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            return;
        }

        const groupHeader = target.closest('.season-group-header');
        if (groupHeader && seriesCard) {
            const group = groupHeader.closest('.season-group');
            const content = group.querySelector('.season-group-content');
            const toggle = groupHeader.querySelector('.season-toggle');
            const isOpen = content.classList.toggle('show');
            group.classList.toggle('is-open', isOpen);
            toggle.classList.toggle('rotate', isOpen);
            groupHeader.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
            seasonGroupState.set(group.getAttribute('data-group-key'), isOpen);
            // Grup kapanınca içindeki sezonlar da kapalı sayılsın
            if (!isOpen) group.querySelectorAll('.season-item').forEach(item => openSeasonIds.delete(String(item.getAttribute('data-season-id'))));
            return;
        }

        const seasonHeader = target.closest('.season-header');
        if (seasonHeader && seriesCard) {
            const item = seasonHeader.closest('.season-item');
            const content = item.querySelector('.season-content');
            const toggle = seasonHeader.querySelector('.season-toggle');
            const isOpen = content.classList.toggle('show');
            toggle.classList.toggle('rotate', isOpen);
            const seasonId = String(item.getAttribute('data-season-id'));
            if (isOpen) openSeasonIds.add(seasonId); else openSeasonIds.delete(seasonId);
        }
    });
}

document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const target = e.target;
    if (!(target instanceof Element)) return;
    const header = target.closest('.season-group-header, .season-header');
    if (!header) return;
    e.preventDefault();
    header.click();
});

// Açık sezon panellerini yeniden çizimden sonra da açık tut
const openSeasonIds = new Set();
// Açık/kapalı sezon grupları: "diziId:grupSırası" -> true/false (yoksa varsayılan kural geçerli)
const seasonGroupState = new Map();

// Kaç sezonda bir gruplanacağı: liste uzadıkça grup da büyür
const SEASON_GROUP_THRESHOLD = 3;
function seasonGroupSize(count) {
    if (count <= 6) return 3;
    if (count <= 20) return 5;
    return 10;
}

// 3'ten fazla sezonu olan dizilerde sezonları açılır gruplara böler
function buildSeasonGroups(series) {
    const seasons = series.seasons || [];
    if (seasons.length <= SEASON_GROUP_THRESHOLD) return null;

    const next = getSeriesTotals(series).next;
    const nextId = next ? String(next.id) : null;
    const size = seasonGroupSize(seasons.length);
    const groups = [];

    for (let start = 0; start < seasons.length; start += size) {
        const chunk = seasons.slice(start, start + size);
        const total = chunk.reduce((sum, x) => sum + (x.totalEpisodes || 0), 0);
        const watched = chunk.reduce((sum, x) => sum + (x.watchedEpisodes || 0), 0);
        const key = series.id + ':' + groups.length;
        const stored = seasonGroupState.get(key);
        const hasNext = !!nextId && chunk.some(x => String(x.id) === nextId);
        groups.push({
            key,
            seasons: chunk,
            total,
            watched,
            label: chunk.length === 1
                ? `Sezon ${chunk[0].season}`
                : `Sezon ${chunk[0].season}-${chunk[chunk.length - 1].season}`,
            status: total > 0 && watched >= total ? 'completed' : watched > 0 ? 'watching' : 'planning',
            // Kullanıcı bir seçim yaptıysa ona uy; yapmadıysa sıradaki bölümün olduğu grubu aç
            open: chunk.some(x => openSeasonIds.has(String(x.id))) || (stored === undefined ? hasNext : stored)
        });
    }
    return groups;
}

// Grup başlığındaki sezon göstergeleri: her sezon için bir kare, dolgusu izlenen orana göre
function renderSeasonPips(group) {
    return group.seasons.map(season => {
        const ratio = season.totalEpisodes > 0 ? season.watchedEpisodes / season.totalEpisodes : 0;
        const state = ratio >= 1 ? 'completed' : ratio > 0 ? 'watching' : 'planning';
        return `<button type="button" class="season-pip ${state}" data-season-pip="${esc(season.id)}" title="Sezon ${esc(season.season)} · ${esc(season.watchedEpisodes)}/${esc(season.totalEpisodes)} bölüm" aria-label="Sezon ${esc(season.season)}">
            <span class="season-pip-fill" style="height: ${Math.round(ratio * 100)}%"></span>
            <span class="season-pip-no">${esc(season.season)}</span>
        </button>`;
    }).join('');
}

function closeModal(modal) {
    if (!modal) return;
    if (modal.id === 'cardDetailModal') cardDetail = null;
    if (modal.classList.contains('trailer-modal')) {
        resetTrailerPlayerState();
        modal.remove();
        return;
    }
    modal.classList.remove('active');
    if (modal.id === 'syncModal' && typeof stopQrScanner === 'function') stopQrScanner();
    if (ADD_FORM_MODAL_IDS.includes(modal.id)) resumeSuspendedModals();
}

function closeAllModals() {
    // Başka bir yere geçiliyor: askıdaki pencereler de geri açılmasın
    suspendedModals = null;
    document.querySelectorAll('.modal.active').forEach(closeModal);
}

// =====================================================================
// Pencereye geri dönüş: bir pencereden "Listeme Ekle" ile ekleme formu açılınca
// pencere kapanmaz, askıya alınır; form kaydedilince ya da vazgeçilince aynı
// sekme, süzgeç ve kaydırma yeriyle geri gelir.
// =====================================================================
const ADD_FORM_MODAL_IDS = ['seriesModal', 'movieModal'];
const SCROLL_ANCHOR_SELECTOR = '[data-rec-key]';
const SCROLL_ANCHOR_LIMIT = 12;
const modalRefreshers = new Map();
let suspendedModals = null;

// Pencere geri açılınca içeriğini tazeleyen işlev (yoksa öneri kartlarının düğmeleri güncellenir)
function registerModalRefresh(modalId, refresh) {
    modalRefreshers.set(modalId, refresh);
}

function modalScroller(modal) {
    return modal.querySelector('.modal-content') || modal;
}

function offsetInScroller(el, scroller) {
    return el.getBoundingClientRect().top - scroller.getBoundingClientRect().top - scroller.clientTop + scroller.scrollTop;
}

// Kaydırma yeri + ekranda görünen ilk kartlar (eklenen kart gizlenirse yerine komşusu geçer)
function captureModalScroll(modal) {
    const scroller = modalScroller(modal);
    const top = scroller.scrollTop;
    const anchors = Array.from(scroller.querySelectorAll(SCROLL_ANCHOR_SELECTOR))
        .map(el => ({ key: el.getAttribute('data-rec-key'), offset: offsetInScroller(el, scroller) - top, bottom: offsetInScroller(el, scroller) - top + el.offsetHeight }))
        .filter(a => a.bottom > 0)
        .slice(0, SCROLL_ANCHOR_LIMIT)
        .map(({ key, offset }) => ({ key, offset }));
    return { top, anchors };
}

function restoreModalScroll(modal, saved) {
    const scroller = modalScroller(modal);
    let target = saved.top;
    const all = Array.from(scroller.querySelectorAll(SCROLL_ANCHOR_SELECTOR));
    for (const anchor of saved.anchors) {
        const el = all.find(x => x.getAttribute('data-rec-key') === anchor.key);
        if (el) { target = offsetInScroller(el, scroller) - anchor.offset; break; }
    }
    scroller.scrollTop = Math.max(0, target);
    return scroller.scrollTop;
}

// Açık pencereleri gizler ve hatırlar (pencere durumları silinmez)
function suspendOpenModals() {
    const active = Array.from(document.querySelectorAll('.modal.active'))
        .filter(m => !ADD_FORM_MODAL_IDS.includes(m.id));
    // Fragman pencereleri geçicidir; oynatıcı kapanır
    active.filter(m => m.classList.contains('trailer-modal')).forEach(closeModal);
    const keep = active.filter(m => !m.classList.contains('trailer-modal'));
    suspendedModals = keep.length ? keep.map(modal => ({ modal, scroll: captureModalScroll(modal) })) : null;
    keep.forEach(modal => modal.classList.remove('active'));
}

function resumeSuspendedModals() {
    const list = suspendedModals;
    suspendedModals = null;
    if (!list) return;
    list.forEach(({ modal, scroll }) => {
        if (!modal.isConnected) return;
        modal.classList.add('active');
        const refresh = modalRefreshers.get(modal.id) || (typeof refreshRecCards === 'function' ? refreshRecCards : null);
        let pending;
        try { pending = refresh ? refresh(modal) : null; } catch (err) { console.error(err); }
        restoreModalScroll(modal, scroll);
        // Kayıttan sonra liste yeniden çizilebilir (ör. tazelenen veriler); kullanıcı
        // bu arada kendisi kaydırmadıysa yer bir kez daha oturtulur
        let userMoved = false;
        const USER_EVENTS = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
        const onUser = () => { userMoved = true; };
        USER_EVENTS.forEach(type => modal.addEventListener(type, onUser, { passive: true }));
        setTimeout(() => USER_EVENTS.forEach(type => modal.removeEventListener(type, onUser)), 3000);
        const settle = () => {
            if (userMoved || !modal.classList.contains('active')) return;
            restoreModalScroll(modal, scroll);
        };
        requestAnimationFrame(settle);
        if (pending && typeof pending.then === 'function') pending.then(() => requestAnimationFrame(settle), () => {});
    });
}

// Esc tuşu ve modal dışına tıklama ile kapatma
function setupModalClosing() {
    if (setupModalClosing.__done) return;
    setupModalClosing.__done = true;

    document.addEventListener('keydown', function (e) {
        if (e.key !== 'Escape') return;
        const openModals = Array.from(document.querySelectorAll('.modal.active'));
        const top = openModals[openModals.length - 1];
        if (top) closeModal(top);
    });

    // Formlarda yanlışlıkla veri kaybını önlemek için sadece basılı tutup bırakılan tıklamalar
    let downTarget = null;
    document.addEventListener('mousedown', e => { downTarget = e.target; });
    document.addEventListener('click', function (e) {
        const target = e.target;
        if (!(target instanceof Element) || !target.classList.contains('modal')) return;
        if (downTarget !== target) return;
        if (target.id === 'seriesModal' || target.id === 'movieModal') return;
        closeModal(target);
    });
}

function setupBulkEditing() {
    if (setupBulkEditing.__done) return;
    setupBulkEditing.__done = true;

    const bulkModal = document.getElementById('bulkEditModal');
    const closeBulkBtn = document.getElementById('closeBulkEditModal');
    const cancelBulkBtn = document.getElementById('cancelBulkEdit');
    const applyBulkBtn = document.getElementById('applyBulkEdit');
    const summaryEl = document.getElementById('bulkSelectionSummary');
    const openButtons = Array.from(document.querySelectorAll('.bulk-edit-open'));

    const selectCategoryEl = document.getElementById('bulkSelectCategoryId');
    const selectTagEl = document.getElementById('bulkSelectTagName');
    const replaceByCategoryBtn = document.getElementById('bulkReplaceSelectionByCategory');
    const addByCategoryBtn = document.getElementById('bulkAddSelectionByCategory');
    const replaceByTagBtn = document.getElementById('bulkReplaceSelectionByTag');
    const addByTagBtn = document.getElementById('bulkAddSelectionByTag');
    const clearSelectionBtn = document.getElementById('bulkClearSelectionBtn');

    const newCategoryNameEl = document.getElementById('bulkNewCategoryName');
    const newCategoryColorEl = document.getElementById('bulkNewCategoryColor');
    const addNewCategoryBtn = document.getElementById('bulkAddNewCategoryBtn');

    const newTagNameEl = document.getElementById('bulkNewTagName');
    const addNewTagBtn = document.getElementById('bulkAddNewTagBtn');

    const addCategoriesListEl = document.getElementById('bulkAddCategoriesList');
    const removeCategoriesListEl = document.getElementById('bulkRemoveCategoriesList');
    const addTagsListEl = document.getElementById('bulkAddTagsList');
    const removeTagsListEl = document.getElementById('bulkRemoveTagsList');

    function normalizeTagName(name) {
        if (typeof name !== 'string') return '';
        return name.trim();
    }

    function ensureTagExists(name) {
        const trimmed = normalizeTagName(name);
        if (!trimmed) return null;
        const exists = Array.isArray(tagsData) ? tagsData.find(t => t && t.name === trimmed) : null;
        if (exists) return exists;
        const next = { id: newId(), name: trimmed };
        tagsData.push(next);
        return next;
    }

    function getAllTagNames() {
        const set = new Set();
        if (Array.isArray(tagsData)) {
            tagsData.forEach(t => {
                if (t && typeof t.name === 'string') {
                    const n = t.name.trim();
                    if (n) set.add(n);
                }
            });
        }
        if (Array.isArray(seriesData)) {
            seriesData.forEach(s => {
                if (s && Array.isArray(s.tags)) {
                    s.tags.forEach(tag => {
                        const n = normalizeTagName(tag);
                        if (n) set.add(n);
                    });
                }
            });
        }
        if (Array.isArray(moviesData)) {
            moviesData.forEach(m => {
                if (m && Array.isArray(m.tags)) {
                    m.tags.forEach(tag => {
                        const n = normalizeTagName(tag);
                        if (n) set.add(n);
                    });
                }
            });
        }
        return Array.from(set).sort((a, b) => a.localeCompare(b, 'tr'));
    }

    function renderSelectionCount() {
        const count = selectedBulkKeys.size;
        document.querySelectorAll('.bulk-selected-count').forEach(el => {
            el.textContent = String(count);
            el.classList.toggle('hidden', count === 0);
        });
    }

    function updateCardSelectedState(cardEl, isSelected) {
        if (!cardEl) return;
        cardEl.classList.toggle('bulk-selected', isSelected);
    }

    function closeBulkModal() {
        if (!bulkModal) return;
        bulkModal.classList.remove('active');
    }

    function openBulkModal() {
        if (!bulkModal) return;
        bulkAddCategoryIds = new Set();
        bulkRemoveCategoryIds = new Set();
        bulkAddTagNames = new Set();
        bulkRemoveTagNames = new Set();
        refreshBulkModalUI();
        bulkModal.classList.add('active');
    }

    function renderSelectOptions() {
        if (selectCategoryEl) {
            const options = ['<option value="">Kategori seçin...</option>']
                .concat(categoriesData.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`));
            selectCategoryEl.innerHTML = options.join('');
        }
        if (selectTagEl) {
            const options = ['<option value="">Etiket seçin...</option>']
                .concat(getAllTagNames().map(name => `<option value="${esc(name)}">${esc(name)}</option>`));
            selectTagEl.innerHTML = options.join('');
        }
    }

    function renderCategoryActionLists() {
        if (!addCategoriesListEl || !removeCategoriesListEl) return;
        const row = (cat, active, attr, activeClass) => `
            <button type="button" class="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg border ${active ? activeClass : 'border-transparent hover:bg-black/5'}" ${attr}="${esc(cat.id)}">
                <span class="flex items-center gap-2">
                    <span class="w-3 h-3 rounded-full" style="background-color: ${safeColor(cat.color)}"></span>
                    <span>${esc(cat.name)}</span>
                </span>
                <i class="fas ${active ? 'fa-check-circle' : 'fa-circle'} ${active ? '' : 'opacity-20'}"></i>
            </button>
        `;
        addCategoriesListEl.innerHTML = categoriesData
            .map(cat => row(cat, bulkAddCategoryIds.has(cat.id), 'data-bulk-cat-add', 'border-indigo-500 bg-indigo-500/10'))
            .join('');
        removeCategoriesListEl.innerHTML = categoriesData
            .map(cat => row(cat, bulkRemoveCategoryIds.has(cat.id), 'data-bulk-cat-remove', 'border-amber-500 bg-amber-500/10'))
            .join('');
    }

    function renderTagActionLists() {
        if (!addTagsListEl || !removeTagsListEl) return;
        const names = getAllTagNames();
        addTagsListEl.innerHTML = names.map(name => {
            const cls = bulkAddTagNames.has(name) ? 'tag !bg-indigo-600 !text-white border-transparent' : 'tag';
            return `<button type="button" class="${cls}" data-bulk-tag-add="${esc(name)}">${esc(name)}</button>`;
        }).join('');
        removeTagsListEl.innerHTML = names.map(name => {
            const cls = bulkRemoveTagNames.has(name) ? 'tag !bg-amber-500 !text-white border-transparent' : 'tag';
            return `<button type="button" class="${cls}" data-bulk-tag-remove="${esc(name)}">${esc(name)}</button>`;
        }).join('');
    }

    function refreshBulkModalUI() {
        renderSelectOptions();
        renderCategoryActionLists();
        renderTagActionLists();
        if (summaryEl) {
            const count = selectedBulkKeys.size;
            summaryEl.textContent = count > 0 ? `${count} öğe seçili.` : 'Henüz öğe seçilmedi. Kartların sol üstündeki kutucuklarla seçim yapabilirsiniz.';
        }
    }

    function getKeysForCategory(catId) {
        const keys = new Set();
        if (Number.isFinite(catId)) {
            seriesData.forEach(s => {
                if (s && Array.isArray(s.categories) && s.categories.includes(catId)) {
                    keys.add('series:' + String(s.id));
                }
            });
            moviesData.forEach(m => {
                if (m && Array.isArray(m.categories) && m.categories.includes(catId)) {
                    keys.add('movie:' + String(m.id));
                }
            });
        }
        return keys;
    }

    function getKeysForTag(tagName) {
        const keys = new Set();
        const t = normalizeTagName(tagName);
        if (!t) return keys;
        seriesData.forEach(s => {
            if (s && Array.isArray(s.tags) && s.tags.includes(t)) {
                keys.add('series:' + String(s.id));
            }
        });
        moviesData.forEach(m => {
            if (m && Array.isArray(m.tags) && m.tags.includes(t)) {
                keys.add('movie:' + String(m.id));
            }
        });
        return keys;
    }

    function applySelectionSet(newSet) {
        selectedBulkKeys = new Set(newSet);
        renderSelectionCount();
        renderSeriesList();
        renderMoviesList();
        refreshBulkModalUI();
    }

    function mergeSelectionSet(extraSet) {
        extraSet.forEach(k => selectedBulkKeys.add(k));
        renderSelectionCount();
        renderSeriesList();
        renderMoviesList();
        refreshBulkModalUI();
    }

    document.addEventListener('change', function (e) {
        const cb = e.target;
        if (!(cb instanceof HTMLInputElement)) return;
        if (!cb.classList.contains('bulk-select-checkbox')) return;
        e.stopPropagation();
        const key = cb.getAttribute('data-select-key') || '';
        if (!key) return;
        if (cb.checked) selectedBulkKeys.add(key); else selectedBulkKeys.delete(key);
        updateCardSelectedState(cb.closest('.series-card') || cb.closest('.movie-card'), cb.checked);
        renderSelectionCount();
        if (bulkModal && bulkModal.classList.contains('active')) refreshBulkModalUI();
    }, true);

    document.addEventListener('click', function (e) {
        const t = e.target;
        if (!(t instanceof Element)) return;

        const catAddBtn = t.closest('[data-bulk-cat-add]');
        if (catAddBtn) {
            const id = parseInt(catAddBtn.getAttribute('data-bulk-cat-add') || '', 10);
            if (Number.isFinite(id)) {
                if (bulkAddCategoryIds.has(id)) bulkAddCategoryIds.delete(id);
                else {
                    bulkAddCategoryIds.add(id);
                    bulkRemoveCategoryIds.delete(id);
                }
                refreshBulkModalUI();
            }
            return;
        }
        const catRemoveBtn = t.closest('[data-bulk-cat-remove]');
        if (catRemoveBtn) {
            const id = parseInt(catRemoveBtn.getAttribute('data-bulk-cat-remove') || '', 10);
            if (Number.isFinite(id)) {
                if (bulkRemoveCategoryIds.has(id)) bulkRemoveCategoryIds.delete(id);
                else {
                    bulkRemoveCategoryIds.add(id);
                    bulkAddCategoryIds.delete(id);
                }
                refreshBulkModalUI();
            }
            return;
        }

        const tagAddBtn = t.closest('[data-bulk-tag-add]');
        if (tagAddBtn) {
            const name = tagAddBtn.getAttribute('data-bulk-tag-add') || '';
            const n = normalizeTagName(name);
            if (n) {
                if (bulkAddTagNames.has(n)) bulkAddTagNames.delete(n);
                else {
                    bulkAddTagNames.add(n);
                    bulkRemoveTagNames.delete(n);
                }
                refreshBulkModalUI();
            }
            return;
        }
        const tagRemoveBtn = t.closest('[data-bulk-tag-remove]');
        if (tagRemoveBtn) {
            const name = tagRemoveBtn.getAttribute('data-bulk-tag-remove') || '';
            const n = normalizeTagName(name);
            if (n) {
                if (bulkRemoveTagNames.has(n)) bulkRemoveTagNames.delete(n);
                else {
                    bulkRemoveTagNames.add(n);
                    bulkAddTagNames.delete(n);
                }
                refreshBulkModalUI();
            }
            return;
        }
    }, true);

    if (closeBulkBtn) closeBulkBtn.addEventListener('click', closeBulkModal);
    if (cancelBulkBtn) cancelBulkBtn.addEventListener('click', closeBulkModal);
    openButtons.forEach(btn => btn.addEventListener('click', openBulkModal));

    if (clearSelectionBtn) {
        clearSelectionBtn.addEventListener('click', function () {
            applySelectionSet(new Set());
        });
    }

    if (replaceByCategoryBtn) {
        replaceByCategoryBtn.addEventListener('click', function () {
            const id = parseInt((selectCategoryEl && selectCategoryEl.value) ? selectCategoryEl.value : '', 10);
            if (!Number.isFinite(id)) return;
            applySelectionSet(getKeysForCategory(id));
        });
    }
    if (addByCategoryBtn) {
        addByCategoryBtn.addEventListener('click', function () {
            const id = parseInt((selectCategoryEl && selectCategoryEl.value) ? selectCategoryEl.value : '', 10);
            if (!Number.isFinite(id)) return;
            mergeSelectionSet(getKeysForCategory(id));
        });
    }
    if (replaceByTagBtn) {
        replaceByTagBtn.addEventListener('click', function () {
            const name = (selectTagEl && selectTagEl.value) ? selectTagEl.value : '';
            const keys = getKeysForTag(name);
            applySelectionSet(keys);
        });
    }
    if (addByTagBtn) {
        addByTagBtn.addEventListener('click', function () {
            const name = (selectTagEl && selectTagEl.value) ? selectTagEl.value : '';
            const keys = getKeysForTag(name);
            mergeSelectionSet(keys);
        });
    }

    if (addNewCategoryBtn) {
        addNewCategoryBtn.addEventListener('click', function () {
            const name = (newCategoryNameEl && newCategoryNameEl.value) ? newCategoryNameEl.value.trim() : '';
            const color = (newCategoryColorEl && newCategoryColorEl.value) ? newCategoryColorEl.value.trim() : '#6366f1';
            if (!name) { alert('Lütfen bir kategori adı girin.'); return; }
            const exists = categoriesData.find(c => c && c.name === name);
            if (exists) {
                bulkAddCategoryIds.add(exists.id);
                bulkRemoveCategoryIds.delete(exists.id);
                refreshBulkModalUI();
                return;
            }
            const next = { id: newId(), name, color: safeColor(color) };
            categoriesData.push(next);
            localStorage.setItem('categoriesData', JSON.stringify(categoriesData));
            updateSeriesCategorySelector();
            updateMovieCategorySelector();
            renderCategoryFilters();
            renderCategoriesList();
            bulkAddCategoryIds.add(next.id);
            refreshBulkModalUI();
            if (newCategoryNameEl) newCategoryNameEl.value = '';
        });
    }

    if (addNewTagBtn) {
        addNewTagBtn.addEventListener('click', function () {
            const name = (newTagNameEl && newTagNameEl.value) ? newTagNameEl.value : '';
            const trimmed = normalizeTagName(name);
            if (!trimmed) { alert('Lütfen bir etiket adı girin.'); return; }
            ensureTagExists(trimmed);
            localStorage.setItem('tagsData', JSON.stringify(tagsData));
            bulkAddTagNames.add(trimmed);
            bulkRemoveTagNames.delete(trimmed);
            renderTagsList();
            renderTagOptions('seriesTagOptions', 'seriesTagsContainer');
            renderTagOptions('movieTagOptions', 'movieTagsContainer');
            updateSeriesTagCloud();
            updateMoviesTagCloud();
            refreshBulkModalUI();
            if (newTagNameEl) newTagNameEl.value = '';
        });
    }

    function applyChangesToCategoriesAndTags(item) {
        const currentCats = Array.isArray(item.categories) ? item.categories : [];
        const currentTags = Array.isArray(item.tags) ? item.tags : [];

        const catSet = new Set(currentCats);
        bulkAddCategoryIds.forEach(id => catSet.add(id));
        bulkRemoveCategoryIds.forEach(id => catSet.delete(id));
        item.categories = Array.from(catSet);

        const tagSet = new Set(currentTags.map(normalizeTagName).filter(Boolean));
        bulkAddTagNames.forEach(name => {
            const n = normalizeTagName(name);
            if (n) tagSet.add(n);
        });
        bulkRemoveTagNames.forEach(name => {
            const n = normalizeTagName(name);
            if (n) tagSet.delete(n);
        });
        item.tags = Array.from(tagSet);
        item.updatedAt = new Date().toISOString();
    }

    if (applyBulkBtn) {
        applyBulkBtn.addEventListener('click', function () {
            if (selectedBulkKeys.size === 0) {
                alert('Önce en az bir öğe seçmelisiniz.');
                return;
            }

            createSnapshot(`Toplu düzenleme öncesi (${selectedBulkKeys.size} kayıt)`);
            bulkAddTagNames.forEach(n => ensureTagExists(n));

            selectedBulkKeys.forEach(key => {
                if (key.startsWith('movie:')) {
                    const id = key.slice('movie:'.length);
                    const movie = moviesData.find(m => String(m.id) === id);
                    if (movie) applyChangesToCategoriesAndTags(movie);
                    return;
                }
                if (key.startsWith('series:')) {
                    const series = findSeries(key.slice('series:'.length));
                    if (series) applyChangesToCategoriesAndTags(series);
                }
            });

            localStorage.setItem('seriesData', JSON.stringify(seriesData));
            localStorage.setItem('moviesData', JSON.stringify(moviesData));
            localStorage.setItem('categoriesData', JSON.stringify(categoriesData));
            localStorage.setItem('tagsData', JSON.stringify(tagsData));

            filterSeries();
            filterMovies();
            renderCategoryFilters();
            renderTagsList();
            updateSeriesTagCloud();
            updateMoviesTagCloud();
            renderSelectionCount();

            closeBulkModal();
            alert('Toplu düzenleme başarıyla uygulandı!');
        });
    }

    renderSelectionCount();
}

// Render category chips with counts for series and movies
function renderCategoryFilters() {
    const seriesContainer = document.getElementById('seriesCategoryFilters');
    const moviesContainer = document.getElementById('moviesCategoryFilters');
    if (!seriesContainer || !moviesContainer) return;

    // Silinmiş kategori seçili kaldıysa filtreyi sıfırla
    if (currentSeriesCategory && !categoriesData.some(c => c.id === currentSeriesCategory)) currentSeriesCategory = null;
    if (currentMoviesCategory && !categoriesData.some(c => c.id === currentMoviesCategory)) currentMoviesCategory = null;

    const buildChip = (cat, count, isSelected, onClick) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'category-option' + (isSelected ? ' selected' : '');
        chip.style.setProperty('--cat', safeColor(cat.color));
        chip.setAttribute('data-id', cat.id);
        chip.innerHTML = `${esc(cat.name)} <span>(${count})</span>`;
        chip.addEventListener('click', function (e) {
            e.stopPropagation();
            onClick(cat.id);
        });
        return chip;
    };

    seriesContainer.innerHTML = '';
    moviesContainer.innerHTML = '';

    categoriesData.forEach(cat => {
        const seriesCount = seriesData.filter(s => s.categories && s.categories.includes(cat.id)).length;
        const movieCount = moviesData.filter(m => m.categories && m.categories.includes(cat.id)).length;

        // Bu listede hiç yapımı olmayan kategori süzgeçte yer kaplamaz
        if (seriesCount || currentSeriesCategory === cat.id) seriesContainer.appendChild(buildChip(cat, seriesCount, currentSeriesCategory === cat.id, id => {
            currentSeriesCategory = currentSeriesCategory === id ? null : id;
            renderCategoryFilters();
            filterSeries();
        }));
        if (movieCount || currentMoviesCategory === cat.id) moviesContainer.appendChild(buildChip(cat, movieCount, currentMoviesCategory === cat.id, id => {
            currentMoviesCategory = currentMoviesCategory === id ? null : id;
            renderCategoryFilters();
            filterMovies();
        }));
    });
}

// Dizinin toplam bölüm/izlenen/durum bilgisi (tüm sezonlar)
function getSeriesTotals(series) {
    const seasons = Array.isArray(series.seasons) ? series.seasons : [];
    const total = seasons.reduce((sum, s) => sum + (s.totalEpisodes || 0), 0);
    const watched = seasons.reduce((sum, s) => sum + (s.watchedEpisodes || 0), 0);
    let status = total > 0 && watched >= total ? 'completed' : watched > 0 ? 'watching' : 'planning';
    if ((series.userStatus === 'paused' || series.userStatus === 'dropped') && status !== 'completed') status = series.userStatus;
    const next = seasons.find(s => s.watchedEpisodes < s.totalEpisodes) || null;
    // Son işaretlenen bölümün bulunduğu sezon: "geri al" bunu hedefler
    const prev = [...seasons].reverse().find(s => s.watchedEpisodes > 0) || null;
    return { total, watched, status, progress: total > 0 ? (watched / total) * 100 : 0, next, prev };
}

// Update total stats
function updateTotalStats() {
    const seriesCount = seriesData.length;
    const moviesCount = moviesData.length;

    seriesStats.textContent = seriesCount;
    moviesStats.textContent = moviesCount;
    totalStats.textContent = seriesCount + moviesCount;

    const watchedMovies = moviesData.filter(m => m.watched).length;
    if (moviesStatusSummary) {
        moviesStatusSummary.textContent = `İzlenen ${watchedMovies} / İzlenmeyen ${moviesCount - watchedMovies}`;
    }

    const counts = { completed: 0, watching: 0, planning: 0, paused: 0, dropped: 0 };
    seriesData.forEach(series => { counts[getSeriesTotals(series).status]++; });
    if (seriesStatusSummary) {
        const extra = (counts.paused ? ` / Duraklatılan ${counts.paused}` : '') + (counts.dropped ? ` / Bırakılan ${counts.dropped}` : '');
        seriesStatusSummary.textContent = `Tamamlanan ${counts.completed} / İzlenen ${counts.watching} / Planlanan ${counts.planning}${extra}`;
    }
}

// Upcoming releases functions
let currentUpcomingFilter = 'all';

function parseLocalDate(dateString) {
    if (!dateString) return null;
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateString);
    const date = match ? new Date(+match[1], +match[2] - 1, +match[3]) : new Date(dateString);
    if (isNaN(date.getTime())) return null;
    date.setHours(0, 0, 0, 0);
    return date;
}

function getUpcomingContent() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const upcomingItems = [];

    // Diziler: dizinin ve sezonlarının en yakın gelecek tarihi
    seriesData.forEach(series => {
        const candidates = [
            { date: series.releaseDate, label: null },
            ...series.seasons.map(s => ({ date: s.releaseDate, label: `Sezon ${s.season}` })),
            ...getEpisodeReleases(series)
        ];
        let best = null;
        candidates.forEach(c => {
            const d = parseLocalDate(c.date);
            if (d && d >= today && (!best || d < best.parsed)) best = { ...c, parsed: d };
        });
        if (best) {
            upcomingItems.push({
                ...series,
                releaseDate: best.date,
                releaseLabel: best.label,
                type: 'series',
                daysUntil: getDaysUntilRelease(best.date)
            });
        }
    });

    moviesData.forEach(movie => {
        const d = parseLocalDate(movie.releaseDate);
        if (d && d >= today) {
            upcomingItems.push({
                ...movie,
                type: 'movie',
                daysUntil: getDaysUntilRelease(movie.releaseDate)
            });
        }
    });

    upcomingItems.sort((a, b) => a.daysUntil - b.daysUntil);
    return upcomingItems;
}

function filterUpcomingContent(filter) {
    currentUpcomingFilter = filter;
    const allUpcoming = getUpcomingContent();
    if (filter === 'series') return allUpcoming.filter(item => item.type === 'series');
    if (filter === 'movies') return allUpcoming.filter(item => item.type === 'movie');
    return allUpcoming;
}

function getUpcomingTimeline() {
    const allUpcoming = getUpcomingContent();
    return {
        thisWeek: allUpcoming.filter(item => item.daysUntil <= 7).length,
        thisMonth: allUpcoming.filter(item => item.daysUntil > 7 && item.daysUntil <= 30).length,
        future: allUpcoming.filter(item => item.daysUntil > 30).length
    };
}

function renderUpcomingReleases() {
    const upcomingItems = filterUpcomingContent(currentUpcomingFilter);
    const timeline = getUpcomingTimeline();

    if (upcomingCount) upcomingCount.textContent = `${upcomingItems.length}`;
    if (thisWeekCount) thisWeekCount.textContent = timeline.thisWeek;
    if (thisMonthCount) thisMonthCount.textContent = timeline.thisMonth;
    if (futureCount) futureCount.textContent = timeline.future;

    upcomingFilterAll.classList.toggle('active', currentUpcomingFilter === 'all');
    upcomingFilterSeries.classList.toggle('active', currentUpcomingFilter === 'series');
    upcomingFilterMovies.classList.toggle('active', currentUpcomingFilter === 'movies');

    if (upcomingItems.length === 0) {
        if (upcomingList) upcomingList.classList.add('hidden');
        if (upcomingEmpty) upcomingEmpty.classList.remove('hidden');
        return;
    }

    if (upcomingList) upcomingList.classList.remove('hidden');
    if (upcomingEmpty) upcomingEmpty.classList.add('hidden');

    upcomingList.innerHTML = upcomingItems.map(item => {
        const badgeInfo = getReleaseBadgeInfo(item.releaseDate);
        const chips = (item.categories || [])
            .map(catId => categoriesData.find(c => c.id === catId))
            .filter(Boolean)
            .map(c => `<span class="meta-chip">${esc(c.name)}</span>`)
            .join('');
        const imageUrl = safeUrl(item.imageUrl);

        return `
            <div class="upcoming-card">
                <div class="upcoming-thumb">
                    ${imageUrl ? `<img src="${esc(imageUrl)}" alt="${esc(item.name)}" loading="lazy">` : `<div class="w-full h-full flex items-center justify-center text-[11px] text-white/50">Poster yok</div>`}
                    ${badgeInfo ? `<span class="badge-overlay"><span class="release-badge ${badgeInfo.class}" title="${esc(badgeInfo.fullText)}"><i class="fas fa-calendar-alt"></i> ${esc(badgeInfo.text)}</span></span>` : ''}
                </div>
                <div class="min-w-0">
                    <div class="flex items-center gap-2 mb-1">
                        <h3 class="text-base sm:text-lg font-semibold text-gray-900 dark:text-white truncate">${esc(item.name)}</h3>
                        <span class="px-2 py-0.5 text-xs font-medium rounded-full ${item.type === 'series' ? 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200' : 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200'}">${item.type === 'series' ? 'Dizi' : 'Film'}</span>
                    </div>
                    ${item.releaseLabel ? `<div class="text-sm text-gray-600 dark:text-gray-400"><i class="fas fa-layer-group mr-1"></i>${esc(item.releaseLabel)}</div>` : ''}
                    ${item.platform ? `<div class="text-sm text-gray-600 dark:text-gray-400"><i class="fas fa-tv mr-1"></i>${esc(item.platform)}</div>` : ''}
                    ${chips ? `<div class="meta-row">${chips}</div>` : ''}
                    ${item.description ? `<p class="upcoming-overview mt-2">${esc(item.description)}</p>` : ''}
                </div>
                <div class="upcoming-footer">
                    <div class="date"><i class="fas fa-calendar-alt"></i> ${esc(formatReleaseDate(item.releaseDate))}</div>
                    <div class="flex items-center gap-2">
                        ${item.imdbRating ? `<span class="pill-imdb"><i class="fas fa-star"></i>${esc(item.imdbRating)}</span>` : ''}
                        ${item.trailerUrl ? `<button class="trailer-btn" data-trailer-url="${esc(item.trailerUrl)}" data-title="${esc(item.name)}" title="Fragmanı İzle"><i class="fab fa-youtube mr-1"></i> İzle</button>` : ''}
                    </div>
                </div>
            </div>
        `;
    }).join('');
}
