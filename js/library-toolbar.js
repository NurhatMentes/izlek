// İzlek — Diziler ve Filmler sayfalarının ortak araç çubuğu (arama, görünüm, durum, platform, sıralama, kategori ve etiket süzgeçleri).
// İki sayfa da aynı yapılandırmadan çizilir; diğer dosyalar öğelere kimlikleriyle (id) bağlandığı için bu dosya core.js'ten ÖNCE yüklenir.

const LIBRARY_TOOLBARS = {
    series: {
        noun: 'dizi',
        title: 'Dizi',
        bulkTitle: 'Birden fazla diziyi aynı anda düzenle',
        searchId: 'searchSeries',
        searchHintId: 'searchSeriesHint',
        extraAction: { id: 'openSeasonScan', icon: 'fa-satellite-dish', label: 'Yeni sezonlar', title: 'Tüm dizilerde yeni sezon kontrolü', className: 'season-scan-btn' },
        viewIds: ['view1Col', 'view2Col', 'view3Col', 'view4Col'],
        aspectId: 'posterAspectSelectSeries',
        layoutSelectId: 'layoutModeSelectSeries',
        layoutGridId: 'layoutToggleGridSeries',
        layoutMasonryId: 'layoutToggleMasonrySeries',
        bulkEditId: 'openBulkEditFromSeries',
        addId: 'addSeriesBtn',
        addLabel: 'Yeni Dizi',
        statuses: [
            { id: 'all', icon: 'fa-layer-group', label: 'Tümü' },
            { id: 'completed', icon: 'fa-check-circle', label: 'Tamamlanan' },
            { id: 'watching', icon: 'fa-play-circle', label: 'İzleniyor' },
            { id: 'planning', icon: 'fa-clock', label: 'Planlanan' },
            { id: 'paused', icon: 'fa-pause-circle', label: 'Duraklatılan' },
            { id: 'dropped', icon: 'fa-ban', label: 'Bırakılan' }
        ],
        statusExample: 'izleniyor',
        platformId: 'seriesPlatformFilter',
        sortId: 'seriesSortSelect',
        sortOptions: [
            ['recent', 'Son İzlenen'], ['near-end', 'Bitmeye En Yakın'], ['newest', 'En Yeni Eklenen'], ['oldest', 'En Eski Eklenen'],
            ['alphabetical', 'A-Z'], ['alphabetical-desc', 'Z-A'], ['rating-desc', 'IMDB Puanı (Yüksek)'], ['rating-asc', 'IMDB Puanı (Düşük)'],
            ['my-rating-desc', 'Benim Puanım (Yüksek)'], ['release-desc', 'Çıkış Tarihi (Yeni)']
        ],
        categoryId: 'seriesCategoryFilters',
        tagCloudId: 'seriesTagCloud'
    },
    movies: {
        noun: 'film',
        title: 'Film',
        bulkTitle: 'Birden fazla filmi aynı anda düzenle',
        searchId: 'searchMovies',
        searchHintId: 'searchMoviesHint',
        extraAction: { id: 'openCollections', icon: 'fa-layer-group', label: 'Seriler', title: 'Filmlerinin ait olduğu seriler ve eksikleri', className: '' },
        viewIds: ['view1ColMovies', 'view2ColMovies', 'view3ColMovies', 'view4ColMovies'],
        aspectId: 'posterAspectSelectMovies',
        layoutSelectId: 'layoutModeSelectMovies',
        layoutGridId: 'layoutToggleGridMovies',
        layoutMasonryId: 'layoutToggleMasonryMovies',
        bulkEditId: 'openBulkEditFromMovies',
        addId: 'addMovieBtn',
        addLabel: 'Yeni Film',
        statuses: [
            { id: 'all', icon: 'fa-layer-group', label: 'Tümü' },
            { id: 'watched', icon: 'fa-eye', label: 'İzlendi' },
            { id: 'not-watched', icon: 'fa-eye-slash', label: 'İzlenmedi' }
        ],
        statusExample: 'izlendi',
        platformId: 'moviesPlatformFilter',
        sortId: 'moviesSortSelect',
        sortOptions: [
            ['recent', 'Son İzlenen'], ['newest', 'En Yeni Eklenen'], ['oldest', 'En Eski Eklenen'],
            ['alphabetical', 'A-Z'], ['alphabetical-desc', 'Z-A'], ['rating-desc', 'IMDB Puanı (Yüksek)'], ['rating-asc', 'IMDB Puanı (Düşük)'],
            ['my-rating-desc', 'Benim Puanım (Yüksek)'], ['release-desc', 'Çıkış Tarihi (Yeni)']
        ],
        categoryId: 'moviesCategoryFilters',
        tagCloudId: 'moviesTagCloud'
    }
};

