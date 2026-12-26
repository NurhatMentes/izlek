// İzlek — Arama, ekleme/düzenleme formları, sekmeler, yedek, cihazdan cihaza aktarım.
// Dosyalar index.html içindeki sırayla, aynı global kapsamda yüklenir.

// =====================================================================
// Arama içinde filtreler: y:2008  platform:netflix  etiket:gizem  puan:>8
// =====================================================================
const SEARCH_FILTER_KEYS = {
    y: 'year', yil: 'year', yıl: 'year',
    p: 'platform', platform: 'platform',
    k: 'category', kategori: 'category', tür: 'category', tur: 'category',
    e: 'tag', etiket: 'tag',
    d: 'status', durum: 'status',
    puan: 'rating',
    benim: 'myRating',
    tekrar: 'rewatch'
};

const STATUS_ALIASES = {
    planlanıyor: 'planning', planlanan: 'planning', planlaniyor: 'planning',
    izleniyor: 'watching', izlenen: 'watching',
    tamamlandı: 'completed', tamamlanan: 'completed', tamamlandi: 'completed', bitti: 'completed', bitmiş: 'completed',
    duraklatıldı: 'paused', duraklatilan: 'paused', duraklatıldi: 'paused', duraklatılan: 'paused',
    bırakıldı: 'dropped', bırakılan: 'dropped', birakildi: 'dropped', birakilan: 'dropped',
    izlendi: 'watched', izlenmedi: 'unwatched'
};

// "y:2008", 'etiket:"bilim kurgu"' ve serbest metni ayırır
function parseSearchQuery(raw) {
    const filters = [];
    const words = [];
    // anahtar:"boşluklu değer" | "tırnaklı metin" | tek kelime
    const tokenPattern = /[^\s:]+:"[^"]*"|"[^"]*"|\S+/g;
    const tokens = String(raw || '').match(tokenPattern) || [];

    tokens.forEach(token => {
        const colon = token.indexOf(':');
        if (colon > 0 && token[0] !== '"') {
            const key = SEARCH_FILTER_KEYS[trLower(token.slice(0, colon))];
            let value = token.slice(colon + 1).replace(/^"|"$/g, '').trim();
            if (key && value) {
                const match = /^(>=|<=|>|<)?\s*(.+)$/.exec(value);
                filters.push({ key, op: match[1] || '', value: trLower(match[2]) });
                return;
            }
        }
        words.push(token.replace(/^"|"$/g, ''));
    });

    return { text: trLower(words.join(' ')).trim(), filters };
}

function compareNumber(actual, op, expected) {
    const target = parseFloat(String(expected).replace(',', '.'));
    if (!Number.isFinite(target)) return false;
    if (actual == null) return false;
    const value = Number(actual);
    if (op === '>') return value > target;
    if (op === '<') return value < target;
    if (op === '>=') return value >= target;
    if (op === '<=') return value <= target;
    return Math.abs(value - target) < 0.0001;
}

function matchesSearchFilter(item, filter, kind) {
    const { key, op, value } = filter;

    if (key === 'year') {
        const year = (item.releaseDate || '').slice(0, 4);
        if (!year) return false;
        const range = /^(\d{4})\s*-\s*(\d{4})$/.exec(value);
        if (range) return Number(year) >= Number(range[1]) && Number(year) <= Number(range[2]);
        if (op) return compareNumber(year, op, value);
        return year === value;
    }

    if (key === 'platform') {
        const names = [item.platform || '', ...PROVIDER_KINDS.flatMap(k => (item.providers && item.providers[k]) || [])];
        return names.some(name => trLower(name).includes(value));
    }

    if (key === 'category') {
        return (item.categories || []).some(id => {
            const cat = categoriesData.find(c => c.id === id);
            return cat && trLower(cat.name).includes(value);
        });
    }

    if (key === 'tag') return (item.tags || []).some(tag => trLower(tag).includes(value));

    if (key === 'status') {
        const wanted = STATUS_ALIASES[value] || value;
        if (kind === 'series') return getSeriesStatus(item) === wanted;
        if (wanted === 'watched' || wanted === 'completed') return !!item.watched;
        if (wanted === 'unwatched' || wanted === 'planning') return !item.watched;
        return false;
    }

    if (key === 'rating') return compareNumber(item.imdbRating, op, value);
    if (key === 'myRating') return compareNumber(item.myRating, op, value);
    if (key === 'rewatch') return compareNumber(normalizeCount(item.rewatchCount), op || '>=', value);

    return true;
}

function matchesSearchQuery(item, query, kind) {
    if (!matchesSearchTerm(item, query.text)) return false;
    return query.filters.every(filter => matchesSearchFilter(item, filter, kind));
}

function matchesSearchTerm(item, term) {
    if (!term) return true;
    if (trLower(item.name).includes(term)) return true;
    if (trLower(item.description).includes(term)) return true;
    if (item.platform && trLower(item.platform).includes(term)) return true;
    if ((item.tags || []).some(tag => trLower(tag).includes(term))) return true;
    return (item.categories || []).some(catId => {
        const cat = categoriesData.find(c => c.id === catId);
        return cat && trLower(cat.name).includes(term);
    });
}

// Filter series
function filterSeries() {
    const query = parseSearchQuery(searchSeries.value);

    filteredSeriesData = seriesData.filter(series => {
        if (!matchesSearchQuery(series, query, 'series')) return false;
        if (currentSeriesFilter !== 'all' && getSeriesStatus(series) !== currentSeriesFilter) return false;
        if (currentSeriesCategory && !(series.categories || []).includes(currentSeriesCategory)) return false;
        if (currentSeriesPlatform && (series.platform || 'Diğer') !== currentSeriesPlatform) return false;
        return true;
    });

    const seriesSortSelect = document.getElementById('seriesSortSelect');
    sortSeries(seriesSortSelect ? seriesSortSelect.value : 'recent');
    renderCardDetail();
    renderActiveFilters('series');
}

// --- Platform filtresi ---
let currentSeriesPlatform = '';
let currentMoviesPlatform = '';
try {
    currentSeriesPlatform = localStorage.getItem('seriesPlatformFilter') || '';
    currentMoviesPlatform = localStorage.getItem('moviesPlatformFilter') || '';
} catch (_) { /* depolama kapalıysa filtresiz başla */ }

// Seçenekleri mevcut verideki platformlardan üret; seçili platform artık yoksa filtreyi temizle
function refreshPlatformFilters() {
    [
        { id: 'seriesPlatformFilter', list: seriesData, current: currentSeriesPlatform, set: v => { currentSeriesPlatform = v; } },
        { id: 'moviesPlatformFilter', list: moviesData, current: currentMoviesPlatform, set: v => { currentMoviesPlatform = v; } }
    ].forEach(({ id, list, current, set }) => {
        const select = document.getElementById(id);
        if (!select) return;
        const counts = new Map();
        list.forEach(item => {
            const name = item.platform || 'Diğer';
            counts.set(name, (counts.get(name) || 0) + 1);
        });
        const names = Array.from(counts.keys()).sort((a, b) => a.localeCompare(b, 'tr'));
        if (current && !counts.has(current)) {
            set('');
            current = '';
        }
        select.innerHTML = `<option value="">Tümü (${list.length})</option>` +
            names.map(n => `<option value="${esc(n)}">${esc(n)} (${counts.get(n)})</option>`).join('');
        select.value = current;
    });
}

function setupPlatformFilters() {
    const bind = (id, storageKey, apply) => {
        const select = document.getElementById(id);
        if (!select) return;
        select.addEventListener('change', () => {
            apply(select.value);
            try { localStorage.setItem(storageKey, select.value); } catch (_) {}
        });
    };
    bind('seriesPlatformFilter', 'seriesPlatformFilter', value => { currentSeriesPlatform = value; filterSeries(); });
    bind('moviesPlatformFilter', 'moviesPlatformFilter', value => { currentMoviesPlatform = value; filterMovies(); });
}

// Filter movies
function filterMovies() {
    const query = parseSearchQuery(searchMovies.value);

    filteredMoviesData = moviesData.filter(movie => {
        if (!matchesSearchQuery(movie, query, 'movie')) return false;
        if (currentMoviesFilter === 'watched' && !movie.watched) return false;
        if (currentMoviesFilter === 'not-watched' && movie.watched) return false;
        if (currentMoviesCategory && !(movie.categories || []).includes(currentMoviesCategory)) return false;
        if (currentMoviesPlatform && (movie.platform || 'Diğer') !== currentMoviesPlatform) return false;
        return true;
    });

    const moviesSortSelect = document.getElementById('moviesSortSelect');
    sortMovies(moviesSortSelect ? moviesSortSelect.value : 'recent');
    renderCardDetail();
    renderActiveFilters('movies');
}

function setTagsInContainer(containerId, inputId, tags) {
    const tagsContainer = document.getElementById(containerId);
    tagsContainer.innerHTML = '';
    (tags || []).forEach(tag => tagsContainer.appendChild(createTagElement(tag, tagsContainer, true)));
    const input = document.createElement('input');
    input.type = 'text';
    input.id = inputId;
    input.className = 'tag-input';
    input.placeholder = 'Etiket ekle ve Enter\'a bas';
    tagsContainer.appendChild(input);
    initTagInput(inputId, containerId);
}

function setSelectedCategories(selectorId, categoryIds) {
    document.querySelectorAll(`#${selectorId} .category-option`).forEach(option => {
        const catId = Number(option.getAttribute('data-id'));
        option.classList.toggle('selected', (categoryIds || []).includes(catId));
    });
}

function setPlatformValue(selectId, platform) {
    const select = document.getElementById(selectId);
    if (!select) return;
    const value = platform || 'Netflix';
    if (!Array.from(select.options).some(o => o.value === value)) {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = value;
        select.appendChild(option);
    }
    select.value = value;
}

