// İzlek — Yapım bilgileri: film serileri, oyuncular ve yönetmenler.
// Dosyalar index.html içindeki sırayla, aynı global kapsamda yüklenir.

const EXTRAS_PREFIX = 'extras:';
const COLLECTION_PREFIX = 'collection:';
const PERSON_PREFIX = 'person:';
const EXTRAS_TTL = 30 * 24 * 60 * 60 * 1000;
const COLLECTION_TTL = 7 * 24 * 60 * 60 * 1000;
const PERSON_TTL = 14 * 24 * 60 * 60 * 1000;
const PERSON_WORKS_PAGE = 18;
const NON_FICTION_GENRES = [10763, 10764, 10767, 99]; // haber, reality, talk show, belgesel

const extrasState = new Map(); // "movie:1" -> { status, data }
let personView = null; // { id, data, kind, limit }

async function cachedApi(key, prefix, max, ttl, load) {
    const cached = readApiCache(key);
    if (cached && Date.now() - cached.at < ttl) return cached.data;
    try {
        const data = await load();
        writeApiCache(key, data, prefix, max);
        return data;
    } catch (err) {
        if (cached) return cached.data;
        throw err;
    }
}

function profileUrl(path) {
    return path ? TMDB_IMG + 'w185' + path : '';
}

// Kadro ve (filmse) seri bilgisi tek istekte gelir
function fetchTitleExtras(kind, tmdbId) {
    return cachedApi(EXTRAS_PREFIX + recKey(kind, tmdbId), EXTRAS_PREFIX, 120, EXTRAS_TTL, async () => {
        const series = kind === 'series';
        const d = await tmdbFetch((series ? '/tv/' : '/movie/') + tmdbId, { append_to_response: series ? 'aggregate_credits' : 'credits' });
        const credits = (series ? d.aggregate_credits : d.credits) || {};
        const makers = series
            ? (d.created_by || []).map(p => ({ ...p, job: 'Yaratıcı' }))
            : (credits.crew || []).filter(p => p.job === 'Director').map(p => ({ ...p, job: 'Yönetmen' }));
        const seen = new Set();
        const person = (p, role) => ({ id: p.id, name: p.name, role: role || '', photo: profileUrl(p.profile_path) });
        return {
            people: [
                ...makers.slice(0, 3).map(p => ({ ...person(p, p.job), maker: true })),
                ...(credits.cast || []).slice(0, 14).map(p => person(p, series ? ((p.roles || [])[0] || {}).character : p.character))
            ].filter(p => p.id && p.name && !seen.has(p.id) && seen.add(p.id)),
            collection: d.belongs_to_collection ? { id: d.belongs_to_collection.id, name: d.belongs_to_collection.name } : null
        };
    });
}

function collectionTitle(name) {
    return String(name || '').replace(/\s*(\[Seri\]|\(Seri\)|Collection|Koleksiyonu|\[?Koleksiyon\]?)\s*$/i, '').trim() || name;
}

function fetchCollection(id) {
    return cachedApi(COLLECTION_PREFIX + id, COLLECTION_PREFIX, 60, COLLECTION_TTL, async () => {
        const d = await tmdbFetch('/collection/' + id);
        return {
            id: d.id,
            name: collectionTitle(d.name),
            parts: (d.parts || [])
                .map(p => ({ ...mapTmdbResult('movie', p), releaseDate: p.release_date || '' }))
                .filter(p => p.title)
                .sort((a, b) => (a.releaseDate || '9999').localeCompare(b.releaseDate || '9999'))
        };
    });
}

// Öneri/TMDB nesnesinin listendeki karşılığı (kimlik öncelikli: yeniden çevrimler karışmasın)
function findInMyList(kind, rec) {
    const list = kind === 'series' ? seriesData : moviesData;
    const byId = list.find(x => x.tmdbId && Number(x.tmdbId) === Number(rec.id));
    if (byId) return byId;
    const titles = [rec.title, rec.originalTitle].filter(Boolean).map(normalizeTitle);
    return list.find(x => !x.tmdbId && (titles.includes(normalizeTitle(x.name)) || (x.originalName && titles.includes(normalizeTitle(x.originalName))))) || null;
}

