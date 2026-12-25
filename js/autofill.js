// İzlek — Otomatik doldurma: TMDB, OMDb, CollectAPI, TVmaze.
// Dosyalar index.html içindeki sırayla, aynı global kapsamda yüklenir.

// =====================================================================
// Otomatik doldurma (TMDB, OMDb, TVmaze)
// =====================================================================
const TMDB_IMG = 'https://image.tmdb.org/t/p/';

function getApiKey(name) {
    try { return (localStorage.getItem(name) || '').trim(); } catch (_) { return ''; }
}

// Birincil + yedek TMDB anahtarı (yedek isteğe bağlı)
const TMDB_KEY_NAMES = ['tmdbKey', 'tmdbKey2'];

function getTmdbKeys() {
    const keys = TMDB_KEY_NAMES.map(getApiKey).filter(Boolean);
    return keys.filter((k, i) => keys.indexOf(k) === i); // aynı anahtar iki kez girilmişse tekile indir
}

function hasTmdbKey() {
    return getTmdbKeys().length > 0;
}

// Sorun çıkaran anahtar bir süre dinlendirilir; sonraki istekler önce sağlam olanı dener
const tmdbKeyCooldown = new Map(); // anahtar → bu zamana kadar (ms) sona kalan

function tmdbFailureCooldownMs(status) {
    if (status === 401 || status === 403) return 30 * 60 * 1000; // geçersiz/yetkisiz anahtar
    if (status === 429) return 60 * 1000;                       // istek sınırı
    return 20 * 1000;                                           // ağ / sunucu hatası
}

// Anahtar değiştiyse (ör. Ayarlar'dan kaydedildi) eski dinlendirmeleri sıfırla
function resetTmdbKeyCooldown() {
    tmdbKeyCooldown.clear();
    tmdbHostDownUntil = 0;
}

// TMDB bu süre içinde yanıt vermezse asılı kalmış sayılır ve yedek kaynağa geçilir
const TMDB_TIMEOUT_MS = 6000;
// Zaman aşımından sonra bu süre boyunca (yedek kaynak varsa) TMDB'yi hiç bekletmeden atla
let tmdbHostDownUntil = 0;

// İstek sınırı (429) veya geçici ağ hatalarında kısa bekleyip tekrar dener.
// options.timeoutMs verilirse yanıt gelmeyen (asılı kalan) istek iptal edilir ve err.timeout = true olur.
async function fetchJson(url, options, attempt = 0) {
    const { timeoutMs, ...fetchOptions } = options || {};
    const controller = timeoutMs ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    let res;
    try {
        res = await fetch(url, controller ? { ...fetchOptions, signal: controller.signal } : fetchOptions);
    } catch (networkError) {
        if (controller && controller.signal.aborted) {
            // Sunucu yanıt vermiyor: tekrar denemek yerine hemen bildir (yedek kaynağa geçilebilsin)
            const err = new Error('zaman aşımı');
            err.timeout = true;
            throw err;
        }
        if (attempt < 2) {
            await new Promise(r => setTimeout(r, 2500 * (attempt + 1)));
            return fetchJson(url, options, attempt + 1);
        }
        throw new Error('Bağlantı kurulamadı (internet veya istek sınırı).');
    } finally {
        if (timer) clearTimeout(timer);
    }
    if (res.status === 429 && attempt < 2) {
        await new Promise(r => setTimeout(r, 2500 * (attempt + 1)));
        return fetchJson(url, options, attempt + 1);
    }
    if (!res.ok) {
        const err = new Error('HTTP ' + res.status);
        err.status = res.status;
        try { err.body = (await res.text()).slice(0, 300); } catch (_) { /* gövde okunamadı */ }
        throw err;
    }
    return res.json();
}

// Tek bir anahtarla istek atar. retries=false ise 429/ağ hatasında beklemeden hemen hata verir
// (yedek anahtara geçilecekse vakit kaybetmemek için).
async function tmdbRequest(key, path, params = {}, retries = true) {
    const url = new URL('https://api.themoviedb.org/3' + path);
    Object.entries({ language: 'tr-TR', ...params }).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
    });
    const headers = { accept: 'application/json' };
    if (key.startsWith('eyJ')) headers.Authorization = 'Bearer ' + key;
    else url.searchParams.set('api_key', key);
    return fetchJson(url.toString(), { headers, timeoutMs: TMDB_TIMEOUT_MS }, retries ? 0 : 2);
}

function tmdbErrorMessage(err) {
    if (err.status === 401) return 'TMDB anahtarı geçersiz. Ayarlar\'dan kontrol et.';
    if (err.status === 429) return 'TMDB istek sınırı aşıldı, biraz sonra tekrar dene.';
    return 'TMDB\'ye ulaşılamadı (' + err.message + ').';
}

// 404 gibi "anahtarla ilgisi olmayan" hatalarda yedek anahtara geçilmez
function isTmdbKeyFailure(err) {
    const s = err && err.status;
    return !s || s === 401 || s === 403 || s === 429 || s >= 500;
}

// options.noRetry: son anahtarda da bekleyip tekrar denemez (başka bir yedek kaynak varsa vakit kaybetmemek için)
async function tmdbFetch(path, params = {}, options = {}) {
    const all = getTmdbKeys();
    if (!all.length) throw new Error('TMDB anahtarı yok');
    // Yakın zamanda zaman aşımına uğradıysa ve yedek kaynak varsa tekrar bekletme
    if (options.noRetry && Date.now() < tmdbHostDownUntil) throw new Error(tmdbErrorMessage({ message: 'zaman aşımı' }));
    // Dinlenmede olmayanlar önce, sonra (son çare olarak) dinlenmedekiler
    const now = Date.now();
    const healthy = all.filter(k => (tmdbKeyCooldown.get(k) || 0) <= now);
    const resting = all.filter(k => !healthy.includes(k));
    const order = [...healthy, ...resting];

    let lastErr;
    for (let i = 0; i < order.length; i++) {
        const key = order[i];
        const isLast = i === order.length - 1;
        try {
            const data = await tmdbRequest(key, path, params, isLast && !options.noRetry);
            tmdbKeyCooldown.delete(key);
            tmdbHostDownUntil = 0;
            return data;
        } catch (err) {
            lastErr = err;
            if (err.timeout) {
                // Sunucu asılı: diğer anahtar da aynı sunucuya gidecek, boşuna bekleme
                tmdbHostDownUntil = Date.now() + 20 * 1000;
                break;
            }
            if (!isTmdbKeyFailure(err)) break;
            tmdbKeyCooldown.set(key, Date.now() + tmdbFailureCooldownMs(err.status));
        }
    }
    throw new Error(tmdbErrorMessage(lastErr));
}

function normalizeTitle(value) {
    return trLower(value)
        .normalize('NFD').replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9ğüşöçı]+/g, ' ')
        .trim();
}

// --- Tür → kategori/etiket eşleme ---
const GENRE_ALIASES = {
    'suc': ['polisiye', 'suç'], 'suç': ['polisiye', 'suç'], 'crime': ['polisiye', 'suç'],
    'fantazi': ['fantastik'], 'fantasy': ['fantastik'],
    'bilim kurgu': ['bilim kurgu'], 'science fiction': ['bilim kurgu'], 'science-fiction': ['bilim kurgu'], 'sci fi': ['bilim kurgu'],
    'action': ['aksiyon'], 'adventure': ['macera'], 'comedy': ['komedi'], 'drama': ['dram'],
    'horror': ['korku'], 'war': ['savaş'], 'politik': ['politik'], 'history': ['tarih'],
    'documentary': ['belgesel'], 'thriller': ['gerilim'], 'mystery': ['gizem'], 'gizem': ['gizem'],
    'anime': ['anime'], 'supernatural': ['paranormal'], 'romance': ['romantik'], 'romantik': ['romantik'],
    'family': ['aile'], 'animation': ['animasyon'], 'music': ['müzik'], 'western': ['western', 'vahşi batı']
};

