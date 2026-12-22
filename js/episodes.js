// İzlek — Bölüm listesi: bölüm adları, konuları, tarihleri ve haftalık yeni bölüm takibi.
// Dosyalar index.html içindeki sırayla, aynı global kapsamda yüklenir.

const EPISODE_CACHE_PREFIX = 'episodes:';
const EPISODE_CACHE_MAX = 40; // en çok bu kadar sezonun bölümleri saklanır
const EPISODE_TTL_ENDED = 60 * 24 * 60 * 60 * 1000; // yayını bitmiş sezon
const EPISODE_TTL_AIRING = 12 * 60 * 60 * 1000; // yayını süren ya da konusu eksik sezon
const AIRING_REFRESH_MAX = 12; // açılışta en çok bu kadar dizinin yeni bölüm tarihi yenilenir

const episodeState = new Map(); // "tmdbId:sezon" -> { status: 'loading' | 'error' | 'ready', list, message }
const revealedEpisodes = new Set(); // konusu açılmış, henüz izlenmemiş bölümler: "sezonKimliği:sıra"

function episodeKey(series, season) {
    return (series.tmdbId || 'x' + series.id) + ':' + season.season;
}

// "25 Aralık Cuma"
function formatDayTr(dateString) {
    const d = parseLocalDate(dateString);
    return d ? d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' }) : '';
}

function hasAired(episode) {
    return !episode.date || episode.date <= isoLocalDate(new Date());
}

// "Sezonu bitir" yayınlanmamış bölümleri işaretlemesin; tarihler bilinmiyorsa sezonun tamamı sayılır
function airedEpisodeCount(series, season) {
    const list = peekEpisodes(series, season);
    const firstFuture = list ? list.findIndex(e => !hasAired(e)) : -1;
    return firstFuture < 0 ? season.totalEpisodes : Math.min(season.totalEpisodes, firstFuture);
}

function isGenericEpisodeName(name) {
    return !name || /^(\d+\.\s*bölüm|bölüm\s*\d+|episode\s*\d+)$/i.test(name.trim());
}

function mapEpisodes(data) {
    return (data.episodes || []).map(e => ({
        no: e.episode_number,
        name: e.name || '',
        overview: String(e.overview || '').slice(0, 500),
        date: e.air_date || null,
        runtime: normalizeRuntime(e.runtime)
    }));
}

// Türkçesi eksik ad ve konular İngilizcesiyle tamamlanır
function fillFromEnglish(list, english) {
    return list.map((e, i) => {
        const en = english.find(x => x.no === e.no) || english[i];
        if (!en) return e;
        const useOverview = !e.overview && en.overview;
        return {
            ...e,
            name: isGenericEpisodeName(e.name) && !isGenericEpisodeName(en.name) ? en.name : e.name,
            overview: useOverview ? en.overview : e.overview,
            ...(useOverview ? { en: true } : {})
        };
    });
}

function episodeTtl(list) {
    const today = isoLocalDate(new Date());
    return list.some(e => !e.date || e.date >= today || !e.overview) ? EPISODE_TTL_AIRING : EPISODE_TTL_ENDED;
}

async function fetchSeasonEpisodes(tmdbId, seasonNo) {
    const key = EPISODE_CACHE_PREFIX + tmdbId + ':' + seasonNo;
    const cached = readApiCache(key);
    if (cached && Date.now() - cached.at < episodeTtl(cached.data)) return cached.data;
    const path = `/tv/${tmdbId}/season/${seasonNo}`;
    try {
        let list = mapEpisodes(await tmdbFetch(path));
        if (list.some(e => hasAired(e) && (!e.overview || isGenericEpisodeName(e.name)))) {
            try { list = fillFromEnglish(list, mapEpisodes(await tmdbFetch(path, { language: 'en-US' }))); } catch (_) {}
        }
        writeApiCache(key, list, EPISODE_CACHE_PREFIX, EPISODE_CACHE_MAX);
        return list;
    } catch (err) {
        if (cached) return cached.data; // çevrimdışıyken eski liste hiç yoktan iyidir
        throw err;
    }
}