function openModal(modal) {
    modal.classList.add('active');
    const first = modal.querySelector('input[type="text"]:not([type="hidden"])');
    if (first) setTimeout(() => first.focus(), 50);
}

// Add new series
function addSeries(prefillName) {
    document.getElementById('seriesForm').reset();
    document.getElementById('seriesModalTitle').textContent = 'Dizi Ekle';
    document.getElementById('seriesId').value = '';
    document.getElementById('seriesName').value = typeof prefillName === 'string' ? prefillName : '';
    setPlatformValue('seriesPlatform', 'Netflix');
    setSelectedCategories('seriesCategorySelector', []);
    setTagsInContainer('seriesTagsContainer', 'seriesTagsInput', []);
    renderSeasonForms([{ season: 1, totalEpisodes: '', watchedEpisodes: 0 }]);
    if (typeof resetAutoFill === 'function') resetAutoFill('series');
    openModal(seriesModal);
}

// Edit series
function editSeries(id) {
    const series = findSeries(id);
    if (!series) return;

    document.getElementById('seriesForm').reset();
    document.getElementById('seriesModalTitle').textContent = 'Diziyi Düzenle';
    document.getElementById('seriesId').value = series.id;
    document.getElementById('seriesName').value = series.name;
    setPlatformValue('seriesPlatform', series.platform);
    document.getElementById('seriesTrailerUrl').value = series.trailerUrl || '';
    document.getElementById('seriesImdbRating').value = series.imdbRating != null ? series.imdbRating : '';
    document.getElementById('seriesDescription').value = series.description || '';
    document.getElementById('seriesImageUrl').value = series.imageUrl || '';
    document.getElementById('seriesReleaseDate').value = series.releaseDate || '';
    document.getElementById('seriesMyRating').value = series.myRating != null ? series.myRating : '';
    document.getElementById('seriesNotes').value = series.notes || '';
    document.getElementById('seriesRewatch').value = series.rewatchCount || '';
    document.getElementById('seriesUserStatus').value = series.userStatus || '';
    setSelectedCategories('seriesCategorySelector', series.categories);
    setTagsInContainer('seriesTagsContainer', 'seriesTagsInput', series.tags);
    renderSeasonForms(series.seasons);
    if (typeof resetAutoFill === 'function') resetAutoFill('series');
    openModal(seriesModal);
}

// Add new movie
function addMovie(prefillName) {
    document.getElementById('movieForm').reset();
    document.getElementById('movieModalTitle').textContent = 'Film Ekle';
    document.getElementById('movieId').value = '';
    document.getElementById('movieName').value = typeof prefillName === 'string' ? prefillName : '';
    setPlatformValue('moviePlatform', 'Netflix');
    setSelectedCategories('movieCategorySelector', []);
    setTagsInContainer('movieTagsContainer', 'movieTagsInput', []);
    if (typeof resetAutoFill === 'function') resetAutoFill('movie');
    openModal(movieModal);
}

// Edit movie
function editMovie(id) {
    const movie = moviesData.find(m => String(m.id) === String(id));
    if (!movie) return;

    document.getElementById('movieForm').reset();
    document.getElementById('movieModalTitle').textContent = 'Filmi Düzenle';
    document.getElementById('movieId').value = movie.id;
    document.getElementById('movieName').value = movie.name;
    document.getElementById('movieWatched').checked = !!movie.watched;
    document.getElementById('movieTrailerUrl').value = movie.trailerUrl || '';
    document.getElementById('movieImdbRating').value = movie.imdbRating != null ? movie.imdbRating : '';
    document.getElementById('movieDescription').value = movie.description || '';
    document.getElementById('movieImageUrl').value = movie.imageUrl || '';
    document.getElementById('movieReleaseDate').value = movie.releaseDate || '';
    document.getElementById('movieMyRating').value = movie.myRating != null ? movie.myRating : '';
    document.getElementById('movieNotes').value = movie.notes || '';
    document.getElementById('movieRewatch').value = movie.rewatchCount || '';
    setPlatformValue('moviePlatform', movie.platform || 'Diğer');
    setSelectedCategories('movieCategorySelector', movie.categories);
    setTagsInContainer('movieTagsContainer', 'movieTagsInput', movie.tags);
    if (typeof resetAutoFill === 'function') resetAutoFill('movie');
    openModal(movieModal);
}

// Add new category
function addCategory() {
    const name = document.getElementById('newCategoryName').value.trim();
    const color = document.getElementById('newCategoryColor').value;

    if (!name) {
        alert('Lütfen bir kategori adı girin.');
        return;
    }
    if (categoriesData.some(c => trLower(c.name) === trLower(name))) {
        alert('Bu isimde bir kategori zaten var.');
        return;
    }

    categoriesData.push({
        id: newId(),
        name: name,
        color: safeColor(color)
    });

    localStorage.setItem('categoriesData', JSON.stringify(categoriesData));

    // Reset form
    document.getElementById('newCategoryName').value = '';
    document.getElementById('newCategoryColor').value = '#6366f1';

    // Update UI
    renderCategoriesList();
    updateSeriesCategorySelector();
    updateMovieCategorySelector();
    renderCategoryFilters();
}

// Edit category (name and color)
function editCategory(id) {
    const category = categoriesData.find(c => c.id === id);
    if (!category) {
        alert('Kategori bulunamadı.');
        return;
    }

    const newName = prompt('Yeni kategori adını girin:', category.name);
    if (newName === null) return; // Kullanıcı iptal etti
    const trimmedName = newName.trim();
    if (!trimmedName) {
        alert('Kategori adı boş olamaz.');
        return;
    }

    const newColor = prompt('Yeni kategori rengini girin (#RRGGBB):', category.color);
    if (newColor === null) return; // Kullanıcı iptal etti
    const colorTrimmed = newColor.trim();
    const hexRegex = /^#([0-9A-Fa-f]{6})$/;
    if (!hexRegex.test(colorTrimmed)) {
        alert('Lütfen #RRGGBB formatında geçerli bir renk girin.');
        return;
    }

    category.name = trimmedName;
    category.color = colorTrimmed;

    localStorage.setItem('categoriesData', JSON.stringify(categoriesData));

    // UI ve bağlı bileşenleri güncelle
    renderCategoriesList();
    updateSeriesCategorySelector();
    updateMovieCategorySelector();
    renderCategoryFilters();
    // İçerik kartlarındaki rozetleri güncellemek için listeleri yeniden çiz
    if (typeof renderSeriesList === 'function') renderSeriesList();
    if (typeof renderMoviesList === 'function') renderMoviesList();
}

// Inline edit: start and save functions
function startEditCategory(id) {
    const category = categoriesData.find(c => c.id === id);
    const card = document.querySelector(`#categoriesList .category-card[data-id="${id}"]`);
    if (!category || !card) return;

    card.innerHTML = `
        <div class="grid grid-cols-1 md:grid-cols-3 gap-4 w-full">
            <div class="form-group">
                <label for="editCategoryName_${id}">Kategori Adı</label>
                <input type="text" id="editCategoryName_${id}" class="form-control" value="${esc(category.name)}" placeholder="Kategori adı">
            </div>
            <div class="form-group">
                <label for="editCategoryColor_${id}">Renk</label>
                <input type="color" id="editCategoryColor_${id}" class="form-control color-picker" value="${safeColor(category.color)}">
            </div>
            <div class="form-group flex items-end gap-2">
                <button class="btn btn-primary save-category" data-id="${id}">
                    <i class="fas fa-save mr-2"></i> Kaydet
                </button>
                <button class="btn btn-secondary cancel-category" data-id="${id}">İptal</button>
            </div>
        </div>
    `;

    const saveBtn = card.querySelector('.save-category');
    const cancelBtn = card.querySelector('.cancel-category');
    if (saveBtn) {
        saveBtn.addEventListener('click', function () {
            const id = parseInt(this.getAttribute('data-id'));
            saveCategoryEdit(id);
        });
    }
    if (cancelBtn) {
        cancelBtn.addEventListener('click', function () {
            renderCategoriesList();
        });
    }
}

function saveCategoryEdit(id) {
    const nameInput = document.getElementById(`editCategoryName_${id}`);
    const colorInput = document.getElementById(`editCategoryColor_${id}`);
    const name = nameInput ? nameInput.value.trim() : '';
    const color = colorInput ? colorInput.value : '';

    if (!name) {
        alert('Kategori adı boş olamaz.');
        return;
    }

    const hexRegex = /^#([0-9A-Fa-f]{6})$/;
    if (!hexRegex.test(color)) {
        alert('Lütfen #RRGGBB formatında geçerli bir renk girin.');
        return;
    }

    const category = categoriesData.find(c => c.id === id);
    if (!category) {
        alert('Kategori bulunamadı.');
        return;
    }

    category.name = name;
    category.color = color;

    localStorage.setItem('categoriesData', JSON.stringify(categoriesData));

    // UI güncellemeleri
    renderCategoriesList();
    updateSeriesCategorySelector();
    updateMovieCategorySelector();
    renderCategoryFilters();
    if (typeof renderSeriesList === 'function') renderSeriesList();
    if (typeof renderMoviesList === 'function') renderMoviesList();
}

// Delete category
function deleteCategory(id) {
    if (confirm('Bu kategoriyi silmek istediğinize emin misiniz? Bu kategoriye sahip tüm içeriklerden bu kategori kaldırılacak.')) {
        // Kategoriyi içeriklerden kaldır
        seriesData.forEach(series => {
            if (series.categories) {
                series.categories = series.categories.filter(catId => catId !== id);
            }
        });

        moviesData.forEach(movie => {
            if (movie.categories) {
                movie.categories = movie.categories.filter(catId => catId !== id);
            }
        });

        // Kategoriyi sil
        categoriesData = categoriesData.filter(c => c.id !== id);
        markDeleted('categories', id);
        if (currentSeriesCategory === id) currentSeriesCategory = null;
        if (currentMoviesCategory === id) currentMoviesCategory = null;

        // LocalStorage'ı güncelle
        localStorage.setItem('seriesData', JSON.stringify(seriesData));
        localStorage.setItem('moviesData', JSON.stringify(moviesData));
        localStorage.setItem('categoriesData', JSON.stringify(categoriesData));

        // UI'ı güncelle
        renderSeriesList();
        renderMoviesList();
        renderCategoriesList();
        updateSeriesCategorySelector();
        updateMovieCategorySelector();
        renderCategoryFilters();
    }
}

