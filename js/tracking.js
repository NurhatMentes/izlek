// İzlek — İzleme günlüğü, sezon işlemleri, yeni sezon, Ne izlesem, yıllık özet, yedek ve bakım.
// Dosyalar index.html içindeki sırayla, aynı global kapsamda yüklenir.

// =====================================================================
// İzleme günlüğü (yıllık özet için) — cihazlar arasında eşitlenir ve yedeğe girer
// =====================================================================
const WATCH_LOG_KEY = 'watchLog';
const DEFAULT_EPISODE_MINUTES = 45;
const DEFAULT_MOVIE_MINUTES = 110;

function getWatchLog() {
    const list = safeParse(WATCH_LOG_KEY, []);
    return Array.isArray(list) ? list.filter(e => e && e.t) : [];
}

function saveWatchLog(list) {
    const text = JSON.stringify(list);
    try {
        __origSetItem(WATCH_LOG_KEY, text);
    } catch (_) {
        // Yer kalmadıysa önce önbellek silinir; yine olmazsa eski günlük olduğu gibi kalır
        purgeApiCaches();
        try { __origSetItem(WATCH_LOG_KEY, text); } catch (err) {
            showToast('İzleme günlüğü kaydedilemedi: tarayıcı depolaması dolu.');
        }
    }
}

// entry: { k:'series'|'movie', id, s: sezon kimliği, n: bölüm sayısı (geri almada negatif), m: dakika }
function logWatch(entry) {
    const log = getWatchLog();
    log.push({ i: newId().toString(36), t: new Date().toISOString(), ...entry });
    saveWatchLog(log);
    onWatchLogged(entry);
}

function episodeMinutes(series) {
    return normalizeRuntime(series && series.runtime) || DEFAULT_EPISODE_MINUTES;
}

function movieMinutes(movie) {
    return normalizeRuntime(movie && movie.runtime) || DEFAULT_MOVIE_MINUTES;
}

// =====================================================================
// İzleme işlemleri (kart, "Ne izlesem?" ve toplu işlemler ortak kullanır)
// =====================================================================

// Bir sezonun izlenen bölüm sayısını doğrudan ayarla. Değişim olduysa true döner.
function setSeasonWatched(seriesId, seasonId, count, options = {}) {
    const series = findSeries(seriesId);
    if (!series) return false;
    const season = series.seasons.find(s => String(s.id) === String(seasonId));
    if (!season) return false;
    const target = Math.max(0, Math.min(Number(count) || 0, season.totalEpisodes || 0));
    const delta = target - season.watchedEpisodes;
    if (delta === 0) return false;

    const now = new Date().toISOString();
    season.watchedEpisodes = target;
    season.lastWatchedAt = target > 0 ? now : null;
    season.updatedAt = now;
    series.updatedAt = now;
    refreshSeriesLastWatched(series);
    localStorage.setItem('seriesData', JSON.stringify(seriesData));
    if (!options.silent) logWatch({ k: 'series', id: series.id, s: season.id, n: delta, m: delta * episodeMinutes(series) });
    return true;
}

function setMovieWatched(movieId, watched) {
    const movie = moviesData.find(m => String(m.id) === String(movieId));
    if (!movie || !!movie.watched === !!watched) return false;
    const now = new Date().toISOString();
    movie.watched = !!watched;
    movie.lastWatchedAt = watched ? now : null;
    movie.updatedAt = now;
    localStorage.setItem('moviesData', JSON.stringify(moviesData));
    logWatch({ k: 'movie', id: movie.id, n: watched ? 1 : -1, m: (watched ? 1 : -1) * movieMinutes(movie) });
    return true;
}

// Listenin üstüne sabitle / sabitlemeyi kaldır
function togglePin(kind, id) {
    const list = kind === 'series' ? seriesData : moviesData;
    const item = list.find(x => String(x.id) === String(id));
    if (!item) return;
    item.pinned = !item.pinned;
    item.updatedAt = new Date().toISOString();
    localStorage.setItem(kind === 'series' ? 'seriesData' : 'moviesData', JSON.stringify(list));
    if (kind === 'series') filterSeries(); else filterMovies();
    showToast(item.pinned ? `"${item.name}" en üste sabitlendi.` : `"${item.name}" sabitlemeden çıkarıldı.`);
}

// Diziyi baştan izlemeye başla: tekrar sayacını artır, bölümleri sıfırla
function startSeriesRewatch(id) {
    const series = findSeries(id);
    if (!series) return;
    const totals = getSeriesTotals(series);
    if (!confirm(`"${series.name}" baştan izlenmiş sayılacak: tüm sezonların bölüm ilerlemesi sıfırlanacak ve tekrar izleme sayısı ${(series.rewatchCount || 0) + 1} olacak.\n\nDevam edilsin mi?`)) return;

    const before = series.seasons.map(season => ({ id: season.id, watched: season.watchedEpisodes, lastWatchedAt: season.lastWatchedAt }));
    // Sıfırlama bir "geri alma" değil, bu yüzden günlüğe eksi bölüm yazılmaz
    series.seasons.forEach(season => setSeasonWatched(series.id, season.id, 0, { silent: true }));
    series.rewatchCount = normalizeCount(series.rewatchCount) + 1;
    series.updatedAt = new Date().toISOString();
    localStorage.setItem('seriesData', JSON.stringify(seriesData));
    refreshAll();
    showToast(`"${series.name}" ${series.rewatchCount}. kez izlemeye hazır. ${totals.watched} bölümlük ilerleme sıfırlandı.`, {
        actionLabel: 'Geri Al',
        duration: 9000,
        onAction: () => {
            before.forEach(({ id: seasonId, watched, lastWatchedAt }) => {
                setSeasonWatched(series.id, seasonId, watched, { silent: true });
                const season = series.seasons.find(x => String(x.id) === String(seasonId));
                if (season) season.lastWatchedAt = lastWatchedAt;
            });
            series.rewatchCount = Math.max(0, normalizeCount(series.rewatchCount) - 1);
            refreshSeriesLastWatched(series);
            localStorage.setItem('seriesData', JSON.stringify(seriesData));
            refreshAll();
        }
    });
}

// Filmi bir kez daha izledim
function markMovieRewatch(id) {
    const movie = moviesData.find(m => String(m.id) === String(id));
    if (!movie) return;
    const now = new Date().toISOString();
    movie.rewatchCount = normalizeCount(movie.rewatchCount) + 1;
    movie.watched = true;
    movie.lastWatchedAt = now;
    movie.updatedAt = now;
    localStorage.setItem('moviesData', JSON.stringify(moviesData));
    logWatch({ k: 'movie', id: movie.id, n: 1, m: movieMinutes(movie) });
    refreshAll();
    showToast(`"${movie.name}" ${movie.rewatchCount + 1}. kez izlendi olarak kaydedildi.`);
}