// Ağa çıkmadan bilinen bölümler (bellek ya da önbellek)
function peekEpisodes(series, season) {
    if (!series || !season) return null;
    const state = episodeState.get(episodeKey(series, season));
    if (state && state.status === 'ready') return state.list;
    if (!series.tmdbId) return null;
    const cached = readApiCache(EPISODE_CACHE_PREFIX + series.tmdbId + ':' + season.season);
    return cached && Array.isArray(cached.data) ? cached.data : null;
}

// Bölümleri getirir; geldiğinde yalnızca o sezonun listesini yeniler
async function ensureEpisodes(series, season) {
    if (!hasTmdbKey() || !series || !season) return;
    const before = episodeState.get(episodeKey(series, season));
    if (before && before.status !== 'error') return;
    const pendingKey = episodeKey(series, season);
    episodeState.set(pendingKey, { status: 'loading' });
    refreshEpisodeViews(series, season);
    let state;
    try {
        const tmdbId = await resolveTmdbId('series', series);
        if (!tmdbId) throw new Error('Dizi TMDB\'de bulunamadı. Düzenle ekranındaki ✨ ile doğru yapımı seçersen bölümler gelir.');
        state = { status: 'ready', list: await fetchSeasonEpisodes(tmdbId, season.season) };
    } catch (err) {
        state = { status: 'error', message: err.status === 404 ? 'Bu sezonun bölümleri TMDB\'de yok.' : err.message };
    }
    // Kimlik bu arada bulunduysa anahtar değişmiştir
    episodeState.delete(pendingKey);
    episodeState.set(episodeKey(series, season), state);
    refreshEpisodeViews(series, season);
}

function refreshEpisodeViews(series, season) {
    document.querySelectorAll('#cardDetailBody .episode-list').forEach(el => {
        if (el.getAttribute('data-season-id') === String(season.id)) el.innerHTML = renderEpisodeRows(series, season);
    });
    document.querySelectorAll('#cardDetailBody .next-episode-info').forEach(el => {
        if (el.getAttribute('data-season-id') === String(season.id)) el.innerHTML = renderNextEpisodeInfo(series, season);
    });
}

function renderEpisodeList(series, season) {
    return `<div class="episode-list" data-season-id="${esc(season.id)}">${renderEpisodeRows(series, season)}</div>`;
}

function renderEpisodeRows(series, season) {
    if (!hasTmdbKey()) {
        return '<p class="episode-note">Bölüm adları ve konuları için TMDB anahtarı gerekli. <button type="button" class="helper-link" data-open-settings>Ayarlar\'dan ekle</button></p>';
    }
    const state = episodeState.get(episodeKey(series, season));
    if (state && state.status === 'error') {
        return `<p class="episode-note">${esc(state.message)} <button type="button" class="helper-link" data-episode-retry="${esc(season.id)}" data-series-id="${esc(series.id)}">Tekrar dene</button></p>`;
    }
    const list = peekEpisodes(series, season);
    if (!list) return '<p class="episode-note"><i class="fas fa-spinner fa-spin mr-1"></i>Bölümler getiriliyor...</p>';
    if (!list.length) return '<p class="episode-note">Bu sezonun bölümleri henüz açıklanmamış.</p>';
    return list.map((episode, i) => {
        const order = i + 1;
        const watched = order <= season.watchedEpisodes;
        const aired = hasAired(episode);
        const hidden = !watched && !revealedEpisodes.has(season.id + ':' + order);
        const meta = [
            episode.date ? (aired ? formatDate(episode.date) : formatDayTr(episode.date)) : '',
            episode.runtime ? episode.runtime + ' dk' : ''
        ].filter(Boolean).join(' · ');
        const action = watched ? 'Bu bölümü ve sonrasını izlenmedi yap' : order > season.watchedEpisodes + 1 ? `${order}. bölüme kadar izledim` : 'Bu bölümü izledim';
        return `
            <div class="episode-row${watched ? ' is-watched' : ''}${aired ? '' : ' is-future'}${order === season.watchedEpisodes + 1 ? ' is-next' : ''}">
                <button type="button" class="episode-check" data-episode-set="${order}" data-series-id="${esc(series.id)}" data-season-id="${esc(season.id)}"
                    aria-pressed="${watched}" title="${esc(aired ? action : 'Henüz yayınlanmadı')}" aria-label="${esc(order + '. bölüm: ' + (aired ? action : 'henüz yayınlanmadı'))}"${aired || watched ? '' : ' disabled'}>
                    <i class="fas ${watched ? 'fa-check' : aired ? 'fa-play' : 'fa-hourglass-half'}"></i>
                </button>
                <div class="episode-body">
                    <div class="episode-title"><span class="episode-no">${order}</span> ${esc(episode.name || order + '. bölüm')}</div>
                    ${meta ? `<div class="episode-meta">${esc(meta)}</div>` : ''}
                    ${episode.overview ? (hidden
                        ? `<button type="button" class="episode-overview is-hidden" data-episode-reveal="${esc(season.id)}:${order}" aria-label="${order}. bölümün konusunu göster"><span aria-hidden="true">${esc(episode.overview)}</span><em><i class="fas fa-eye mr-1"></i>Konuyu göster</em></button>`
                        : `<p class="episode-overview"${episode.en ? ' lang="en"' : ''}>${esc(episode.overview)}</p>`) : ''}
                </div>
            </div>`;
    }).join('');
}