function collectionProgress(collection) {
    const today = isoLocalDate(new Date());
    const parts = collection.parts.map(rec => {
        const item = findInMyList('movie', rec);
        return { rec, item, watched: !!(item && item.watched), released: !!rec.releaseDate && rec.releaseDate <= today };
    });
    return {
        parts,
        watched: parts.filter(p => p.watched).length,
        missing: parts.filter(p => !p.item)
    };
}

function renderCollectionStrip(collection, currentId) {
    if (!collection || collection.parts.length < 2) return '';
    const { parts, watched, missing } = collectionProgress(collection);
    return `
        <section class="collection" data-collection-id="${esc(collection.id)}">
            <div class="collection-head">
                <h4><i class="fas fa-layer-group mr-1"></i>${esc(collection.name)}</h4>
                <span class="collection-count">${parts.length} filmden ${watched} tanesi izlendi</span>
            </div>
            <ol class="collection-parts">
                ${parts.map(({ rec, item, watched: seen, released }, i) => {
                    recsIndex.set(recKey('movie', rec.id), rec);
                    const poster = safeUrl(rec.poster || (item && item.imageUrl));
                    const state = seen ? 'İzlendi' : item ? 'Listende' : released ? 'Ekle' : (rec.year || 'Tarihi belli değil');
                    const attrs = item ? `data-go-card="movie:${esc(item.id)}"` : `data-rec-add="${esc(recKey('movie', rec.id))}"`;
                    return `
                    <li>
                        <button type="button" class="collection-part${seen ? ' is-watched' : item ? ' is-listed' : ' is-missing'}${item && String(item.id) === String(currentId) ? ' is-current' : ''}" ${attrs} title="${esc(rec.title)}${rec.year ? ' (' + esc(rec.year) + ')' : ''}">
                            <span class="collection-poster">${poster ? `<img src="${esc(poster)}" alt="" loading="lazy">` : '<i class="fas fa-film"></i>'}<b>${i + 1}</b></span>
                            <span class="collection-name">${esc(rec.title)}</span>
                            <span class="collection-state"><i class="fas ${seen ? 'fa-check' : item ? 'fa-bookmark' : 'fa-plus'}"></i> ${esc(state)}</span>
                        </button>
                    </li>`;
                }).join('')}
            </ol>
            ${missing.length ? `<button type="button" class="btn btn-secondary btn-sm" data-collection-add="${esc(collection.id)}"><i class="fas fa-plus mr-1"></i>Eksik ${missing.length} filmi ekle</button>` : ''}
        </section>`;
}

// Filmi form açmadan, bilgileri dolu olarak listeye ekler
async function addMovieDirect(rec) {
    const info = await fetchTitleDetails('movie', { source: 'tmdb', id: rec.id, title: rec.title, originalTitle: rec.originalTitle });
    if (findInMyList('movie', rec)) return false;
    const now = new Date().toISOString();
    const matched = categoriesForInfo('movie', info);
    moviesData.push(normalizeMovie({
        id: newId(), name: info.name || rec.title, originalName: info.originalName || undefined, watched: false,
        platform: info.platform || 'Diğer', categories: matched.categoryIds, tags: matched.tagNames,
        trailerUrl: info.trailerUrl || '', imdbRating: info.imdbRating, description: info.description || '', imageUrl: info.imageUrl || '',
        releaseDate: info.releaseDate || rec.releaseDate || null, runtime: info.runtime, providers: info.providers || undefined,
        providersAt: info.providers ? now : undefined, tmdbId: info.tmdbId || rec.id, tmdbType: 'movie', imdbId: info.imdbId || undefined,
        collection: info.collection || undefined, createdAt: now, updatedAt: now
    }));
    return true;
}