// Add new tag
function addTag() {
    const name = document.getElementById('newTagName').value.trim();

    if (!name) {
        alert('Lütfen bir etiket adı girin.');
        return;
    }

    if (tagsData.some(t => t.name === name)) {
        alert('Bu etiket zaten var.');
        return;
    }
    tagsData.push({
        id: newId(),
        name: name
    });

    localStorage.setItem('tagsData', JSON.stringify(tagsData));

    // Reset form
    document.getElementById('newTagName').value = '';

    // Update UI
    renderTagsList();
    // Refresh suggestion chips in modals
    renderTagOptions('seriesTagOptions', 'seriesTagsContainer');
    renderTagOptions('movieTagOptions', 'movieTagsContainer');
}

// Delete tag (remove from global and all series/movies)
function deleteTag(id) {
    const tagObj = tagsData.find(t => t.id === id);
    const tagName = tagObj ? tagObj.name : null;
    if (!tagName) {
        if (!confirm('Global listede bulunamadı. Yine de tüm içerikten silinsin mi?')) return;
    } else {
        if (!confirm('Bu etiket global listeden ve tüm dizi/film içeriklerinden silinecek. Emin misiniz?')) return;
    }

    // Remove from global list
    tagsData = tagsData.filter(t => t.id !== id);
    markDeleted('tags', id);

    // Remove from series and movies
    if (tagName) {
        if (Array.isArray(seriesData)) {
            seriesData.forEach(s => {
                if (Array.isArray(s.tags)) {
                    s.tags = s.tags.filter(tag => tag !== tagName);
                }
            });
        }
        if (Array.isArray(moviesData)) {
            moviesData.forEach(m => {
                if (Array.isArray(m.tags)) {
                    m.tags = m.tags.filter(tag => tag !== tagName);
                }
            });
        }
    }

    // Persist
    localStorage.setItem('tagsData', JSON.stringify(tagsData));
    localStorage.setItem('seriesData', JSON.stringify(seriesData));
    localStorage.setItem('moviesData', JSON.stringify(moviesData));

    // Refresh UI
    renderTagsList();
    renderTagOptions('seriesTagOptions', 'seriesTagsContainer');
    renderTagOptions('movieTagOptions', 'movieTagsContainer');
    updateSeriesTagCloud();
    updateMoviesTagCloud();
    filterSeries();
    filterMovies();
}

// Initialize tag input
function initTagInput(inputId, containerId) {
    const input = document.getElementById(inputId);
    const container = document.getElementById(containerId);

    input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && this.value.trim() !== '') {
            e.preventDefault();

            const tag = this.value.trim();
            const already = Array.from(container.querySelectorAll('.tag')).some(t => t.getAttribute('data-tag') === tag);
            if (!already) container.insertBefore(createTagElement(tag, container, true), this);
            this.value = '';
        }
    });

    // Existing tags don't need delete buttons automatically added

    // If there are global tags, render suggestion chips (for series/movie modals)
    const suggestionsId = inputId === 'seriesTagsInput' ? 'seriesTagOptions' : (inputId === 'movieTagsInput' ? 'movieTagOptions' : null);
    if (suggestionsId) renderTagOptions(suggestionsId, containerId);
}

// Render selectable tag options under modal inputs
function renderTagOptions(optionsContainerId, targetContainerId) {
    const optionsEl = document.getElementById(optionsContainerId);
    if (!optionsEl) return;

    // Clear existing
    optionsEl.innerHTML = '';

    // Build unified suggestion set from global tags and existing series/movies
    const suggestionSet = new Set();
    // Global tags defined in Tags tab
    if (Array.isArray(tagsData) && tagsData.length > 0) {
        tagsData.forEach(t => {
            if (t && typeof t.name === 'string' && t.name.trim() !== '') {
                suggestionSet.add(t.name.trim());
            }
        });
    }
    // Tags from existing series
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
    // Tags from existing movies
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

    // Render suggestion chips (sorted for consistency)
    Array.from(suggestionSet).sort((a, b) => a.localeCompare(b, 'tr')).forEach(tagName => {
        const chip = document.createElement('span');
        chip.className = 'tag';
        chip.textContent = tagName;
        chip.setAttribute('data-tag', tagName);

        chip.addEventListener('click', function (e) {
            e.stopPropagation();
            const container = document.getElementById(targetContainerId);
            // If already selected (there's a .tag with same text), remove it
            const exists = Array.from(container.querySelectorAll('.tag')).some(t => t.getAttribute('data-tag') === tagName);
            if (exists) {
                // remove first matching tag element (ignore delete button text)
                const toRemove = Array.from(container.querySelectorAll('.tag')).find(t => t.getAttribute('data-tag') === tagName);
                if (toRemove) container.removeChild(toRemove);
            } else {
                const tagEl = createTagElement(tagName, container, true);
                // Insert before input if present
                const input = container.querySelector('.tag-input');
                if (input) container.insertBefore(tagEl, input);
                else container.appendChild(tagEl);
            }
        });

        optionsEl.appendChild(chip);
    });
}

// Create tag element with optional delete functionality
function createTagElement(tag, container, showDeleteButton = true) {
    const tagEl = document.createElement('span');
    tagEl.className = 'tag';
    tagEl.textContent = tag;
    tagEl.setAttribute('data-tag', tag);

    if (showDeleteButton) {
        const deleteBtn = document.createElement('button');
        deleteBtn.type = 'button';
        deleteBtn.className = 'ml-1 opacity-60 hover:opacity-100';
        deleteBtn.title = 'Etiketi kaldır';
        deleteBtn.innerHTML = '&times;';
        deleteBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            container.removeChild(tagEl);
        });
        tagEl.appendChild(deleteBtn);
    }

    return tagEl;
}

// Sezon düzenleyici (hem ekleme hem düzenleme modunda kullanılır)
function createSeasonFormRow(season) {
    const row = document.createElement('div');
    row.className = 'season-form-item';
    if (season && season.id != null) row.setAttribute('data-season-id', season.id);
    if (season && season.releaseDate) row.setAttribute('data-release-date', season.releaseDate);
    row.innerHTML = `
        <div class="season-form-header">
            <span class="season-form-title">Sezon</span>
            <button type="button" class="remove-season-btn" title="Sezonu kaldır">
                <i class="fas fa-times"></i> Kaldır
            </button>
        </div>
        <div class="season-form-fields">
            <div>
                <label class="text-sm">Sezon No</label>
                <input type="number" class="form-control season-number" min="0" required>
            </div>
            <div>
                <label class="text-sm">Toplam Bölüm</label>
                <input type="number" class="form-control season-total-episodes" min="1" required>
            </div>
            <div>
                <label class="text-sm">İzlenen Bölüm</label>
                <input type="number" class="form-control season-watched-episodes" min="0">
            </div>
        </div>
    `;
    row.querySelector('.season-number').value = season && season.season !== undefined ? season.season : '';
    row.querySelector('.season-total-episodes').value = season && season.totalEpisodes ? season.totalEpisodes : '';
    row.querySelector('.season-watched-episodes').value = season && season.watchedEpisodes ? season.watchedEpisodes : 0;
    row.querySelector('.remove-season-btn').addEventListener('click', () => {
        const container = document.getElementById('seasonsContainer');
        if (container.querySelectorAll('.season-form-item').length <= 1) {
            alert('Dizinin en az bir sezonu olmalı.');
            return;
        }
        row.remove();
    });
    return row;
}

function renderSeasonForms(seasons) {
    const container = document.getElementById('seasonsContainer');
    container.innerHTML = '';
    (seasons && seasons.length ? seasons : [{ season: 1 }]).forEach(season => {
        container.appendChild(createSeasonFormRow(season));
    });
}

function addSeasonForm() {
    const container = document.getElementById('seasonsContainer');
    const numbers = Array.from(container.querySelectorAll('.season-number')).map(i => toInt(i.value));
    const next = numbers.length ? Math.max(...numbers) + 1 : 1;
    const row = createSeasonFormRow({ season: next, totalEpisodes: '', watchedEpisodes: 0 });
    container.appendChild(row);
    row.querySelector('.season-total-episodes').focus();
}

function getSeasonsFromForm() {
    return Array.from(document.querySelectorAll('#seasonsContainer .season-form-item')).map(item => {
        const idAttr = item.getAttribute('data-season-id');
        return {
            id: idAttr ? (Number(idAttr) || idAttr) : null,
            season: toInt(item.querySelector('.season-number').value),
            totalEpisodes: toInt(item.querySelector('.season-total-episodes').value),
            watchedEpisodes: toInt(item.querySelector('.season-watched-episodes').value),
            releaseDate: item.getAttribute('data-release-date') || null
        };
    });
}

// Get selected categories from selector
function getSelectedCategories(selectorId) {
    const selected = [];
    document.querySelectorAll(`#${selectorId} .category-option.selected`).forEach(option => {
        selected.push(Number(option.getAttribute('data-id')));
    });
    return selected;
}

// Get tags from container
function getTagsFromContainer(containerId) {
    const tags = [];
    document.querySelectorAll(`#${containerId} .tag`).forEach(tagEl => {
        const tag = (tagEl.getAttribute('data-tag') || tagEl.textContent || '').trim();
        if (tag && !tags.includes(tag)) tags.push(tag);
    });
    return tags;
}

