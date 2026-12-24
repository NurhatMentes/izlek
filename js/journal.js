// İzlek — Sinema günlüğü: her izleyişin tarihi, puanı, notu ve kiminle izlendiği.
// Dosyalar index.html içindeki sırayla, aynı global kapsamda yüklenir.

const JOURNAL_KEY = 'watchJournal';
const JOURNAL_PAGE = 40; // bir seferde çizilen gün
const JOURNAL_NOTE_MAX = 1000;
const journalView = { year: '', kind: 'all', limit: JOURNAL_PAGE, shown: new Set() };
let journalPending = [];
let journalPendingTimer = null;

// --- Veri ---
function normalizeJournalEntry(entry) {
    const rating = entry.rating != null && entry.rating !== '' ? Number(entry.rating) : null;
    return {
        id: entry.id != null ? entry.id : newId(),
        k: entry.k === 'series' ? 'series' : 'movie',
        ref: entry.ref != null ? entry.ref : null,
        name: String(entry.name || '').trim(),
        image: safeUrl(entry.image),
        season: Number(entry.season) > 0 ? Number(entry.season) : null,
        at: getTimestamp(entry.at) ? new Date(entry.at).toISOString() : new Date().toISOString(),
        rating: Number.isFinite(rating) && rating >= 0 && rating <= 10 ? rating : null,
        note: String(entry.note || '').slice(0, JOURNAL_NOTE_MAX),
        spoiler: !!entry.spoiler,
        who: String(entry.who || '').trim().slice(0, 80),
        createdAt: entry.createdAt || null,
        updatedAt: entry.updatedAt || entry.createdAt || null,
        ...(entry.ft ? { ft: entry.ft } : {})
    };
}

function normalizeJournal(list) {
    return (Array.isArray(list) ? list : []).filter(e => e && typeof e === 'object' && e.name).map(normalizeJournalEntry);
}

function getJournal() {
    return normalizeJournal(safeParse(JOURNAL_KEY, []));
}

function saveJournal(list) {
    stampChanges(list, getJournal());
    localStorage.setItem(JOURNAL_KEY, JSON.stringify(list));
}

function isBlankEntry(entry) {
    return entry.rating == null && !entry.note && !entry.who;
}

function journalItem(entry) {
    return findCardItem(entry.k, entry.ref);
}

function addJournalEntry(data) {
    const now = new Date().toISOString();
    const entry = normalizeJournalEntry({ id: newId(), at: now, createdAt: now, updatedAt: now, ...data });
    saveJournal([...getJournal(), entry]);
    return entry;
}

function removeJournalEntry(id) {
    const list = getJournal();
    const entry = list.find(e => String(e.id) === String(id));
    if (!entry) return null;
    markDeleted('journal', id);
    // Filmin eski izleme tarihinden türetilen satır, silinen kaydın yerine geri gelmesin
    if (entry.k === 'movie') markDeleted('journal', 'v' + entry.ref);
    saveJournal(list.filter(e => e !== entry));
    return entry;
}

// Bir yapımın kaçıncı izleyişi olduğu (aynı sezon / aynı film, tarih sırasıyla)
function watchOrder(entry, all) {
    const same = all.filter(e => e.k === entry.k && String(e.ref) === String(entry.ref) && e.season === entry.season)
        .sort((a, b) => a.at.localeCompare(b.at));
    return same.findIndex(e => e.id === entry.id) + 1;
}

// Günlük özelliğinden önce izlenmiş filmler: son izleme tarihleriyle görünür, düzenlenince gerçek kayda döner
function derivedEntries(all) {
    const logged = new Set(all.filter(e => e.k === 'movie').map(e => String(e.ref)));
    return moviesData
        .filter(m => m.watched && m.lastWatchedAt && !logged.has(String(m.id)) && !(deletedItems.journal || {})['v' + m.id])
        .map(m => ({ ...normalizeJournalEntry({ id: 'v' + m.id, k: 'movie', ref: m.id, name: m.name, image: m.imageUrl, at: m.lastWatchedAt, rating: m.myRating }), derived: true }));
}