// =====================================================================
// Yeni sezon kontrolü (kart üzerindeki çanak anten)
// =====================================================================
// Kayıtta saklanan son kontrol sonucunu bugüne göre yorumlar:
// available: çıkmış ama listede olmayan sezonlar, upcoming: tarihi ileride olan sezon
function getSeasonCheckState(series) {
    const check = series && series.seasonCheck;
    if (!check) return { available: [], upcoming: null };
    const known = new Set((series.seasons || []).map(s => s.season));
    const today = isoLocalDate(new Date());
    const pool = [...(Array.isArray(check.available) ? check.available : []), ...(check.upcoming ? [check.upcoming] : [])]
        .filter(s => s && Number.isInteger(s.season) && !known.has(s.season));
    const seen = new Set();
    const unique = pool.filter(s => !seen.has(s.season) && seen.add(s.season)).sort((a, b) => a.season - b.season);
    // Beklenen sezonun tarihi geçtiyse artık "çıktı" sayılır
    const available = unique.filter(s => s.totalEpisodes > 0 && (!s.releaseDate || s.releaseDate <= today));
    const upcoming = unique.find(s => s.releaseDate && s.releaseDate > today) || null;
    return { available, upcoming };
}

function renderSeasonCheck(series) {
    const { available, upcoming } = getSeasonCheckState(series);
    let html = '';
    if (available.length) {
        const text = available.length === 1
            ? `Sezon ${available[0].season} çıktı · ${available[0].totalEpisodes} bölüm`
            : `${available.length} yeni sezon çıktı (${available.map(s => 'S' + s.season).join(', ')})`;
        html += `
            <div class="next-episode season-check is-available">
                <span><i class="fas fa-bolt mr-1"></i>${esc(text)}</span>
                <div class="next-episode-actions">
                    <button class="btn btn-primary btn-sm add-found-seasons" data-series-id="${esc(series.id)}"><i class="fas fa-plus mr-1"></i> Ekle</button>
                </div>
            </div>`;
    }
    if (upcoming) {
        const days = Math.round((parseLocalDate(upcoming.releaseDate) - parseLocalDate(isoLocalDate(new Date()))) / 86400000);
        html += `
            <div class="next-episode season-check is-upcoming">
                <span><i class="fas fa-hourglass-half mr-1"></i>Sezon ${esc(upcoming.season)} · <strong>${esc(formatDate(upcoming.releaseDate))}</strong> tarihinde geliyor</span>
                <span class="season-check-days">${days === 1 ? 'yarın' : esc(days) + ' gün kaldı'}</span>
            </div>`;
    }
    return html;
}

// Dizinin güncel sezon bilgisini kaynaktan getirir (TMDB, yoksa TVmaze)
async function fetchSeriesSeasonInfo(item) {
    if (item.tmdbId && hasTmdbKey()) {
        return fetchTitleDetails('series', { source: 'tmdb', id: item.tmdbId, title: item.name, originalTitle: item.originalName });
    }
    if (item.tvmazeId && !hasTmdbKey()) return fetchTitleDetails('series', { source: 'tvmaze', id: item.tvmazeId });
    const match = await findExactMatch('series', item);
    if (!match) return null;
    return fetchTitleDetails('series', match);
}

// Tek dizinin sezon kontrolü: sonucu kayda yazar, ekrana dokunmaz
async function runSeasonCheck(series) {
    const info = await fetchSeriesSeasonInfo(series);
    if (!info) return { notFound: true };
    const today = isoLocalDate(new Date());
    const known = new Set(series.seasons.map(s => s.season));
    const fresh = (info.seasons || []).filter(s => !known.has(s.season));
    const available = fresh.filter(s => s.totalEpisodes > 0 && (!s.releaseDate || s.releaseDate <= today));
    const upcoming = fresh.filter(s => s.releaseDate && s.releaseDate > today).sort((a, b) => a.releaseDate.localeCompare(b.releaseDate))[0] || null;

    // Mevcut sezonlarda artan bölüm sayısı ve eksik tarihler de güncellenir
    let grown = 0;
    (info.seasons || []).forEach(s => {
        const existing = series.seasons.find(x => x.season === s.season);
        if (!existing) return;
        if (!existing.releaseDate && s.releaseDate) existing.releaseDate = s.releaseDate;
        if (s.totalEpisodes > existing.totalEpisodes) { existing.totalEpisodes = s.totalEpisodes; grown++; }
    });

    const slim = s => ({ season: s.season, totalEpisodes: s.totalEpisodes || 0, releaseDate: s.releaseDate || null });
    series.seasonCheck = { at: new Date().toISOString(), available: available.map(slim), upcoming: upcoming ? slim(upcoming) : null };
    if (info.tmdbId && !series.tmdbId) { series.tmdbId = info.tmdbId; series.tmdbType = 'tv'; }
    if (info.tvmazeId && !series.tvmazeId) series.tvmazeId = info.tvmazeId;
    if (info.source === 'tmdb') series.nextEpisode = normalizeNextEpisode(info.nextEpisode);
    return { available, upcoming, grown, airing: getAiringEpisode(series), ended: /ended|cancel/i.test(info.status || '') };
}

function seasonCheckSummary(result) {
    const parts = [];
    const { available, upcoming, grown, airing } = result;
    if (available.length) parts.push(available.length === 1 ? `Sezon ${available[0].season} çıkmış` : `${available.length} yeni sezon çıkmış`);
    if (upcoming) parts.push(`Sezon ${upcoming.season} ${formatDate(upcoming.releaseDate)} tarihinde geliyor`);
    if (airing && airing.episode > 1) parts.push(`S${airing.season} · B${airing.episode} ${formatDayTr(airing.date)} yayınlanacak`);
    if (grown) parts.push(`${grown} sezonun bölüm sayısı güncellendi`);
    return parts;
}

async function checkNewSeason(seriesId, button) {
    const series = findSeries(seriesId);
    if (!series || (button && button.disabled)) return;
    if (button) { button.disabled = true; button.classList.add('is-loading'); }
    try {
        const result = await runSeasonCheck(series);
        if (result.notFound) {
            showToast(`"${series.name}" kaynakta bulunamadı. Düzenle ekranındaki ✨ ile doğru yapımı seçersen kontrol çalışır.`);
            return;
        }
        localStorage.setItem('seriesData', JSON.stringify(seriesData));
        refreshAll();
        const parts = seasonCheckSummary(result);
        // Bölüm sayısı değişmiş olabilir: bölüm listeleri yeniden okunsun
        series.seasons.forEach(s => episodeState.delete(episodeKey(series, s)));
        if (result.available.length) parts[0] += ', karttan ekleyebilirsin';
        if (!parts.length) parts.push(result.ended ? 'Yeni sezon yok; dizi sona ermiş görünüyor' : 'Henüz yeni sezon ya da açıklanmış bir tarih yok');
        showToast(`"${series.name}": ${parts.join('. ')}.`);
    } catch (err) {
        showToast(err.message);
    } finally {
        // Liste yeniden çizildiyse düğme zaten yenilenmiştir
        if (button && button.isConnected) { button.disabled = false; button.classList.remove('is-loading'); }
    }
}