async function addMissingParts(collectionId, button) {
    if (button) { button.disabled = true; button.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i>Ekleniyor...'; }
    let added = 0;
    let error = '';
    const addedIds = [];
    try {
        const collection = await fetchCollection(collectionId);
        for (const { rec } of collectionProgress(collection).missing) {
            if (await addMovieDirect(rec)) {
                added++;
                addedIds.push(moviesData[moviesData.length - 1].id);
            }
        }
    } catch (err) {
        error = err.message;
    }
    if (added) localStorage.setItem('moviesData', JSON.stringify(moviesData));
    refreshAll();
    renderCollectionsModal();
    if (error) { showToast(added ? `${added} film eklendi, kalanı eklenemedi: ${error}` : error); return; }
    showToast(`${added} film listene eklendi.`, { actionLabel: 'Geri Al', duration: 8000, onAction: () => {
        moviesData = moviesData.filter(m => !addedIds.includes(m.id));
        addedIds.forEach(id => markDeleted('movies', id));
        localStorage.setItem('moviesData', JSON.stringify(moviesData));
        refreshAll();
        renderCollectionsModal();
    } });
}

function renderPeople(people) {
    if (!people || !people.length) return '';
    return `
        <section class="cast">
            <h4><i class="fas fa-masks-theater mr-1"></i>Kadro</h4>
            <div class="cast-list">
                ${people.map(p => `
                    <button type="button" class="cast-person${p.maker ? ' is-maker' : ''}" data-person="${esc(p.id)}" title="${esc(p.name)}: listendeki ve diğer işleri">
                        <span class="cast-photo">${p.photo ? `<img src="${esc(p.photo)}" alt="" loading="lazy">` : `<i class="fas fa-user"></i>`}</span>
                        <span class="cast-name">${esc(p.name)}</span>
                        ${p.role ? `<span class="cast-role">${esc(p.role)}</span>` : ''}
                    </button>`).join('')}
            </div>
        </section>`;
}

function renderTitleExtras(kind, item) {
    return `<div class="title-extras" data-extras="${esc(recKey(kind, item.id))}">${titleExtrasHtml(kind, item)}</div>`;
}

function titleExtrasHtml(kind, item) {
    const state = extrasState.get(recKey(kind, item.id));
    if (!state) return '';
    if (state.status === 'loading') return '<p class="episode-note"><i class="fas fa-spinner fa-spin mr-1"></i>Kadro getiriliyor...</p>';
    const mapBtn = item.tmdbId ? `<button type="button" class="cm-open-btn cm-open-btn--detail" data-map-item="${kind}:${esc(item.id)}" title="Aynı yaratıcı, ortak tema ve ortak oyuncu bağlarını haritada gör"><i class="fas fa-diagram-project"></i> Bağlantı haritasında aç</button>` : '';
    return mapBtn + renderCollectionStrip(state.collection, item.id) + renderPeople(state.people);
}

async function loadDetailExtras() {
    if (!cardDetail || !hasTmdbKey()) return;
    const { kind, id } = cardDetail;
    const item = findCardItem(kind, id);
    const key = recKey(kind, id);
    if (!item || extrasState.has(key)) return;
    const paint = () => document.querySelectorAll('#cardDetailBody .title-extras').forEach(el => {
        if (el.getAttribute('data-extras') === key) el.innerHTML = titleExtrasHtml(kind, item);
    });
    extrasState.set(key, { status: 'loading' });
    paint();
    try {
        const tmdbId = await resolveTmdbId(kind, item);
        if (!tmdbId) { extrasState.set(key, { status: 'ready' }); paint(); return; }
        const extras = await fetchTitleExtras(kind, tmdbId);
        let collection = null;
        if (kind === 'movie') {
            rememberCollection(item, extras.collection);
            if (extras.collection) collection = await fetchCollection(extras.collection.id).catch(() => null);
        }
        extrasState.set(key, { status: 'ready', people: extras.people, collection });
    } catch (_) {
        extrasState.delete(key); // sonraki açılışta yeniden denensin
    }
    paint();
}

// Seri bilgisini kayda yaz: { id, name } ya da "seriye ait değil" anlamında { id: 0 }
function rememberCollection(movie, collection) {
    const next = collection ? { id: collection.id, name: collectionTitle(collection.name) } : { id: 0 };
    if (movie.collection && movie.collection.id === next.id) return false;
    movie.collection = next;
    localStorage.setItem('moviesData', JSON.stringify(moviesData));
    return true;
}

// =====================================================================
// Film serileri penceresi
// =====================================================================
let collectionScanRunning = false;

function myCollectionIds() {
    const ids = new Map();
    moviesData.forEach(m => { if (m.collection && m.collection.id) ids.set(m.collection.id, (ids.get(m.collection.id) || 0) + 1); });
    return ids;
}

async function renderCollectionsModal() {
    const modal = document.getElementById('collectionsModal');
    const body = document.getElementById('collectionsBody');
    if (!modal || !body || !modal.classList.contains('active')) return;
    const unknown = moviesData.filter(m => !m.collection).length;
    const scanBtn = document.getElementById('collectionsScan');
    if (scanBtn) {
        scanBtn.classList.toggle('hidden', !unknown || collectionScanRunning);
        scanBtn.innerHTML = `<i class="fas fa-magnifying-glass mr-1"></i>${unknown} filmde seri ara`;
    }
    const ids = Array.from(myCollectionIds().keys());
    if (!ids.length) {
        if (!collectionScanRunning) body.innerHTML = `<p class="text-sm opacity-80">${unknown ? 'Filmlerinin hangi serilere ait olduğu henüz bilinmiyor. Üstteki düğmeyle bul.' : 'Listendeki filmlerden hiçbiri bir seriye ait değil.'}</p>`;
        return;
    }
    const settled = await Promise.allSettled(ids.map(fetchCollection));
    const collections = settled.filter(r => r.status === 'fulfilled').map(r => r.value).filter(c => c.parts.length > 1);
    const failed = settled.find(r => r.status === 'rejected');
    // Yarım kalanlar önce, bitenler sonda
    const rank = c => { const p = collectionProgress(c); return p.watched === c.parts.length ? 2 : p.watched ? 0 : 1; };
    collections.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'tr'));
    body.innerHTML = collections.map(c => renderCollectionStrip(c)).join('')
        + (failed ? `<p class="episode-note">Bazı seriler getirilemedi: ${esc(failed.reason.message)}</p>` : '');
}