function allJournalEntries() {
    const saved = getJournal();
    return [...saved, ...derivedEntries(saved)];
}

// --- Otomatik kayıt: film izlenince ve sezon bitince (logWatch çağırır) ---
function onWatchLogged(entry) {
    const isMovie = entry.k === 'movie';
    const item = findCardItem(entry.k, entry.id);
    if (!item) return;
    const season = isMovie ? null : (item.seasons || []).find(s => String(s.id) === String(entry.s));
    if (!isMovie && !season) return;
    const number = season ? season.season : null;

    if (entry.n > 0) {
        if (season && !(season.totalEpisodes > 0 && season.watchedEpisodes >= season.totalEpisodes)) return;
        const saved = addJournalEntry({ k: entry.k, ref: item.id, name: item.name, image: item.imageUrl, season: number });
        journalPending.push(saved);
        clearTimeout(journalPendingTimer);
        // Toplu işaretlemede tek tek sorma: yalnızca tek kayıt eklendiyse not öner
        journalPendingTimer = setTimeout(() => {
            const pending = journalPending;
            journalPending = [];
            if (pending.length !== 1 || !getJournal().some(e => e.id === pending[0].id)) return;
            const label = pending[0].season ? `${pending[0].name}, ${pending[0].season}. sezon` : pending[0].name;
            showToast(`${label} günlüğe eklendi.`, { actionLabel: 'Puan ve not ekle', duration: 8000, onAction: () => openJournalForm({ id: pending[0].id }) });
        }, 250);
        return;
    }
    // Geri alma: aynı yapımın son eklenen ve henüz doldurulmamış kaydı silinir
    if (season && season.watchedEpisodes >= season.totalEpisodes) return;
    const last = getJournal().filter(e => e.k === entry.k && String(e.ref) === String(entry.id) && e.season === number && isBlankEntry(e))
        .sort((a, b) => b.at.localeCompare(a.at))[0];
    if (!last || Date.now() - getTimestamp(last.createdAt) > DAY_MS) return;
    markDeleted('journal', last.id);
    saveJournal(getJournal().filter(e => e.id !== last.id));
}

// --- Günlük sayfası ---
function journalDayKey(iso) {
    return isoLocalDate(new Date(iso));
}

// Bölüm bölüm izlenenler: günlükteki satırların altında, gün başına dizi özeti
function episodesByDay() {
    const days = new Map();
    getWatchLog().forEach(e => {
        if (e.k !== 'series') return;
        const day = journalDayKey(e.t);
        if (!days.has(day)) days.set(day, new Map());
        const map = days.get(day);
        map.set(String(e.id), (map.get(String(e.id)) || 0) + (Number(e.n) || 0));
    });
    return days;
}

function noteHtml(entry) {
    if (!entry.note) return '';
    if (entry.spoiler && !journalView.shown.has(String(entry.id))) {
        return `<button type="button" class="journal-spoiler" data-journal-reveal="${esc(entry.id)}"><i class="fas fa-eye-slash"></i> Spoiler içeriyor, göster</button>`;
    }
    return `<p class="journal-note">${esc(entry.note)}</p>`;
}

function journalFacts(entry, all) {
    const order = entry.derived ? 1 : watchOrder(entry, all);
    return [
        entry.rating != null ? `<span class="journal-rating"><i class="fas fa-star"></i> ${esc(String(entry.rating).replace('.', ','))}</span>` : '',
        entry.season ? `<span>${esc(entry.season)}. sezon bitti</span>` : '',
        order > 1 ? `<span class="journal-again"><i class="fas fa-rotate-right"></i> ${order}. izleyiş</span>` : '',
        entry.who ? `<span><i class="fas fa-user-group"></i> ${esc(entry.who)}</span>` : ''
    ].filter(Boolean).join('');
}