function genreCandidates(genreName) {
    const parts = String(genreName || '').split(/&|,|\//).map(p => trLower(p).replace(/-/g, ' ').trim()).filter(Boolean);
    const out = new Set();
    parts.forEach(p => {
        out.add(p);
        (GENRE_ALIASES[p] || []).forEach(a => out.add(a));
    });
    return Array.from(out);
}

function matchGenres(genres, options = {}) {
    const categoryIds = new Set();
    const tagNames = new Set();
    const catByName = new Map(categoriesData.map(c => [trLower(c.name).replace(/-/g, ' '), c.id]));
    const allTags = new Set([
        ...tagsData.map(t => t.name),
        ...seriesData.flatMap(s => s.tags || []),
        ...moviesData.flatMap(m => m.tags || [])
    ]);
    const tagByName = new Map(Array.from(allTags).map(t => [trLower(t), t]));

    (genres || []).forEach(g => {
        genreCandidates(g).forEach(candidate => {
            if (catByName.has(candidate)) categoryIds.add(catByName.get(candidate));
            else if (tagByName.has(candidate)) tagNames.add(tagByName.get(candidate));
        });
    });

    const countries = (options.countries || []).map(c => String(c).toUpperCase());
    if (countries.includes('TR') && catByName.has('yerli')) categoryIds.add(catByName.get('yerli'));
    const isAnimation = (genres || []).some(g => /animasyon|animation|anime/i.test(g));
    if (isAnimation && countries.includes('JP') && catByName.has('anime')) categoryIds.add(catByName.get('anime'));

    return { categoryIds: Array.from(categoryIds), tagNames: Array.from(tagNames) };
}

// --- Platform eşleme ---
function mapPlatformName(name) {
    const n = trLower(name);
    if (!n) return '';
    if (n.includes('netflix')) return 'Netflix';
    if (n.includes('amazon') || n.includes('prime video')) return 'Amazon Prime';
    if (n.includes('disney')) return 'Disney+';
    if (n.includes('hbo') || n === 'max') return 'HBO Max';
    if (n.includes('blutv')) return 'BluTV';
    if (n.includes('exxen')) return 'Exxen';
    if (n.includes('gain')) return 'Gain';
    if (n.includes('tabii')) return 'Tabii';
    if (n === 'tod' || n.includes('tod tv')) return 'TOD';
    if (n.includes('apple')) return 'Apple TV+';
    return name;
}

function pickPlatform(details) {
    const providers = details['watch/providers'] && details['watch/providers'].results;
    const tr = providers && providers.TR;
    const list = tr && (tr.flatrate || tr.ads || tr.free);
    if (list && list.length) {
        const sorted = [...list].sort((a, b) => (a.display_priority || 99) - (b.display_priority || 99));
        return mapPlatformName(sorted[0].provider_name);
    }
    const network = details.networks && details.networks[0];
    return network ? mapPlatformName(network.name) : '';
}

// Türkiye'deki tüm yayın seçenekleri: abonelik (flatrate/ads/free), kiralık, satın alma
function pickProviders(details) {
    const results = details['watch/providers'] && details['watch/providers'].results;
    const tr = results && results.TR;
    if (!tr) return null;
    const names = list => (list || [])
        .slice()
        .sort((a, b) => (a.display_priority || 99) - (b.display_priority || 99))
        .map(p => mapPlatformName(p.provider_name))
        .filter(Boolean);
    return normalizeProviders({
        flatrate: [...names(tr.flatrate), ...names(tr.ads), ...names(tr.free)],
        rent: names(tr.rent),
        buy: names(tr.buy)
    });
}

// --- Fragman seçimi ---
function pickTrailer(videos) {
    const list = (videos && videos.results) || [];
    const scored = list
        .filter(v => v.site === 'YouTube' && v.key)
        .map(v => {
            let score = 0;
            if (v.type === 'Trailer') score += 4;
            else if (v.type === 'Teaser') score += 2;
            if (v.official) score += 1;
            if (v.iso_639_1 === 'tr') score += 3;
            else if (v.iso_639_1 === 'en') score += 1;
            return { v, score, date: getTimestamp(v.published_at) };
        })
        .sort((a, b) => (b.score - a.score) || (a.date - b.date));
    return scored.length ? 'https://www.youtube.com/watch?v=' + scored[0].v.key : '';
}

function pickTrReleaseDate(details) {
    const results = details.release_dates && details.release_dates.results;
    const tr = results && results.find(r => r.iso_3166_1 === 'TR');
    if (tr && tr.release_dates && tr.release_dates.length) {
        const preferred = tr.release_dates.find(r => r.type === 3) || tr.release_dates.find(r => r.type === 4) || tr.release_dates[0];
        if (preferred && preferred.release_date) return preferred.release_date.slice(0, 10);
    }
    return details.release_date || '';
}

async function fetchOmdbRating(imdbId) {
    const key = getApiKey('omdbKey');
    if (!key || !imdbId) return null;
    try {
        const data = await fetchJson(`https://www.omdbapi.com/?i=${encodeURIComponent(imdbId)}&apikey=${encodeURIComponent(key)}`);
        const rating = parseFloat(data && data.imdbRating);
        return Number.isFinite(rating) ? rating : null;
    } catch (_) {
        return null;
    }
}

// --- Arama ---
async function searchTvmaze(query) {
    const data = await fetchJson('https://api.tvmaze.com/search/shows?q=' + encodeURIComponent(query));
    return (data || []).slice(0, 8).map(({ show }) => ({
        source: 'tvmaze',
        id: show.id,
        title: show.name,
        originalTitle: '',
        year: (show.premiered || '').slice(0, 4),
        poster: show.image ? safeUrl(show.image.medium) : '',
        overview: stripHtml(show.summary)
    }));
}

// --- OMDb (filmler için yedek kaynak; anahtar Ayarlar'dan eklenir) ---
const OMDB_COUNTRY_CODES = {
    'turkey': 'TR', 'türkiye': 'TR', 'japan': 'JP', 'united states': 'US', 'usa': 'US',
    'united kingdom': 'GB', 'uk': 'GB', 'south korea': 'KR', 'france': 'FR', 'germany': 'DE'
};

function omdbCountryCodes(value) {
    return String(value || '').split(',').map(s => OMDB_COUNTRY_CODES[s.trim().toLowerCase()]).filter(Boolean);
}

// "16 Jul 2010" → "2010-07-16"
function parseOmdbDate(value) {
    const m = String(value || '').match(/^(\d{1,2}) ([A-Za-z]{3}) (\d{4})$/);
    if (!m) return '';
    const month = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(m[2].toLowerCase());
    return month < 0 ? '' : `${m[3]}-${String(month + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

async function omdbRequest(params) {
    const key = getApiKey('omdbKey');
    if (!key) throw new Error('OMDb anahtarı yok');
    const url = new URL('https://www.omdbapi.com/');
    Object.entries({ ...params, apikey: key }).forEach(([k, v]) => url.searchParams.set(k, v));
    try {
        return await fetchJson(url.toString(), { timeoutMs: 8000 });
    } catch (err) {
        if (err.status === 401) throw new Error('OMDb anahtarı geçersiz veya günlük istek limiti doldu.');
        throw new Error('OMDb\'ye ulaşılamadı (' + err.message + ').');
    }
}

async function searchOmdb(query) {
    const data = await omdbRequest({ s: query, type: 'movie' });
    if (!data || data.Response !== 'True') {
        if (data && /not found|too many/i.test(data.Error || '')) return [];
        throw new Error('OMDb: ' + ((data && data.Error) || 'yanıt alınamadı'));
    }
    return (data.Search || []).slice(0, 8).map(m => mapOmdbSearchItem(m, 'omdb'));
}

// OMDb ve CollectAPI (OMDb verisini sarmalar) aynı kayıt biçimini kullanır
function mapOmdbSearchItem(m, source) {
    return {
        source,
        id: m.imdbID,
        title: m.Title,
        originalTitle: '',
        year: String(m.Year || '').slice(0, 4),
        poster: m.Poster && m.Poster !== 'N/A' ? safeUrl(m.Poster) : '',
        overview: ''
    };
}

function mapOmdbRecord(d, imdbId, source) {
    const clean = v => (v && v !== 'N/A') ? String(v) : '';
    const rating = parseFloat(d.imdbRating);
    return {
        source,
        imdbId: d.imdbID || imdbId,
        name: clean(d.Title),
        originalName: clean(d.Title),
        description: clean(d.Plot),
        imageUrl: safeUrl(clean(d.Poster)),
        imdbRating: Number.isFinite(rating) ? rating : null,
        trailerUrl: '',
        releaseDate: parseOmdbDate(d.Released),
        platform: '',
        genres: clean(d.Genre) ? clean(d.Genre).split(',').map(s => s.trim()).filter(Boolean) : [],
        countries: omdbCountryCodes(d.Country),
        seasons: []
    };
}

async function fetchOmdbDetails(imdbId) {
    const d = await omdbRequest({ i: imdbId, plot: 'full' });
    if (!d || d.Response !== 'True') throw new Error('OMDb: ' + ((d && d.Error) || 'yanıt alınamadı'));
    return mapOmdbRecord(d, imdbId, 'omdb');
}

// --- CollectAPI IMDB API (OMDb verisi; ücretsiz planda ayda 1.000 istek) ---
// minimal=true: sunucu tarafı "type" süzgeci ve content-type başlığı olmadan, yalnızca anahtar + sorgu ile istek
async function collectRequest(endpoint, params, minimal = false) {
    const key = getApiKey('collectKey').replace(/^apikey\s+/i, ''); // başında "apikey" ile yapıştırılmış olabilir
    if (!key) throw new Error('CollectAPI anahtarı yok');
    const url = new URL('https://api.collectapi.com/imdb/' + endpoint);
    Object.entries(params).forEach(([k, v]) => {
        if (minimal && k === 'type') return;
        if (v !== undefined && v !== '') url.searchParams.set(k, v);
    });
    const headers = { authorization: 'apikey ' + key };
    if (!minimal) headers['content-type'] = 'application/json';
    let data;
    try {
        data = await fetchJson(url.toString(), { headers, timeoutMs: 8000 });
    } catch (err) {
        if (err.status === 401 || err.status === 403) throw new Error('CollectAPI anahtarı geçersiz veya aylık istek limiti doldu.');
        // Sunucu hatasında bir kez sade istekle dene (kimi sunucular fazladan parametre/başlıkta takılabiliyor)
        if (err.status >= 500 && !minimal) return collectRequest(endpoint, params, true);
        // Sunucunun kendi hata mesajını göster (JSON ise "message" alanı, değilse düz metin)
        let detail = '';
        if (err.body) {
            try { const j = JSON.parse(err.body); detail = String(j.message || j.error || j.msg || '').trim(); } catch (_) { detail = String(err.body).replace(/<[^>]+>/g, ' ').trim(); }
        }
        throw new Error('CollectAPI\'ye ulaşılamadı (' + err.message + (detail ? ': ' + detail.slice(0, 120) : '') + ').');
    }
    if (!data || data.success === false) throw new Error('CollectAPI: ' + ((data && data.message) || 'yanıt alınamadı'));
    return data;
}

async function searchCollect(kind, query) {
    const wanted = kind === 'series' ? 'series' : 'movie';
    const data = await collectRequest('imdbSearchByName', { query, type: wanted });
    const list = Array.isArray(data.result) ? data.result : [];
    // Sunucu "type" süzgecini uygulamadıysa (sade istek) burada ayıkla
    return list.filter(m => !m.Type || m.Type === wanted).slice(0, 8).map(m => mapOmdbSearchItem(m, 'collect'));
}

async function fetchCollectDetails(imdbId) {
    const data = await collectRequest('imdbSearchById', { movieId: imdbId });
    const d = data.result;
    if (!d || Array.isArray(d) || d.Response === 'False') throw new Error('CollectAPI: kayıt bulunamadı');
    return mapOmdbRecord(d, imdbId, 'collect');
}

// TMDB yanıt vermezse sırayla denenecek yedek kaynaklar:
// diziler: TVmaze → CollectAPI, filmler: OMDb → CollectAPI (anahtarı kayıtlı olanlar)
function fallbackSources(kind) {
    const list = [];
    if (kind === 'series') list.push('tvmaze');
    if (kind === 'movie' && getApiKey('omdbKey')) list.push('omdb');
    if (getApiKey('collectKey')) list.push('collect');
    return list;
}

function hasFallbackSource(kind) {
    return fallbackSources(kind).length > 0;
}

function searchFromSource(source, kind, query) {
    if (source === 'tvmaze') return searchTvmaze(query);
    if (source === 'omdb') return searchOmdb(query);
    return searchCollect(kind, query);
}

function detailsFromSource(source, id) {
    if (source === 'tvmaze') return fetchTvmazeDetails(id);
    if (source === 'omdb') return fetchOmdbDetails(id);
    return fetchCollectDetails(id);
}

// Kaynakları sırayla dener: sonuç veren ilkini döndürür; hepsi boşsa [], hepsi hata verdiyse son hata
async function searchFallback(kind, query) {
    let lastErr = null, anyEmpty = false;
    for (const source of fallbackSources(kind)) {
        try {
            const results = await searchFromSource(source, kind, query);
            if (results.length) return results;
            anyEmpty = true;
        } catch (err) {
            lastErr = err;
        }
    }
    if (anyEmpty || !lastErr) return [];
    throw lastErr;
}

function fallbackSourceName(source) {
    return { omdb: 'OMDb', collect: 'CollectAPI' }[source] || 'TVmaze';
}

async function searchTitles(kind, query) {
    if (hasTmdbKey()) {
        try {
            // Yedek kaynak varsa TMDB'de gereksiz beklenmez
            const data = await tmdbFetch(kind === 'series' ? '/search/tv' : '/search/movie', { query, include_adult: 'false' }, { noRetry: hasFallbackSource(kind) });
            return (data.results || []).slice(0, 8).map(r => ({
                source: 'tmdb',
                id: r.id,
                title: kind === 'series' ? r.name : r.title,
                originalTitle: kind === 'series' ? r.original_name : r.original_title,
                year: ((kind === 'series' ? r.first_air_date : r.release_date) || '').slice(0, 4),
                poster: r.poster_path ? TMDB_IMG + 'w92' + r.poster_path : '',
                overview: r.overview || ''
            }));
        } catch (err) {
            if (!hasFallbackSource(kind)) throw err;
            // TMDB (tüm anahtarlar) yanıt vermedi: yedek kaynağa düş
            try {
                const results = await searchFallback(kind, query);
                results.forEach(r => { r.fallback = true; });
                return results;
            } catch (_) {
                throw err; // yedek de çalışmadıysa asıl TMDB hatasını göster
            }
        }
    }
    if (hasFallbackSource(kind)) return searchFallback(kind, query);
    throw new Error('Film araması için TMDB anahtarı gerekli. Sağ üstteki ⚙ Ayarlar\'dan ekleyebilirsin (ücretsiz).');
}

function stripHtml(html) {
    const div = document.createElement('div');
    div.innerHTML = String(html || '');
    return (div.textContent || '').trim();
}

// --- Detaylar: formda kullanılacak ortak yapı ---
async function fetchTitleDetails(kind, result) {
    if (['tvmaze', 'omdb', 'collect'].includes(result.source)) return detailsFromSource(result.source, result.id);
    try {
        return await fetchTmdbTitleDetails(kind, result);
    } catch (err) {
        if (!hasFallbackSource(kind)) throw err;
        // TMDB yanıt vermedi: başlığı adından yedek kaynaklarda sırayla bulup oradan doldur
        const names = [result.originalTitle, result.title].filter(Boolean);
        const wanted = names.map(normalizeTitle);
        if (names.length) {
            for (const source of fallbackSources(kind)) {
                try {
                    const found = await searchFromSource(source, kind, names[0]);
                    const match = found.find(r => wanted.includes(normalizeTitle(r.title)));
                    if (!match) continue;
                    const info = await detailsFromSource(source, match.id);
                    info.fallback = true;
                    return info;
                } catch (_) { /* sıradaki kaynağı dene */ }
            }
        }
        throw err; // güvenli eşleşme yoksa asıl TMDB hatasını göster
    }
}

async function fetchTmdbTitleDetails(kind, result) {
    const path = kind === 'series' ? `/tv/${result.id}` : `/movie/${result.id}`;
    const append = kind === 'series'
        ? 'videos,external_ids,watch/providers,keywords'
        : 'videos,external_ids,watch/providers,release_dates,keywords';
    const d = await tmdbFetch(path, { append_to_response: append, include_video_language: 'tr,en,null' }, { noRetry: hasFallbackSource(kind) });

    let description = d.overview || '';
    if (!description) {
        try {
            const en = await tmdbFetch(path, { language: 'en-US' });
            description = en.overview || '';
        } catch (_) {}
    }

    const imdbId = (d.external_ids && d.external_ids.imdb_id) || d.imdb_id || '';
    let rating = await fetchOmdbRating(imdbId);
    if (rating === null && d.vote_count > 10 && d.vote_average) rating = Math.round(d.vote_average * 10) / 10;

    const genres = (d.genres || []).map(g => g.name);
    const countries = kind === 'series'
        ? (d.origin_country || [])
        : (d.production_countries || []).map(c => c.iso_3166_1).concat(d.origin_country || []);

    const info = {
        source: 'tmdb',
        tmdbId: d.id,
        tmdbType: kind === 'series' ? 'tv' : 'movie',
        imdbId,
        name: kind === 'series' ? d.name : d.title,
        originalName: kind === 'series' ? d.original_name : d.original_title,
        description,
        imageUrl: d.poster_path ? TMDB_IMG + 'w500' + d.poster_path : '',
        imdbRating: rating,
        trailerUrl: pickTrailer(d.videos),
        releaseDate: kind === 'series' ? (d.first_air_date || '') : pickTrReleaseDate(d),
        platform: pickPlatform(d),
        providers: pickProviders(d),
        runtime: normalizeRuntime(kind === 'series'
            ? (Array.isArray(d.episode_run_time) ? d.episode_run_time[0] : null)
            : d.runtime),
        genres,
        countries,
        facts: categoryFacts(kind, d),
        status: d.status || '',
        collection: kind === 'movie' ? (d.belongs_to_collection ? { id: d.belongs_to_collection.id, name: collectionTitle(d.belongs_to_collection.name) } : { id: 0 }) : undefined,
        seasons: []
    };

    if (kind === 'series') {
        info.seasons = (d.seasons || [])
            .filter(s => s.season_number > 0 && (s.episode_count > 0 || s.air_date))
            .map(s => ({ season: s.season_number, totalEpisodes: s.episode_count || 0, releaseDate: s.air_date || null }));
        // Yayınlanacak bir sonraki bölüm yeni bir sezonun başlangıcıysa tarihini sezona yaz
        const next = d.next_episode_to_air;
        if (next && next.air_date) {
            info.nextEpisode = { season: next.season_number, episode: next.episode_number, name: next.name || '', date: next.air_date };
            const season = info.seasons.find(s => s.season === next.season_number);
            if (season && next.episode_number === 1) season.releaseDate = next.air_date;
        }
        if (!info.trailerUrl) {
            try {
                const vids = await tmdbFetch(`${path}/videos`, { language: 'en-US' });
                info.trailerUrl = pickTrailer(vids);
            } catch (_) {}
        }
    }
    return info;
}

async function fetchTvmazeDetails(id) {
    const [show, episodes, seasons] = await Promise.all([
        fetchJson(`https://api.tvmaze.com/shows/${id}`),
        fetchJson(`https://api.tvmaze.com/shows/${id}/episodes`).catch(() => []),
        fetchJson(`https://api.tvmaze.com/shows/${id}/seasons`).catch(() => [])
    ]);
    const counts = {};
    (episodes || []).forEach(ep => { if (ep.season > 0) counts[ep.season] = (counts[ep.season] || 0) + 1; });
    const seasonList = (seasons || []).filter(s => s.number > 0).map(s => ({
        season: s.number,
        totalEpisodes: Math.max(counts[s.number] || 0, s.episodeOrder || 0),
        releaseDate: s.premiereDate || null
    })).filter(s => s.totalEpisodes > 0 || s.releaseDate);

    const channel = show.webChannel ? show.webChannel.name : (show.network ? show.network.name : '');
    const country = (show.network && show.network.country && show.network.country.code) ||
        (show.webChannel && show.webChannel.country && show.webChannel.country.code) || '';
    const imdbId = show.externals && show.externals.imdb;
    let rating = await fetchOmdbRating(imdbId);
    if (rating === null && show.rating && show.rating.average) rating = show.rating.average;

    return {
        source: 'tvmaze',
        tvmazeId: show.id,
        imdbId: imdbId || '',
        name: show.name,
        originalName: show.name,
        description: stripHtml(show.summary),
        imageUrl: show.image ? safeUrl(show.image.original || show.image.medium) : '',
        imdbRating: rating,
        trailerUrl: '',
        releaseDate: show.premiered || '',
        platform: mapPlatformName(channel),
        genres: show.genres || [],
        countries: country ? [country] : [],
        status: show.status || '',
        seasons: seasonList
    };
}