const LIBRARY_VIEW_SIZES = [
    { view: '1', icon: 'fa-list', label: 'Liste' },
    { view: '2', icon: 'fa-th-large', label: '2 sütun' },
    { view: '3', icon: 'fa-th', label: '3 sütun' },
    { view: '4', icon: 'fa-grip', label: 'Küçük' }
];

// Arama kutusunda kullanılabilen süzgeçler (forms.js > SEARCH_FILTER_KEYS ile aynı anahtarlar)
function librarySearchSyntax(config) {
    return [
        { key: 'y', example: 'y:2008', text: 'Çıkış yılı. Aralık için y:2010-2015, sonrası için y:>2020' },
        { key: 'platform', example: 'platform:netflix', text: 'Platformun adında geçen kelime' },
        { key: 'kategori', example: 'kategori:dram', text: 'Kategori adı' },
        { key: 'etiket', example: 'etiket:"bilim kurgu"', text: 'Etiket. Boşluklu değeri tırnağa al' },
        { key: 'puan', example: 'puan:>8', text: 'IMDb puanı. >, <, >= ve <= kullanılabilir' },
        { key: 'benim', example: 'benim:>=9', text: 'Senin verdiğin puan' },
        { key: 'durum', example: `durum:${config.statusExample}`, text: 'İzleme durumu' },
        { key: 'tekrar', example: 'tekrar:>0', text: 'Kaç kez yeniden izlediğin' }
    ];
}