function renderJournalEntry(entry, all) {
    const item = journalItem(entry);
    const poster = safeUrl((item && item.imageUrl) || entry.image);
    const time = entry.derived ? '' : new Date(entry.at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
    const name = item ? item.name : entry.name;
    return `
        <article class="journal-entry">
            <button type="button" class="journal-poster" ${item ? `data-journal-card="${esc(entry.k)}:${esc(entry.ref)}" aria-label="${esc(name)} detayını aç"` : 'disabled'}>
                ${poster ? `<img src="${esc(poster)}" alt="" loading="lazy">` : '<i class="fas fa-film"></i>'}
            </button>
            <div class="journal-main">
                <h4>${esc(name)}${item ? '' : ' <small>(listenden silinmiş)</small>'}</h4>
                <div class="journal-facts">${journalFacts(entry, all)}${time ? `<span class="journal-time">${esc(time)}</span>` : ''}</div>
                ${noteHtml(entry)}
            </div>
            <button type="button" class="journal-edit" data-journal-edit="${esc(entry.id)}" title="Düzenle" aria-label="${esc(name)} kaydını düzenle"><i class="fas ${isBlankEntry(entry) ? 'fa-feather' : 'fa-pen'}"></i></button>
        </article>`;
}

function renderJournal() {
    const body = document.getElementById('journalBody');
    if (!body) return;
    const all = allJournalEntries();
    const episodes = episodesByDay();
    const years = Array.from(new Set([...all.map(e => journalDayKey(e.at)), ...episodes.keys()].map(d => d.slice(0, 4)))).sort().reverse();
    if (journalView.year && !years.includes(journalView.year)) journalView.year = '';
    const select = document.getElementById('journalYear');
    if (select) {
        select.innerHTML = '<option value="">Tüm yıllar</option>' + years.map(y => `<option value="${y}">${y}</option>`).join('');
        select.value = journalView.year;
    }
    document.querySelectorAll('[data-journal-kind]').forEach(btn => btn.classList.toggle('active', btn.getAttribute('data-journal-kind') === journalView.kind));
    renderOnThisDay(all);

    const inYear = day => !journalView.year || day.startsWith(journalView.year);
    const days = new Map();
    const bucket = day => { if (!days.has(day)) days.set(day, { entries: [], episodes: [] }); return days.get(day); };
    all.forEach(e => {
        const day = journalDayKey(e.at);
        if (!inYear(day)) return;
        if (journalView.kind === 'written' ? !(e.note || e.who) : journalView.kind !== 'all' && e.k !== journalView.kind) return;
        bucket(day).entries.push(e);
    });
    if (journalView.kind === 'all' || journalView.kind === 'series') {
        episodes.forEach((map, day) => {
            if (!inYear(day)) return;
            map.forEach((count, id) => {
                const series = findSeries(id);
                if (series && count > 0) bucket(day).episodes.push({ series, count });
            });
        });
    }
    const keys = Array.from(days.keys()).sort().reverse();
    if (!keys.length) {
        body.innerHTML = `<p class="journal-empty">${journalView.kind === 'written'
            ? 'Henüz not yazdığın bir izleyiş yok. Bir kaydın kalemine basıp ne düşündüğünü yazabilirsin.'
            : 'Burada henüz kayıt yok. Bir filmi izledim diye işaretlediğinde ya da bir sezonu bitirdiğinde kendiliğinden eklenir.'}</p>`;
        return;
    }
    let month = '';
    body.innerHTML = keys.slice(0, journalView.limit).map(day => {
        const date = new Date(day + 'T12:00:00');
        const thisMonth = date.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' });
        const head = thisMonth === month ? '' : `<h3 class="journal-month">${esc(thisMonth)}</h3>`;
        month = thisMonth;
        const { entries, episodes: eps } = days.get(day);
        entries.sort((a, b) => b.at.localeCompare(a.at));
        return `${head}
            <section class="journal-day">
                <time class="journal-stub" datetime="${day}"><b>${date.getDate()}</b><span>${esc(date.toLocaleDateString('tr-TR', { weekday: 'short' }))}</span></time>
                <div class="journal-ticket">
                    ${entries.map(e => renderJournalEntry(e, all)).join('')}
                    ${eps.length ? `<p class="journal-episodes"><i class="fas fa-tv"></i> ${eps.map(({ series, count }) => `<button type="button" data-journal-card="series:${esc(series.id)}">${esc(series.name)}</button> ${count} bölüm`).join(' · ')}</p>` : ''}
                </div>
            </section>`;
    }).join('') + (keys.length > journalView.limit ? `<button type="button" class="btn btn-secondary journal-more" data-journal-more>Daha eski günler (${keys.length - journalView.limit})</button>` : '');
}

// Önceki yıllarda bugün izlenenler
function renderOnThisDay(all) {
    const box = document.getElementById('journalToday');
    if (!box) return;
    const today = isoLocalDate(new Date());
    const past = all.filter(e => { const d = journalDayKey(e.at); return d.slice(5) === today.slice(5) && d < today; })
        .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 4);
    box.classList.toggle('hidden', !past.length);
    box.innerHTML = past.length ? `<i class="fas fa-clock-rotate-left"></i><div><strong>Geçmişte bugün</strong>${past.map(e => {
        const years = Number(today.slice(0, 4)) - Number(journalDayKey(e.at).slice(0, 4));
        return `<p>${years} yıl önce <b>${esc(e.name)}</b>${e.season ? ` ${esc(e.season)}. sezonunu bitirdin` : ' izledin'}${e.rating != null ? `, ${esc(String(e.rating).replace('.', ','))} verdin` : ''}.</p>`;
    }).join('')}</div>` : '';
}