// --- Form entegrasyonu ---
const autoFillState = {
    series: { extras: {}, timer: null, requestSeq: 0, lastQuery: '' },
    movie: { extras: {}, timer: null, requestSeq: 0, lastQuery: '' }
};

function autoFillEls(kind) {
    const prefix = kind === 'series' ? 'series' : 'movie';
    return {
        name: document.getElementById(prefix + 'Name'),
        status: document.getElementById(kind + 'AutoFillStatus'),
        results: document.getElementById(kind + 'AutoFillResults'),
        trailer: document.getElementById(prefix + 'TrailerUrl'),
        rating: document.getElementById(prefix + 'ImdbRating'),
        description: document.getElementById(prefix + 'Description'),
        image: document.getElementById(prefix + 'ImageUrl'),
        release: document.getElementById(prefix + 'ReleaseDate'),
        preview: document.getElementById(prefix + 'ImagePreview'),
        categorySelector: prefix === 'series' ? 'seriesCategorySelector' : 'movieCategorySelector',
        tagsContainer: prefix + 'TagsContainer'
    };
}

function setAutoFillStatus(kind, message, isError) {
    const el = autoFillEls(kind).status;
    if (!el) return;
    el.innerHTML = message || '';
    el.classList.toggle('error', !!isError);
}