function libraryToolbarMarkup(kind) {
    const c = LIBRARY_TOOLBARS[kind];
    const x = c.extraAction;
    const options = list => list.map(([value, label]) => `<option value="${value}">${label}</option>`).join('');
    const views = c.viewIds.map((id, i) => {
        const v = LIBRARY_VIEW_SIZES[i];
        return `<button type="button" class="view-button${i === 0 ? ' active' : ''}" id="${id}" data-view="${v.view}" aria-label="${v.label}"><i class="fas ${v.icon}"></i><span>${v.label}</span></button>`;
    }).join('');
    const statuses = c.statuses.map(s =>
        `<button type="button" class="filter-button btn btn-secondary btn-sm${s.id === 'all' ? ' active' : ''}" data-filter="${s.id}"><i class="fas ${s.icon} mr-1"></i> ${s.label}</button>`
    ).join('');
    const syntax = librarySearchSyntax(c).map(s =>
        `<li><button type="button" class="lib-syntax-item" data-insert="${s.key}:"><code>${s.example.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')}</code><span>${s.text}</span></button></li>`
    ).join('');

    return `
        <div class="lib-row lib-row-main">
            <div class="lib-search">
                <div class="lib-search-field">
                    <i class="fas fa-search lib-search-icon" aria-hidden="true"></i>
                    <input type="text" id="${c.searchId}" class="form-control lib-search-input" placeholder="${c.title} ara: ad, açıklama, etiket…" autocomplete="off" aria-label="${c.title} ara">
                    <kbd class="lib-kbd" title="Klavyede / tuşu aramaya götürür">/</kbd>
                    <button type="button" class="lib-icon-btn lib-search-clear" hidden title="Aramayı temizle" aria-label="Aramayı temizle"><i class="fas fa-xmark"></i></button>
                    <button type="button" class="lib-icon-btn lib-help-toggle" aria-expanded="false" title="Aramada süzgeç kullanma" aria-label="Aramada süzgeç kullanma"><i class="fas fa-circle-question"></i></button>
                </div>
                <div class="lib-popover lib-help-popover" hidden>
                    <p class="lib-pop-title">Aramada süzgeç</p>
                    <p class="lib-pop-note">Arama kutusuna <code>anahtar:değer</code> yazarak listeyi daralt. Birden fazlasını boşlukla birleştirebilirsin, örneğin <code>y:2020 puan:&gt;7</code>. Bir satıra tıklayınca anahtar kutuya eklenir.</p>
                    <ul class="lib-syntax">${syntax}</ul>
                </div>
                <div id="${c.searchHintId}" class="search-hint hidden" aria-live="polite"></div>
            </div>
            <div class="lib-actions">
                <button type="button" id="${x.id}" class="btn btn-secondary btn-sm lib-action ${x.className}" title="${x.title}"><i class="fas ${x.icon}"></i><span>${x.label}</span></button>
                <div class="lib-view">
                    <button type="button" class="btn btn-secondary btn-sm lib-action lib-view-toggle" aria-expanded="false" title="Kart boyutu, yerleşim ve görsel oranı"><i class="fas fa-sliders"></i><span>Görünüm</span></button>
                    <div class="lib-popover lib-view-popover" hidden>
                        <div class="lib-pop-section">
                            <p class="lib-pop-label">Kart boyutu</p>
                            <div class="view-options lib-seg">${views}</div>
                        </div>
                        <div class="lib-pop-section lib-layout-section">
                            <p class="lib-pop-label">Yerleşim</p>
                            <select id="${c.layoutSelectId}" class="hidden" aria-hidden="true" tabindex="-1">${options([['grid', 'Grid'], ['masonry', 'Masonry']])}</select>
                            <div class="layout-toggle lib-seg">
                                <button type="button" id="${c.layoutGridId}" class="layout-toggle-btn" data-mode="grid"><i class="fas fa-th"></i><span>Izgara</span></button>
                                <button type="button" id="${c.layoutMasonryId}" class="layout-toggle-btn" data-mode="masonry"><i class="fas fa-grip-vertical"></i><span>Masonry</span></button>
                            </div>
                            <p class="lib-pop-note">Izgara: kartlar eşit satırlarda. Masonry: farklı boydaki kartlar boşluk bırakmadan üst üste dizilir.</p>
                        </div>
                        <div class="lib-pop-section">
                            <label class="lib-pop-label" for="${c.aspectId}">Görsel oranı</label>
                            <select id="${c.aspectId}" class="form-control lib-select-control">${options([['original', 'Orijinal'], ['aspect-[2/3]', 'Dikey 2:3'], ['aspect-video', 'Yatay 16:9'], ['aspect-square', 'Kare 1:1']])}</select>
                        </div>
                    </div>
                </div>
                <button type="button" id="${c.bulkEditId}" class="btn btn-secondary btn-sm lib-action bulk-edit-open" title="${c.bulkTitle}"><i class="fas fa-pen-to-square"></i><span>Toplu Düzenle</span><span class="bulk-selected-count hidden">0</span></button>
                <button type="button" id="${c.addId}" class="btn btn-primary lib-add" title="Kısayol: N"><i class="fas fa-plus"></i><span>${c.addLabel}</span></button>
            </div>
        </div>
        <div class="lib-row lib-row-filters">
            <div class="lib-status" role="group" aria-label="Durum">${statuses}</div>
            <div class="lib-selects sort-row">
                <label class="lib-select">
                    <span class="lib-select-label"><i class="fas fa-tv"></i> Platform</span>
                    <select id="${c.platformId}" class="form-control lib-select-control"><option value="">Tümü</option></select>
                </label>
                <label class="lib-select">
                    <span class="lib-select-label"><i class="fas fa-arrow-down-wide-short"></i> Sıralama</span>
                    <select id="${c.sortId}" class="form-control lib-select-control">${options(c.sortOptions)}</select>
                </label>
            </div>
        </div>
        <div class="lib-chips-row" data-chips="category">
            <span class="lib-chips-label" title="Bir kategoriye tıkla, yalnızca o kategoridekiler kalsın; yeniden tıklayınca kaldırılır"><i class="fas fa-shapes"></i> Kategori</span>
            <div id="${c.categoryId}" class="lib-chips"></div>
            <button type="button" class="lib-more" hidden aria-expanded="false"></button>
        </div>
        <div class="lib-chips-row" data-chips="tag">
            <span class="lib-chips-label" title="Etikete tıklayınca aramaya etiket süzgeci eklenir; yeniden tıklayınca kaldırılır"><i class="fas fa-tag"></i> Etiket</span>
            <div id="${c.tagCloudId}" class="tag-cloud lib-chips"></div>
            <button type="button" class="lib-more" hidden aria-expanded="false"></button>
        </div>
        <div class="lib-active" hidden aria-live="polite"></div>`;
}