// Kontrolde bulunan, çıkmış sezonları diziye ekler
function addFoundSeasons(seriesId) {
    const series = findSeries(seriesId);
    if (!series) return;
    const { available } = getSeasonCheckState(series);
    if (!available.length) return;
    const now = new Date().toISOString();
    available.forEach(s => series.seasons.push(normalizeSeason({ season: s.season, totalEpisodes: s.totalEpisodes, watchedEpisodes: 0, releaseDate: s.releaseDate })));
    series.seasons.sort((a, b) => a.season - b.season);
    series.newSeasons = [...new Set([...(series.newSeasons || []), ...available.map(s => s.season)])];
    series.updatedAt = now;
    localStorage.setItem('seriesData', JSON.stringify(seriesData));
    refreshAll();
    showToast(`"${series.name}": ${available.map(s => 'Sezon ' + s.season).join(', ')} eklendi.`);
    if (typeof renderSeasonScanResults === 'function') renderSeasonScanResults();
}

// Sonradan eklenen ve henüz bitirilmemiş sezonlar: "Yeni sezon" rozeti
function getPendingNewSeasons(item) {
    if (!item || !Array.isArray(item.newSeasons) || !item.newSeasons.length) return [];
    return (item.seasons || [])
        .filter(s => item.newSeasons.includes(s.season) && !(s.totalEpisodes > 0 && s.watchedEpisodes >= s.totalEpisodes))
        .map(s => s.season)
        .sort((a, b) => a - b);
}
function renderNewSeasonBadge(item) {
    const pending = getPendingNewSeasons(item);
    if (!pending.length) return '';
    const label = pending.length === 1 ? `Yeni sezon · S${pending[0]}` : `${pending.length} yeni sezon`;
    return `<span class="new-season-badge" title="Sonradan eklenen sezon: ${esc(pending.map(n => 'Sezon ' + n).join(', '))}"><i class="fas fa-bolt"></i> ${esc(label)}</span>`;
}

// Kartlardaki tekrar izleme rozeti
function renderRewatchBadge(item) {
    const count = normalizeCount(item.rewatchCount);
    if (!count) return '';
    return `<span class="rewatch-badge" title="${esc(count)} kez tekrar izledin (toplam ${esc(count + 1)} izleme)"><i class="fas fa-rotate-right"></i> ${esc(count)}x</span>`;
}

// "Nerede izlenir" satırı: abonelik, kiralama, satın alma
const PROVIDER_LABELS = { flatrate: 'Abonelikte', rent: 'Kiralık', buy: 'Satın al' };
function renderProviders(item) {
    if (!hasProviders(item)) return '';
    const when = item.providersAt ? ` · ${new Date(item.providersAt).toLocaleDateString('tr-TR')} itibarıyla` : '';
    const groups = PROVIDER_KINDS
        .filter(kind => (item.providers[kind] || []).length)
        .map(kind => `
            <div class="provider-group">
                <span class="provider-kind">${PROVIDER_LABELS[kind]}</span>
                ${item.providers[kind].map(name => `<span class="provider-chip ${kind === 'flatrate' ? 'is-included' : ''}">${esc(name)}</span>`).join('')}
            </div>`)
        .join('');
    return `<div class="providers-row" title="TMDB'nin Türkiye yayın bilgisi${when}">${groups}</div>`;
}

// =====================================================================
// "Ne izlesem?" — listedeki bitmemiş yapımlardan birini seçer
// =====================================================================
const pickModal = document.getElementById('pickModal');
let lastPickKey = '';

function pickCandidates() {
    const kind = (document.getElementById('pickKind') || {}).value || 'all';
    if (kind === 'queue') {
        return getQueue().filter(rec => !isInMyList(rec.kind, rec)).map(rec => ({
            kind: 'queue',
            rec,
            item: { id: recKey(rec.kind, rec.id), name: rec.title, imageUrl: rec.poster, description: rec.overview,
                releaseDate: rec.year ? rec.year + '-01-01' : null, imdbRating: rec.vote }
        }));
    }
    const category = Number((document.getElementById('pickCategory') || {}).value) || null;
    const platform = (document.getElementById('pickPlatform') || {}).value || '';
    const duration = (document.getElementById('pickDuration') || {}).value || '';
    const onlyStarted = !!(document.getElementById('pickOnlyStarted') || {}).checked;

    const inDuration = minutes => {
        if (!duration) return true;
        if (!minutes) return false; // süresi bilinmeyenler süre filtresinde elenir
        if (duration === 'short') return minutes <= 45;
        if (duration === 'medium') return minutes > 45 && minutes <= 120;
        return minutes > 120;
    };
    const matchesCommon = item => (!category || (item.categories || []).includes(category)) &&
        (!platform || (item.platform || 'Diğer') === platform);

    const list = [];
    if (kind !== 'movie') {
        seriesData.forEach(series => {
            const totals = getSeriesTotals(series);
            if (totals.status === 'completed' || totals.status === 'dropped') return;
            if (!totals.next) return;
            if (onlyStarted && totals.watched === 0) return;
            if (!matchesCommon(series)) return;
            if (!inDuration(normalizeRuntime(series.runtime))) return;
            list.push({ kind: 'series', item: series, totals });
        });
    }
    if (kind !== 'series') {
        moviesData.forEach(movie => {
            if (movie.watched) return;
            if (onlyStarted) return; // filmlerde "başlanmış" durumu yok
            if (!matchesCommon(movie)) return;
            if (!inDuration(normalizeRuntime(movie.runtime))) return;
            list.push({ kind: 'movie', item: movie });
        });
    }
    return list;
}

// Puanı yüksek ve yarıda bırakılmış yapımlar biraz daha sık çıksın
function pickWeight(entry) {
    let weight = 1;
    const rating = entry.item.myRating != null ? entry.item.myRating : entry.item.imdbRating;
    if (rating != null) weight += Math.max(0, (Number(rating) - 5) / 5);
    if (entry.kind === 'series' && entry.totals && entry.totals.watched > 0) weight += 0.8;
    return weight;
}

function weightedPick(list) {
    const total = list.reduce((sum, e) => sum + pickWeight(e), 0);
    let roll = Math.random() * total;
    for (const entry of list) {
        roll -= pickWeight(entry);
        if (roll <= 0) return entry;
    }
    return list[list.length - 1];
}

