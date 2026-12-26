// İzlek — Dizi/film kartları, kart detayı, poster önizlemesi, kategori ve etiketler.
// Dosyalar index.html içindeki sırayla, aynı global kapsamda yüklenir.

// Kart başlığının yanında çıkış yılı (varsa)
function renderYearBadge(releaseDate) {
    const match = /^(\d{4})/.exec(String(releaseDate || ''));
    return match ? ` <span class="card-year">(${match[1]})</span>` : '';
}

// Yapımın kayıtlı kategorileri (silinmiş kategoriler atlanır)
function itemCategories(categoryIds) {
    return (categoryIds || []).map(catId => categoriesData.find(c => c.id === catId)).filter(Boolean);
}

function renderCategoryBadge(category) {
    return `<span class="category-badge" style="--cat: ${safeColor(category.color)}">${esc(category.name)}</span>`;
}

function renderCategoryBadges(categoryIds) {
    return itemCategories(categoryIds).map(renderCategoryBadge).join('');
}

// Liste kartında tür satırı: ilk birkaç kategori, kalanlar "+N" olarak (tamamı detay penceresinde)
const CARD_GENRE_LIMIT = 3;
function renderCardGenres(categoryIds) {
    const list = itemCategories(categoryIds);
    if (!list.length) return '';
    const rest = list.length - CARD_GENRE_LIMIT;
    return `<div class="card-genres" title="Tür: ${esc(list.map(c => c.name).join(', '))}">
        ${list.slice(0, CARD_GENRE_LIMIT).map(renderCategoryBadge).join('')}
        ${rest > 0 ? `<span class="card-genres-more" aria-label="${rest} tür daha">+${rest}</span>` : ''}
    </div>`;
}

function renderTagBadges(tags) {
    return (tags || []).map(tag => `<span class="tag">${esc(tag)}</span>`).join('');
}

function renderReleaseBadge(releaseDate) {
    const badgeInfo = getReleaseBadgeInfo(releaseDate);
    if (!badgeInfo) return '';
    return `<div class="mb-3">
        <div class="release-badge ${badgeInfo.class}" title="${esc(badgeInfo.fullText)}">
            <i class="fas fa-calendar-alt"></i>
            ${esc(badgeInfo.text)}
        </div>
    </div>`;
}

// Çıkışa kalan süre: dizide yeni sezon da sayılır (en yakın gelecek tarih)
function getCountdownTarget(item, kind) {
    const candidates = [];
    if (item.releaseDate) candidates.push({ date: item.releaseDate, label: '' });
    if (kind === 'series') {
        (item.seasons || []).forEach(s => { if (s.releaseDate) candidates.push({ date: s.releaseDate, label: 'S' + s.season }); });
        const coming = typeof getSeasonCheckState === 'function' ? getSeasonCheckState(item).upcoming : null;
        if (coming && coming.releaseDate) candidates.push({ date: coming.releaseDate, label: 'S' + coming.season });
        const airing = getAiringEpisode(item);
        if (airing && airing.episode > 1) candidates.push({ date: airing.date, label: `S${airing.season} B${airing.episode}`, episode: true });
    }
    return candidates
        .map(c => ({ ...c, days: getDaysUntilRelease(c.date) }))
        .filter(c => c.days !== null && c.days >= 0)
        .sort((a, b) => a.days - b.days)[0] || null;
}

function renderPosterCountdown(target) {
    if (!target) return '';
    const { days } = target;
    let text;
    if (days === 0) text = target.episode ? 'bugün' : 'Bugün çıkıyor';
    else if (days === 1) text = target.episode ? 'yarın' : 'Yarın çıkıyor';
    else if (days < 60) text = `${days} gün kaldı`;
    else if (days < 365) text = `${Math.round(days / 30)} ay kaldı`;
    else text = `${Math.floor(days / 365)} yıl ${Math.round((days % 365) / 30)} ay kaldı`.replace(' 0 ay', '');
    const tone = days <= 7 ? ' is-soon' : days <= 30 ? ' is-near' : '';
    const label = target.label ? `<strong>${esc(target.label)}</strong> · ` : '';
    return `<span class="poster-countdown${tone}" title="${esc(formatReleaseDate(target.date))}"><i class="fas fa-hourglass-half"></i> ${label}${esc(text)}</span>`;
}

function renderPoster(item, badgeClass, badgeText, options = {}) {
    const countdown = renderPosterCountdown(options.countdown || null);
    const imageUrl = safeUrl(item.imageUrl);
    if (!imageUrl) {
        const noPosterOpen = options.openCard != null
            ? ` data-open-card="${esc(options.openCard)}" role="button" tabindex="0" aria-label="${esc(item.name)} detayını aç"`
            : '';
        return `<div class="mb-4 ${posterAspect === 'original' ? 'aspect-[2/3]' : posterAspect} poster-wrapper${noPosterOpen ? ' is-clickable' : ''} flex items-center justify-center bg-slate-200 dark:bg-slate-700"${noPosterOpen}><i class="fa-solid fa-image text-slate-500 dark:text-slate-300 text-3xl"></i>${countdown}</div>`;
    }
    const aspectClass = posterAspect === 'original' ? 'poster-original' : posterAspect;
    // Fragmanı olan posterlerde imleç bir süre beklerse önizleme oynar (hoverTrailer)
    const previewId = options.hoverTrailer ? extractYouTubeVideoId(item.trailerUrl) : null;
    const previewAttrs = previewId
        ? ` data-hover-trailer="${esc(previewId)}" data-hover-title="${esc(item.name)}"`
        : '';
    // Posterine tıklayınca detay penceresi açılır
    const openAttrs = options.openCard != null
        ? ` data-open-card="${esc(options.openCard)}" role="button" tabindex="0" aria-label="${esc(item.name)} detayını aç"`
        : '';
    return `<div class="mb-4 ${aspectClass} poster-wrapper${openAttrs ? ' is-clickable' : ''}"${previewAttrs}${openAttrs}>
        <span class="poster-badge status-badge ${badgeClass}">${esc(badgeText)}</span>
        <img src="${esc(imageUrl)}" alt="${esc(item.name)}" class="w-full h-full object-cover" loading="lazy">
        <div class="poster-overlay"></div>
        ${countdown}
        <div class="poster-info"><span class="title">${esc(item.name)}</span>${item.imdbRating ? `<span class="meta"><i class="fas fa-star text-yellow-400"></i> ${esc(item.imdbRating)}</span>` : ''}</div>
    </div>`;
}

// Tam kart: liste, sabitlenenler penceresi ve detay penceresi aynı şablonu kullanır
// Kartta açıklama kapalı gelir; düğmeyle aşağı doğru açılır
const openDescKeys = new Set();
function renderDescription(kind, item) {
    if (!item.description) return '';
    const key = kind + ':' + item.id;
    const open = openDescKeys.has(key);
    return `
        <div class="desc-block">
            <button type="button" class="desc-toggle${open ? ' is-open' : ''}" data-desc-key="${esc(key)}" aria-expanded="${open}">
                <i class="fas fa-align-left"></i> Açıklama <i class="fas fa-chevron-down desc-chevron"></i>
            </button>
            <div class="desc-content${open ? ' show' : ''}">
                <div class="desc-inner"><p class="text-sm text-gray-600 dark:text-gray-400 description-text">${esc(item.description)}</p></div>
            </div>
        </div>`;
}