function hideAutoFillResults(kind) {
    const el = autoFillEls(kind).results;
    if (el) {
        el.classList.add('hidden');
        el.innerHTML = '';
    }
}

function resetAutoFill(kind) {
    const state = autoFillState[kind];
    state.extras = {};
    state.lastQuery = '';
    clearTimeout(state.timer);
    state.requestSeq++;
    hideAutoFillResults(kind);
    const els = autoFillEls(kind);
    const hint = hasTmdbKey() || hasFallbackSource(kind)
        ? '<i class="fas fa-magic mr-1"></i>Adını yaz, çıkan listeden seç: bilgiler otomatik dolar.'
        : '<i class="fas fa-info-circle mr-1"></i>Otomatik doldurma için <button type="button" class="helper-link" data-open-settings>TMDB anahtarı ekle</button>.';
    setAutoFillStatus(kind, hint);
    document.querySelectorAll(`#${kind === 'series' ? 'seriesForm' : 'movieForm'} .form-group.autofilled`).forEach(g => g.classList.remove('autofilled'));
    updateImagePreview(els.image, els.preview);
}

function getAutoFillExtras(kind) {
    return { ...(autoFillState[kind] ? autoFillState[kind].extras : {}) };
}

function updateImagePreview(input, preview) {
    if (!input || !preview) return;
    const url = safeUrl(input.value);
    markPreviewBroken(preview, false);
    if (url) {
        preview.src = url;
        preview.classList.remove('hidden');
    } else {
        preview.removeAttribute('src');
        preview.classList.add('hidden');
    }
}