// "Sıradaki" satırının altı: bölümün adı, yayınlanmadıysa tarihi
function renderNextEpisodeInfo(series, season) {
    const list = peekEpisodes(series, season);
    const episode = list && list[season.watchedEpisodes];
    if (!episode) return '';
    const parts = [];
    if (!isGenericEpisodeName(episode.name)) parts.push(`<span class="next-episode-name">${esc(episode.name)}</span>`);
    if (!hasAired(episode)) parts.push(`<span class="next-episode-date"><i class="fas fa-hourglass-half mr-1"></i>${esc(formatDayTr(episode.date))} yayınlanacak</span>`);
    return parts.join(' ');
}

function setEpisodeWatched(seriesId, seasonId, order) {
    const series = findSeries(seriesId);
    const season = series && series.seasons.find(x => String(x.id) === String(seasonId));
    if (!season) return;
    const before = season.watchedEpisodes;
    // Bölüm sayısı eksik girilmişse listeden tamamla ki işaret tutsun
    const list = peekEpisodes(series, season);
    if (list && order > season.totalEpisodes) season.totalEpisodes = list.length;
    const target = order <= before ? order - 1 : order;
    if (!setSeasonWatched(seriesId, seasonId, target)) return;
    openSeasonIds.add(String(seasonId));
    filterSeries();
    updateTotalStats();
    const count = Math.abs(season.watchedEpisodes - before);
    const text = target > before
        ? (count === 1 ? `S${season.season} · B${order} izlendi.` : `S${season.season}: B${before + 1}-B${order} izlendi (${count} bölüm).`)
        : (count === 1 ? `S${season.season} · B${order} geri alındı.` : `S${season.season}: ${count} bölüm geri alındı.`);
    showToast(text, { actionLabel: 'Geri Al', duration: 7000, onAction: () => {
        if (setSeasonWatched(seriesId, seasonId, before)) { filterSeries(); updateTotalStats(); }
    } });
}

// Detay açılınca: sıradaki bölümün sezonu ve açık sezonlar yüklenir
function loadDetailEpisodes() {
    if (!cardDetail || cardDetail.kind !== 'series' || !hasTmdbKey()) return;
    const series = findSeries(cardDetail.id);
    if (!series) return;
    const next = getSeriesTotals(series).next;
    series.seasons
        .filter(s => openSeasonIds.has(String(s.id)) || (next && s.id === next.id))
        .forEach(s => ensureEpisodes(series, s));
}