async function scanCollections() {
    if (collectionScanRunning) return;
    if (!hasTmdbKey()) { showToast('Seriler için Ayarlar\'dan TMDB anahtarı ekle.'); return; }
    collectionScanRunning = true;
    const status = document.getElementById('collectionsStatus');
    const queue = moviesData.filter(m => !m.collection);
    const total = queue.length;
    let done = 0;
    let failed = 0;
    const worker = async () => {
        while (queue.length) {
            const movie = queue.shift();
            try {
                const tmdbId = await resolveTmdbId('movie', movie);
                const extras = tmdbId ? await fetchTitleExtras('movie', tmdbId) : { collection: null };
                rememberCollection(movie, extras.collection);
            } catch (_) { failed++; }
            done++;
            if (status) status.textContent = `${done}/${total} film kontrol edildi`;
        }
    };
    try {
        renderCollectionsModal();
        await Promise.all([worker(), worker(), worker()]);
    } finally {
        collectionScanRunning = false;
        if (status) status.textContent = failed ? `${failed} film kontrol edilemedi, tekrar deneyebilirsin.` : '';
        renderCollectionsModal();
    }
}

// =====================================================================
// Kişi penceresi
// =====================================================================
function fetchPerson(id) {
    return cachedApi(PERSON_PREFIX + id, PERSON_PREFIX, 40, PERSON_TTL, async () => {
        const d = await tmdbFetch('/person/' + id, { append_to_response: 'combined_credits' });
        const credits = d.combined_credits || {};
        const works = new Map();
        const add = (c, role, maker) => {
            if (!c.id || (c.media_type !== 'tv' && c.media_type !== 'movie')) return;
            // Kendisi olarak konuk olduğu programlar iş sayılmaz
            if (!maker && (/^(self|himself|herself|kendisi)\b/i.test(role || '') || (c.genre_ids || []).some(g => NON_FICTION_GENRES.includes(g)))) return;
            const kind = c.media_type === 'tv' ? 'series' : 'movie';
            const key = recKey(kind, c.id);
            const rec = works.get(key);
            if (rec) { if (maker && !rec.role.includes(role)) rec.role = rec.role ? rec.role + ', ' + role : role; return; }
            const mapped = mapTmdbResult(kind, c);
            if (mapped.title) works.set(key, { ...mapped, overview: mapped.overview.slice(0, 260), role: role || '' });
        };
        (credits.cast || []).forEach(c => add(c, c.character, false));
        (credits.crew || []).forEach(c => {
            if (c.job === 'Director') add(c, 'Yönetmen', true);
            else if (c.job === 'Creator') add(c, 'Yaratıcı', true);
        });
        return {
            id: d.id, name: d.name, photo: profileUrl(d.profile_path), birthday: d.birthday || '', deathday: d.deathday || '', place: d.place_of_birth || '',
            works: Array.from(works.values()).sort((a, b) => b.voteCount - a.voteCount).slice(0, 90)
        };
    });
}