async function runAutoFillSearch(kind, query, { immediate } = {}) {
    const state = autoFillState[kind];
    const q = String(query || '').trim();
    if (q.length < 2) {
        hideAutoFillResults(kind);
        return;
    }
    if (!immediate && q === state.lastQuery) return;
    state.lastQuery = q;
    const seq = ++state.requestSeq;
    setAutoFillStatus(kind, '<i class="fas fa-spinner fa-spin mr-1"></i>İnternette aranıyor...');

    try {
        const results = await searchTitles(kind, q);
        if (seq !== state.requestSeq) return;
        renderAutoFillResults(kind, results);
        if (results.length === 0) setAutoFillStatus(kind, 'Sonuç bulunamadı. Farklı yazmayı veya orijinal adını denemeyi deneyebilirsin.');
        else setAutoFillStatus(kind, results[0].fallback
            ? 'TMDB şu an yanıt vermedi, yedek kaynak ' + fallbackSourceName(results[0].source) + ' kullanıldı. Doğru olanı seç. (Açıklama İngilizce, fragman yok.)'
            : results[0].source !== 'tmdb'
                ? 'Doğru olanı seç. (' + fallbackSourceName(results[0].source) + ' kaynağı: açıklama İngilizce, fragman yok. TMDB anahtarı eklersen hepsi Türkçe gelir.)'
                : 'Doğru olanı seç, bilgiler otomatik dolsun.');
    } catch (err) {
        if (seq !== state.requestSeq) return;
        hideAutoFillResults(kind);
        setAutoFillStatus(kind, esc(err.message), true);
    }
}

function renderAutoFillResults(kind, results) {
    const el = autoFillEls(kind).results;
    if (!el) return;
    if (!results.length) {
        hideAutoFillResults(kind);
        return;
    }
    el.innerHTML = results.map((r, i) => `
        <button type="button" class="autofill-result" data-index="${i}">
            ${r.poster ? `<img src="${esc(r.poster)}" alt="" loading="lazy">` : '<span class="noposter"><i class="fas fa-image"></i></span>'}
            <span class="min-w-0">
                <span class="title block">${esc(r.title)}${r.year ? ` <span class="sub">(${esc(r.year)})</span>` : ''}</span>
                ${r.originalTitle && r.originalTitle !== r.title ? `<span class="sub block">${esc(r.originalTitle)}</span>` : ''}
                ${r.overview ? `<span class="overview">${esc(r.overview)}</span>` : ''}
            </span>
        </button>
    `).join('');
    el.classList.remove('hidden');
    el.querySelectorAll('.autofill-result').forEach(btn => {
        btn.addEventListener('click', () => applyAutoFillResult(kind, results[Number(btn.getAttribute('data-index'))]));
    });
}

function markAutofilled(input) {
    const group = input && input.closest('.form-group');
    if (group) group.classList.add('autofilled');
}

async function applyAutoFillResult(kind, result) {
    const state = autoFillState[kind];
    const seq = ++state.requestSeq;
    hideAutoFillResults(kind);
    setAutoFillStatus(kind, `<i class="fas fa-spinner fa-spin mr-1"></i>"${esc(result.title)}" bilgileri getiriliyor...`);

    let info;
    try {
        info = await fetchTitleDetails(kind, result);
    } catch (err) {
        if (seq === state.requestSeq) setAutoFillStatus(kind, esc(err.message), true);
        return;
    }
    if (seq !== state.requestSeq) return;

    const els = autoFillEls(kind);
    const setField = (input, value) => {
        if (!input || value === undefined || value === null || value === '') return false;
        input.value = value;
        markAutofilled(input);
        return true;
    };

    setField(els.name, info.name);
    setField(els.description, info.description);
    setField(els.image, info.imageUrl);
    setField(els.rating, info.imdbRating != null ? info.imdbRating : '');
    setField(els.release, info.releaseDate);
    const trailerFilled = setField(els.trailer, info.trailerUrl);
    updateImagePreview(els.image, els.preview);

    if (info.platform) {
        const platformId = kind === 'series' ? 'seriesPlatform' : 'moviePlatform';
        setPlatformValue(platformId, info.platform);
        markAutofilled(document.getElementById(platformId));
    }

    // Kategoriler ve etiketler: mevcut seçime ekle
    const matched = categoriesForInfo(kind, info);
    const currentCats = getSelectedCategories(els.categorySelector);
    setSelectedCategories(els.categorySelector, Array.from(new Set([...currentCats, ...matched.categoryIds])));
    const container = document.getElementById(els.tagsContainer);
    const input = container.querySelector('.tag-input');
    matched.tagNames.forEach(tag => {
        const exists = Array.from(container.querySelectorAll('.tag')).some(t => t.getAttribute('data-tag') === tag);
        if (!exists) container.insertBefore(createTagElement(tag, container, true), input);
    });

    if (kind === 'series' && info.seasons.length) mergeSeasonsIntoForm(info.seasons);

    state.extras = {
        runtime: normalizeRuntime(info.runtime) || undefined,
        providers: info.providers || undefined,
        providersAt: info.providers ? new Date().toISOString() : undefined,
        nextEpisode: info.nextEpisode || undefined,
        collection: info.collection || undefined,
        tmdbId: info.tmdbId || undefined,
        tmdbType: info.tmdbType || undefined,
        tvmazeId: info.tvmazeId || undefined,
        imdbId: info.imdbId || undefined,
        originalName: info.originalName || undefined
    };
    Object.keys(state.extras).forEach(k => state.extras[k] === undefined && delete state.extras[k]);

    const notes = [];
    if (!trailerFilled) notes.push('fragman bulunamadı (<button type="button" class="helper-link" data-helper="youtube" data-kind="' + kind + '">YouTube\'da ara</button>)');
    if (matched.categoryIds.length === 0 && info.genres.length) notes.push('türler (' + esc(info.genres.join(', ')) + ') mevcut kategorilerinle eşleşmedi');
    setAutoFillStatus(kind, '<i class="fas fa-check-circle text-green-500 mr-1"></i>Bilgiler dolduruldu. Kontrol edip Kaydet\'e bas.' +
        (notes.length ? '<br><span class="opacity-80">Not: ' + notes.join('; ') + '.</span>' : ''));
}