// =====================================================================
// Haftalık yeni bölüm
// =====================================================================
// Kayıttaki "sıradaki yayın" bugün ya da ilerideyse döndürür
function getAiringEpisode(series) {
    const next = series && series.nextEpisode;
    if (!next || series.userStatus === 'dropped') return null;
    return next.date >= isoLocalDate(new Date()) ? next : null;
}

function renderAiringEpisode(series) {
    const next = getAiringEpisode(series);
    // Sezonun ilk bölümü zaten "yeni sezon geliyor" satırında yazar
    if (!next || next.episode === 1) return '';
    const days = getDaysUntilRelease(next.date);
    return `
        <div class="next-episode season-check is-upcoming">
            <span><i class="fas fa-tower-broadcast mr-1"></i>Yeni bölüm S${esc(next.season)} · B${esc(next.episode)}: <strong>${esc(formatDayTr(next.date))}</strong></span>
            <span class="season-check-days">${days === 0 ? 'bugün' : days === 1 ? 'yarın' : esc(days) + ' gün kaldı'}</span>
        </div>`;
}

// Takvim için: sıradaki yayın + (bölümleri biliniyorsa) sezonun kalan bölümleri
function getEpisodeReleases(series) {
    if (series.userStatus === 'dropped') return [];
    const today = isoLocalDate(new Date());
    const found = new Map();
    const next = getAiringEpisode(series);
    if (next) found.set(next.date, { date: next.date, label: `S${next.season} · B${next.episode}` });
    (series.seasons || []).slice(-2).forEach(season => {
        (peekEpisodes(series, season) || []).forEach((e, i) => {
            if (e.date && e.date >= today && !found.has(e.date)) found.set(e.date, { date: e.date, label: `S${season.season} · B${i + 1}` });
        });
    });
    return Array.from(found.values());
}

// Yayın tarihi geçmiş dizilerde bir sonraki bölümün tarihini arka planda yenile
async function refreshAiringEpisodes() {
    if (!hasTmdbKey() || (typeof navigator !== 'undefined' && navigator.onLine === false)) return 0;
    const today = isoLocalDate(new Date());
    const stale = seriesData.filter(s => s.nextEpisode && s.nextEpisode.date < today && s.userStatus !== 'dropped'
        && !(s.seasonCheck && isoLocalDate(new Date(s.seasonCheck.at)) === today)).slice(0, AIRING_REFRESH_MAX);
    let updated = 0;
    for (const series of stale) {
        try { await runSeasonCheck(series); updated++; } catch (_) { break; }
    }
    if (updated) {
        localStorage.setItem('seriesData', JSON.stringify(seriesData));
        refreshAll();
    }
    return updated;
}

function setupEpisodes() {
    document.addEventListener('click', e => {
        const target = e.target;
        if (!(target instanceof Element)) return;
        const check = target.closest('[data-episode-set]');
        if (check) {
            setEpisodeWatched(check.getAttribute('data-series-id'), check.getAttribute('data-season-id'), Number(check.getAttribute('data-episode-set')));
            return;
        }
        const reveal = target.closest('[data-episode-reveal]');
        const retry = target.closest('[data-episode-retry]');
        if (!reveal && !retry) {
            // Sezon başlığına basıldıysa (sınıf bu noktada güncellenmiştir) bölümleri getir
            if (target.closest('#cardDetailBody .season-header')) loadDetailEpisodes();
            return;
        }
        if (!cardDetail) return;
        const series = findSeries(cardDetail.id);
        const seasonId = reveal ? reveal.getAttribute('data-episode-reveal').split(':').slice(0, -1).join(':') : retry.getAttribute('data-episode-retry');
        const season = series && series.seasons.find(s => String(s.id) === seasonId);
        if (!season) return;
        if (reveal) {
            revealedEpisodes.add(reveal.getAttribute('data-episode-reveal'));
            refreshEpisodeViews(series, season);
        } else {
            ensureEpisodes(series, season);
        }
    });
    setTimeout(() => { refreshAiringEpisodes().catch(() => {}); }, 5000);
}