// Poster yedekleme: görseller küçültülüp (JPEG) yedek dosyasına gömülür; geri yüklemede
// service worker'ın görsel önbelleğine (sw.js'deki IMG_CACHE ile aynı ad) konur.
const POSTER_CACHE_NAME = 'izleme-takip-posters-v1';
const POSTER_BACKUP_WIDTH = 342;
const POSTER_BACKUP_CONCURRENCY = 6;

function collectPosterUrls() {
    const urls = new Set();
    [...seriesData, ...moviesData].forEach(item => {
        const url = safeUrl(item.imageUrl);
        if (url) urls.add(url);
    });
    return Array.from(urls);
}

function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error || new Error('okunamadı'));
        reader.readAsDataURL(blob);
    });
}

// Görseli en çok POSTER_BACKUP_WIDTH piksel genişliğe indirip JPEG data URL'e çevirir
async function posterBlobToDataUrl(blob) {
    if (typeof createImageBitmap !== 'function') return blobToDataUrl(blob);
    try {
        const bmp = await createImageBitmap(blob);
        const scale = Math.min(1, POSTER_BACKUP_WIDTH / bmp.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(bmp.width * scale));
        canvas.height = Math.max(1, Math.round(bmp.height * scale));
        canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
        if (bmp.close) bmp.close();
        return canvas.toDataURL('image/jpeg', 0.82);
    } catch (_) {
        return blobToDataUrl(blob); // çözülemeyen biçim: olduğu gibi sakla
    }
}

async function fetchPosterBlob(url) {
    try {
        if (typeof caches !== 'undefined') {
            const hit = await (await caches.open(POSTER_CACHE_NAME)).match(url);
            if (hit) return await hit.blob();
        }
    } catch (_) { /* önbellek yoksa ağdan al */ }
    const response = await fetch(url, { mode: 'cors', credentials: 'omit' });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return response.blob();
}

// { url: dataUrl } döndürür; alınamayanlar atlanır
async function buildPosterBackup(onProgress) {
    const urls = collectPosterUrls();
    const posters = {};
    let done = 0;
    let failed = 0;
    let next = 0;
    async function worker() {
        while (next < urls.length) {
            const url = urls[next++];
            try {
                const dataUrl = await posterBlobToDataUrl(await fetchPosterBlob(url));
                if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) posters[url] = dataUrl;
                else failed++;
            } catch (_) { failed++; }
            done++;
            if (onProgress) onProgress(done, urls.length);
        }
    }
    await Promise.all(Array.from({ length: Math.min(POSTER_BACKUP_CONCURRENCY, urls.length) }, worker));
    return { posters, failed, total: urls.length };
}

// Yedekteki posterleri görsel önbelleğine yazar; yazılan sayıyı döndürür
async function restorePosters(posters) {
    if (!posters || typeof posters !== 'object' || typeof caches === 'undefined') return 0;
    let cache;
    try { cache = await caches.open(POSTER_CACHE_NAME); } catch (_) { return 0; }
    let restored = 0;
    for (const [url, dataUrl] of Object.entries(posters)) {
        if (!safeUrl(url) || typeof dataUrl !== 'string' || !/^data:image\/(jpeg|png|webp|gif);base64,/i.test(dataUrl)) continue;
        try {
            const blob = await (await fetch(dataUrl)).blob();
            await cache.put(url, new Response(blob, { headers: { 'content-type': blob.type } }));
            restored++;
        } catch (_) { /* tek görsel bozuksa diğerlerine devam */ }
    }
    return restored;
}

// Export data
const backupPostersCheckbox = document.getElementById('backupIncludePosters');
if (backupPostersCheckbox) {
    try { backupPostersCheckbox.checked = localStorage.getItem('backupPosters') !== '0'; } catch (_) {}
    backupPostersCheckbox.addEventListener('change', () => {
        try { localStorage.setItem('backupPosters', backupPostersCheckbox.checked ? '1' : '0'); } catch (_) {}
    });
}

document.getElementById('exportData').addEventListener('click', async function () {
    const button = this;
    const data = {
        dataVersion: 2,
        exportedAt: new Date().toISOString(),
        series: seriesData,
        movies: moviesData,
        categories: categoriesData,
        tags: tagsData,
        watchLog: getWatchLog(),
        journal: getJournal(),
        sets: getDiscoverSets(),
        watchQueue: getQueue()
    };

    if (backupPostersCheckbox && backupPostersCheckbox.checked && collectPosterUrls().length) {
        button.disabled = true;
        const label = button.innerHTML;
        try {
            const result = await buildPosterBackup((done, total) => {
                button.textContent = `Posterler ${done}/${total}`;
            });
            if (Object.keys(result.posters).length) data.posters = result.posters;
            if (result.failed) showToast(`${result.failed} posterin görseli alınamadı, yedekte yok.`);
        } catch (err) {
            showToast('Posterler yedeğe eklenemedi: ' + err.message);
        } finally {
            button.disabled = false;
            button.innerHTML = label;
        }
    }

    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().slice(0, 10);
    const linkElement = document.createElement('a');
    linkElement.href = url;
    linkElement.download = `izlek-yedek-${stamp}.json`;
    document.body.appendChild(linkElement);
    linkElement.click();
    linkElement.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    markBackupTaken();
});

// Import data
document.getElementById('importData').addEventListener('change', function (e) {
    const file = e.target.files[0];
    this.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = function (ev) {
        let data;
        try {
            data = JSON.parse(ev.target.result);
        } catch (err) {
            alert('Dosya okunamadı, geçerli bir JSON yedeği değil: ' + err.message);
            return;
        }
        if (!data || typeof data !== 'object' || (!Array.isArray(data.series) && !Array.isArray(data.movies))) {
            alert('Bu dosya bir İzlek yedeği gibi görünmüyor.');
            return;
        }

        const nextSeries = Array.isArray(data.series) ? normalizeSeriesList(data.series) : seriesData;
        const nextMovies = Array.isArray(data.movies) ? normalizeMoviesList(data.movies) : moviesData;
        const nextCategories = normalizeCategoriesList(data.categories) || categoriesData;
        const nextTags = Array.isArray(data.tags) ? normalizeTagsData(data.tags) : tagsData;

        const message = `Yedekte ${nextSeries.length} dizi ve ${nextMovies.length} film var.\n` +
            `Mevcut verileriniz (${seriesData.length} dizi, ${moviesData.length} film) bu yedekle DEĞİŞTİRİLECEK.\n\n` +
            'Devam edilsin mi? (Mevcut veriler tarayıcıda "importBackup" olarak saklanır.)';
        if (!confirm(message)) return;

        try {
            __origSetItem('importBackup', JSON.stringify({ savedAt: new Date().toISOString(), ...getAllDataPayload() }));
        } catch (_) {}
        createSnapshot('Yedekten geri yükleme öncesi');

        seriesData = nextSeries;
        moviesData = nextMovies;
        categoriesData = nextCategories;
        tagsData = nextTags;
        deletedItems = normalizeDeleted(null);
        selectedBulkKeys = new Set();

        localStorage.setItem('seriesData', JSON.stringify(seriesData));
        localStorage.setItem('moviesData', JSON.stringify(moviesData));
        localStorage.setItem('categoriesData', JSON.stringify(categoriesData));
        localStorage.setItem('tagsData', JSON.stringify(tagsData));
        localStorage.setItem('deletedItems', JSON.stringify(deletedItems));
        if (Array.isArray(data.watchLog)) saveWatchLog(data.watchLog.filter(e => e && e.t));
        if (Array.isArray(data.journal)) saveJournal(normalizeJournal(data.journal));
        if (Array.isArray(data.sets)) saveDiscoverSets(normalizeDiscoverSets(data.sets));
        if (Array.isArray(data.watchQueue)) saveQueue(data.watchQueue);

        refreshAll();
        const restoring = data.posters ? restorePosters(data.posters) : null;
        alert('Veriler başarıyla yüklendi!');
        if (restoring) {
            restoring.then(count => {
                if (count) {
                    showToast(`${count} poster cihaza geri yüklendi.`);
                    document.querySelectorAll('img[src^="http"]').forEach(img => { const src = img.src; img.src = ''; img.src = src; });
                }
            });
        }
    };
    reader.readAsText(file);
});

// Event listeners
// Sekme geçişleri
const TABS = [
    { tab: seriesTab, content: seriesContent },
    { tab: moviesTab, content: moviesContent },
    { tab: upcomingTab, content: upcomingContent, onShow: () => { if (upcomingView === 'calendar') renderCalendar(); else renderUpcomingReleases(); renderNewReleases(false); } },
    { tab: categoriesTab, content: categoriesContent },
    { tab: tagsTab, content: tagsContent },
    { tab: trailersTab, content: trailersContent, onShow: () => renderTrailersTab() },
    { tab: document.getElementById('discoverTab'), content: document.getElementById('discoverContent'), onShow: () => { renderQueue(); renderExploreHome(); renderDiscover(false); } },
    { tab: document.getElementById('journalTab'), content: document.getElementById('journalContent'), onShow: () => renderJournal() },
    { tab: document.getElementById('statsTab'), content: document.getElementById('statsContent'), onShow: () => renderStats() }
];

function showTab(activeTab) {
    TABS.forEach(({ tab, content }) => {
        const isActive = tab === activeTab;
        tab.classList.toggle('active', isActive);
        // Dar ekranda sekme çubuğu kayar: açık sekme görünür kalsın
        if (isActive && tab.parentElement) tab.parentElement.scrollLeft = tab.offsetLeft - (tab.parentElement.clientWidth - tab.offsetWidth) / 2;
        content.classList.toggle('hidden', !isActive);
    });
    stopTrailersPreview(true);
    stopPosterPreview();
    const entry = TABS.find(t => t.tab === activeTab);
    if (entry && entry.onShow) entry.onShow();
    try { localStorage.setItem('activeTab', activeTab.id); } catch (_) {}
}