function renderLibraryToolbars() {
    document.querySelectorAll('.library-toolbar[data-library]').forEach(host => {
        const kind = host.getAttribute('data-library');
        if (!LIBRARY_TOOLBARS[kind] || host.dataset.rendered) return;
        host.innerHTML = libraryToolbarMarkup(kind);
        host.dataset.rendered = '1';
    });
}

// --- Arama kutusundaki "anahtar:değer" parçaları ---
function quoteSearchValue(value) {
    return /\s/.test(value) ? `"${value}"` : value;
}

// Aramada bu süzgeç (ör. etiket:"Bilim Kurgu") var mı?
function searchHasToken(input, key, value) {
    if (!input) return false;
    const tokens = String(input.value || '').match(/[^\s:]+:"[^"]*"|"[^"]*"|\S+/g) || [];
    const wanted = trLower(value);
    return tokens.some(token => {
        const colon = token.indexOf(':');
        if (colon <= 0) return false;
        return trLower(token.slice(0, colon)) === key && trLower(token.slice(colon + 1).replace(/^"|"$/g, '')) === wanted;
    });
}

// Süzgeci aramaya ekler; zaten varsa çıkarır. Aramadaki diğer kelimeler korunur.
function toggleSearchToken(input, key, value) {
    if (!input) return;
    const tokens = String(input.value || '').match(/[^\s:]+:"[^"]*"|"[^"]*"|\S+/g) || [];
    const wanted = trLower(value);
    const isSame = token => {
        const colon = token.indexOf(':');
        return colon > 0 && trLower(token.slice(0, colon)) === key && trLower(token.slice(colon + 1).replace(/^"|"$/g, '')) === wanted;
    };
    const kept = tokens.filter(token => !isSame(token));
    if (kept.length === tokens.length) kept.push(`${key}:${quoteSearchValue(value)}`);
    input.value = kept.join(' ');
    input.dispatchEvent(new Event('input', { bubbles: true }));
}

// --- Seçili süzgeçlerin özeti: "Gösterilen 14 / 318 film" ve tek tek kaldırılabilen çipler ---
function libraryFilterState(kind) {
    const c = LIBRARY_TOOLBARS[kind];
    const isSeries = kind === 'series';
    const status = isSeries ? currentSeriesFilter : currentMoviesFilter;
    const categoryId = isSeries ? currentSeriesCategory : currentMoviesCategory;
    const platform = isSeries ? currentSeriesPlatform : currentMoviesPlatform;
    const search = document.getElementById(c.searchId);
    const category = categoryId != null ? categoriesData.find(cat => cat.id === categoryId) : null;
    return {
        status: status && status !== 'all' ? c.statuses.find(s => s.id === status) : null,
        category,
        platform: platform || '',
        query: search ? search.value.trim() : '',
        total: (isSeries ? seriesData : moviesData).length,
        shown: (isSeries ? filteredSeriesData : filteredMoviesData).length
    };
}