function personAge(person) {
    const born = parseLocalDate(person.birthday);
    if (!born) return '';
    const end = parseLocalDate(person.deathday) || new Date();
    let age = end.getFullYear() - born.getFullYear();
    if (end.getMonth() < born.getMonth() || (end.getMonth() === born.getMonth() && end.getDate() < born.getDate())) age--;
    return person.deathday ? `${born.getFullYear()}-${end.getFullYear()} (${age} yaşında öldü)` : `${age} yaşında`;
}

function renderPersonModal() {
    const body = document.getElementById('personBody');
    if (!body || !personView || !personView.data) return;
    const { data, kind, limit } = personView;
    const works = data.works.map(rec => ({ rec, item: findInMyList(rec.kind, rec) }));
    const mine = works.filter(w => w.item);
    const dismissed = getDismissedRecs();
    const others = works.filter(w => !w.item && (kind === 'all' || w.rec.kind === kind) && !dismissed.has(recKey(w.rec.kind, w.rec.id)));
    const statusOf = ({ rec, item }) => rec.kind === 'series' ? getStatusText(getSeriesStatus(item)) : item.watched ? 'İzlendi' : 'İzlenecek';
    body.innerHTML = `
        <div class="person-head">
            <div class="person-photo">${data.photo ? `<img src="${esc(data.photo)}" alt="">` : '<i class="fas fa-user"></i>'}</div>
            <div>
                <h2 class="person-name">${esc(data.name)}</h2>
                <p class="person-meta">${esc([personAge(data), data.place].filter(Boolean).join(' · '))}</p>
                <p class="person-meta">${mine.length ? `Listende <strong>${mine.length}</strong> yapımı var` : 'Listende henüz yapımı yok'}</p>
            </div>
        </div>
        ${mine.length ? `
        <h3 class="person-section">Listendekiler</h3>
        <div class="person-mine">
            ${mine.map(w => {
                const poster = safeUrl(w.item.imageUrl || w.rec.poster);
                return `
                <button type="button" class="person-work" data-go-card="${w.rec.kind}:${esc(w.item.id)}">
                    <span class="collection-poster">${poster ? `<img src="${esc(poster)}" alt="" loading="lazy">` : '<i class="fas fa-film"></i>'}</span>
                    <span class="collection-name">${esc(w.item.name)}</span>
                    ${w.rec.role ? `<span class="cast-role">${esc(w.rec.role)}</span>` : ''}
                    <span class="collection-state">${esc(statusOf(w))}</span>
                </button>`;
            }).join('')}
        </div>` : ''}
        <div class="person-others-head">
            <h3 class="person-section">Listende olmayan işleri</h3>
            <div class="theme-kinds" role="group" aria-label="Tür">
                ${[['all', 'Hepsi'], ['series', 'Dizi'], ['movie', 'Film']].map(([k, text]) => `<button type="button" class="theme-kind${kind === k ? ' is-active' : ''}" data-person-kind="${k}">${text}</button>`).join('')}
            </div>
        </div>
        ${others.length ? `<div class="recs-grid person-grid">
            ${others.slice(0, limit).map(w => renderRecCard(w.rec, null, { poster: true, matchHtml: w.rec.role ? `<div class="cast-role">${esc(w.rec.role)}</div>` : '' })).join('')}
            ${others.length > limit ? `<button type="button" class="btn btn-secondary theme-more" data-person-more>Daha fazla göster (${others.length - limit} yapım daha)</button>` : ''}
        </div>` : '<p class="text-sm opacity-70">Gösterecek başka yapım yok.</p>'}`;
}