TABS.forEach(({ tab }) => tab.addEventListener('click', () => showTab(tab)));

function getActiveTabId() {
    const entry = TABS.find(t => t.tab.classList.contains('active'));
    return entry ? entry.tab.id : 'seriesTab';
}

// Upcoming releases filter event listeners
upcomingFilterAll.addEventListener('click', function () {
    filterUpcomingContent('all');
    renderUpcomingReleases();
});

upcomingFilterSeries.addEventListener('click', function () {
    filterUpcomingContent('series');
    renderUpcomingReleases();
});

upcomingFilterMovies.addEventListener('click', function () {
    filterUpcomingContent('movies');
    renderUpcomingReleases();
});

if (trailersList) {
    trailersList.addEventListener('mouseover', function (e) {
        const item = e.target.closest('.trailer-preview-item');
        if (!item) return;
        scheduleTrailersPreview(item.getAttribute('data-video-id'), item.getAttribute('data-title') || '');
    }, { passive: true });

    trailersList.addEventListener('focusin', function (e) {
        const item = e.target.closest('.trailer-preview-item');
        if (!item) return;
        scheduleTrailersPreview(item.getAttribute('data-video-id'), item.getAttribute('data-title') || '');
    }, { passive: true });

    trailersList.addEventListener('mouseleave', function () {
        stopTrailersPreview(false);
    });

    trailersList.addEventListener('click', function (e) {
        const item = e.target.closest('.trailer-preview-item');
        if (!item) return;
        showTrailerModal(item.getAttribute('data-trailer-url'), item.getAttribute('data-title') || '');
    });

    trailersList.addEventListener('keydown', function (e) {
        const item = e.target.closest('.trailer-preview-item');
        if (!item) return;
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            showTrailerModal(item.getAttribute('data-trailer-url'), item.getAttribute('data-title') || '');
        }
    });
}

if (trailersSearch) {
    trailersSearch.addEventListener('input', function () {
        trailersSearchQuery = (this.value || '');
        renderTrailersTab();
    });
}

if (trailersSortSelect) {
    trailersSortSelect.addEventListener('change', function () {
        currentTrailersSort = this.value || 'alphabetical';
        renderTrailersTab();
    });
}

function setTrailersFilter(filter) {
    currentTrailersFilter = filter;
    renderTrailersTab();
}

if (trailersFilterAll) {
    trailersFilterAll.addEventListener('click', function () { setTrailersFilter('all'); });
}
if (trailersFilterSeries) {
    trailersFilterSeries.addEventListener('click', function () { setTrailersFilter('series'); });
}
if (trailersFilterMovies) {
    trailersFilterMovies.addEventListener('click', function () { setTrailersFilter('movies'); });
}

addSeriesBtn.addEventListener('click', addSeries);
addSeriesBtnEmpty.addEventListener('click', addSeries);
addMovieBtn.addEventListener('click', addMovie);
addMovieBtnEmpty.addEventListener('click', addMovie);
addCategoryBtn.addEventListener('click', addCategory);
document.getElementById('addTagBtn').addEventListener('click', addTag);
document.getElementById('promoteAllTagsBtn').addEventListener('click', promoteAllTags);

// Fragman butonları için event listener (event delegation kullanarak)
document.addEventListener('click', function(e) {
    if (e.target.closest('.trailer-btn')) {
        const btn = e.target.closest('.trailer-btn');
        const trailerUrl = btn.getAttribute('data-trailer-url');
        const title = btn.getAttribute('data-title');
        showTrailerModal(trailerUrl, title);
    }
});

// Sync Modal events (WebRTC-only)
openSyncModalBtn.addEventListener('click', () => { syncModalEl.classList.add('active'); });
closeSyncModalBtn.addEventListener('click', () => closeModal(syncModalEl));

// --- WebRTC Pairing logic ---
const RTC_CONFIG = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
let rtcPeer = null;
let rtcChannel = null;
let rtcInitiator = false;

// --- Eşleştirme kodu: kısaltılmış + sıkıştırılmış SDP ---
// Kod QR'a sığsın diye TCP adayları atılır ve metin deflate ile sıkıştırılır.
// "z1." ile başlayan kodlar sıkıştırılmıştır; eski (düz base64) kodlar da okunmaya devam eder.
const SIGNAL_PREFIX = 'z1.';

function slimSdp(sdp) {
    return String(sdp || '')
        .split(/\r?\n/)
        .filter(line => line && !(line.startsWith('a=candidate:') && / tcp /i.test(line)))
        .join('\r\n') + '\r\n';
}