function renderActiveFilters(kind) {
    const host = document.querySelector(`.library-toolbar[data-library="${kind}"] .lib-active`);
    if (!host) return;
    const c = LIBRARY_TOOLBARS[kind];
    const state = libraryFilterState(kind);
    const chips = [];
    if (state.status) chips.push({ type: 'status', label: 'Durum', value: state.status.label });
    if (state.category) chips.push({ type: 'category', label: 'Kategori', value: state.category.name });
    if (state.platform) chips.push({ type: 'platform', label: 'Platform', value: state.platform });
    if (state.query) chips.push({ type: 'query', label: 'Arama', value: state.query });

    const searchInput = document.getElementById(c.searchId);
    const clearBtn = searchInput && searchInput.parentElement.querySelector('.lib-search-clear');
    if (clearBtn) clearBtn.hidden = !state.query;
    document.querySelectorAll(`#${c.tagCloudId} .tag`).forEach(tagEl => {
        const active = searchHasToken(searchInput, 'etiket', tagEl.getAttribute('data-tag'));
        tagEl.classList.toggle('active', active);
        tagEl.setAttribute('aria-pressed', String(active));
    });

    host.hidden = !chips.length;
    if (!chips.length) {
        host.innerHTML = '';
        return;
    }
    host.innerHTML = `
        <span class="lib-result"><b>${state.shown}</b> / ${state.total} ${c.noun} gösteriliyor</span>
        ${chips.map(chip => `<button type="button" class="lib-active-chip" data-clear="${chip.type}" title="Bu süzgeci kaldır"><span>${chip.label}:</span> ${esc(chip.value)} <i class="fas fa-xmark"></i></button>`).join('')}
        ${chips.length > 1 ? '<button type="button" class="lib-clear-all" data-clear="all">Tümünü temizle</button>' : ''}`;
}

function clearLibraryFilter(kind, type) {
    const c = LIBRARY_TOOLBARS[kind];
    const isSeries = kind === 'series';
    const run = isSeries ? filterSeries : filterMovies;
    if (type === 'status' || type === 'all') {
        const allBtn = document.querySelector(`.library-toolbar[data-library="${kind}"] .filter-button[data-filter="all"]`);
        if (allBtn && !allBtn.classList.contains('active')) allBtn.click();
    }
    if (type === 'category' || type === 'all') {
        if (isSeries) currentSeriesCategory = null; else currentMoviesCategory = null;
        renderCategoryFilters();
    }
    if (type === 'platform' || type === 'all') {
        const select = document.getElementById(c.platformId);
        if (select && select.value) {
            select.value = '';
            select.dispatchEvent(new Event('change', { bubbles: true }));
        }
    }
    if (type === 'query' || type === 'all') {
        const input = document.getElementById(c.searchId);
        if (input) input.value = '';
    }
    run();
}

// --- Kategori ve etiket satırları: tek satıra sığmayanlar "Tümünü göster" ile açılır ---
function updateChipsOverflow(row) {
    const list = row.querySelector('.lib-chips');
    const more = row.querySelector('.lib-more');
    if (!list || !more) return;
    const items = Array.from(list.children).filter(el => el.offsetParent !== null);
    const firstTop = items.length ? items[0].offsetTop : 0;
    const hiddenCount = items.filter(el => el.offsetTop > firstTop + 4).length;
    const expanded = row.classList.contains('expanded');
    more.hidden = !hiddenCount && !expanded;
    if (expanded) {
        more.textContent = 'Daha az göster';
    } else if (hiddenCount) {
        more.textContent = `+${hiddenCount} daha`;
    }
    more.setAttribute('aria-expanded', expanded ? 'true' : 'false');
}