function renderSeriesCard(series, options = {}) {
        const detail = !!options.detail;
        const selectKey = 'series:' + String(series.id);
        const isSelected = selectedBulkKeys.has(selectKey);
        const { total: totalEpisodes, watched: watchedEpisodes, progress, status } = getSeriesTotals(series);

        const renderSeasonItem = season => {
            const seasonProgress = season.totalEpisodes > 0 ? (season.watchedEpisodes / season.totalEpisodes) * 100 : 0;
            const seasonStatus = season.totalEpisodes > 0 && season.watchedEpisodes >= season.totalEpisodes ? 'completed'
                : season.watchedEpisodes > 0 ? 'watching'
                    : 'planning';
            const isOpen = openSeasonIds.has(String(season.id));

            return `
                <div class="season-item p-4 mb-2 rounded-lg" data-season-id="${esc(season.id)}">
                    <div class="flex justify-between items-center cursor-pointer season-header">
                        <div class="flex items-center gap-2">
                            <i class="fas fa-chevron-down season-toggle${isOpen ? ' rotate' : ''}"></i>
                            <span class="font-medium">Sezon ${esc(season.season)}</span>
                            <span class="status-badge ${seasonStatus}">${getStatusText(seasonStatus)}</span>
                        </div>
                        <span>${season.watchedEpisodes}/${season.totalEpisodes}</span>
                    </div>
                    <div class="season-content${isOpen ? ' show' : ''}">
                        <div class="content-inner">
                            <div class="mb-2">
                                <div class="flex justify-between text-sm mb-1">
                                    <span>İzlenen Bölüm</span>
                                    <span>${Math.round(seasonProgress)}%</span>
                                </div>
                                <div class="progress-bar">
                                    <div class="progress-fill progress-fill-themed" style="width: ${seasonProgress}%"></div>
                                </div>
                            </div>
                            ${detail ? renderEpisodeList(series, season) : ''}
                            <div class="flex flex-wrap justify-end gap-2 mt-4">
                                ${season.watchedEpisodes > 0 ? `<button class="btn btn-secondary btn-sm reset-season" data-series-id="${esc(series.id)}" data-season-id="${esc(season.id)}" title="Bu sezonu izlenmedi yap">
                                    <i class="fas fa-eraser"></i>
                                </button>` : ''}
                                ${season.totalEpisodes > 0 && season.watchedEpisodes < season.totalEpisodes ? `<button class="btn btn-secondary btn-sm complete-season" data-series-id="${esc(series.id)}" data-season-id="${esc(season.id)}" title="Sezonun tamamını izledim">
                                    <i class="fas fa-forward-fast mr-1"></i> Sezonu bitir
                                </button>` : ''}
                                <button class="btn btn-secondary btn-sm decrease-episode" data-series-id="${esc(series.id)}" data-season-id="${esc(season.id)}" title="Bir bölüm geri al">
                                    <i class="fas fa-minus"></i>
                                </button>
                                <button class="btn btn-primary btn-sm increase-episode" data-series-id="${esc(series.id)}" data-season-id="${esc(season.id)}" title="Bir bölüm izledim">
                                    <i class="fas fa-plus"></i>
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        };

        // 3'ten fazla sezon varsa açılır gruplara böl, yoksa düz listele
        const seasonGroups = buildSeasonGroups(series);
        const seasonsHtml = seasonGroups
            ? seasonGroups.map(group => {
                const percent = group.total > 0 ? Math.round((group.watched / group.total) * 100) : 0;
                return `
                <div class="season-group${group.open ? ' is-open' : ''}" data-group-key="${esc(group.key)}">
                    <div class="season-group-header" role="button" tabindex="0" aria-expanded="${group.open ? 'true' : 'false'}">
                        <div class="season-group-top">
                            <i class="fas fa-chevron-down season-toggle${group.open ? ' rotate' : ''}"></i>
                            <span class="season-group-title">${esc(group.label)}</span>
                            <span class="status-badge ${group.status}">${getStatusText(group.status)}</span>
                            <span class="season-group-count">${esc(group.watched)}/${esc(group.total)}<small> %${percent}</small></span>
                        </div>
                        <div class="season-pips">${renderSeasonPips(group)}</div>
                    </div>
                    <div class="season-group-content${group.open ? ' show' : ''}">
                        <div class="season-group-inner">${group.seasons.map(renderSeasonItem).join('')}</div>
                    </div>
                </div>`;
            }).join('')
            : series.seasons.map(renderSeasonItem).join('');

        const categoryBadges = renderCategoryBadges(series.categories);
        const tags = renderTagBadges(series.tags);
        const { next, prev } = getSeriesTotals(series);
        const nextEpisodeHtml = next && status !== 'dropped' ? `
            <div class="next-episode">
                <span><i class="fas fa-forward mr-1 text-indigo-500"></i>Sıradaki: <strong>S${esc(next.season)} · B${next.watchedEpisodes + 1}</strong>
                    <span class="next-episode-info" data-season-id="${esc(next.id)}">${detail ? renderNextEpisodeInfo(series, next) : ''}</span></span>
                <div class="next-episode-actions">
                    ${prev ? `<button class="btn btn-secondary btn-sm undo-episode" data-series-id="${esc(series.id)}" data-season-id="${esc(prev.id)}" title="Son işaretlediğin bölümü geri al (S${esc(prev.season)} · B${prev.watchedEpisodes})">
                        <i class="fas fa-rotate-left"></i>
                    </button>` : ''}
                    <button class="btn btn-primary btn-sm increase-episode" data-series-id="${esc(series.id)}" data-season-id="${esc(next.id)}" title="Bu bölümü izledim">
                        <i class="fas fa-check mr-1"></i> İzledim
                    </button>
                    <button class="btn btn-secondary btn-sm complete-season" data-series-id="${esc(series.id)}" data-season-id="${esc(next.id)}" title="${esc(next.totalEpisodes - next.watchedEpisodes)} bölümü birden izledim olarak işaretle">
                        <i class="fas fa-forward-fast mr-1"></i> Sezonu bitir
                    </button>
                </div>
            </div>` : '';

        return `
            <div class="series-card card p-6 relative masonry-item${isSelected ? ' bulk-selected' : ''}${series.pinned ? ' is-pinned' : ''}${status === 'completed' ? ' is-completed' : ''}">
                <label class="bulk-select-control" aria-label="Seç">
                    <input type="checkbox" class="bulk-select-checkbox" data-select-key="${esc(selectKey)}" ${isSelected ? 'checked' : ''}>
                </label>
                ${status === 'completed' ? '<span class="finished-ribbon" title="Bu diziyi bitirdin"><i class="fas fa-trophy"></i> Bitti</span>' : ''}
                ${renderPoster(series, status, getStatusText(status), { countdown: getCountdownTarget(series, 'series'), ...(detail ? {} : { openCard: series.id }) })}
                <div class="mb-4">
                    <h3 class="text-xl card-title mb-2">${esc(series.name)}${renderYearBadge(series.releaseDate)}</h3>
                    <div class="card-actions">
                        ${series.trailerUrl ? `<button class="trailer-btn" data-trailer-url="${esc(series.trailerUrl)}" data-title="${esc(series.name)}" title="Fragmanı izle" aria-label="${esc(series.name)} fragmanını izle">
                            <i class="fab fa-youtube"></i>
                        </button>` : ''}
                        <button class="pin-icon ${series.pinned ? 'is-pinned' : ''}" data-id="${esc(series.id)}" title="${series.pinned ? 'Sabitlemeyi kaldır' : 'En üste sabitle'}" aria-pressed="${series.pinned ? 'true' : 'false'}">
                            <i class="fas fa-thumbtack"></i>
                        </button>
                        <button class="season-check-icon text-emerald-500 hover:text-emerald-600" data-id="${esc(series.id)}" title="Yeni sezon var mı? Kontrol et">
                            <i class="fas fa-satellite-dish"></i>
                        </button>
                        <button class="similar-icon text-amber-500 hover:text-amber-600" data-id="${esc(series.id)}" title="Sırada ne var? Benzerleri ve temaları">
                            <i class="fas fa-lightbulb"></i>
                        </button>
                        <button class="edit-icon text-blue-500 hover:text-blue-700" data-id="${esc(series.id)}" title="Düzenle">
                            <i class="fas fa-edit"></i>
                        </button>
                        <button class="delete-icon text-red-500 hover:text-red-700" data-id="${esc(series.id)}" title="Sil">
                            <i class="fas fa-trash"></i>
                        </button>
                    </div>
                    <div class="text-gray-600 dark:text-gray-300 mb-2">
                        <span class="status-badge ${status}">${getStatusText(status)}</span>
                        ${renderNewSeasonBadge(series)}
                        ${renderRewatchBadge(series)}
                        ${series.platform ? `<span class="ml-2">${esc(series.platform)}</span>` : ''}
                        ${series.imdbRating ? `<span class="ml-2 text-yellow-500" title="IMDb/TMDB puanı"><i class="fas fa-star"></i> ${esc(series.imdbRating)}</span>` : ''}
                        ${series.myRating != null ? `<span class="ml-2 text-pink-500" title="Benim puanım"><i class="fas fa-heart"></i> ${esc(series.myRating)}</span>` : ''}
                    </div>
                    ${detail ? '' : renderCardGenres(series.categories)}
                    ${series.notes ? `<p class="my-note">${esc(series.notes)}</p>` : ''}
                    ${renderDescription('series', series)}
                    ${detail ? renderWhereNote(series) : (series.progressNote ? `<p class="where-note-chip" title="Nerede kaldım"><i class="fas fa-location-dot"></i> ${esc(series.progressNote)}</p>` : '')}
                </div>
                ${detail ? nextEpisodeHtml : ''}
                ${detail && !next && status === 'completed' ? `
                <div class="next-episode">
                    <span><i class="fas fa-circle-check mr-1 text-emerald-500"></i>Bu diziyi bitirdin</span>
                    <div class="next-episode-actions">
                        <button class="btn btn-secondary btn-sm start-rewatch" data-series-id="${esc(series.id)}" title="İlerlemeyi sıfırlayıp baştan izlemeye başla">
                            <i class="fas fa-rotate-right mr-1"></i> Baştan izle
                        </button>
                    </div>
                </div>` : ''}
                ${renderSeasonCheck(series)}
                ${detail ? `
                ${renderAiringEpisode(series)}
                ${renderProviders(series)}

                ${categoryBadges ? `<div class="mb-3">${categoryBadges}</div>` : ''}
                ${tags ? `<div class="mb-3">${tags}</div>` : ''}
                ${series.releaseDate ? renderReleaseBadge(series.releaseDate) : ''}
                ` : ''}

                <div class="mb-4">
                    <div class="flex justify-between text-sm mb-1">
                        <span>Toplam Bölüm: ${watchedEpisodes}/${totalEpisodes}</span>
                        <span>${Math.round(progress)}%</span>
                    </div>
                    <div class="progress-bar">
                        <div class="progress-fill progress-fill-themed" style="width: ${progress}%"></div>
                    </div>
                </div>

                ${detail ? `<div class="seasons-container">
                    ${seasonsHtml}
                </div>
                ${renderTitleExtras('series', series)}` : ''}
            </div>
        `;
}

// Tam kart: liste, sabitlenenler penceresi ve detay penceresi aynı şablonu kullanır
function renderMovieCard(movie, options = {}) {
        const detail = !!options.detail;
        const selectKey = 'movie:' + String(movie.id);
        const isSelected = selectedBulkKeys.has(selectKey);
        const categoryBadges = renderCategoryBadges(movie.categories);
        const tags = renderTagBadges(movie.tags);
        const statusClass = movie.watched ? 'completed' : 'planning';
        const statusText = movie.watched ? 'İzlendi' : 'İzlenecek';

        return `
            <div class="movie-card card p-6 relative masonry-item${isSelected ? ' bulk-selected' : ''}${movie.pinned ? ' is-pinned' : ''}${movie.watched ? ' is-completed' : ''}">
                <label class="bulk-select-control" aria-label="Seç">
                    <input type="checkbox" class="bulk-select-checkbox" data-select-key="${esc(selectKey)}" ${isSelected ? 'checked' : ''}>
                </label>
                ${movie.watched ? '<span class="finished-ribbon" title="Bu filmi izledin"><i class="fas fa-trophy"></i> İzlendi</span>' : ''}
                ${renderPoster(movie, statusClass, statusText, { hoverTrailer: true, countdown: getCountdownTarget(movie, 'movie'), ...(detail ? {} : { openCard: movie.id }) })}
                <div class="mb-4">
                    <h3 class="text-xl card-title mb-2">${esc(movie.name)}${renderYearBadge(movie.releaseDate)}</h3>
                    <div class="card-actions">
                        ${movie.trailerUrl ? `<button class="trailer-btn" data-trailer-url="${esc(movie.trailerUrl)}" data-title="${esc(movie.name)}" title="Fragmanı izle" aria-label="${esc(movie.name)} fragmanını izle">
                            <i class="fab fa-youtube"></i>
                        </button>` : ''}
                        <button class="pin-icon ${movie.pinned ? 'is-pinned' : ''}" data-id="${esc(movie.id)}" title="${movie.pinned ? 'Sabitlemeyi kaldır' : 'En üste sabitle'}" aria-pressed="${movie.pinned ? 'true' : 'false'}">
                            <i class="fas fa-thumbtack"></i>
                        </button>
                        <button class="similar-icon text-amber-500 hover:text-amber-600" data-id="${esc(movie.id)}" title="Sırada ne var? Benzerleri ve temaları">
                            <i class="fas fa-lightbulb"></i>
                        </button>
                        <button class="edit-icon text-blue-500 hover:text-blue-700" data-id="${esc(movie.id)}" title="Düzenle">
                            <i class="fas fa-edit"></i>
                        </button>
                        <button class="delete-icon text-red-500 hover:text-red-700" data-id="${esc(movie.id)}" title="Sil">
                            <i class="fas fa-trash"></i>
                        </button>
                    </div>
                    <div class="text-gray-600 dark:text-gray-300 mb-2">
                        <span class="status-badge ${statusClass}">${statusText}</span>
                        ${renderRewatchBadge(movie)}
                        ${movie.platform && movie.platform !== 'Diğer' ? `<span class="ml-2">${esc(movie.platform)}</span>` : ''}
                        ${movie.imdbRating ? `<span class="ml-2 text-yellow-500" title="IMDb/TMDB puanı"><i class="fas fa-star"></i> ${esc(movie.imdbRating)}</span>` : ''}
                        ${movie.myRating != null ? `<span class="ml-2 text-pink-500" title="Benim puanım"><i class="fas fa-heart"></i> ${esc(movie.myRating)}</span>` : ''}
                    </div>
                    ${detail ? '' : renderCardGenres(movie.categories)}
                    ${movie.notes ? `<p class="my-note">${esc(movie.notes)}</p>` : ''}
                    ${renderDescription('movie', movie)}
                </div>

                ${detail ? `
                ${categoryBadges ? `<div class="mb-3">${categoryBadges}</div>` : ''}
                ${tags ? `<div class="mb-3">${tags}</div>` : ''}
                ${movie.releaseDate ? renderReleaseBadge(movie.releaseDate) : ''}
                ${renderProviders(movie)}

                <div class="flex items-center mb-4 gap-2 flex-wrap">
                    <span class="watched-indicator ${movie.watched ? 'watched' : 'unwatched'}"></span>
                    <span class="text-sm">${movie.watched ? 'İzlendi' : 'Henüz izlenmedi'}</span>
                    ${movie.watched ? `<button class="btn btn-secondary btn-sm movie-rewatch ml-auto" data-id="${esc(movie.id)}" title="Bir kez daha izledim olarak kaydet">
                        <i class="fas fa-rotate-right mr-1"></i> Tekrar izledim
                    </button>` : ''}
                </div>

                ${renderTitleExtras('movie', movie)}

                ${movie.updatedAt ? `<div class="text-sm text-gray-600 dark:text-gray-300">
                    <i class="fas fa-clock mr-1"></i> ${esc(formatDate(movie.updatedAt))}
                </div>` : ''}
                ` : ''}
            </div>
        `;
}

function renderSeriesList() {
    if (filteredSeriesData.length === 0) {
        seriesList.innerHTML = '';
        clearListSentinel('series');
        renderPinnedRow('series', []);
        updateFilterCounts();
        seriesEmpty.classList.remove('hidden');
        const emptyTitle = seriesEmpty.querySelector('h3');
        if (emptyTitle) emptyTitle.textContent = seriesData.length === 0 ? 'Henüz dizi eklemediniz' : 'Filtreye uyan dizi bulunamadı';
        return;
    }

    seriesEmpty.classList.add('hidden');

    seriesList.className = layoutMode === 'masonry'
        ? `masonry masonry-${seriesView}-col${seriesView === '4' ? ' is-compact' : ''}`
        : `grid ${seriesView === '4' ? 'gap-4 is-compact' : 'gap-6'} grid-${seriesView}-col`;

    renderPinnedRow('series', filteredSeriesData.filter(x => x.pinned));
    renderCardList('series', seriesList, filteredSeriesData.filter(x => !x.pinned), x => renderSeriesCard(x));
    updateFilterCounts();
}

// Sabitlenenler şeridi: listenin üstünde, yan yana duran kompakt kartlar.
// Tam kart kullanılsaydı (14 sezonluk dizi gibi) uzun bir kart satırın boyunu
// belirler, kısa kartların altında koca boşluklar kalırdı.
function renderPinnedCard(kind, item) {
    const poster = safeUrl(item.imageUrl);
    const isSeries = kind === 'series';
    const totals = isSeries ? getSeriesTotals(item) : null;
    const status = isSeries ? totals.status : (item.watched ? 'completed' : 'planning');
    const statusText = isSeries ? getStatusText(status) : (item.watched ? 'İzlendi' : 'İzlenecek');
    const next = isSeries ? totals.next : null;
    const percent = isSeries ? Math.round(totals.progress) : (item.watched ? 100 : 0);

    const action = isSeries
        ? (next ? `<button class="btn btn-primary btn-sm increase-episode" data-series-id="${esc(item.id)}" data-season-id="${esc(next.id)}" title="S${esc(next.season)} · B${esc(next.watchedEpisodes + 1)} izlendi">
                <i class="fas fa-check mr-1"></i> S${esc(next.season)}·B${esc(next.watchedEpisodes + 1)}
            </button>` : '')
        : (!item.watched ? `<button class="btn btn-primary btn-sm pinned-watch" data-id="${esc(item.id)}" title="İzledim olarak işaretle">
                <i class="fas fa-check mr-1"></i> İzledim
            </button>` : '');

    return `
        <div class="pinned-card ${isSeries ? 'series-card' : 'movie-card'} is-pinned" data-id="${esc(item.id)}">
            <label class="bulk-select-control" aria-label="Seç">
                <input type="checkbox" class="bulk-select-checkbox" data-select-key="${esc((isSeries ? 'series:' : 'movie:') + item.id)}" ${selectedBulkKeys.has((isSeries ? 'series:' : 'movie:') + item.id) ? 'checked' : ''}>
            </label>
            <button type="button" class="pinned-poster" data-open-card="${esc(item.id)}" title="${esc(item.name)} kartını aç">
                ${poster
                    ? `<img src="${esc(poster)}" alt="${esc(item.name)}" loading="lazy">`
                    : '<span class="pinned-noposter"><i class="fa-solid fa-image"></i></span>'}
            </button>
            <div class="pinned-body">
                <div class="pinned-head">
                    <button type="button" class="pinned-title" data-open-card="${esc(item.id)}">${esc(item.name)}${renderYearBadge(item.releaseDate)}</button>
                    <button class="pin-icon is-pinned" data-id="${esc(item.id)}" title="Sabitlemeyi kaldır" aria-pressed="true"><i class="fas fa-thumbtack"></i></button>
                </div>
                <div class="pinned-meta">
                    <span class="status-badge ${status}">${esc(statusText)}</span>
                    ${isSeries ? renderNewSeasonBadge(item) : ''}
                    ${renderRewatchBadge(item)}
                    ${item.imdbRating ? `<span class="text-yellow-500"><i class="fas fa-star"></i> ${esc(item.imdbRating)}</span>` : ''}
                    ${item.platform && item.platform !== 'Diğer' ? `<span class="opacity-75">${esc(item.platform)}</span>` : ''}
                </div>
                ${isSeries ? `<div class="pinned-progress" title="${esc(totals.watched)}/${esc(totals.total)} bölüm">
                    <div class="progress-bar"><div class="progress-fill progress-fill-themed" style="width: ${percent}%"></div></div>
                    <span>${esc(totals.watched)}/${esc(totals.total)}</span>
                </div>` : ''}
                ${action ? `<div class="pinned-actions">${action}</div>` : ''}
            </div>
        </div>`;
}

function renderPinnedRow(kind, items) {
    const wrap = document.getElementById(kind + 'PinnedWrap');
    const list = document.getElementById(kind + 'PinnedList');
    const count = document.getElementById(kind + 'PinnedCount');
    if (!wrap || !list) return;
    if (!items.length) {
        wrap.classList.add('hidden');
        list.innerHTML = '';
        return;
    }
    wrap.classList.remove('hidden');
    list.className = 'pinned-grid';
    if (count) count.textContent = String(items.length);
    list.innerHTML = items.map(item => renderPinnedCard(kind === 'series' ? 'series' : 'movie', item)).join('');
}

// =====================================================================
// Kart detayı: sabitlenenler şeridinden tam kartı pencerede açar
// =====================================================================
let cardDetail = null; // { kind: 'series' | 'movie', id }

function findCardItem(kind, id) {
    const list = kind === 'series' ? seriesData : moviesData;
    return list.find(x => String(x.id) === String(id)) || null;
}

// Liste her yeniden çizildiğinde penceredeki kart da tazelenir
function renderCardDetail() {
    if (!cardDetail) return;
    const body = document.getElementById('cardDetailBody');
    if (!body) return;
    const item = findCardItem(cardDetail.kind, cardDetail.id);
    if (!item) {
        closeCardDetail();
        return;
    }
    body.innerHTML = cardDetail.kind === 'series' ? renderSeriesCard(item, { detail: true }) : renderMovieCard(item, { detail: true });
    updateCardDetailNav();
    loadDetailEpisodes();
    loadDetailExtras();
    renderDetailJournal();
}

function openCardDetail(kind, id) {
    if (!findCardItem(kind, id)) return;
    cardDetail = { kind, id };
    renderCardDetail();
    const modal = document.getElementById('cardDetailModal');
    if (modal) openModal(modal);
}

function closeCardDetail() {
    cardDetail = null;
    const modal = document.getElementById('cardDetailModal');
    if (modal && modal.classList.contains('active')) closeModal(modal);
}

function setupCardDetail() {
    const closeBtn = document.getElementById('closeCardDetailModal');
    if (closeBtn) closeBtn.addEventListener('click', closeCardDetail);
}

// =====================================================================
// Poster üstünde bekleyince fragman önizlemesi (filmler)
// =====================================================================
const POSTER_PREVIEW_DELAY = 2000; // ms: kazara geçişlerde oynamasın diye
let posterPreviewTimer = null;
let posterPreviewPending = null;
let posterPreviewWrapper = null;

function canHoverPreview() {
    // Dokunmatik ekranda "üstüne gelme" yok; tek dokunuş istemeden fragman açmasın
    return typeof window.matchMedia === 'function' && window.matchMedia('(hover: hover)').matches;
}

function stopPosterPreview() {
    if (posterPreviewTimer) {
        clearTimeout(posterPreviewTimer);
        posterPreviewTimer = null;
    }
    posterPreviewPending = null;
    if (posterPreviewWrapper) {
        const layer = posterPreviewWrapper.querySelector('.poster-preview');
        if (layer) layer.remove();
        posterPreviewWrapper.classList.remove('is-previewing');
        posterPreviewWrapper = null;
    }
}

function startPosterPreview(wrapper) {
    if (!wrapper || !wrapper.isConnected) return;
    const videoId = wrapper.getAttribute('data-hover-trailer');
    if (!videoId) return;

    posterPreviewWrapper = wrapper;
    wrapper.classList.add('is-previewing');
    const layer = document.createElement('div');
    layer.className = 'poster-preview';
    wrapper.appendChild(layer);

    createYouTubeEmbed(layer, videoId, {
        title: wrapper.getAttribute('data-hover-title') || '',
        autoplay: true,
        mute: true,
        controls: false,
        // Gömülemiyorsa posteri olduğu gibi bırak
        onFallback: () => stopPosterPreview()
    });
}

function setupPosterPreview() {
    if (!canHoverPreview()) return;

    document.addEventListener('mouseover', function (e) {
        const target = e.target;
        if (!(target instanceof Element)) return;
        const wrapper = target.closest('[data-hover-trailer]');
        if (!wrapper) {
            if (posterPreviewWrapper || posterPreviewPending) stopPosterPreview();
            return;
        }
        if (wrapper === posterPreviewWrapper || wrapper === posterPreviewPending) return;
        stopPosterPreview();
        posterPreviewPending = wrapper;
        posterPreviewTimer = setTimeout(() => {
            posterPreviewTimer = null;
            posterPreviewPending = null;
            startPosterPreview(wrapper);
        }, POSTER_PREVIEW_DELAY);
    }, { passive: true });

    // Kartın tamamen dışına çıkınca durdur (iframe'e geçişte durdurma)
    document.addEventListener('mouseout', function (e) {
        const target = e.target;
        if (!(target instanceof Element)) return;
        const wrapper = target.closest('[data-hover-trailer]');
        if (!wrapper || (wrapper !== posterPreviewWrapper && wrapper !== posterPreviewPending)) return;
        const to = e.relatedTarget;
        if (to && to instanceof Node && wrapper.contains(to)) return;
        stopPosterPreview();
    }, { passive: true });

    // Sekme/pencere değişince veya sayfa arkaplana alınınca sustur
    window.addEventListener('blur', stopPosterPreview);
    document.addEventListener('visibilitychange', () => { if (document.hidden) stopPosterPreview(); });
}

// Render movies list
function renderMoviesList() {
    stopPosterPreview();
    if (filteredMoviesData.length === 0) {
        moviesList.innerHTML = '';
        clearListSentinel('movies');
        updateFilterCounts();
        renderPinnedRow('movies', []);
        moviesEmpty.classList.remove('hidden');
        const emptyTitle = moviesEmpty.querySelector('h3');
        if (emptyTitle) emptyTitle.textContent = moviesData.length === 0 ? 'Henüz film eklemediniz' : 'Filtreye uyan film bulunamadı';
        return;
    }

    moviesEmpty.classList.add('hidden');

    moviesList.className = layoutMode === 'masonry'
        ? `masonry masonry-${moviesView}-col${moviesView === '4' ? ' is-compact' : ''}`
        : `grid ${moviesView === '4' ? 'gap-4 is-compact' : 'gap-6'} grid-${moviesView}-col`;

    renderPinnedRow('movies', filteredMoviesData.filter(x => x.pinned));
    renderCardList('movies', moviesList, filteredMoviesData.filter(x => !x.pinned), x => renderMovieCard(x));
    updateFilterCounts();
}

// Render categories list
function renderCategoriesList() {
    categoriesList.innerHTML = categoriesData.map(category => `
        <div class="card p-4 flex items-center justify-between category-card" data-id="${esc(category.id)}">
            <div class="flex items-center">
                <span class="w-4 h-4 rounded-full mr-3" style="background-color: ${safeColor(category.color)}"></span>
                <span class="font-medium">${esc(category.name)}</span>
            </div>
            <div class="flex items-center gap-3">
                <button class="text-blue-600 hover:text-blue-800 edit-category" data-id="${esc(category.id)}" title="Düzenle">
                    <i class="fas fa-edit"></i>
                </button>
                <button class="text-red-500 hover:text-red-700 delete-category" data-id="${esc(category.id)}" title="Sil">
                    <i class="fas fa-trash"></i>
                </button>
            </div>
        </div>
    `).join('');

    document.querySelectorAll('.delete-category').forEach(btn => {
        btn.addEventListener('click', function () {
            deleteCategory(Number(this.getAttribute('data-id')));
        });
    });

    document.querySelectorAll('.edit-category').forEach(btn => {
        btn.addEventListener('click', function () {
            startEditCategory(Number(this.getAttribute('data-id')));
        });
    });
}

// Render tags list
function renderTagsList() {
    const tagsList = document.getElementById('tagsList');
    if (!tagsList) return;

    // Birleştirilmiş etiket kümesi: global tagsData + içeriklerdeki etiketler
    const suggestionSet = new Set();

    if (Array.isArray(tagsData) && tagsData.length > 0) {
        tagsData.forEach(t => {
            if (t && typeof t.name === 'string' && t.name.trim() !== '') {
                suggestionSet.add(t.name.trim());
            }
        });
    }
    if (Array.isArray(seriesData) && seriesData.length > 0) {
        seriesData.forEach(s => {
            if (s && Array.isArray(s.tags)) {
                s.tags.forEach(tag => {
                    if (typeof tag === 'string' && tag.trim() !== '') {
                        suggestionSet.add(tag.trim());
                    }
                });
            }
        });
    }
    if (Array.isArray(moviesData) && moviesData.length > 0) {
        moviesData.forEach(m => {
            if (m && Array.isArray(m.tags)) {
                m.tags.forEach(tag => {
                    if (typeof tag === 'string' && tag.trim() !== '') {
                        suggestionSet.add(tag.trim());
                    }
                });
            }
        });
    }

    tagsList.innerHTML = Array.from(suggestionSet)
        .sort((a, b) => a.localeCompare(b, 'tr'))
        .map(name => {
            const tagObj = tagsData.find(t => t && t.name === name);
            const idAttr = tagObj ? `data-id="${esc(tagObj.id)}"` : '';
            const deleteBtn = tagObj ? `
                <button class="text-red-500 hover:text-red-700 delete-tag" data-id="${esc(tagObj.id)}" title="Sil">
                    <i class="fas fa-trash"></i>
                </button>
            ` : '';
            return `
                <div class="card p-4 flex items-center justify-between">
                    <span class="font-medium">${esc(name)}</span>
                    <div class="flex items-center gap-3">
                        <button class="text-blue-600 hover:text-blue-800 edit-tag" ${idAttr} data-name="${esc(name)}" title="Düzenle">
                            <i class="fas fa-edit"></i>
                        </button>
                        ${deleteBtn}
                    </div>
                </div>
            `;
        }).join('');

    // Edit ve delete eventleri
    document.querySelectorAll('.edit-tag').forEach(btn => {
        btn.addEventListener('click', function () {
            const oldName = this.getAttribute('data-name');
            const idVal = this.getAttribute('data-id');
            const newName = prompt('Yeni etiket adı:', oldName);
            if (newName === null) return;
            const trimmed = newName.trim();
            if (!trimmed) { alert('Etiket adı boş olamaz.'); return; }
            if (trimmed === oldName) return;

            if (idVal) {
                editTag(Number(idVal), oldName, trimmed);
            } else {
                editTagByName(oldName, trimmed);
            }
        });
    });

    document.querySelectorAll('.delete-tag').forEach(btn => {
        btn.addEventListener('click', function () {
            deleteTag(Number(this.getAttribute('data-id')));
        });
    });
}

// Etiket düzenle (ID ile)
function editTag(id, oldName, newName) {
    const idx = tagsData.findIndex(t => t.id === id);
    if (idx === -1) return;

    const duplicate = tagsData.find(t => t.name === newName && t.id !== id);
    if (duplicate) {
        const proceed = confirm('Aynı isimde başka bir etiket var. Birleştirilsin mi?');
        if (!proceed) return;
        // Eski kayıt silinir, yeni isim zaten mevcut
        tagsData.splice(idx, 1);
    } else {
        tagsData[idx].name = newName;
    }

    renameTagInCollections(oldName, newName);

    localStorage.setItem('tagsData', JSON.stringify(tagsData));
    localStorage.setItem('seriesData', JSON.stringify(seriesData));
    localStorage.setItem('moviesData', JSON.stringify(moviesData));

    renderTagsList();
    renderTagOptions('seriesTagOptions', 'seriesTagsContainer');
    renderTagOptions('movieTagOptions', 'movieTagsContainer');
    updateSeriesTagCloud();
    updateMoviesTagCloud();
    filterSeries();
    filterMovies();
}

// Etiket düzenle (sadece isim ile - global liste yoksa)
function editTagByName(oldName, newName) {
    const found = tagsData.find(t => t.name === oldName);
    const duplicate = tagsData.find(t => t.name === newName);

    if (found) {
        if (!duplicate || duplicate.id === found.id) {
            found.name = newName;
        } else {
            // Duplicate mevcutsa, eskiyi kaldır
            tagsData = tagsData.filter(t => t.id !== found.id);
        }
    } else {
        if (!duplicate) {
            tagsData.push({ id: newId(), name: newName });
        }
    }

    renameTagInCollections(oldName, newName);

    localStorage.setItem('tagsData', JSON.stringify(tagsData));
    localStorage.setItem('seriesData', JSON.stringify(seriesData));
    localStorage.setItem('moviesData', JSON.stringify(moviesData));

    renderTagsList();
    renderTagOptions('seriesTagOptions', 'seriesTagsContainer');
    renderTagOptions('movieTagOptions', 'movieTagsContainer');
    updateSeriesTagCloud();
    updateMoviesTagCloud();
    filterSeries();
    filterMovies();
}

// Koleksiyonlarda etiket adını değiştir
function renameTagInCollections(oldName, newName) {
    seriesData.forEach(s => {
        if (Array.isArray(s.tags)) {
            s.tags = s.tags.map(tag => tag === oldName ? newName : tag);
            s.tags = Array.from(new Set(s.tags));
        }
    });
    moviesData.forEach(m => {
        if (Array.isArray(m.tags)) {
            m.tags = m.tags.map(tag => tag === oldName ? newName : tag);
            m.tags = Array.from(new Set(m.tags));
        }
    });
}

// Tüm mevcut etiketleri global etiketlere dönüştür
function promoteAllTags() {
    const namesSet = new Set();
    // Global tags
    if (Array.isArray(tagsData)) {
        tagsData.forEach(t => {
            if (t && typeof t.name === 'string') {
                const n = t.name.trim();
                if (n) namesSet.add(n);
            }
        });
    }
    // Series tags
    if (Array.isArray(seriesData)) {
        seriesData.forEach(s => {
            if (Array.isArray(s.tags)) {
                s.tags.forEach(tag => {
                    if (typeof tag === 'string') {
                        const n = tag.trim();
                        if (n) namesSet.add(n);
                    }
                });
            }
        });
    }
    // Movies tags
    if (Array.isArray(moviesData)) {
        moviesData.forEach(m => {
            if (Array.isArray(m.tags)) {
                m.tags.forEach(tag => {
                    if (typeof tag === 'string') {
                        const n = tag.trim();
                        if (n) namesSet.add(n);
                    }
                });
            }
        });
    }

    const existingNames = new Set(Array.isArray(tagsData) ? tagsData.map(t => t.name) : []);
    let addedCount = 0;

    Array.from(namesSet).sort((a, b) => a.localeCompare(b, 'tr')).forEach(name => {
        if (!existingNames.has(name)) {
            tagsData.push({ id: newId(), name });
            addedCount++;
        }
    });

    localStorage.setItem('tagsData', JSON.stringify(tagsData));

    renderTagsList();
    renderTagOptions('seriesTagOptions', 'seriesTagsContainer');
    renderTagOptions('movieTagOptions', 'movieTagsContainer');
    updateSeriesTagCloud();
    updateMoviesTagCloud();
    filterSeries();
    filterMovies();

    alert(addedCount > 0 ? ('Tüm etiketler global hale getirildi (' + addedCount + ' yeni).') : 'Tüm etiketler zaten global.');
}

// Update series category selector
function updateSeriesCategorySelector() {
    const selector = document.getElementById('seriesCategorySelector');
    selector.innerHTML = categoriesData.map(category => `
        <div class="category-option" data-id="${esc(category.id)}" style="--cat: ${safeColor(category.color)}">
            ${esc(category.name)}
        </div>
    `).join('');

    // Add event listeners
    document.querySelectorAll('#seriesCategorySelector .category-option').forEach(option => {
        option.addEventListener('click', function () {
            this.classList.toggle('selected');
        });
    });
}

// Update movie category selector
function updateMovieCategorySelector() {
    const selector = document.getElementById('movieCategorySelector');
    selector.innerHTML = categoriesData.map(category => `
        <div class="category-option" data-id="${esc(category.id)}" style="--cat: ${safeColor(category.color)}">
            ${esc(category.name)}
        </div>
    `).join('');

    // Add event listeners
    document.querySelectorAll('#movieCategorySelector .category-option').forEach(option => {
        option.addEventListener('click', function () {
            this.classList.toggle('selected');
        });
    });
}

// Update series tag cloud
function updateSeriesTagCloud() {
    const allTags = new Set();
    seriesData.forEach(series => {
        if (series.tags && series.tags.length > 0) {
            series.tags.forEach(tag => allTags.add(tag));
        }
    });

    if (allTags.size > 0) {
        seriesTagCloud.classList.remove('hidden'); // Ensure visibility
        seriesTagCloud.style.display = 'flex'; // Explicitly set display
        seriesTagCloud.innerHTML = Array.from(allTags).map(tag =>
            `<span class="tag cursor-pointer" data-tag="${esc(tag)}">${esc(tag)}</span>`
        ).join('');

        // Add event listeners
        document.querySelectorAll('#seriesTagCloud .tag').forEach(tagEl => {
            tagEl.addEventListener('click', function () {
                const tag = this.getAttribute('data-tag');
                searchSeries.value = tag;
                filterSeries();
            });
        });
    } else {
        seriesTagCloud.classList.add('hidden');
        seriesTagCloud.style.display = 'none'; // Ensure hidden state
    }
}

// Update movies tag cloud
function updateMoviesTagCloud() {
    const allTags = new Set();
    moviesData.forEach(movie => {
        if (movie.tags && movie.tags.length > 0) {
            movie.tags.forEach(tag => allTags.add(tag));
        }
    });

    if (allTags.size > 0) {
        moviesTagCloud.classList.remove('hidden'); // Ensure visibility
        moviesTagCloud.style.display = 'flex'; // Explicitly set display
        moviesTagCloud.innerHTML = Array.from(allTags).map(tag =>
            `<span class="tag cursor-pointer" data-tag="${esc(tag)}">${esc(tag)}</span>`
        ).join('');

        // Add event listeners
        document.querySelectorAll('#moviesTagCloud .tag').forEach(tagEl => {
            tagEl.addEventListener('click', function () {
                const tag = this.getAttribute('data-tag');
                searchMovies.value = tag;
                filterMovies();
            });
        });
    } else {
        moviesTagCloud.classList.add('hidden');
        moviesTagCloud.style.display = 'none'; // Ensure hidden state
    }
}

// Get series status (tüm sezonlara göre)
function getSeriesStatus(series) {
    return getSeriesTotals(series).status;
}

// Get status text
function getStatusText(status) {
    switch (status) {
        case 'completed': return 'Tamamlandı';
        case 'watching': return 'İzleniyor';
        case 'planning': return 'Planlanıyor';
        case 'paused': return 'Duraklatıldı';
        case 'dropped': return 'Bırakıldı';
        default: return '';
    }
}

// Format date
function formatDate(dateString) {
    const date = new Date(dateString);
    if (!dateString || isNaN(date.getTime())) return '';
    return date.toLocaleDateString('tr-TR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
    });
}

// Release date utility functions
function formatReleaseDate(dateString) {
    const date = parseLocalDate(dateString);
    if (!date) return '';
    const months = [
        'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
        'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'
    ];
    return `${date.getDate()} ${months[date.getMonth()]} ${date.getFullYear()}`;
}

function getDaysUntilRelease(dateString) {
    if (!dateString) return null;
    const releaseDate = parseLocalDate(dateString);
    if (!releaseDate) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.round((releaseDate - today) / (1000 * 60 * 60 * 24));
}

function getReleaseBadgeInfo(releaseDate) {
    if (!releaseDate) return null;

    const daysUntil = getDaysUntilRelease(releaseDate);
    const formattedDate = formatReleaseDate(releaseDate);
    if (daysUntil === null) return null;

    if (daysUntil < 0) {
        return {
            text: 'Yayında',
            class: 'release-badge-live',
            fullText: formattedDate
        };
    } else if (daysUntil === 0) {
        return {
            text: 'Bugün Çıkıyor',
            class: 'release-badge-today',
            fullText: formattedDate
        };
    } else if (daysUntil === 1) {
        return {
            text: '1 gün kaldı',
            class: 'release-badge-soon',
            fullText: formattedDate
        };
    } else if (daysUntil <= 7) {
        return {
            text: `${daysUntil} gün kaldı`,
            class: 'release-badge-soon',
            fullText: formattedDate
        };
    } else if (daysUntil <= 30) {
        return {
            text: `${daysUntil} gün kaldı`,
            class: 'release-badge-upcoming',
            fullText: formattedDate
        };
    } else {
        return {
            text: formattedDate,
            class: 'release-badge-far',
            fullText: `${daysUntil} gün kaldı`
        };
    }
}



// YouTube URL'den video ID'sini çıkar (tek tanım)
function extractYouTubeVideoId(url) {
    if (!url || typeof url !== 'string') return null;
    url = url.trim();
    if (url.length === 11 && /^[a-zA-Z0-9_-]+$/.test(url)) {
        return url;
    }
    const patterns = [
        /(?:https?:\/\/)?(?:www\.)?youtube\.com\/watch\?v=([a-zA-Z0-9_-]{11})/,
        /(?:https?:\/\/)?(?:www\.)?youtube\.com\/watch\?.*[&?]v=([a-zA-Z0-9_-]{11})/,
        /(?:https?:\/\/)?(?:www\.)?youtu\.be\/([a-zA-Z0-9_-]{11})/,
        /(?:https?:\/\/)?(?:www\.)?youtube\.com\/embed\/([a-zA-Z0-9_-]{11})/,
        /(?:https?:\/\/)?(?:www\.)?youtube\.com\/v\/([a-zA-Z0-9_-]{11})/,
        /(?:https?:\/\/)?(?:www\.)?youtube-nocookie\.com\/embed\/([a-zA-Z0-9_-]{11})/
    ];
    for (const pattern of patterns) {
        const match = url.match(pattern);
        if (match && match[1]) {
            return match[1];
        }
    }
    return null;
}

function openYouTubeInNewTab(url) {
    if (!url) return;
    try {
        window.open(url, '_blank', 'noopener');
    } catch (_) {}
}

function getYouTubePlayerErrorText(code) {
    const c = Number(code);
    if (!Number.isFinite(c)) return 'YouTube oynatıcı hata verdi.';
    if (c === 2) return `Geçersiz video kimliği (invalid video id). (Hata ${c})`;
    if (c === 5) return `HTML5 oynatıcı hatası (HTML5 player error). (Hata ${c})`;
    if (c === 100) return `Video bulunamadı veya gizli (not found / private). (Hata ${c})`;
    if (c === 101 || c === 150) return `Video sahibi başka sitelerde oynatılmasına izin vermiyor. (Hata ${c})`;
    if (c === 152 || c === 153) return `YouTube bu sayfadan oynatmayı kabul etmedi (sayfa adresi iletilemedi). (Hata ${c})`;
    return `YouTube oynatıcı hatası. (Hata ${c})`;
}

function resetTrailerPlayerState() {
    trailerHasStarted = false;
    if (trailerStartTimeout) {
        clearTimeout(trailerStartTimeout);
        trailerStartTimeout = null;
    }

    // Iframe'i temizle
    const playerContainer = document.getElementById('trailerPlayer');
    if (playerContainer) {
        playerContainer.innerHTML = '';
    }
    trailerPlayer = null;
}

// YouTube fragman modal'ını göster
function showTrailerModal(videoUrl, title) {
    const videoId = extractYouTubeVideoId(videoUrl);
    if (!videoId) {
        alert('Geçerli bir YouTube URL\'si veya video ID\'si giriniz.');
        return;
    }

    resetTrailerPlayerState();

    const isFileProtocol = window.location.protocol === 'file:';
    const watchUrl = 'https://www.youtube.com/watch?v=' + encodeURIComponent(videoId);

    const modal = document.createElement('div');
    modal.className = 'modal trailer-modal active';
    modal.style.display = 'flex';

    const initialInfoText = isFileProtocol
        ? 'Bu sayfa tarayıcıda dosya (file://) olarak açılıyor. Bazı tarayıcılarda YouTube oynatıcı burada çalışmayabilir. Video başlamazsa veya hata alırsanız aşağıdaki buton ile fragmanı YouTube\'da açabilirsiniz.'
        : 'Video birkaç saniye içinde başlamazsa aşağıdaki buton ile fragmanı YouTube\'da açabilirsiniz.';

    modal.innerHTML = `
        <div class="trailer-modal-content">
            <div class="modal-header">
                <h3>${esc(title)} - Fragman</h3>
                <div class="flex items-center gap-2">
                    <a href="${watchUrl}" target="_blank" rel="noopener" class="trailer-btn" style="text-decoration: none;">
                        <i class="fab fa-youtube mr-1"></i> YouTube'da aç
                    </a>
                    <button class="close-trailer-btn">&times;</button>
                </div>
            </div>
            <div class="trailer-container">
                <div id="trailerPlayer"></div>
            </div>
            <div class="trailer-info">${initialInfoText}</div>
        </div>
    `;

    document.body.appendChild(modal);

    const infoEl = modal.querySelector('.trailer-info');

    const closeBtn = modal.querySelector('.close-trailer-btn');
    closeBtn.addEventListener('click', () => closeModal(modal));

    const playerContainer = modal.querySelector('#trailerPlayer');
    if (!playerContainer) {
        return;
    }

    trailerPlayer = createYouTubeEmbed(playerContainer, videoId, {
        title,
        autoplay: true,
        mute: false,
        controls: true,
        onFallback: code => {
            if (infoEl) infoEl.textContent = code ? getYouTubePlayerErrorText(code) : initialInfoText;
        }
    });

    // Bilgi metnini birkaç saniye sonra temizle (hata olursa yedek görünüm kendi mesajını yazar)
    if (infoEl && !isFileProtocol) {
        setTimeout(() => {
            if (!playerContainer.querySelector('.yt-fallback')) infoEl.textContent = '';
        }, 3000);
    }
}

// --- YouTube gömme yardımcıları ---
// Hata 153: YouTube, oynatıcıyı hangi sitenin açtığını (Referer) öğrenemediğinde verir.
// Bu yüzden origin/widget_referrer gönderiyoruz; file:// sayfalarında gömme hiç çalışmadığı için
// doğrudan kapak görseli + "YouTube'da izle" gösteriyoruz.
function canEmbedYouTube() {
    return window.location.protocol === 'https:' || window.location.protocol === 'http:';
}

function buildYouTubeEmbedUrl(videoId, { autoplay, mute, controls }) {
    const params = new URLSearchParams({
        autoplay: autoplay ? '1' : '0',
        mute: mute ? '1' : '0',
        controls: controls ? '1' : '0',
        rel: '0',
        modestbranding: '1',
        playsinline: '1',
        enablejsapi: '1',
        origin: window.location.origin,
        widget_referrer: window.location.href
    });
    return `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?${params.toString()}`;
}

function renderYouTubeFallback(container, videoId, title, code) {
    const watchUrl = 'https://www.youtube.com/watch?v=' + encodeURIComponent(videoId);
    const message = code
        ? getYouTubePlayerErrorText(code)
        : 'Sayfa dosya (file://) olarak açıldığı için video burada oynatılamıyor.';
    container.innerHTML = `
        <a class="yt-fallback" href="${esc(watchUrl)}" target="_blank" rel="noopener" title="YouTube'da izle">
            <img src="https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg" alt="${esc(title || '')}">
            <span class="yt-fallback-overlay">
                <span class="yt-fallback-play"><i class="fab fa-youtube"></i></span>
                <span class="yt-fallback-text">YouTube'da izle</span>
                <span class="yt-fallback-note">${esc(message)}</span>
            </span>
        </a>
    `;
}

function createYouTubeEmbed(container, videoId, { title, autoplay, mute, controls, onFallback }) {
    container.innerHTML = '';
    if (!canEmbedYouTube()) {
        renderYouTubeFallback(container, videoId, title, null);
        if (onFallback) onFallback(null);
        return null;
    }

    const iframe = document.createElement('iframe');
    iframe.width = '100%';
    iframe.height = '100%';
    iframe.src = buildYouTubeEmbedUrl(videoId, { autoplay, mute, controls });
    iframe.title = title ? `${title} - YouTube` : 'YouTube video player';
    iframe.frameBorder = '0';
    iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    iframe.allowFullscreen = true;
    iframe.__ytFallback = code => {
        if (!iframe.isConnected) return;
        renderYouTubeFallback(container, videoId, title, code);
        if (onFallback) onFallback(code);
    };
    // Oynatıcıdan olay (hata) mesajları almak için dinlemeye başla
    iframe.addEventListener('load', () => {
        try {
            iframe.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: videoId, channel: 'widget' }), 'https://www.youtube.com');
        } catch (_) {}
    });
    container.appendChild(iframe);
    return iframe;
}

// YouTube oynatıcısı hata verirse (ör. 101/150/153) siyah ekran yerine yedek görünüme geç
window.addEventListener('message', event => {
    if (!/^https:\/\/www\.youtube(-nocookie)?\.com$/.test(event.origin)) return;
    let data = event.data;
    if (typeof data === 'string') {
        try { data = JSON.parse(data); } catch (_) { return; }
    }
    if (!data || data.event !== 'onError') return;
    document.querySelectorAll('iframe').forEach(frame => {
        if (frame.contentWindow === event.source && typeof frame.__ytFallback === 'function') {
            frame.__ytFallback(data.info);
        }
    });
});