// TMDB sezonlarını formdaki sezonlarla birleştir (izlenen bölümler korunur)
function mergeSeasonsIntoForm(fetchedSeasons) {
    const container = document.getElementById('seasonsContainer');
    const rows = Array.from(container.querySelectorAll('.season-form-item'));
    // Ekleme modunda boş varsayılan satırı kaldır
    rows.forEach(row => {
        const total = row.querySelector('.season-total-episodes').value;
        const watched = toInt(row.querySelector('.season-watched-episodes').value);
        if (!row.getAttribute('data-season-id') && !total && !watched) row.remove();
    });

    fetchedSeasons.forEach(fs => {
        const existing = Array.from(container.querySelectorAll('.season-form-item'))
            .find(row => toInt(row.querySelector('.season-number').value) === fs.season);
        if (existing) {
            const totalInput = existing.querySelector('.season-total-episodes');
            const watched = toInt(existing.querySelector('.season-watched-episodes').value);
            if (fs.totalEpisodes > 0) totalInput.value = Math.max(fs.totalEpisodes, watched);
            if (fs.releaseDate) existing.setAttribute('data-release-date', fs.releaseDate);
        } else {
            container.appendChild(createSeasonFormRow({
                season: fs.season,
                totalEpisodes: fs.totalEpisodes || '',
                watchedEpisodes: 0,
                releaseDate: fs.releaseDate
            }));
        }
    });

    // Sezon numarasına göre sırala
    Array.from(container.querySelectorAll('.season-form-item'))
        .sort((a, b) => toInt(a.querySelector('.season-number').value) - toInt(b.querySelector('.season-number').value))
        .forEach(row => container.appendChild(row));
    if (!container.querySelector('.season-form-item')) container.appendChild(createSeasonFormRow({ season: 1 }));
}

function setupAutoFill() {
    ['series', 'movie'].forEach(kind => {
        const els = autoFillEls(kind);
        const state = autoFillState[kind];

        els.name.addEventListener('input', () => {
            clearTimeout(state.timer);
            state.timer = setTimeout(() => runAutoFillSearch(kind, els.name.value), 450);
        });
        els.name.addEventListener('keydown', e => {
            if (e.key === 'Escape' && !els.results.classList.contains('hidden')) {
                e.stopPropagation();
                hideAutoFillResults(kind);
            } else if (e.key === 'ArrowDown') {
                const first = els.results.querySelector('.autofill-result');
                if (first) { e.preventDefault(); first.focus(); }
            }
        });
        els.results.addEventListener('keydown', e => {
            const current = document.activeElement;
            if (!current || !current.classList.contains('autofill-result')) return;
            if (e.key === 'ArrowDown' && current.nextElementSibling) { e.preventDefault(); current.nextElementSibling.focus(); }
            if (e.key === 'ArrowUp') { e.preventDefault(); (current.previousElementSibling || els.name).focus(); }
            if (e.key === 'Escape') { e.stopPropagation(); hideAutoFillResults(kind); els.name.focus(); }
        });
        els.image.addEventListener('input', () => updateImagePreview(els.image, els.preview));
        els.preview.addEventListener('error', () => els.preview.classList.add('hidden'));
    });

    document.addEventListener('click', e => {
        const target = e.target;
        if (!(target instanceof Element)) return;

        const searchBtn = target.closest('.autofill-search-btn');
        if (searchBtn) {
            const kind = searchBtn.getAttribute('data-kind');
            runAutoFillSearch(kind, autoFillEls(kind).name.value, { immediate: true });
            return;
        }

        if (target.closest('[data-open-settings]')) {
            // Bilgi pencerelerinden gelindiyse onlar kapanır (ekleme formu açık kalır)
            const from = target.closest('#shareModal, #cardDetailModal, #recsModal');
            if (from) closeModal(from);
            openSettingsModal();
            return;
        }

        const helper = target.closest('.helper-link[data-helper]');
        if (helper) {
            const kind = helper.getAttribute('data-kind');
            const name = autoFillEls(kind).name.value.trim();
            if (!name) { alert('Önce adını yaz.'); return; }
            const q = encodeURIComponent(name + (helper.getAttribute('data-helper') === 'youtube' ? ' fragman' : ' poster'));
            const url = helper.getAttribute('data-helper') === 'youtube'
                ? 'https://www.youtube.com/results?search_query=' + q
                : 'https://www.google.com/search?tbm=isch&q=' + q;
            window.open(url, '_blank', 'noopener');
            return;
        }

        // Sonuç listesi dışına tıklanınca kapat
        ['series', 'movie'].forEach(kind => {
            const group = autoFillEls(kind).name.closest('.autofill-group');
            if (group && !group.contains(target)) hideAutoFillResults(kind);
        });
    });
}

// --- Ayarlar modalı ---
const settingsModal = document.getElementById('settingsModal');

function openSettingsModal() {
    document.getElementById('tmdbKeyInput').value = getApiKey('tmdbKey');
    const tmdbKey2El = document.getElementById('tmdbKey2Input'); // eski önbellekli HTML'de olmayabilir
    if (tmdbKey2El) tmdbKey2El.value = getApiKey('tmdbKey2');
    document.getElementById('omdbKeyInput').value = getApiKey('omdbKey');
    const collectInputEl = document.getElementById('collectKeyInput'); // eski önbellekli HTML'de olmayabilir
    if (collectInputEl) collectInputEl.value = getApiKey('collectKey');
    const savedCount = getTmdbKeys().length;
    document.getElementById('apiKeyStatus').innerHTML = savedCount
        ? '<span class="text-green-600"><i class="fas fa-check-circle mr-1"></i>' +
          (savedCount > 1 ? '2 TMDB anahtarı kayıtlı (biri sorun çıkarırsa diğerine geçilir).' : 'TMDB anahtarı kayıtlı.') + '</span>'
        : '<span class="opacity-80">Henüz TMDB anahtarı eklenmedi.</span>';
    settingsModal.classList.add('active');
}

document.getElementById('openSettings').addEventListener('click', openSettingsModal);
document.getElementById('closeSettingsModal').addEventListener('click', () => closeModal(settingsModal));
document.getElementById('toggleTmdbKey').addEventListener('click', () => {
    const inputs = ['tmdbKeyInput', 'tmdbKey2Input', 'collectKeyInput'].map(id => document.getElementById(id)).filter(Boolean);
    const type = inputs[0].type === 'password' ? 'text' : 'password';
    inputs.forEach(input => { input.type = type; });
});