// --- Detay penceresindeki izleme geçmişi ---
function renderDetailJournal() {
    const host = document.querySelector('#cardDetailBody .title-extras');
    if (!cardDetail || !host) return;
    const old = document.querySelector('#cardDetailBody .journal-history');
    if (old) old.remove();
    const { kind, id } = cardDetail;
    const all = allJournalEntries();
    const mine = all.filter(e => e.k === kind && String(e.ref) === String(id)).sort((a, b) => b.at.localeCompare(a.at));
    const section = document.createElement('section');
    section.className = 'journal-history';
    section.innerHTML = `
        <div class="journal-history-head">
            <h4><i class="fas fa-book-open mr-1"></i>Günlüğün</h4>
            <button type="button" class="btn btn-secondary btn-sm" data-journal-add="${esc(kind)}:${esc(id)}"><i class="fas fa-plus mr-1"></i>İzleyiş ekle</button>
        </div>
        ${mine.length ? `<ol>${mine.map(e => `
            <li>
                <time datetime="${esc(journalDayKey(e.at))}">${esc(formatDate(e.at))}</time>
                <div class="journal-main"><div class="journal-facts">${journalFacts(e, all) || '<span>Not yok</span>'}</div>${noteHtml(e)}</div>
                <button type="button" class="journal-edit" data-journal-edit="${esc(e.id)}" aria-label="Kaydı düzenle"><i class="fas ${isBlankEntry(e) ? 'fa-feather' : 'fa-pen'}"></i></button>
            </li>`).join('')}</ol>` : '<p class="episode-note">Bu yapım için izleyiş kaydı yok.</p>'}`;
    host.before(section);
}

function repaintJournal() {
    const content = document.getElementById('journalContent');
    if (content && !content.classList.contains('hidden')) renderJournal();
    renderDetailJournal();
}

// --- Kayıt formu ---
let journalForm = null; // { id?, k, ref }