function pickReason(entry) {
    const reasons = [];
    if (entry.kind === 'queue') {
        return [entry.rec.kind === 'series' ? 'Dizi' : 'Film', 'Sonra izle kuyruğunda bekliyor', entry.rec.vote ? `TMDB ${entry.rec.vote}` : '']
            .filter(Boolean).join(' · ');
    }
    if (entry.kind === 'series') {
        const t = entry.totals;
        if (t.watched === 0) reasons.push('Henüz başlamadın');
        else reasons.push(`${t.watched}/${t.total} bölüm bitti, sıradaki S${t.next.season} · B${t.next.watchedEpisodes + 1}`);
    } else {
        reasons.push('İzleme listende bekliyor');
    }
    const minutes = normalizeRuntime(entry.item.runtime);
    if (minutes) reasons.push(entry.kind === 'series' ? `bölüm başı ~${minutes} dk` : `~${minutes} dk`);
    if (entry.item.platform && entry.item.platform !== 'Diğer') reasons.push(entry.item.platform);
    return reasons.join(' · ');
}

function renderPickResult(entry) {
    const resultEl = document.getElementById('pickResult');
    const againBtn = document.getElementById('pickAgainBtn');
    const rollBtn = document.getElementById('pickRollBtn');
    if (!resultEl) return;

    if (!entry) {
        resultEl.innerHTML = '<p class="pick-empty"><i class="fas fa-circle-info mr-1"></i>Bu filtrelere uyan, bitirmediğin bir yapım yok. Filtreleri gevşetmeyi dene.</p>';
        if (againBtn) againBtn.classList.add('hidden');
        if (rollBtn) rollBtn.classList.remove('hidden');
        return;
    }

    const item = entry.item;
    const poster = safeUrl(item.imageUrl);
    const next = entry.kind === 'series' ? entry.totals.next : null;
    resultEl.innerHTML = `
        <div class="pick-card">
            <div class="pick-poster">
                ${poster ? `<img src="${esc(poster)}" alt="${esc(item.name)}" loading="lazy">` : '<div class="pick-noposter"><i class="fas fa-image"></i></div>'}
            </div>
            <div class="pick-body">
                <div class="pick-title">${esc(item.name)}${renderYearBadge(item.releaseDate)}</div>
                <div class="pick-reason">${esc(pickReason(entry))}</div>
                ${item.description ? `<p class="pick-overview">${esc(item.description)}</p>` : ''}
                <div class="pick-actions">
                    ${next ? `<button type="button" class="btn btn-primary btn-sm" data-pick-watch="series:${esc(item.id)}:${esc(next.id)}"><i class="fas fa-check mr-1"></i>Bu bölümü izledim</button>` : ''}
                    ${entry.kind === 'movie' ? `<button type="button" class="btn btn-primary btn-sm" data-pick-watch="movie:${esc(item.id)}"><i class="fas fa-check mr-1"></i>İzledim</button>` : ''}
                    ${item.trailerUrl ? `<button type="button" class="btn btn-secondary btn-sm trailer-btn" data-trailer-url="${esc(item.trailerUrl)}" data-title="${esc(item.name)}"><i class="fab fa-youtube mr-1"></i>Fragman</button>` : ''}
                    ${entry.kind === 'queue'
                        ? `<button type="button" class="btn btn-primary btn-sm" data-pick-queue-add="${esc(item.id)}"><i class="fas fa-plus mr-1"></i>Listeme ekle</button>`
                        : `<button type="button" class="btn btn-secondary btn-sm" data-pick-open="${esc(entry.kind)}:${esc(item.id)}"><i class="fas fa-up-right-from-square mr-1"></i>Kartı aç</button>`}
                </div>
            </div>
        </div>`;
    if (againBtn) againBtn.classList.remove('hidden');
    if (rollBtn) rollBtn.classList.add('hidden');
}

function rollPick() {
    const list = pickCandidates();
    if (!list.length) {
        lastPickKey = '';
        renderPickResult(null);
        return;
    }
    // Aynı yapımı üst üste verme (tek aday varsa mecburen aynısı)
    let entry = weightedPick(list);
    if (list.length > 1) {
        for (let i = 0; i < 6 && entry.kind + ':' + entry.item.id === lastPickKey; i++) entry = weightedPick(list);
    }
    lastPickKey = entry.kind + ':' + entry.item.id;
    renderPickResult(entry);
}

function openPickModal() {
    const categorySelect = document.getElementById('pickCategory');
    const platformSelect = document.getElementById('pickPlatform');
    if (categorySelect) {
        const current = categorySelect.value;
        categorySelect.innerHTML = '<option value="">Farketmez</option>' +
            categoriesData.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
        categorySelect.value = current;
    }
    if (platformSelect) {
        const current = platformSelect.value;
        const platforms = Array.from(new Set([...seriesData, ...moviesData].map(x => x.platform).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'tr'));
        platformSelect.innerHTML = '<option value="">Farketmez</option>' +
            platforms.map(p => `<option value="${esc(p)}">${esc(p)}</option>`).join('');
        platformSelect.value = current;
    }
    openModal(pickModal);
    rollPick();
}

function setupPickForMe() {
    const openBtn = document.getElementById('pickForMeBtn');
    if (!openBtn || !pickModal) return;
    openBtn.addEventListener('click', openPickModal);
    const closeBtn = document.getElementById('closePickModal');
    if (closeBtn) closeBtn.addEventListener('click', () => closeModal(pickModal));
    // Kuyruktan önerilen yapım listeye eklendiyse yerine yenisi seçilir; vazgeçildiyse aynısı kalır
    registerModalRefresh('pickModal', () => {
        const [kind, ...rest] = lastPickKey.split(':');
        if (kind !== 'queue') return;
        const key = rest.join(':');
        const rec = getQueue().find(r => recKey(r.kind, r.id) === key);
        if (!rec || isInMyList(rec.kind, rec)) rollPick();
    });
    ['pickRollBtn', 'pickAgainBtn'].forEach(id => {
        const btn = document.getElementById(id);
        if (btn) btn.addEventListener('click', rollPick);
    });
    ['pickKind', 'pickCategory', 'pickPlatform', 'pickDuration', 'pickOnlyStarted'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('change', rollPick);
    });

    pickModal.addEventListener('click', e => {
        const target = e.target;
        if (!(target instanceof Element)) return;

        const watchBtn = target.closest('[data-pick-watch]');
        if (watchBtn) {
            const [kind, id, seasonId] = watchBtn.getAttribute('data-pick-watch').split(':');
            const done = kind === 'series' ? setSeasonWatchedPlusOne(id, seasonId) : setMovieWatched(id, true);
            if (done) {
                refreshAll();
                showToast('İzleme kaydedildi.');
                rollPick();
            }
            return;
        }

        const queueAddBtn = target.closest('[data-pick-queue-add]');
        if (queueAddBtn) {
            const rec = getQueue().find(r => recKey(r.kind, r.id) === queueAddBtn.getAttribute('data-pick-queue-add'));
            if (!rec) return;
            addRecToList(rec, []);
            return;
        }

        const openCardBtn = target.closest('[data-pick-open]');
        if (openCardBtn) {
            const [kind, id] = openCardBtn.getAttribute('data-pick-open').split(':');
            closeModal(pickModal);
            openCardDetail(kind, id);
        }
    });
}