async function openPerson(id) {
    const modal = document.getElementById('personModal');
    const body = document.getElementById('personBody');
    if (!modal || !body) return;
    const view = personView = { id, data: null, kind: 'all', limit: PERSON_WORKS_PAGE };
    body.innerHTML = '<p class="episode-note"><i class="fas fa-spinner fa-spin mr-1"></i>Getiriliyor...</p>';
    openModal(modal);
    try {
        const data = await fetchPerson(id);
        if (personView !== view) return;
        view.data = data;
        renderPersonModal();
        const content = modal.querySelector('.modal-content');
        if (content) content.scrollTop = 0;
    } catch (err) {
        if (personView === view) body.innerHTML = `<p class="episode-note">${esc(err.message)} <button type="button" class="helper-link" data-person="${esc(id)}">Tekrar dene</button></p>`;
    }
}

function setupTitles() {
    const bind = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
    bind('closePersonModal', () => closeModal(document.getElementById('personModal')));
    bind('closeCollectionsModal', () => closeModal(document.getElementById('collectionsModal')));
    // Eklenen yapım kişinin "Listendekiler" bölümüne, serinin "Listende" durumuna geçer
    registerModalRefresh('personModal', () => renderPersonModal());
    registerModalRefresh('collectionsModal', () => renderCollectionsModal());
    bind('collectionsScan', scanCollections);
    bind('openCollections', () => {
        const modal = document.getElementById('collectionsModal');
        document.getElementById('collectionsBody').innerHTML = '<p class="episode-note"><i class="fas fa-spinner fa-spin mr-1"></i>Seriler getiriliyor...</p>';
        openModal(modal);
        renderCollectionsModal();
    });
    document.addEventListener('click', e => {
        const target = e.target;
        if (!(target instanceof Element)) return;
        const person = target.closest('[data-person]');
        if (person) { openPerson(person.getAttribute('data-person')); return; }
        const kindBtn = target.closest('[data-person-kind]');
        if (kindBtn && personView) {
            personView.kind = kindBtn.getAttribute('data-person-kind');
            personView.limit = PERSON_WORKS_PAGE;
            renderPersonModal();
            return;
        }
        if (target.closest('[data-person-more]') && personView) {
            personView.limit += PERSON_WORKS_PAGE;
            renderPersonModal();
            return;
        }
        const addAll = target.closest('[data-collection-add]');
        if (addAll) { addMissingParts(Number(addAll.getAttribute('data-collection-add')), addAll); return; }
        const go = target.closest('[data-go-card]');
        if (go) {
            const [kind, ...rest] = go.getAttribute('data-go-card').split(':');
            closeAllModals();
            openCardDetail(kind, rest.join(':'));
            const content = document.querySelector('#cardDetailModal .modal-content');
            if (content) content.scrollTop = 0;
        }
    });
}