function openJournalForm({ id, kind, ref } = {}) {
    const modal = document.getElementById('journalModal');
    if (!modal) return;
    const entry = id != null ? allJournalEntries().find(e => String(e.id) === String(id)) : null;
    const item = entry ? journalItem(entry) : findCardItem(kind, ref);
    journalForm = { entry, k: entry ? entry.k : kind, ref: entry ? entry.ref : ref };
    const picked = !!(entry || item);
    const field = name => document.getElementById('journal' + name);
    field('FormTitle').textContent = picked ? (entry ? entry.name : item.name) : 'İzleyiş ekle';
    field('PickRow').classList.toggle('hidden', picked);
    field('Pick').value = '';
    if (!picked) {
        document.getElementById('journalTitles').innerHTML = [...moviesData.map(m => ({ n: m.name, t: 'Film' })), ...seriesData.map(s => ({ n: s.name, t: 'Dizi' }))]
            .sort((a, b) => a.n.localeCompare(b.n, 'tr')).map(x => `<option value="${esc(x.n)}">${x.t}</option>`).join('');
    }
    const at = entry ? new Date(entry.at) : new Date();
    field('Date').value = isoLocalDate(at);
    field('Date').max = isoLocalDate(new Date());
    field('Time').value = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
    field('Rating').value = entry && entry.rating != null ? entry.rating : '';
    field('Note').value = entry ? entry.note : '';
    field('Spoiler').checked = !!(entry && entry.spoiler);
    field('Who').value = entry ? entry.who : '';
    field('WhoList').innerHTML = Array.from(new Set(getJournal().map(e => e.who).filter(Boolean))).slice(0, 20).map(w => `<option value="${esc(w)}"></option>`).join('');
    field('Season').value = entry && entry.season ? entry.season : '';
    renderJournalSeasonField(item);
    field('Delete').classList.toggle('hidden', !entry);
    field('FormError').textContent = '';
    modal.classList.add('active');
    setTimeout(() => (picked ? field('Note') : field('Pick')).focus(), 50);
}

// Sezon alanı yalnızca dizide görünür
function renderJournalSeasonField(item) {
    const isSeries = journalForm.k === 'series';
    document.getElementById('journalSeasonRow').classList.toggle('hidden', !isSeries);
    document.getElementById('journalRatingHint').textContent = isSeries
        ? 'Bu izleyişin puanı. Dizinin genel puanını değiştirmez.'
        : 'Filmi en son bu tarihte izlediysen "Benim puanım" da bu olur.';
    if (isSeries && item) document.getElementById('journalSeason').max = Math.max(1, ...item.seasons.map(s => s.season));
}

function pickJournalTitle(name) {
    const key = normalizeTitle(name);
    const movie = moviesData.find(m => normalizeTitle(m.name) === key);
    const item = movie || seriesData.find(s => normalizeTitle(s.name) === key);
    journalForm.k = movie ? 'movie' : item ? 'series' : undefined;
    journalForm.ref = item ? item.id : undefined;
    if (item) renderJournalSeasonField(item);
    return item;
}

function submitJournalForm(e) {
    e.preventDefault();
    const value = name => document.getElementById('journal' + name).value.trim();
    const error = document.getElementById('journalFormError');
    const { entry } = journalForm;
    const item = entry ? journalItem(entry) : findCardItem(journalForm.k, journalForm.ref) || pickJournalTitle(value('Pick'));
    if (!entry && !item) { error.textContent = 'Listenden bir film ya da dizi seç.'; return; }
    const at = new Date(`${value('Date')}T${value('Time') || '20:00'}`);
    if (isNaN(at.getTime())) { error.textContent = 'Tarihi kontrol et.'; return; }
    if (at.getTime() > Date.now() + 60000) { error.textContent = 'Gelecek bir tarih olamaz.'; return; }
    const rating = value('Rating') === '' ? null : Number(value('Rating').replace(',', '.'));
    if (rating != null && !(rating >= 0 && rating <= 10)) { error.textContent = 'Puan 0 ile 10 arasında olmalı.'; return; }
    const fields = {
        at: at.toISOString(), rating, note: value('Note'), spoiler: document.getElementById('journalSpoiler').checked, who: value('Who'),
        season: journalForm.k === 'series' ? value('Season') : null
    };
    if (entry && !entry.derived) {
        saveJournal(getJournal().map(x => x.id === entry.id ? normalizeJournalEntry({ ...x, ...fields, updatedAt: new Date().toISOString() }) : x));
    } else {
        addJournalEntry({ k: journalForm.k, ref: item.id, name: item.name, image: item.imageUrl, ...fields });
    }
    if (journalForm.k === 'movie' && item) syncMovieFromJournal(item);
    closeModal(document.getElementById('journalModal'));
    refreshAll();
    repaintJournal();
    showToast('Günlüğe kaydedildi.');
}