function setSeasonWatchedPlusOne(seriesId, seasonId) {
    const series = findSeries(seriesId);
    if (!series) return false;
    const season = series.seasons.find(s => String(s.id) === String(seasonId));
    if (!season) return false;
    return setSeasonWatched(seriesId, seasonId, season.watchedEpisodes + 1);
}

// =====================================================================
// Yıllık özet
// =====================================================================

// Günlük tutulmaya başlamadan önceki kayıtlar için son izleme tarihine bakılır.
// Günlükte geçen kayıtlar bu yoldan ikinci kez sayılmaz.
function buildYearSummary(year) {
    const log = getWatchLog();
    const loggedIds = new Set(log.map(e => e.k + ':' + e.id));
    const inYear = ts => ts && new Date(ts).getFullYear() === year;

    let episodes = 0;
    let movies = 0;
    let minutes = 0;
    const touched = new Map(); // "kind:id" -> kayıt

    const addItem = (kind, id) => {
        const item = kind === 'series'
            ? seriesData.find(x => String(x.id) === String(id))
            : moviesData.find(x => String(x.id) === String(id));
        if (item) touched.set(kind + ':' + id, { kind, item });
    };

    log.forEach(entry => {
        if (!inYear(entry.t)) return;
        const n = Number(entry.n) || 0;
        minutes += Number(entry.m) || 0;
        if (entry.k === 'series') episodes += n; else movies += n;
        if (n > 0) addItem(entry.k, entry.id);
    });

    let estimated = 0;
    seriesData.forEach(series => {
        if (loggedIds.has('series:' + series.id) || !inYear(series.lastWatchedAt)) return;
        const watched = getSeriesTotals(series).watched;
        if (!watched) return;
        episodes += watched;
        minutes += watched * episodeMinutes(series);
        estimated++;
        touched.set('series:' + series.id, { kind: 'series', item: series });
    });
    moviesData.forEach(movie => {
        if (loggedIds.has('movie:' + movie.id) || !movie.watched || !inYear(movie.lastWatchedAt)) return;
        movies += 1;
        minutes += movieMinutes(movie);
        estimated++;
        touched.set('movie:' + movie.id, { kind: 'movie', item: movie });
    });

    const items = Array.from(touched.values());
    const tally = (pairs) => {
        const counts = new Map();
        pairs.forEach(name => counts.set(name, (counts.get(name) || 0) + 1));
        return Array.from(counts.entries()).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
    };
    const categories = tally(items.flatMap(({ item }) => (item.categories || [])
        .map(id => (categoriesData.find(c => c.id === id) || {}).name)
        .filter(Boolean)));
    const platforms = tally(items.map(({ item }) => item.platform || 'Diğer'));
    const topRated = items
        .filter(({ item }) => item.myRating != null)
        .sort((a, b) => b.item.myRating - a.item.myRating)
        .slice(0, 5);

    return {
        year,
        episodes: Math.max(0, episodes),
        movies: Math.max(0, movies),
        minutes: Math.max(0, minutes),
        titles: items.length,
        categories,
        platforms,
        topRated,
        estimated
    };
}

function summaryYears() {
    const years = new Set();
    getWatchLog().forEach(e => {
        const y = new Date(e.t).getFullYear();
        if (Number.isFinite(y)) years.add(y);
    });
    [...seriesData, ...moviesData].forEach(item => {
        const ts = item.lastWatchedAt;
        if (!ts) return;
        const y = new Date(ts).getFullYear();
        if (Number.isFinite(y)) years.add(y);
    });
    years.add(new Date().getFullYear());
    return Array.from(years).sort((a, b) => b - a);
}

function formatHours(minutes) {
    const hours = Math.floor(minutes / 60);
    const rest = Math.round(minutes % 60);
    if (!hours) return `${rest} dk`;
    return rest ? `${hours} sa ${rest} dk` : `${hours} sa`;
}

function renderYearSummary() {
    const body = document.getElementById('yearSummaryBody');
    const select = document.getElementById('yearSummarySelect');
    if (!body || !select) return;

    const years = summaryYears();
    const wanted = Number(select.value) || new Date().getFullYear();
    const year = years.includes(wanted) ? wanted : years[0];
    select.innerHTML = years.map(y => `<option value="${y}">${y}</option>`).join('');
    select.value = String(year);
    renderHeatmap(year);

    const summary = buildYearSummary(year);
    if (!summary.titles && !summary.episodes && !summary.movies) {
        body.innerHTML = `<p class="text-sm opacity-70">${year} yılında işaretlenmiş izleme yok.</p>`;
        return;
    }

    const kpis = [
        { label: 'İzlenen bölüm', value: summary.episodes },
        { label: 'İzlenen film', value: summary.movies },
        { label: 'Toplam süre', value: formatHours(summary.minutes), small: true },
        { label: 'Farklı yapım', value: summary.titles }
    ];
    const list = (title, rows, empty) => `
        <div class="year-list">
            <h4>${esc(title)}</h4>
            ${rows.length ? rows.slice(0, 5).map(r => `<div class="stats-list-item"><span>${esc(r.name)}</span><span class="opacity-70">${esc(r.count)}</span></div>`).join('')
                : `<p class="text-sm opacity-60">${esc(empty)}</p>`}
        </div>`;

    body.innerHTML = `
        <div class="year-kpis">
            ${kpis.map(k => `<div class="stats-kpi"><div class="value${k.small ? ' value-sm' : ''}">${esc(k.value)}</div><div class="label">${esc(k.label)}</div></div>`).join('')}
        </div>
        <div class="year-lists">
            ${list('En çok izlediğin türler', summary.categories, 'Kategori atanmış yapım yok.')}
            ${list('Platformlar', summary.platforms, 'Platform bilgisi yok.')}
            <div class="year-list">
                <h4>Yılın favorileri</h4>
                ${summary.topRated.length
                    ? summary.topRated.map(({ item }) => `<div class="stats-list-item"><span>${esc(item.name)}</span><span class="text-pink-500"><i class="fas fa-heart"></i> ${esc(item.myRating)}</span></div>`).join('')
                    : '<p class="text-sm opacity-60">Bu yıl izlediklerine puan vermemişsin.</p>'}
            </div>
        </div>
        <p class="year-note">
            <i class="fas fa-circle-info mr-1"></i>Süreler, bilinmeyen durumlarda bölüm başına ${DEFAULT_EPISODE_MINUTES} dk ve film başına ${DEFAULT_MOVIE_MINUTES} dk varsayılarak hesaplanır.
            ${summary.estimated ? `${summary.estimated} yapım, bölüm bölüm kayıt tutulmadan önce izlendiği için son izleme tarihine göre bu yıla sayıldı.` : ''}
            İzleme günlüğü yedek dosyasına dahildir; otomatik senkron açıksa cihazların arasında da eşitlenir.
        </p>`;
}

// =====================================================================
// Yedek hatırlatması
// =====================================================================
const BACKUP_WARN_DAYS = 30;
const BACKUP_SNOOZE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