function updateAllChipsOverflow() {
    document.querySelectorAll('.library-toolbar .lib-chips-row').forEach(row => {
        // Kapalıyken taşanları saymak için önce kapalı düzende ölçülür
        if (row.classList.contains('expanded')) {
            row.classList.remove('expanded');
            const list = row.querySelector('.lib-chips');
            const items = list ? Array.from(list.children) : [];
            const firstTop = items.length ? items[0].offsetTop : 0;
            const overflowing = items.some(el => el.offsetTop > firstTop + 4);
            row.classList.toggle('expanded', overflowing);
        }
        updateChipsOverflow(row);
    });
}

function closeLibraryPopovers(except) {
    document.querySelectorAll('.library-toolbar .lib-popover').forEach(pop => {
        if (pop === except) return;
        pop.hidden = true;
        const toggle = pop.parentElement.querySelector('[aria-expanded]');
        if (toggle) toggle.setAttribute('aria-expanded', 'false');
    });
}

function setupLibraryToolbars() {
    document.querySelectorAll('.library-toolbar[data-library]').forEach(host => {
        const kind = host.getAttribute('data-library');
        const c = LIBRARY_TOOLBARS[kind];
        if (!c) return;
        const input = document.getElementById(c.searchId);

        host.addEventListener('click', e => {
            const target = e.target instanceof Element ? e.target : null;
            if (!target) return;

            const toggle = target.closest('.lib-help-toggle, .lib-view-toggle');
            if (toggle) {
                const pop = toggle.closest('.lib-search, .lib-view').querySelector('.lib-popover');
                const open = pop.hidden;
                closeLibraryPopovers(pop);
                pop.hidden = !open;
                toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
                return;
            }

            const syntaxItem = target.closest('[data-insert]');
            if (syntaxItem && input) {
                const prefix = input.value && !/\s$/.test(input.value) ? input.value + ' ' : input.value;
                input.value = prefix + syntaxItem.getAttribute('data-insert');
                closeLibraryPopovers();
                input.focus();
                return;
            }

            if (target.closest('.lib-search-clear') && input) {
                input.value = '';
                input.dispatchEvent(new Event('input', { bubbles: true }));
                input.focus();
                return;
            }

            const clear = target.closest('[data-clear]');
            if (clear) {
                clearLibraryFilter(kind, clear.getAttribute('data-clear'));
                return;
            }

            const more = target.closest('.lib-more');
            if (more) {
                const row = more.closest('.lib-chips-row');
                row.classList.toggle('expanded');
                updateChipsOverflow(row);
            }
        });

        // Kategori ve etiket listesi yeniden çizildikçe taşma sayısı güncellenir
        if (typeof MutationObserver === 'function') {
            const chipsObserver = new MutationObserver(records => {
                const rows = new Set(records.map(r => r.target.closest && r.target.closest('.lib-chips-row')).filter(Boolean));
                rows.forEach(updateChipsOverflow);
            });
            host.querySelectorAll('.lib-chips').forEach(list => chipsObserver.observe(list, { childList: true, attributes: true, attributeFilter: ['class', 'style'] }));
        }
    });

    document.addEventListener('click', e => {
        if (!(e.target instanceof Element) || e.target.closest('.lib-search, .lib-view')) return;
        closeLibraryPopovers();
    });
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape') closeLibraryPopovers();
    });
    let resizeTimer = null;
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(updateAllChipsOverflow, 150);
    });
    // Sekme açılınca (gizliyken ölçülemez) taşmaları yeniden hesapla
    document.addEventListener('click', e => {
        if (e.target instanceof Element && e.target.closest('.tab-button')) setTimeout(updateAllChipsOverflow, 0);
    });
}

renderLibraryToolbars();
setupLibraryToolbars();