// Film kaydı günlükteki son izleyişi yansıtsın
function syncMovieFromJournal(movie) {
    const mine = getJournal().filter(e => e.k === 'movie' && String(e.ref) === String(movie.id)).sort((a, b) => b.at.localeCompare(a.at));
    if (!mine.length) return;
    const before = stableJson(movie);
    movie.watched = true;
    movie.lastWatchedAt = mine[0].at;
    movie.rewatchCount = Math.max(normalizeCount(movie.rewatchCount), mine.length - 1);
    if (mine[0].rating != null) movie.myRating = mine[0].rating;
    if (stableJson(movie) === before) return;
    movie.updatedAt = new Date().toISOString();
    localStorage.setItem('moviesData', JSON.stringify(moviesData));
}

function deleteJournalFromForm() {
    const { entry } = journalForm || {};
    if (!entry) return;
    if (entry.derived) {
        markDeleted('journal', entry.id);
    } else {
        removeJournalEntry(entry.id);
    }
    closeModal(document.getElementById('journalModal'));
    repaintJournal();
    showToast('Günlük kaydı silindi. Yapımın izlendi bilgisi değişmedi.', { actionLabel: 'Geri Al', duration: 8000, onAction: () => {
        delete deletedItems.journal[String(entry.id)];
        if (entry.k === 'movie') delete deletedItems.journal['v' + entry.ref];
        localStorage.setItem('deletedItems', JSON.stringify(deletedItems));
        if (!entry.derived) saveJournal([...getJournal(), { ...entry, updatedAt: new Date().toISOString() }]);
        repaintJournal();
    } });
}

function setupJournal() {
    const modal = document.getElementById('journalModal');
    if (!modal) return;
    document.getElementById('closeJournalModal').addEventListener('click', () => closeModal(modal));
    document.getElementById('journalForm').addEventListener('submit', submitJournalForm);
    document.getElementById('journalDelete').addEventListener('click', deleteJournalFromForm);
    document.getElementById('journalPick').addEventListener('change', e => pickJournalTitle(e.target.value));
    document.getElementById('journalYear').addEventListener('change', e => { journalView.year = e.target.value; journalView.limit = JOURNAL_PAGE; renderJournal(); });
    document.addEventListener('click', e => {
        const target = e.target;
        if (!(target instanceof Element)) return;
        const kindBtn = target.closest('[data-journal-kind]');
        if (kindBtn) { journalView.kind = kindBtn.getAttribute('data-journal-kind'); journalView.limit = JOURNAL_PAGE; renderJournal(); return; }
        const edit = target.closest('[data-journal-edit]');
        if (edit) { openJournalForm({ id: edit.getAttribute('data-journal-edit') }); return; }
        const add = target.closest('[data-journal-add]');
        if (add) {
            const [kind, ref] = (add.getAttribute('data-journal-add') || '').split(':');
            openJournalForm(ref ? { kind, ref } : {});
            return;
        }
        const reveal = target.closest('[data-journal-reveal]');
        if (reveal) { journalView.shown.add(reveal.getAttribute('data-journal-reveal')); repaintJournal(); return; }
        const card = target.closest('[data-journal-card]');
        if (card) { const [kind, id] = card.getAttribute('data-journal-card').split(':'); openCardDetail(kind, id); return; }
        if (target.closest('[data-journal-more]')) { journalView.limit += JOURNAL_PAGE; renderJournal(); }
    });
}