function markBackupTaken() {
    try {
        localStorage.setItem('lastBackupAt', new Date().toISOString());
        localStorage.removeItem('backupReminderSnoozedAt');
    } catch (_) {}
    renderBackupReminder();
}

// { state: 'ok' | 'never' | 'stale' | 'nodata', days }
function backupStatus() {
    if (seriesData.length + moviesData.length === 0) return { state: 'nodata', days: 0 };
    let last = null;
    try { last = localStorage.getItem('lastBackupAt'); } catch (_) {}
    const ts = getTimestamp(last);
    if (!ts) return { state: 'never', days: 0 };
    const days = Math.floor((Date.now() - ts) / DAY_MS);
    return { state: days >= BACKUP_WARN_DAYS ? 'stale' : 'ok', days };
}

function backupMessage(status) {
    if (status.state === 'never') return 'Verilerin yalnızca bu tarayıcıda duruyor ve henüz hiç yedek almadın.';
    if (status.state === 'stale') return `Son yedeğinin üzerinden ${status.days} gün geçti.`;
    return '';
}

function renderBackupReminder() {
    const status = backupStatus();
    const message = backupMessage(status);

    // Pencere içindeki uyarı: ertelemeden bağımsız, her zaman güncel durumu gösterir
    const modalBox = document.getElementById('backupReminder');
    if (modalBox) {
        modalBox.classList.toggle('hidden', !message);
        if (message) {
            modalBox.innerHTML = `<i class="fas fa-shield-halved mr-2"></i>${esc(message)} <button type="button" class="helper-link" data-backup-now>Şimdi yedek al</button>`;
        }
    }

    const banner = document.getElementById('backupBanner');
    if (!banner) return;
    let snoozed = 0;
    try { snoozed = getTimestamp(localStorage.getItem('backupReminderSnoozedAt')); } catch (_) {}
    const isSnoozed = snoozed && Date.now() - snoozed < BACKUP_SNOOZE_DAYS * DAY_MS;
    if (!message || isSnoozed) {
        banner.classList.add('hidden');
        banner.innerHTML = '';
        return;
    }
    banner.classList.remove('hidden');
    banner.innerHTML = `
        <span><i class="fas fa-shield-halved mr-2"></i>${esc(message)} Tarayıcı verisi silinirse geri dönüşü yok.</span>
        <span class="backup-banner-actions">
            <button type="button" class="btn btn-primary btn-sm" data-backup-now><i class="fas fa-download mr-1"></i>Yedek al</button>
            <button type="button" class="btn btn-secondary btn-sm" data-backup-snooze>${BACKUP_SNOOZE_DAYS} gün sonra hatırlat</button>
        </span>`;
}

function setupBackupReminder() {
    document.addEventListener('click', e => {
        const target = e.target;
        if (!(target instanceof Element)) return;
        if (target.closest('[data-backup-now]')) {
            const exportBtn = document.getElementById('exportData');
            if (exportBtn) exportBtn.click();
            return;
        }
        if (target.closest('[data-backup-snooze]')) {
            try { localStorage.setItem('backupReminderSnoozedAt', new Date().toISOString()); } catch (_) {}
            renderBackupReminder();
        }
    });
    renderBackupReminder();
}

// =====================================================================
// Sürüm geçmişi (geri alınamayan işlemlerden önce otomatik kopya)
// =====================================================================
const SNAPSHOT_KEY = 'dataSnapshots';
const SNAPSHOT_MAX = 5;
const SNAPSHOT_CHARS_MAX = 1200000; // ~1.2 MB: localStorage kotasını zorlamamak için

function getSnapshots() {
    const list = safeParse(SNAPSHOT_KEY, []);
    return Array.isArray(list) ? list.filter(x => x && x.at && x.data) : [];
}

function storeSnapshots(list) {
    // Kota dolarsa en eskiden başlayarak at
    let current = list.slice(-SNAPSHOT_MAX);
    while (current.length) {
        const text = JSON.stringify(current);
        if (text.length <= SNAPSHOT_CHARS_MAX) {
            try {
                __origSetItem(SNAPSHOT_KEY, text);
                return true;
            } catch (_) { /* kota: bir eskiyi daha at */ }
        }
        current = current.slice(1);
    }
    try { __origSetItem(SNAPSHOT_KEY, '[]'); } catch (_) {}
    return false;
}

function createSnapshot(label) {
    const snapshot = {
        at: new Date().toISOString(),
        label: String(label || 'Değişiklik'),
        counts: { series: seriesData.length, movies: moviesData.length },
        data: {
            series: seriesData,
            movies: moviesData,
            categories: categoriesData,
            tags: tagsData
        }
    };
    return storeSnapshots([...getSnapshots(), snapshot]);
}

function applySnapshot(snapshot) {
    const data = snapshot && snapshot.data;
    if (!data) return false;
    seriesData = normalizeSeriesList(data.series);
    moviesData = normalizeMoviesList(data.movies);
    categoriesData = normalizeCategoriesList(data.categories) || categoriesData;
    tagsData = normalizeTagsData(data.tags);
    // Kopyadan sonra silinenlerin mezar taşları, geri getirileni tekrar silmesin
    deletedItems = normalizeDeleted(null);
    selectedBulkKeys = new Set();
    localStorage.setItem('seriesData', JSON.stringify(seriesData));
    localStorage.setItem('moviesData', JSON.stringify(moviesData));
    localStorage.setItem('categoriesData', JSON.stringify(categoriesData));
    localStorage.setItem('tagsData', JSON.stringify(tagsData));
    localStorage.setItem('deletedItems', JSON.stringify(deletedItems));
    refreshAll();
    return true;
}

function renderSnapshots() {
    const listEl = document.getElementById('snapshotList');
    const limitEl = document.getElementById('snapshotLimit');
    if (!listEl) return;
    if (limitEl) limitEl.textContent = String(SNAPSHOT_MAX);
    const snapshots = getSnapshots().slice().reverse();
    if (!snapshots.length) {
        listEl.innerHTML = '<p class="text-sm opacity-70">Henüz kayıtlı kopya yok. İlk toplu işlemde otomatik oluşur.</p>';
        return;
    }
    listEl.innerHTML = snapshots.map((snap, index) => `
        <div class="snapshot-item">
            <div class="min-w-0">
                <div class="snapshot-label">${esc(snap.label)}</div>
                <div class="snapshot-meta">${esc(new Date(snap.at).toLocaleString('tr-TR'))} · ${esc(snap.counts ? snap.counts.series : '?')} dizi, ${esc(snap.counts ? snap.counts.movies : '?')} film</div>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" data-snapshot-restore="${index}"><i class="fas fa-clock-rotate-left mr-1"></i>Geri Yükle</button>
        </div>`).join('');
}