function bytesToBase64Url(bytes) {
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(text) {
    const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(b64 + '==='.slice((b64.length + 3) % 4));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
}

async function transformBytes(bytes, stream) {
    const response = new Response(new Blob([bytes]).stream().pipeThrough(stream));
    return new Uint8Array(await response.arrayBuffer());
}

// --- Kompakt eşleştirme kodu ("m2.") ---
// Veri kanalı bağlantısı için SDP'nin yalnızca gerekli parçaları gönderilir:
// ICE kullanıcı adı/şifresi, DTLS parmak izi, rol, mid ve UDP adayları.
// Karşı taraf SDP'yi bunlardan yeniden kurar. Kod ~200 karakter olur; QR kolay okunur.
const COMPACT_PREFIX = 'm2.';
const CANDIDATE_PRIORITY = { h: 2130706431, s: 1694498815, p: 1862270975, r: 16777215 };
const CANDIDATE_TYPES = { host: 'h', srflx: 's', prflx: 'p', relay: 'r' };
const CANDIDATE_NAMES = { h: 'host', s: 'srflx', p: 'prflx', r: 'relay' };

function sdpValue(lines, key) {
    const line = lines.find(l => l.startsWith('a=' + key + ':'));
    return line ? line.slice(key.length + 3).trim() : '';
}

function encodeCompactSignal(description) {
    const lines = String(description.sdp || '').split(/\r?\n/);
    const ufrag = sdpValue(lines, 'ice-ufrag');
    const pwd = sdpValue(lines, 'ice-pwd');
    const fingerprint = sdpValue(lines, 'fingerprint');
    const setup = sdpValue(lines, 'setup');
    const mid = sdpValue(lines, 'mid') || '0';
    const [fpAlg, fpHex] = fingerprint.split(/\s+/);
    if (!ufrag || !pwd || fpAlg !== 'sha-256' || !fpHex || !setup) return null;
    if (/[|,\s]/.test(ufrag + pwd + mid)) return null;
    if (!lines.some(l => l.startsWith('m=application'))) return null;

    const fpBytes = new Uint8Array(fpHex.split(':').map(h => parseInt(h, 16)));
    const candidates = [];
    lines.filter(l => l.startsWith('a=candidate:')).forEach(line => {
        const parts = line.slice('a=candidate:'.length).split(/\s+/);
        // foundation component transport priority ip port typ type ...
        const [, component, transport, , ip, port, , type] = parts;
        if (component !== '1' || String(transport).toLowerCase() !== 'udp') return;
        const t = CANDIDATE_TYPES[type];
        if (!t || !ip || !port || /[,\s]/.test(ip)) return;
        const key = `${t} ${ip} ${port}`;
        if (!candidates.includes(key)) candidates.push(key);
    });
    if (candidates.length === 0) return null;

    const role = setup === 'actpass' ? 'x' : setup === 'active' ? 'a' : 'p';
    return COMPACT_PREFIX + [
        description.type === 'offer' ? 'o' : 'a',
        ufrag,
        pwd,
        bytesToBase64Url(fpBytes),
        role,
        mid,
        candidates.join(',')
    ].join('|');
}

function decodeCompactSignal(text) {
    const fields = text.slice(COMPACT_PREFIX.length).split('|');
    if (fields.length !== 7) return null;
    const [t, ufrag, pwd, fp, role, mid, cands] = fields;
    const fpHex = Array.from(base64UrlToBytes(fp)).map(b => b.toString(16).padStart(2, '0').toUpperCase()).join(':');
    const setup = role === 'x' ? 'actpass' : role === 'a' ? 'active' : 'passive';
    const candidateLines = cands.split(',').filter(Boolean).map((c, i) => {
        const [type, ip, port] = c.split(' ');
        const name = CANDIDATE_NAMES[type];
        if (!name) return null;
        const related = name === 'host' ? '' : ' raddr 0.0.0.0 rport 0';
        return `a=candidate:${i + 1} 1 udp ${CANDIDATE_PRIORITY[type] - i} ${ip} ${port} typ ${name}${related} generation 0`;
    }).filter(Boolean);
    const sessionId = String(Date.now()) + String(Math.floor(Math.random() * 1000));
    const sdp = [
        'v=0',
        `o=- ${sessionId} 2 IN IP4 127.0.0.1`,
        's=-',
        't=0 0',
        `a=group:BUNDLE ${mid}`,
        'a=msid-semantic: WMS',
        'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
        'c=IN IP4 0.0.0.0',
        ...candidateLines,
        `a=ice-ufrag:${ufrag}`,
        `a=ice-pwd:${pwd}`,
        'a=ice-options:trickle',
        `a=fingerprint:sha-256 ${fpHex}`,
        `a=setup:${setup}`,
        `a=mid:${mid}`,
        'a=sctp-port:5000',
        'a=max-message-size:262144',
        ''
    ].join('\r\n');
    return { type: t === 'o' ? 'offer' : 'answer', sdp };
}

async function encodeSignal(description) {
    try {
        const compact = encodeCompactSignal(description);
        if (compact) return compact;
    } catch (_) {}
    const payload = JSON.stringify({ t: description.type, s: slimSdp(description.sdp) });
    const bytes = new TextEncoder().encode(payload);
    if (typeof CompressionStream === 'function') {
        try {
            return SIGNAL_PREFIX + bytesToBase64Url(await transformBytes(bytes, new CompressionStream('deflate-raw')));
        } catch (_) {}
    }
    return bytesToBase64Url(bytes);
}

async function decodeSignal(text) {
    let raw = String(text || '').trim();
    if (!raw) return null;
    if (!raw.startsWith(COMPACT_PREFIX)) raw = raw.replace(/\s+/g, '');
    try {
        if (raw.startsWith(COMPACT_PREFIX)) return decodeCompactSignal(raw);
        let json;
        if (raw.startsWith(SIGNAL_PREFIX)) {
            if (typeof DecompressionStream !== 'function') {
                alert('Bu tarayıcı sıkıştırılmış kodu açamıyor. Lütfen tarayıcınızı güncelleyin.');
                return null;
            }
            const bytes = await transformBytes(base64UrlToBytes(raw.slice(SIGNAL_PREFIX.length)), new DecompressionStream('deflate-raw'));
            json = new TextDecoder().decode(bytes);
        } else {
            json = new TextDecoder().decode(base64UrlToBytes(raw));
        }
        const data = JSON.parse(json);
        if (data && data.t && data.s) return { type: data.t, sdp: data.s };
        if (data && data.type && data.sdp) return data; // eski format
        return null;
    } catch (_) {
        return null;
    }
}

// Basitleştirilmiş WebRTC eşleştirme sistemi
let pairingState = 'waiting'; // 'waiting', 'offer-generated', 'answer-received', 'connected'
let isInitiator = false;

function setupRtcChannel() {
    if (!rtcChannel) return;
    rtcChannel.onopen = () => {
        updateSyncIndicator();
        updatePairingStatus('Bağlandı! Cihazlar senkronize edildi.', 'success');
        if (connectTimeoutTimer) { try { clearTimeout(connectTimeoutTimer); } catch(_) {} connectTimeoutTimer = null; }
        updateInstructions('connected');
        pairingState = 'connected';
        sendSyncPayload(rtcChannel).catch(err => updatePairingStatus('Veri gönderilemedi: ' + err.message, 'error'));
    };
    rtcChannel.onmessage = (ev) => { handlePeerMessage(ev.data); };
    rtcChannel.onclose = () => {
        updateSyncIndicator();
        updatePairingStatus('Bağlantı kapandı', 'error');
        pairingState = 'waiting';
    };
}

function initRtcPeer(initiator) {
    rtcInitiator = !!initiator;
    isInitiator = initiator;
    rtcPeer = new RTCPeerConnection(RTC_CONFIG);
    rtcPeer.ondatachannel = (ev) => { rtcChannel = ev.channel; setupRtcChannel(); };
    rtcPeer.onicecandidate = () => { /* manual signaling: SDP yeterli */ };
    if (rtcInitiator) { rtcChannel = rtcPeer.createDataChannel('sync'); setupRtcChannel(); }
}

// ICE adayları tamamen toplanana kadar bekle
function waitForIceGatheringComplete(pc) {
    return new Promise(resolve => {
        if (!pc) return resolve();
        if (pc.iceGatheringState === 'complete') return resolve();
        const check = () => {
            if (pc.iceGatheringState === 'complete') {
                pc.removeEventListener('icegatheringstatechange', check);
                resolve();
            }
        };
        pc.addEventListener('icegatheringstatechange', check);
        // Güvenlik için maksimum bekleme (10 sn), bazı ortamlarda state olayı gelmeyebilir
        setTimeout(() => {
            pc.removeEventListener('icegatheringstatechange', check);
            resolve();
        }, 10000);
    });
}

// Header'daki senkronizasyon butonunda bağlantı durumunu göster
function setSyncIndicator(connected) {
    const dot = document.getElementById('syncIndicator');
    if (dot) dot.hidden = !connected;
    const btn = document.getElementById('openSyncModal');
    if (btn) btn.title = connected ? 'Senkronizasyon: bağlı' : 'Cihazlar arası senkronizasyon';
}

function updatePairingStatus(message, type = 'info') {
    if (pairingStatus) {
        pairingStatus.textContent = `Durum: ${message}`;
        pairingStatus.className = `text-gray-300 mb-2 ${type === 'success' ? 'text-green-400' : type === 'error' ? 'text-red-400' : ''}`;
    }
}

function updateInstructions(step) {
    if (!pairingInstructions) return;

    const instructions = {
        'waiting': `
            <p><strong>Adım 1:</strong> "Kod Üret" butonuna basın</p>
            <p><strong>Adım 2:</strong> Kodu diğer cihaza paylaşın (QR ile veya kopyala-yapıştır)</p>
            <p><strong>Adım 3:</strong> Diğer cihazdan gelen cevap kodunu buraya yapıştırın</p>
            <p><strong>Adım 4:</strong> "Bağlan" butonuna basın</p>
        `,
        'offer-generated': `
            <p><strong>✓ Adım 1 tamamlandı:</strong> Kod üretildi</p>
            <p><strong>→ Adım 2:</strong> Kodu diğer cihaza paylaşın (QR ile veya kopyala-yapıştır)</p>
            <p><strong>Adım 3:</strong> Diğer cihazdan gelen cevap kodunu buraya yapıştırın</p>
            <p><strong>Adım 4:</strong> "Bağlan" butonuna basın</p>
        `,
        'answer-received': `
            <p><strong>✓ Adım 1-3 tamamlandı:</strong> Cevap kodu alındı</p>
            <p><strong>→ Adım 4:</strong> "Bağlan" butonuna basın</p>
        `,
        'connecting': `
            <p><strong>Bağlantı kuruluyor...</strong> Lütfen bekleyin.</p>
        `,
        'connected': `
            <p><strong>✓ Tüm adımlar tamamlandı!</strong> Cihazlar başarıyla eşleştirildi.</p>
            <p>Artık verileriniz otomatik olarak senkronize edilecek.</p>
        `
    };

    pairingInstructions.innerHTML = instructions[step] || instructions['waiting'];
}

async function generateCode() {
    try {
        initRtcPeer(true);
        const offer = await rtcPeer.createOffer();
        await rtcPeer.setLocalDescription(offer);
        updatePairingStatus('Kod hazırlanıyor - Ağ bilgileri toplanıyor...');
        await waitForIceGatheringComplete(rtcPeer);
        pairingCode.value = await encodeSignal(rtcPeer.localDescription);

        updatePairingStatus('Kod üretildi - Diğer cihaza paylaşın');
        updateInstructions('offer-generated');
        pairingState = 'offer-generated';

        // Label'ı güncelle
        if (codeLabel) codeLabel.textContent = 'Üretilen Kod (Diğer cihaza paylaşın)';
        showQrCode();

    } catch (e) {
        updatePairingStatus('Kod üretilemedi: ' + e.message, 'error');
    }
}

function resetPairingState() {
    pairingState = 'waiting';
    isInitiator = false;
    if (rtcPeer) {
        rtcPeer.close();
        rtcPeer = null;
    }
    if (rtcChannel) {
        rtcChannel.close();
        rtcChannel = null;
    }
    if (pairingCode) pairingCode.value = '';
    if (codeLabel) codeLabel.textContent = 'Eşleştirme Kodu';
    updatePairingStatus('Hazır - Yeni eşleştirme başlatabilirsiniz');
    updateInstructions('waiting');
}

async function connectToPeer() {
    const codeValue = pairingCode.value.trim();
    if (!codeValue) {
        alert('Lütfen bir kod girin veya üretin!');
        return;
    }

    try {
        if (pairingState === 'waiting') {
            // Bu cihaz bağlanan taraf - offer kodunu işle
            const remote = await decodeSignal(codeValue);
            if (!remote) {
                alert('Geçersiz kod formatı!');
                return;
            }

            initRtcPeer(false);
            await rtcPeer.setRemoteDescription(remote);
            const answer = await rtcPeer.createAnswer();
            await rtcPeer.setLocalDescription(answer);
            updatePairingStatus('Cevap hazırlanıyor - Ağ bilgileri toplanıyor...');
            await waitForIceGatheringComplete(rtcPeer);

            // Answer kodunu göster
            pairingCode.value = await encodeSignal(rtcPeer.localDescription);
            updatePairingStatus('Cevap kodu üretildi - İlk cihaza verin');
            updateInstructions('answer-received');
            pairingState = 'answer-received';

            if (codeLabel) codeLabel.textContent = 'Cevap Kodu (İlk cihaza verin)';
            showQrCode();

        } else if (pairingState === 'offer-generated') {
            // Bu cihaz başlatan taraf - answer kodunu işle
            const ans = await decodeSignal(codeValue);
            if (!ans) {
                alert('Geçersiz cevap kodu formatı!');
                return;
            }

            await rtcPeer.setRemoteDescription(ans);
            updatePairingStatus('Bağlantı kuruluyor...');
            updateInstructions('connecting');
            if (connectTimeoutTimer) { try { clearTimeout(connectTimeoutTimer); } catch(_) {} }
            connectTimeoutTimer = setTimeout(() => {
                if (pairingState !== 'connected' || !rtcChannel || rtcChannel.readyState !== 'open') {
                    updatePairingStatus('Bağlantı kurulamadı. Ağ veya WebRTC engeli olabilir.', 'error');
                    updateInstructions('answer-received');
                }
            }, connectTimeoutMs);

        } else if (pairingState === 'answer-received') {
            // Cevap kodu zaten üretildi, tekrar bağlanmaya çalışıyor
            updatePairingStatus('Cevap kodu zaten üretildi. İlk cihaza verin ve orada "Bağlan" butonuna basın.', 'error');

        } else if (pairingState === 'connected') {
            // Zaten bağlı, yeni eşleştirme başlatmak istiyor
            const restart = confirm('Zaten bağlısınız. Yeni bir eşleştirme başlatmak istiyor musunuz?');
            if (restart) {
                resetPairingState();
                updatePairingStatus('Durum sıfırlandı. Yeni eşleştirme başlatabilirsiniz.');
            }

        } else {
            // Bilinmeyen durum - güvenli sıfırlama
            console.warn('Bilinmeyen pairingState:', pairingState);
            resetPairingState();
            updatePairingStatus('Durum sıfırlandı. Lütfen tekrar deneyin.');
        }

    } catch (e) {
        updatePairingStatus('Bağlantı hatası: ' + e.message, 'error');
        console.error('WebRTC bağlantı hatası:', e);
    }
}

// Harici betiği bir kez yükle; ilk kaynak çalışmazsa sıradakini dene
const scriptLoads = {};
function loadScriptOnce(globalName, urls) {
    if (window[globalName]) return Promise.resolve(window[globalName]);
    if (scriptLoads[globalName]) return scriptLoads[globalName];
    scriptLoads[globalName] = (async () => {
        for (const url of urls) {
            try {
                await new Promise((resolve, reject) => {
                    const script = document.createElement('script');
                    script.src = url;
                    script.async = true;
                    script.onload = resolve;
                    script.onerror = () => { script.remove(); reject(new Error('yüklenemedi: ' + url)); };
                    document.head.appendChild(script);
                });
                if (window[globalName]) return window[globalName];
            } catch (_) {}
        }
        scriptLoads[globalName] = null;
        throw new Error('Kütüphane yüklenemedi');
    })();
    return scriptLoads[globalName];
}

const QR_GENERATOR_URLS = [
    'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js',
    'https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js'
];
const QR_SCANNER_URLS = [
    'https://cdnjs.cloudflare.com/ajax/libs/html5-qrcode/2.3.8/html5-qrcode.min.js',
    'https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js',
    'https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js'
];

async function showQrCode() {
    const code = pairingCode.value.trim();
    if (!code) {
        alert('Önce bir kod üretin!');
        return;
    }

    try {
        await loadScriptOnce('QRCode', QR_GENERATOR_URLS);
    } catch (_) {
        alert('QR kod oluşturucu yüklenemedi. Kodu kopyalayıp mesajla gönderebilirsiniz.');
        return;
    }

    if (qrContainer) {
        qrContainer.innerHTML = '';
        try {
            const size = Math.max(220, Math.min(340, (qrContainer.clientWidth || 340) - 24));
            new QRCode(qrContainer, {
                text: code,
                width: size,
                height: size,
                colorDark: "#000000",
                colorLight: "#ffffff",
                // Uzun eşleştirme kodu için en yüksek kapasite (düşük hata düzeltme)
                correctLevel: QRCode.CorrectLevel.L
            });
        } catch (err) {
            qrContainer.innerHTML = '<p class="text-sm text-red-400">Kod QR koda sığmayacak kadar uzun. Kodu kopyalayıp mesajla gönderin.</p>';
        }
    }
}

// QR tarama (kamera)
let qrScanner = null;
const qrScannerContainer = document.getElementById('qrScannerContainer');
const stopQrScanBtn = document.getElementById('stopQrScanBtn');

async function stopQrScanner() {
    if (qrScanner) {
        try { await qrScanner.stop(); } catch (_) {}
        try { qrScanner.clear(); } catch (_) {}
        qrScanner = null;
    }
    if (qrScannerContainer) qrScannerContainer.classList.add('hidden');
    if (stopQrScanBtn) stopQrScanBtn.classList.add('hidden');
}

async function startQrScanner() {
    if (!window.isSecureContext) {
        alert('Kamera yalnızca güvenli (https) bağlantıda çalışır.');
        return;
    }
    const originalHtml = scanQrBtn ? scanQrBtn.innerHTML : '';
    if (scanQrBtn) {
        scanQrBtn.disabled = true;
        scanQrBtn.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i> Yükleniyor...';
    }
    try {
        await loadScriptOnce('Html5Qrcode', QR_SCANNER_URLS);
    } catch (_) {
        alert('QR tarayıcı yüklenemedi. İnternet bağlantınızı kontrol edip tekrar deneyin; olmazsa kodu kopyala-yapıştır ile girebilirsiniz.');
        return;
    } finally {
        if (scanQrBtn) {
            scanQrBtn.disabled = false;
            scanQrBtn.innerHTML = originalHtml;
        }
    }
    await stopQrScanner();
    qrScannerContainer.innerHTML = '<div id="qrReader"></div>';
    qrScannerContainer.classList.remove('hidden');
    stopQrScanBtn.classList.remove('hidden');
    const scannerOptions = {
        verbose: false,
        // Android Chrome'daki yerleşik QR okuyucuyu kullan (çok daha hızlı ve isabetli)
        experimentalFeatures: { useBarCodeDetectorIfSupported: true }
    };
    if (window.Html5QrcodeSupportedFormats) scannerOptions.formatsToSupport = [Html5QrcodeSupportedFormats.QR_CODE];
    qrScanner = new Html5Qrcode('qrReader', scannerOptions);
    let handled = false;
    try {
        await qrScanner.start(
            { facingMode: 'environment' },
            {
                fps: 15,
                // Görüntünün büyük kısmını tara
                qrbox: (width, height) => {
                    const side = Math.floor(Math.min(width, height) * 0.85);
                    return { width: side, height: side };
                },
                videoConstraints: {
                    facingMode: 'environment',
                    width: { ideal: 1920 },
                    height: { ideal: 1080 }
                }
            },
            async decodedText => {
                if (handled) return;
                handled = true;
                pairingCode.value = decodedText.trim();
                await stopQrScanner();
                updatePairingStatus('QR kod okundu, bağlanılıyor...', 'success');
                if (navigator.vibrate) navigator.vibrate(80);
                connectToPeer();
            }
        );
    } catch (err) {
        await stopQrScanner();
        alert('Kamera açılamadı: ' + (err && err.message ? err.message : err));
    }
}

if (scanQrBtn) scanQrBtn.addEventListener('click', startQrScanner);
if (stopQrScanBtn) stopQrScanBtn.addEventListener('click', stopQrScanner);

// Event listeners
if (generateCodeBtn) generateCodeBtn.addEventListener('click', generateCode);
if (connectBtn) connectBtn.addEventListener('click', connectToPeer);
if (showQrBtn) showQrBtn.addEventListener('click', showQrCode);

// Reset pairing button
const resetPairingBtn = document.getElementById('resetPairingBtn');
if (resetPairingBtn) resetPairingBtn.addEventListener('click', function() {
    resetPairingState();
    updatePairingStatus('Durum sıfırlandı. Yeni eşleştirme başlatabilirsiniz.');
});
document.getElementById('addNewSeasonBtn').addEventListener('click', addSeasonForm);

document.getElementById('cancelSeries').addEventListener('click', function () {
    closeModal(seriesModal);
});

document.getElementById('cancelMovie').addEventListener('click', function () {
    closeModal(movieModal);
});

// Series form submit
document.getElementById('seriesForm').addEventListener('submit', function (e) {
    e.preventDefault();

    const id = document.getElementById('seriesId').value;
    const name = document.getElementById('seriesName').value.trim();
    const imdbRating = document.getElementById('seriesImdbRating').value;
    const releaseDate = document.getElementById('seriesReleaseDate').value;
    const seasonsFromForm = getSeasonsFromForm();

    if (!name) {
        alert('Dizi adı gereklidir.');
        return;
    }
    if (seasonsFromForm.length === 0) {
        alert('En az bir sezon eklemelisiniz!');
        return;
    }
    const invalid = seasonsFromForm.find(s => s.totalEpisodes <= 0);
    if (invalid) {
        alert(`Sezon ${invalid.season} için toplam bölüm sayısını girin.`);
        return;
    }
    const seasonNumbers = seasonsFromForm.map(s => s.season);
    if (new Set(seasonNumbers).size !== seasonNumbers.length) {
        alert('Aynı sezon numarası birden fazla kez girilmiş.');
        return;
    }

    const duplicate = seriesData.find(s => trLower(s.name) === trLower(name) && String(s.id) !== String(id));
    if (duplicate && !confirm(`"${duplicate.name}" adında bir dizi zaten var. Yine de ayrı bir kayıt olarak kaydedilsin mi?`)) {
        return;
    }

    const now = new Date().toISOString();
    const existing = id ? findSeries(id) : null;
    const previousSeasons = existing ? existing.seasons : [];

    const seasons = seasonsFromForm.map(formSeason => {
        const previous = previousSeasons.find(s => formSeason.id != null && String(s.id) === String(formSeason.id));
        const watched = Math.min(formSeason.watchedEpisodes, formSeason.totalEpisodes);
        let lastWatchedAt = null;
        if (watched > 0) {
            lastWatchedAt = previous && watched <= previous.watchedEpisodes
                ? (previous.lastWatchedAt || null)
                : now;
        }
        const changed = !previous || previous.season !== formSeason.season ||
            previous.totalEpisodes !== formSeason.totalEpisodes || previous.watchedEpisodes !== watched;
        return {
            id: previous ? previous.id : newId(),
            season: formSeason.season,
            totalEpisodes: formSeason.totalEpisodes,
            watchedEpisodes: watched,
            releaseDate: formSeason.releaseDate || (previous ? previous.releaseDate : null) || null,
            updatedAt: changed ? now : (previous.updatedAt || now),
            lastWatchedAt
        };
    });

    // Kayıtlı bir diziye elle sezon eklendiyse "yeni sezon" olarak işaretle
    let newSeasons = existing ? (existing.newSeasons || []) : [];
    if (existing && previousSeasons.length) {
        const addedNow = seasons.filter(s => !previousSeasons.some(p => String(p.id) === String(s.id)) && s.totalEpisodes > 0).map(s => s.season);
        if (addedNow.length) newSeasons = [...new Set([...newSeasons, ...addedNow])];
    }

    const fields = {
        name,
        newSeasons,
        platform: document.getElementById('seriesPlatform').value,
        categories: getSelectedCategories('seriesCategorySelector'),
        tags: getTagsFromContainer('seriesTagsContainer'),
        trailerUrl: document.getElementById('seriesTrailerUrl').value.trim(),
        imdbRating: imdbRating ? parseFloat(imdbRating) : null,
        description: document.getElementById('seriesDescription').value.trim(),
        imageUrl: document.getElementById('seriesImageUrl').value.trim(),
        releaseDate: releaseDate || null,
        rewatchCount: normalizeCount(document.getElementById('seriesRewatch').value),
        myRating: parseRatingInput('seriesMyRating'),
        notes: document.getElementById('seriesNotes').value.trim(),
        userStatus: document.getElementById('seriesUserStatus').value || null,
        seasons,
        updatedAt: now
    };
    const extra = typeof getAutoFillExtras === 'function' ? getAutoFillExtras('series') : {};

    if (existing) {
        Object.assign(existing, extra, fields);
        refreshSeriesLastWatched(existing);
    } else {
        const created = normalizeSeriesItem({ id: newId(), ...extra, ...fields, createdAt: now });
        seriesData.push(created);
    }

    localStorage.setItem('seriesData', JSON.stringify(seriesData));
    closeModal(seriesModal);
    refreshAll();
});

// Movie form submit
document.getElementById('movieForm').addEventListener('submit', function (e) {
    e.preventDefault();

    const id = document.getElementById('movieId').value;
    const name = document.getElementById('movieName').value.trim();
    const watched = document.getElementById('movieWatched').checked;
    const platform = document.getElementById('moviePlatform').value;
    const categories = getSelectedCategories('movieCategorySelector');
    const tags = getTagsFromContainer('movieTagsContainer');
    const trailerUrl = document.getElementById('movieTrailerUrl').value.trim();
    const imdbRating = document.getElementById('movieImdbRating').value;
    const description = document.getElementById('movieDescription').value.trim();
    const imageUrl = document.getElementById('movieImageUrl').value.trim();
    const releaseDate = document.getElementById('movieReleaseDate').value;

    if (!name) {
        alert('Film adı gereklidir.');
        return;
    }
    const duplicate = moviesData.find(m => trLower(m.name) === trLower(name) && String(m.id) !== String(id));
    if (duplicate && !confirm(`"${duplicate.name}" adında bir film zaten var. Yine de ayrı bir kayıt olarak kaydedilsin mi?`)) {
        return;
    }

    if (id) {
        // Edit existing movie
        const index = moviesData.findIndex(m => String(m.id) === String(id));
        if (index !== -1) {
            const previousMovie = moviesData[index];
            const now = new Date().toISOString();
            const nextLastWatchedAt = !watched
                ? null
                : !previousMovie.watched
                    ? now
                    : previousMovie.lastWatchedAt || now;
            moviesData[index] = {
                ...previousMovie,
                ...(typeof getAutoFillExtras === 'function' ? getAutoFillExtras('movie') : {}),
                name,
                watched,
                platform,
                categories,
                tags,
                trailerUrl,
                imdbRating: imdbRating ? parseFloat(imdbRating) : null,
                description,
                imageUrl,
                releaseDate: releaseDate || null,
                myRating: parseRatingInput('movieMyRating'),
                rewatchCount: normalizeCount(document.getElementById('movieRewatch').value),
                notes: document.getElementById('movieNotes').value.trim(),
                updatedAt: now,
                lastWatchedAt: nextLastWatchedAt
            };
        }
    } else {
        // Add new movie
        const createdAt = new Date().toISOString();
        moviesData.push({
            ...(typeof getAutoFillExtras === 'function' ? getAutoFillExtras('movie') : {}),
            id: newId(),
            name,
            watched,
            platform,
            categories,
            tags,
            trailerUrl,
            imdbRating: imdbRating ? parseFloat(imdbRating) : null,
            description,
            imageUrl,
            releaseDate: releaseDate || null,
            myRating: parseRatingInput('movieMyRating'),
            rewatchCount: normalizeCount(document.getElementById('movieRewatch').value),
            notes: document.getElementById('movieNotes').value.trim(),
            createdAt,
            updatedAt: createdAt,
            lastWatchedAt: watched ? createdAt : null
        });
    }

    localStorage.setItem('moviesData', JSON.stringify(moviesData));
    closeModal(movieModal);
    refreshAll();
});

// Search and filter events
searchSeries.addEventListener('input', filterSeries);
searchMovies.addEventListener('input', filterMovies);

// Filter buttons
// Fragman sekmesindeki filtre butonlarının kendi dinleyicisi var; burada sadece dizi/film sekmeleri
document.querySelectorAll('#seriesContent .filter-button, #moviesContent .filter-button').forEach(btn => {
    btn.addEventListener('click', function () {
        const filter = this.getAttribute('data-filter');

        if (this.closest('#seriesContent')) {
            currentSeriesFilter = filter;
            document.querySelectorAll('#seriesContent .filter-button').forEach(b => {
                b.classList.remove('active');
            });
            this.classList.add('active');
            filterSeries();
        } else {
            currentMoviesFilter = filter;
            document.querySelectorAll('#moviesContent .filter-button').forEach(b => {
                b.classList.remove('active');
            });
            this.classList.add('active');
            filterMovies();
        }
    });
});

// View options
document.querySelectorAll('.view-button').forEach(btn => {
    const current = btn.closest('#seriesContent') ? seriesView : moviesView;
    btn.classList.toggle('active', btn.getAttribute('data-view') === current);
});
document.querySelectorAll('.view-button').forEach(btn => {
    btn.addEventListener('click', function () {
        const view = this.getAttribute('data-view');

        if (this.closest('#seriesContent')) {
            seriesView = view;
            localStorage.setItem('seriesView', view);
            document.querySelectorAll('#seriesContent .view-button').forEach(b => {
                b.classList.remove('active');
            });
            this.classList.add('active');
            renderSeriesList();
        } else {
            moviesView = view;
            localStorage.setItem('moviesView', view);
            document.querySelectorAll('#moviesContent .view-button').forEach(b => {
                b.classList.remove('active');
            });
            this.classList.add('active');
            renderMoviesList();
        }
    });
});

// Poster aspect ratio selectors
const posterAspectSelectSeries = document.getElementById('posterAspectSelectSeries');
const posterAspectSelectMovies = document.getElementById('posterAspectSelectMovies');
const layoutModeSelectSeries = document.getElementById('layoutModeSelectSeries');
const layoutModeSelectMovies = document.getElementById('layoutModeSelectMovies');

function syncPosterAspectSelects(value) {
    if (posterAspectSelectSeries) posterAspectSelectSeries.value = value;
    if (posterAspectSelectMovies) posterAspectSelectMovies.value = value;
}

function syncLayoutModeSelects(value) {
    if (layoutModeSelectSeries) layoutModeSelectSeries.value = value;
    if (layoutModeSelectMovies) layoutModeSelectMovies.value = value;
}

// Initialize selects with current value
syncPosterAspectSelects(posterAspect);
syncLayoutModeSelects(layoutMode);

function handleLayoutModeChange(value) {
    layoutMode = value;
    localStorage.setItem('layoutMode', layoutMode);
    syncLayoutModeSelects(layoutMode);
    syncLayoutToggleActive(layoutMode);
    renderSeriesList();
    renderMoviesList();
}

function handlePosterAspectChange(value, context) {
    posterAspect = value;
    localStorage.setItem('posterAspect', posterAspect);
    // Re-render lists; prefer current visible tab if context known
    if (context === 'series') {
        renderSeriesList();
    } else if (context === 'movies') {
        renderMoviesList();
    } else {
        // Fallback: render both
        renderSeriesList();
        renderMoviesList();
    }
    // Keep both selects in sync
    syncPosterAspectSelects(posterAspect);
}

if (posterAspectSelectSeries) {
    posterAspectSelectSeries.addEventListener('change', function () {
        handlePosterAspectChange(this.value, 'series');
    });
}

if (posterAspectSelectMovies) {
    posterAspectSelectMovies.addEventListener('change', function () {
        handlePosterAspectChange(this.value, 'movies');
    });
}

if (layoutModeSelectSeries) {
    layoutModeSelectSeries.addEventListener('change', function () {
        handleLayoutModeChange(this.value);
    });
}

if (layoutModeSelectMovies) {
    layoutModeSelectMovies.addEventListener('change', function () {
        handleLayoutModeChange(this.value);
    });
}

// Yerleşim toggle butonları
const layoutToggleGridSeries = document.getElementById('layoutToggleGridSeries');
const layoutToggleMasonrySeries = document.getElementById('layoutToggleMasonrySeries');
const layoutToggleGridMovies = document.getElementById('layoutToggleGridMovies');
const layoutToggleMasonryMovies = document.getElementById('layoutToggleMasonryMovies');

function syncLayoutToggleActive(value) {
    const setActive = (gridBtn, masonryBtn) => {
        if (!gridBtn || !masonryBtn) return;
        gridBtn.classList.toggle('active', value === 'grid');
        masonryBtn.classList.toggle('active', value === 'masonry');
    };
    setActive(layoutToggleGridSeries, layoutToggleMasonrySeries);
    setActive(layoutToggleGridMovies, layoutToggleMasonryMovies);
}

// İlk aktif durumu ayarla
syncLayoutToggleActive(layoutMode);

// Toggle click olayları
if (layoutToggleGridSeries) layoutToggleGridSeries.addEventListener('click', () => handleLayoutModeChange('grid'));
if (layoutToggleMasonrySeries) layoutToggleMasonrySeries.addEventListener('click', () => handleLayoutModeChange('masonry'));
if (layoutToggleGridMovies) layoutToggleGridMovies.addEventListener('click', () => handleLayoutModeChange('grid'));
if (layoutToggleMasonryMovies) layoutToggleMasonryMovies.addEventListener('click', () => handleLayoutModeChange('masonry'));