document.getElementById('saveApiKeysBtn').addEventListener('click', async () => {
    const statusEl = document.getElementById('apiKeyStatus');
    const tmdbKey = document.getElementById('tmdbKeyInput').value.trim();
    const tmdbKey2Input = document.getElementById('tmdbKey2Input');
    const collectInputEl = document.getElementById('collectKeyInput');
    // Alan eski önbellekli HTML'de yoksa o anahtara dokunma
    const tmdbKey2 = tmdbKey2Input ? tmdbKey2Input.value.trim() : getApiKey('tmdbKey2');
    const omdbKey = document.getElementById('omdbKeyInput').value.trim();
    const collectKey = collectInputEl ? collectInputEl.value.trim() : getApiKey('collectKey');
    if (tmdbKey) __origSetItem('tmdbKey', tmdbKey); else localStorage.removeItem('tmdbKey');
    if (tmdbKey2Input) { if (tmdbKey2) __origSetItem('tmdbKey2', tmdbKey2); else localStorage.removeItem('tmdbKey2'); }
    if (omdbKey) __origSetItem('omdbKey', omdbKey); else localStorage.removeItem('omdbKey');
    if (collectInputEl) { if (collectKey) __origSetItem('collectKey', collectKey); else localStorage.removeItem('collectKey'); }
    resetTmdbKeyCooldown();

    const messages = [];
    if (tmdbKey || tmdbKey2) {
        statusEl.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i>Test ediliyor...';
        // Her anahtar ayrı ayrı test edilir (yedeğe geçiş testi bozmasın diye tmdbRequest ile)
        const toTest = [['TMDB anahtarı', tmdbKey], ['Yedek TMDB anahtarı', tmdbKey2]].filter(([, k]) => k);
        for (const [label, key] of toTest) {
            try {
                const data = await tmdbRequest(key, '/search/movie', { query: 'Inception' });
                messages.push(data && Array.isArray(data.results)
                    ? '<span class="text-green-600"><i class="fas fa-check-circle mr-1"></i>' + label + ' çalışıyor.</span>'
                    : '<span class="text-red-500">' + label + ': TMDB beklenmeyen yanıt verdi.</span>');
            } catch (err) {
                messages.push('<span class="text-red-500"><i class="fas fa-times-circle mr-1"></i>' + label + ': ' + esc(tmdbErrorMessage(err)) + '</span>');
            }
        }
    } else {
        messages.push('<span class="opacity-80">TMDB anahtarı kaldırıldı.</span>');
    }
    if (omdbKey) {
        try {
            const data = await fetchJson(`https://www.omdbapi.com/?i=tt1375666&apikey=${encodeURIComponent(omdbKey)}`);
            messages.push(data && data.Response === 'True'
                ? '<span class="text-green-600"><i class="fas fa-check-circle mr-1"></i>OMDb anahtarı çalışıyor.</span>'
                : '<span class="text-red-500">OMDb anahtarı geçersiz: ' + esc(data && data.Error) + '</span>');
        } catch (err) {
            messages.push('<span class="text-red-500">OMDb test edilemedi: ' + esc(err.message) + '</span>');
        }
    }
    if (collectKey) {
        try {
            const results = await searchCollect('movie', 'Inception');
            messages.push(results.length
                ? '<span class="text-green-600"><i class="fas fa-check-circle mr-1"></i>CollectAPI anahtarı çalışıyor.</span>'
                : '<span class="text-red-500">CollectAPI beklenmeyen (boş) yanıt verdi.</span>');
        } catch (err) {
            messages.push('<span class="text-red-500"><i class="fas fa-times-circle mr-1"></i>' + esc(err.message) + '</span>');
        }
    }
    statusEl.innerHTML = messages.join('<br>');
    resetAutoFill('series');
    resetAutoFill('movie');
});

// --- Toplu eksik tamamlama ---
let bulkFillRunning = false;
let bulkFillStop = false;

function isEmptyField(value) {
    return value === undefined || value === null || value === '';
}

function itemNeedsFill(item) {
    if (!hasProviders(item)) return true;
    return ['imageUrl', 'trailerUrl', 'description', 'imdbRating', 'releaseDate', 'runtime'].some(f => isEmptyField(item[f]));
}

async function findExactMatch(kind, item) {
    const results = await searchTitles(kind, item.originalName || item.name);
    const wanted = [item.name, item.originalName].filter(Boolean).map(normalizeTitle);
    return results.find(r => wanted.includes(normalizeTitle(r.title)) || wanted.includes(normalizeTitle(r.originalTitle))) || null;
}

async function fillItem(kind, item, options) {
    let info;
    if (item.tmdbId && hasTmdbKey()) {
        info = await fetchTitleDetails(kind, { source: 'tmdb', id: item.tmdbId, title: item.name, originalTitle: item.originalName });
    } else if (item.tvmazeId && !hasTmdbKey() && kind === 'series') {
        info = await fetchTitleDetails(kind, { source: 'tvmaze', id: item.tvmazeId });
    } else if (kind === 'movie' && !hasTmdbKey() && item.imdbId && (getApiKey('omdbKey') || getApiKey('collectKey'))) {
        info = await fetchTitleDetails(kind, { source: getApiKey('omdbKey') ? 'omdb' : 'collect', id: item.imdbId });
    } else {
        const match = await findExactMatch(kind, item);
        if (!match) return { status: 'nomatch' };
        info = await fetchTitleDetails(kind, match);
    }

    const filled = [];
    const fill = (field, value, label) => {
        if (isEmptyField(item[field]) && !isEmptyField(value)) {
            item[field] = value;
            filled.push(label);
        }
    };
    fill('imageUrl', info.imageUrl, 'poster');
    fill('trailerUrl', info.trailerUrl, 'fragman');
    // Anahtarsız kaynağın açıklamaları İngilizce; Türkçe listeye toplu olarak yazma
    if (info.source === 'tmdb') fill('description', info.description, 'açıklama');
    fill('imdbRating', info.imdbRating, 'puan');
    fill('releaseDate', info.releaseDate || null, 'tarih');
    fill('runtime', normalizeRuntime(info.runtime), 'süre');
    // Yayın hakları zamanla değişir: bu alan boş olmasa da güncellenir
    if (info.providers) {
        const before = JSON.stringify(item.providers || null);
        item.providers = info.providers;
        item.providersAt = new Date().toISOString();
        if (before !== JSON.stringify(item.providers)) filled.push('nerede izlenir');
    }
    if ((!item.platform || item.platform === 'Diğer') && info.platform) {
        item.platform = info.platform;
        filled.push('platform');
    }
    if (options.categories && (!item.categories || item.categories.length === 0)) {
        const matched = categoriesForInfo(kind, info);
        if (matched.categoryIds.length) {
            item.categories = matched.categoryIds;
            filled.push('kategori');
        }
    }
    if (kind === 'series' && options.addSeasons) {
        const known = new Set(item.seasons.map(s => s.season));
        const added = info.seasons.filter(s => !known.has(s.season) && s.totalEpisodes > 0);
        // Dizi daha önce sezonlarıyla kayıtlıysa eklenenler "yeni sezon" sayılır
        if (known.size > 0 && added.length) {
            item.newSeasons = [...new Set([...(item.newSeasons || []), ...added.map(s => s.season)])];
        }
        added.forEach(s => item.seasons.push(normalizeSeason({ ...s, watchedEpisodes: 0 })));
        // Mevcut sezonların tarihlerini ve eksik bölüm sayılarını tamamla
        info.seasons.forEach(s => {
            const existing = item.seasons.find(x => x.season === s.season);
            if (existing && !existing.releaseDate && s.releaseDate) existing.releaseDate = s.releaseDate;
            if (existing && s.totalEpisodes > existing.totalEpisodes) existing.totalEpisodes = s.totalEpisodes;
        });
        item.seasons.sort((a, b) => a.season - b.season);
        if (added.length) filled.push(added.length + ' yeni sezon');
    }
    // Yayın takvimi ve seri bilgisi sessizce güncellenir
    if (info.source === 'tmdb' && kind === 'series') item.nextEpisode = normalizeNextEpisode(info.nextEpisode);
    if (info.collection) item.collection = info.collection;
    if (info.tmdbId && !item.tmdbId) item.tmdbId = info.tmdbId;
    if (info.tvmazeId && !item.tvmazeId) item.tvmazeId = info.tvmazeId;
    if (info.imdbId && !item.imdbId) item.imdbId = info.imdbId;
    if (filled.length) item.updatedAt = new Date().toISOString();
    return { status: filled.length ? 'filled' : 'unchanged', filled };
}