function restoreSnapshotAt(reverseIndex) {
    const snapshots = getSnapshots().slice().reverse();
    const snapshot = snapshots[reverseIndex];
    if (!snapshot) return;
    const when = new Date(snapshot.at).toLocaleString('tr-TR');
    if (!confirm(`${when} tarihli kopya geri yüklenecek (${snapshot.counts.series} dizi, ${snapshot.counts.movies} film).\n\nŞu anki verilerin "Geri yükleme öncesi" adıyla kopyalanacak. Devam edilsin mi?`)) return;
    createSnapshot('Geri yükleme öncesi');
    if (applySnapshot(snapshot)) {
        renderSnapshots();
        showToast('Veriler seçilen kopyadan geri yüklendi.');
    }
}

// =====================================================================
// Veri bakımı: yinelenen kayıtlar, eksikler, kopuk bağlantılar
// =====================================================================

function fieldScore(item) {
    return ['imageUrl', 'description', 'trailerUrl', 'imdbRating', 'releaseDate', 'runtime', 'notes', 'myRating']
        .filter(f => !isEmptyField(item[f])).length;
}

// Aynı TMDB numarası ya da aynı ad. Adı aynı olup numarası farklı olanlar ayrı yapımdır (eski ve yeni çevrim).
function isSameTitle(a, b) {
    if (a.tmdbId && b.tmdbId) return Number(a.tmdbId) === Number(b.tmdbId);
    const name = normalizeTitle(a.name);
    if (!name || name !== normalizeTitle(b.name)) return false;
    const year = x => String(x.releaseDate || '').slice(0, 4);
    return !year(a) || !year(b) || Math.abs(year(a) - year(b)) <= 1;
}

function duplicateGroups(list) {
    const groups = [];
    list.forEach(item => {
        // Gruptaki herkesle uyuşmalı: numarasız bir kayıt iki farklı yapımı birbirine bağlamasın
        const group = groups.find(g => g.every(x => isSameTitle(x, item)));
        if (group) group.push(item);
        else groups.push([item]);
    });
    return groups.filter(group => group.length > 1);
}

// Aynı adlı kayıtları en dolu olanda birleştirir, diğerlerini siler
function mergeDuplicateGroup(kind, group) {
    const sorted = [...group].sort((a, b) => (fieldScore(b) - fieldScore(a)) || (getTimestamp(a.createdAt) - getTimestamp(b.createdAt)));
    const primary = sorted[0];
    const others = sorted.slice(1);

    others.forEach(other => {
        ['imageUrl', 'description', 'trailerUrl', 'imdbRating', 'releaseDate', 'runtime', 'notes', 'tmdbId', 'tmdbType', 'imdbId', 'tvmazeId', 'originalName'].forEach(field => {
            if (isEmptyField(primary[field]) && !isEmptyField(other[field])) primary[field] = other[field];
        });
        if (primary.platform === 'Diğer' && other.platform && other.platform !== 'Diğer') primary.platform = other.platform;
        primary.categories = Array.from(new Set([...(primary.categories || []), ...(other.categories || [])]));
        primary.tags = Array.from(new Set([...(primary.tags || []), ...(other.tags || [])]));
        if (other.myRating != null && (primary.myRating == null || other.myRating > primary.myRating)) primary.myRating = other.myRating;

        if (kind === 'series') {
            (other.seasons || []).forEach(season => {
                const existing = (primary.seasons || []).find(x => x.season === season.season);
                if (!existing) {
                    primary.seasons.push(normalizeSeason({ ...season, id: newId() }));
                    return;
                }
                existing.totalEpisodes = Math.max(existing.totalEpisodes || 0, season.totalEpisodes || 0);
                existing.watchedEpisodes = Math.max(existing.watchedEpisodes || 0, season.watchedEpisodes || 0);
                if (!existing.releaseDate && season.releaseDate) existing.releaseDate = season.releaseDate;
                if (getTimestamp(season.lastWatchedAt) > getTimestamp(existing.lastWatchedAt)) existing.lastWatchedAt = season.lastWatchedAt;
            });
            primary.seasons.sort((a, b) => a.season - b.season);
            refreshSeriesLastWatched(primary);
        } else {
            if (other.watched) primary.watched = true;
            if (getTimestamp(other.lastWatchedAt) > getTimestamp(primary.lastWatchedAt)) primary.lastWatchedAt = other.lastWatchedAt;
        }
    });

    primary.updatedAt = new Date().toISOString();
    const removeIds = new Set(others.map(o => String(o.id)));
    removeIds.forEach(id => markDeleted(kind === 'series' ? 'series' : 'movies', id));
    if (kind === 'series') seriesData = seriesData.filter(x => !removeIds.has(String(x.id)));
    else moviesData = moviesData.filter(x => !removeIds.has(String(x.id)));
    return others.length;
}

function findDataIssues() {
    const issues = [];
    const allItems = [...seriesData, ...moviesData];

    const dupSeries = duplicateGroups(seriesData);
    const dupMovies = duplicateGroups(moviesData);
    const dupCount = dupSeries.concat(dupMovies).reduce((sum, g) => sum + g.length - 1, 0);
    if (dupCount) {
        const names = dupSeries.concat(dupMovies).map(g => g[0].name).slice(0, 5);
        issues.push({
            id: 'duplicates',
            title: `${dupCount} yinelenen kayıt`,
            detail: `Aynı ada sahip kayıtlar: ${names.join(', ')}${dupSeries.length + dupMovies.length > 5 ? ' …' : ''}. Birleştirme, en dolu kaydı tutup diğerlerindeki eksik bilgileri, kategorileri, etiketleri ve izleme ilerlemesini ona taşır.`,
            fixLabel: 'Birleştir',
            fix: () => {
                let removed = 0;
                dupSeries.forEach(group => { removed += mergeDuplicateGroup('series', group); });
                dupMovies.forEach(group => { removed += mergeDuplicateGroup('movie', group); });
                localStorage.setItem('seriesData', JSON.stringify(seriesData));
                localStorage.setItem('moviesData', JSON.stringify(moviesData));
                localStorage.setItem('deletedItems', JSON.stringify(deletedItems));
                return `${removed} yinelenen kayıt birleştirildi.`;
            }
        });
    }

    const missing = allItems.filter(itemNeedsFill);
    if (missing.length) {
        issues.push({
            id: 'missing',
            title: `${missing.length} kayıtta eksik bilgi`,
            detail: 'Posteri, fragmanı, açıklaması, puanı, çıkış tarihi veya süresi boş olan kayıtlar var. "Eksikleri Tamamla" bunları internetten doldurmayı dener.',
            fixLabel: 'Eksikleri Tamamla',
            fix: () => {
                closeModal(document.getElementById('maintenanceModal'));
                const settings = document.getElementById('settingsModal');
                if (settings) {
                    openModal(settings);
                    const target = document.getElementById('startBulkFillBtn');
                    if (target && target.scrollIntoView) target.scrollIntoView({ block: 'center' });
                }
                return null; // ayrı bir akışa geçildi
            }
        });
    }

    const categoryIds = new Set(categoriesData.map(c => c.id));
    const orphanItems = allItems.filter(item => (item.categories || []).some(id => !categoryIds.has(id)));
    if (orphanItems.length) {
        issues.push({
            id: 'orphanCategories',
            title: `${orphanItems.length} kayıtta silinmiş kategori`,
            detail: 'Bu kayıtlar artık var olmayan kategorilere bağlı. Temizleme yalnızca kopuk bağlantıları siler.',
            fixLabel: 'Temizle',
            fix: () => {
                orphanItems.forEach(item => { item.categories = (item.categories || []).filter(id => categoryIds.has(id)); });
                localStorage.setItem('seriesData', JSON.stringify(seriesData));
                localStorage.setItem('moviesData', JSON.stringify(moviesData));
                return `${orphanItems.length} kayıttaki kopuk kategori bağlantısı silindi.`;
            }
        });
    }

    const knownTags = new Set(tagsData.map(t => t.name));
    const usedTags = new Set(allItems.flatMap(item => item.tags || []));
    const unknownTags = Array.from(usedTags).filter(name => !knownTags.has(name));
    if (unknownTags.length) {
        issues.push({
            id: 'unknownTags',
            title: `${unknownTags.length} etiket listede yok`,
            detail: `Kayıtlarda kullanılan ama etiket listesinde olmayan etiketler: ${unknownTags.slice(0, 8).join(', ')}${unknownTags.length > 8 ? ' …' : ''}`,
            fixLabel: 'Listeye ekle',
            fix: () => {
                unknownTags.forEach(name => tagsData.push({ id: newId(), name }));
                tagsData = normalizeTagsData(tagsData);
                localStorage.setItem('tagsData', JSON.stringify(tagsData));
                return `${unknownTags.length} etiket listeye eklendi.`;
            }
        });
    }

    const unusedTags = tagsData.filter(t => !usedTags.has(t.name));
    if (unusedTags.length) {
        issues.push({
            id: 'unusedTags',
            title: `${unusedTags.length} kullanılmayan etiket`,
            detail: `Hiçbir kayıtta kullanılmayan etiketler: ${unusedTags.map(t => t.name).slice(0, 8).join(', ')}${unusedTags.length > 8 ? ' …' : ''}`,
            fixLabel: 'Kaldır',
            fix: () => {
                const remove = new Set(unusedTags.map(t => String(t.id)));
                remove.forEach(id => markDeleted('tags', id));
                tagsData = tagsData.filter(t => !remove.has(String(t.id)));
                localStorage.setItem('tagsData', JSON.stringify(tagsData));
                localStorage.setItem('deletedItems', JSON.stringify(deletedItems));
                return `${unusedTags.length} etiket kaldırıldı.`;
            }
        });
    }

    // Bölüm sayısı girilmemiş ama izlenmiş sezonlar: ilerleme yüzdesi hesaplanamaz
    const badSeasons = [];
    seriesData.forEach(series => {
        (series.seasons || []).forEach(season => {
            if (!season.totalEpisodes && season.watchedEpisodes > 0) badSeasons.push({ series, season });
        });
    });
    if (badSeasons.length) {
        const names = Array.from(new Set(badSeasons.map(b => b.series.name))).slice(0, 5);
        issues.push({
            id: 'seasons',
            title: `${badSeasons.length} sezonda bölüm sayısı eksik`,
            detail: `İzlenmiş görünen ama toplam bölüm sayısı girilmemiş sezonlar var (${names.join(', ')}); bu dizilerin ilerlemesi hesaplanamıyor. Düzeltme, toplam bölümü izlenen sayıya eşitleyip sezonu tamamlanmış sayar. Gerçek bölüm sayısını internetten almak için "Eksikleri Tamamla"yı kullan.`,
            fixLabel: 'Düzelt',
            fix: () => {
                badSeasons.forEach(({ season }) => { season.totalEpisodes = season.watchedEpisodes; });
                localStorage.setItem('seriesData', JSON.stringify(seriesData));
                return `${badSeasons.length} sezonun bölüm sayısı düzeltildi.`;
            }
        });
    }

    return issues;
}

let maintenanceIssues = [];

function renderMaintenance() {
    const listEl = document.getElementById('maintenanceIssues');
    if (!listEl) return;
    maintenanceIssues = findDataIssues();
    listEl.innerHTML = maintenanceIssues.length
        ? maintenanceIssues.map((issue, index) => `
            <div class="maintenance-issue">
                <div class="min-w-0">
                    <div class="maintenance-issue-title"><i class="fas fa-triangle-exclamation mr-2 text-amber-500"></i>${esc(issue.title)}</div>
                    <p class="maintenance-issue-detail">${esc(issue.detail)}</p>
                </div>
                <button type="button" class="btn btn-primary btn-sm" data-issue-fix="${index}">${esc(issue.fixLabel)}</button>
            </div>`).join('')
        : '<p class="maintenance-ok"><i class="fas fa-circle-check mr-2 text-emerald-500"></i>Veride düzeltilmesi gereken bir şey bulunamadı.</p>';
    renderSnapshots();
    renderBackupReminder();
}

function setupMaintenance() {
    const modal = document.getElementById('maintenanceModal');
    const openBtn = document.getElementById('openMaintenance');
    if (!modal || !openBtn) return;
    openBtn.addEventListener('click', () => {
        renderMaintenance();
        openModal(modal);
    });
    const closeBtn = document.getElementById('closeMaintenanceModal');
    if (closeBtn) closeBtn.addEventListener('click', () => closeModal(modal));

    modal.addEventListener('click', e => {
        const target = e.target;
        if (!(target instanceof Element)) return;

        const fixBtn = target.closest('[data-issue-fix]');
        if (fixBtn) {
            const issue = maintenanceIssues[Number(fixBtn.getAttribute('data-issue-fix'))];
            if (!issue) return;
            createSnapshot('Bakım: ' + issue.title);
            const message = issue.fix();
            if (message) {
                refreshAll();
                renderMaintenance();
                showToast(message);
            }
            return;
        }

        const restoreBtn = target.closest('[data-snapshot-restore]');
        if (restoreBtn) restoreSnapshotAt(Number(restoreBtn.getAttribute('data-snapshot-restore')));
    });
}

// --- Klavye kısayolları ---
// "/" : aktif sekmede aramaya odaklan, "n" : yeni dizi/film ekle
document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const el = document.activeElement;
    const typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
    if (typing || document.querySelector('.modal.active')) return;
    const tabId = getActiveTabId();
    if (e.key === '/') {
        const search = tabId === 'moviesTab' ? searchMovies : tabId === 'trailersTab' ? trailersSearch : tabId === 'seriesTab' ? searchSeries : null;
        if (search) {
            e.preventDefault();
            search.focus();
            search.select();
        }
    } else if (e.key === 'n' || e.key === 'N') {
        if (tabId === 'seriesTab') { e.preventDefault(); addSeries(); }
        else if (tabId === 'moviesTab') { e.preventDefault(); addMovie(); }
    }
});