document.getElementById('startBulkFillBtn').addEventListener('click', async () => {
    if (bulkFillRunning) return;
    const addSeasons = document.getElementById('bulkFillAddSeasons').checked;
    const categories = document.getElementById('bulkFillCategories').checked;
    if (!hasTmdbKey()) {
        if (!confirm('TMDB anahtarı yok. Diziler TVmaze ile, filmler (OMDb veya CollectAPI anahtarı varsa) onlarla; sınırlı (İngilizce) kaynakla tamamlanacak. Devam edilsin mi?')) return;
    }

    const queue = [
        ...seriesData.filter(s => itemNeedsFill(s) || addSeasons).map(item => ({ kind: 'series', item })),
        ...((hasTmdbKey() || hasFallbackSource('movie')) ? moviesData.filter(itemNeedsFill).map(item => ({ kind: 'movie', item })) : [])
    ];
    if (queue.length === 0) {
        alert('Tamamlanacak eksik bilgi bulunamadı.');
        return;
    }

    createSnapshot('Eksikleri tamamlama öncesi');
    bulkFillRunning = true;
    bulkFillStop = false;
    const startBtn = document.getElementById('startBulkFillBtn');
    const stopBtn = document.getElementById('stopBulkFillBtn');
    const progress = document.getElementById('bulkFillProgress');
    const fillBar = document.getElementById('bulkFillProgressFill');
    const text = document.getElementById('bulkFillProgressText');
    const log = document.getElementById('bulkFillLog');
    startBtn.disabled = true;
    stopBtn.classList.remove('hidden');
    progress.classList.remove('hidden');
    log.classList.remove('hidden');
    log.innerHTML = '';

    const counts = { filled: 0, nomatch: 0, unchanged: 0, error: 0 };
    const addLog = html => {
        const div = document.createElement('div');
        div.innerHTML = html;
        log.prepend(div);
    };

    for (let i = 0; i < queue.length && !bulkFillStop; i++) {
        const { kind, item } = queue[i];
        text.textContent = `${i + 1} / ${queue.length} — ${item.name}`;
        fillBar.style.width = `${((i + 1) / queue.length) * 100}%`;
        try {
            const result = await fillItem(kind, item, { addSeasons, categories });
            counts[result.status]++;
            if (result.status === 'filled') addLog(`<i class="fas fa-check text-green-500 mr-1"></i>${esc(item.name)}: ${esc(result.filled.join(', '))}`);
            if (result.status === 'nomatch') addLog(`<i class="fas fa-question text-amber-500 mr-1"></i>${esc(item.name)}: birebir eşleşme bulunamadı (düzenle ekranındaki ✨ ile elle seçebilirsin)`);
        } catch (err) {
            counts.error++;
            addLog(`<i class="fas fa-times text-red-500 mr-1"></i>${esc(item.name)}: ${esc(err.message)}`);
            if (/anahtar|sınır/i.test(err.message)) break;
        }
        if ((i + 1) % 10 === 0) {
            localStorage.setItem('seriesData', JSON.stringify(seriesData));
            localStorage.setItem('moviesData', JSON.stringify(moviesData));
        }
        await new Promise(r => setTimeout(r, hasTmdbKey() ? 150 : 600));
    }

    localStorage.setItem('seriesData', JSON.stringify(seriesData));
    localStorage.setItem('moviesData', JSON.stringify(moviesData));
    refreshAll();

    text.textContent = `${bulkFillStop ? 'Durduruldu' : 'Bitti'}: ${counts.filled} kayıt tamamlandı, ${counts.nomatch} eşleşmedi, ${counts.unchanged} değişmedi${counts.error ? ', ' + counts.error + ' hata' : ''}.`;
    bulkFillRunning = false;
    startBtn.disabled = false;
    stopBtn.classList.add('hidden');
});

document.getElementById('stopBulkFillBtn').addEventListener('click', () => { bulkFillStop = true; });

setupAutoFill();

// --- İstatistikler ---
function renderBarRows(entries) {
    if (!entries.length) return '<p class="text-sm opacity-70">Henüz veri yok.</p>';
    const max = Math.max(...entries.map(e => e.count), 1);
    return entries.map(e => `
        <div class="stats-bar-row">
            <span class="name" title="${esc(e.name)}">${esc(e.name)}</span>
            <span class="track"><span class="fill" style="display:block;width:${(e.count / max) * 100}%;${e.color ? `background:${safeColor(e.color)}` : ''}"></span></span>
            <span class="count">${e.count}</span>
        </div>`).join('');
}

function renderStats() {
    const kpis = document.getElementById('statsKpis');
    if (!kpis) return;

    const watchedEpisodes = seriesData.reduce((sum, s) => sum + getSeriesTotals(s).watched, 0);
    const totalEpisodes = seriesData.reduce((sum, s) => sum + getSeriesTotals(s).total, 0);
    const completedSeries = seriesData.filter(s => getSeriesTotals(s).status === 'completed').length;
    const watchedMovies = moviesData.filter(m => m.watched).length;
    const kpiItems = [
        { label: 'İzlenen bölüm', value: watchedEpisodes, sub: totalEpisodes ? `/ ${totalEpisodes} (%${Math.round(watchedEpisodes / totalEpisodes * 100)})` : '' },
        { label: 'Tamamlanan dizi', value: completedSeries, sub: `/ ${seriesData.length}` },
        { label: 'İzlenen film', value: watchedMovies, sub: `/ ${moviesData.length}` },
        { label: 'Yakında çıkacak', value: getUpcomingContent().length, sub: '' }
    ];
    kpis.innerHTML = kpiItems.map(k => `
        <div class="stats-kpi">
            <div class="value">${k.value}<span class="text-sm font-normal opacity-60 ml-1">${esc(k.sub)}</span></div>
            <div class="label">${esc(k.label)}</div>
        </div>`).join('');

    const statusLabels = { watching: 'İzleniyor', planning: 'Planlanıyor', completed: 'Tamamlandı', paused: 'Duraklatıldı', dropped: 'Bırakıldı' };
    const statusCounts = {};
    seriesData.forEach(s => { const st = getSeriesTotals(s).status; statusCounts[st] = (statusCounts[st] || 0) + 1; });
    document.getElementById('statsSeriesStatus').innerHTML = renderBarRows(
        Object.keys(statusLabels).filter(k => statusCounts[k]).map(k => ({ name: statusLabels[k], count: statusCounts[k] }))
    );

    document.getElementById('statsCategories').innerHTML = renderBarRows(
        categoriesData.map(c => ({
            name: c.name,
            color: c.color,
            count: seriesData.filter(s => s.categories.includes(c.id)).length + moviesData.filter(m => m.categories.includes(c.id)).length
        })).filter(e => e.count > 0).sort((a, b) => b.count - a.count)
    );

    const platformCounts = {};
    [...seriesData, ...moviesData].forEach(x => { const p = x.platform || 'Diğer'; platformCounts[p] = (platformCounts[p] || 0) + 1; });
    document.getElementById('statsPlatforms').innerHTML = renderBarRows(
        Object.entries(platformCounts).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count)
    );

    const all = [
        ...seriesData.map(s => ({ ...s, type: 'Dizi' })),
        ...moviesData.map(m => ({ ...m, type: 'Film' }))
    ];
    const rated = all.filter(x => x.myRating != null).sort((a, b) => b.myRating - a.myRating).slice(0, 8);
    document.getElementById('statsTopRated').innerHTML = rated.length
        ? rated.map(x => `<div class="stats-list-item"><span>${esc(x.name)} <span class="opacity-60 text-xs">${x.type}</span></span><span class="text-pink-500"><i class="fas fa-heart"></i> ${esc(x.myRating)}</span></div>`).join('')
        : '<p class="text-sm opacity-70">Kayıtlara "Benim Puanım" verdiğinde burada listelenir.</p>';

    const recent = all
        .map(x => ({ ...x, ts: x.type === 'Dizi' ? getSeriesLastWatchedTimestamp(x) : getLastWatchedTimestamp(x) }))
        .filter(x => x.ts > 0)
        .sort((a, b) => b.ts - a.ts)
        .slice(0, 10);
    document.getElementById('statsRecent').innerHTML = recent.length
        ? recent.map(x => `<div class="stats-list-item"><span>${esc(x.name)} <span class="opacity-60 text-xs">${x.type}</span></span><span class="opacity-70">${esc(new Date(x.ts).toLocaleDateString('tr-TR', { day: '2-digit', month: 'long', year: 'numeric' }))}</span></div>`).join('')
        : '<p class="text-sm opacity-70">Henüz izleme kaydı yok.</p>';

    renderYearSummary();
    renderTaste();
}
