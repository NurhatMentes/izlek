// İzlek — Öneriler, tema gezgini, yeni çıkanlar.
// Dosyalar index.html içindeki sırayla, aynı global kapsamda yüklenir.

// =====================================================================
// Öneriler (TMDB "recommendations" + "similar")
// =====================================================================
const RECS_CACHE_TTL = 3 * 24 * 60 * 60 * 1000; // 3 gün
const recsIndex = new Map(); // "movie:123" -> öneri nesnesi
let currentDiscoverFilter = 'all';
let discoverLoading = false;

function getDismissedRecs() {
    const list = safeParse('dismissedRecs', []);
    return new Set(Array.isArray(list) ? list : []);
}

function dismissRec(key) {
    const set = getDismissedRecs();
    set.add(key);
    __origSetItem('dismissedRecs', JSON.stringify(Array.from(set)));
    scheduleCloudSync(); // öbür cihazda da önerilmesin
}

function recKey(kind, id) {
    return kind + ':' + id;
}

// Listede var mı? (TMDB kimliği veya ad eşleşmesiyle)
function isInMyList(kind, rec) {
    const list = kind === 'series' ? seriesData : moviesData;
    const titles = [rec.title, rec.originalTitle].filter(Boolean).map(normalizeTitle);
    return list.some(item =>
        (item.tmdbId && Number(item.tmdbId) === Number(rec.id)) ||
        titles.includes(normalizeTitle(item.name)) ||
        (item.originalName && titles.includes(normalizeTitle(item.originalName)))
    );
}

// Kaydın TMDB kimliğini bul (yoksa adıyla arayıp kaydet)
async function resolveTmdbId(kind, item) {
    const expectedType = kind === 'series' ? 'tv' : 'movie';
    if (item.tmdbId && (!item.tmdbType || item.tmdbType === expectedType)) return Number(item.tmdbId);
    const match = await findExactMatch(kind, item);
    if (!match || match.source !== 'tmdb') return null;
    item.tmdbId = match.id;
    item.tmdbType = expectedType;
    localStorage.setItem(kind === 'series' ? 'seriesData' : 'moviesData', JSON.stringify(kind === 'series' ? seriesData : moviesData));
    return match.id;
}

function mapTmdbResult(kind, r) {
    return {
        kind,
        id: r.id,
        title: kind === 'series' ? r.name : r.title,
        originalTitle: kind === 'series' ? r.original_name : r.original_title,
        year: ((kind === 'series' ? r.first_air_date : r.release_date) || '').slice(0, 4),
        poster: r.poster_path ? TMDB_IMG + 'w342' + r.poster_path : '',
        overview: r.overview || '',
        vote: r.vote_average ? Math.round(r.vote_average * 10) / 10 : null,
        voteCount: r.vote_count || 0,
        genres: r.genre_ids || (r.genres || []).map(g => g.id)
    };
}

// Bir yapımın benzerleri (önbellekli)
async function fetchRecommendations(kind, tmdbId) {
    const cacheKey = 'recsCache:' + recKey(kind, tmdbId);
    const cached = safeParse(cacheKey, null);
    if (cached && Date.now() - cached.at < RECS_CACHE_TTL && Array.isArray(cached.items)) return cached.items;

    const base = (kind === 'series' ? '/tv/' : '/movie/') + tmdbId;
    const recs = await tmdbFetch(base + '/recommendations', { page: 1 });
    let results = recs.results || [];
    if (results.length < 8) {
        try {
            const similar = await tmdbFetch(base + '/similar', { page: 1 });
            results = results.concat(similar.results || []);
        } catch (_) {}
    }
    const seen = new Set();
    const items = results
        .filter(r => r && r.id && !seen.has(r.id) && seen.add(r.id))
        .map(r => mapTmdbResult(kind, r))
        .filter(r => r.title);
    try { __origSetItem(cacheKey, JSON.stringify({ at: Date.now(), items })); } catch (_) {}
    return items;
}

// Öneri kartının düğmeleri: listedeyse "Listende var", değilse ekle + kuyruk; her durumda "önerme"
function renderRecActions(rec, key) {
    const inList = isInMyList(rec.kind, rec);
    const queued = !inList && isQueued(rec);
    return `
                    ${inList
                        ? '<span class="rec-inlist"><i class="fas fa-check mr-1"></i>Listende var</span>'
                        : `<button type="button" class="btn btn-primary btn-sm" data-rec-add="${esc(key)}"><i class="fas fa-plus mr-1"></i>Listeme Ekle</button>`}
                    ${inList ? '' : `<button type="button" class="btn btn-secondary btn-sm rec-queue${queued ? ' is-queued' : ''}" data-rec-queue="${esc(key)}" title="${queued ? 'Sonra izle kuyruğundan çıkar' : 'Sonra izle kuyruğuna ekle'}" aria-pressed="${queued}"><i class="fas fa-bookmark"></i></button>`}
                    <button type="button" class="btn btn-secondary btn-sm" data-rec-dismiss="${esc(key)}" title="Bunu bir daha önerme"><i class="fas fa-eye-slash"></i></button>
                `;
}

// Pencere geri açılınca: kartları yeniden çizmeden yalnızca düğmeleri güncelle (kaydırma yeri bozulmaz)
function refreshRecCards(root) {
    root.querySelectorAll('.rec-card[data-rec-key]').forEach(card => {
        const key = card.getAttribute('data-rec-key');
        const rec = recsIndex.get(key);
        const actions = card.querySelector('.rec-actions');
        if (rec && actions) actions.innerHTML = renderRecActions(rec, key);
    });
}

function renderRecCard(rec, reason, extra = {}) {
    const key = recKey(rec.kind, rec.id);
    recsIndex.set(key, rec);
    const typeText = rec.kind === 'series' ? 'Dizi' : 'Film';
    const poster = safeUrl(rec.poster);
    return `
        <div class="rec-card${extra.poster ? ' rec-card--poster' : ''}" data-rec-key="${esc(key)}">
            <div class="rec-poster">
                ${poster ? `<img src="${esc(poster)}" alt="${esc(rec.title)}" loading="lazy">` : '<div class="rec-noposter"><i class="fas fa-image"></i></div>'}
                <button type="button" class="rec-play" data-rec-trailer="${esc(key)}" title="Fragmanı izle" aria-label="${esc(rec.title)} fragmanını izle"><i class="fas fa-play"></i></button>
                <span class="rec-type">${typeText}</span>
                ${rec.vote ? `<span class="rec-vote"><i class="fas fa-star"></i> ${esc(rec.vote)}</span>` : ''}
            </div>
            <div class="rec-body">
                <div class="rec-title">${esc(rec.title)}${rec.year && !rec.date ? ` <span class="rec-year">(${esc(rec.year)})</span>` : ''}</div>
                ${rec.date ? renderRecDate(rec.date) : ''}
                ${reason ? `<div class="rec-reason"><i class="fas fa-heart mr-1"></i>${esc(reason)}</div>` : ''}
                ${extra.matchHtml || ''}
                ${rec.overview ? `<p class="rec-overview">${esc(rec.overview)}</p>` : ''}
                <div class="rec-actions">${renderRecActions(rec, key)}</div>
            </div>
        </div>
    `;
}

// --- Tek bir yapımın devamında ne izlenir: benzerler + temalar (kart üzerindeki 💡) ---
const recsModal = document.getElementById('recsModal');
const THEME_CACHE_TTL = 30 * 24 * 60 * 60 * 1000; // anahtar kelimeler nadiren değişir
const THEME_MAX = 12;
// TMDB anahtar kelimeleri İngilizce gelir; sık görülenlerin Türkçesi
const THEME_TR = {
    'time travel': 'Zaman yolculuğu', 'time loop': 'Zaman döngüsü', 'time paradox': 'Zaman paradoksu',
    'parallel universe': 'Paralel evren', 'parallel world': 'Paralel dünya', 'alternate reality': 'Alternatif gerçeklik',
    'alternate history': 'Alternatif tarih', 'alternate timeline': 'Alternatif zaman çizgisi', 'multiverse': 'Çoklu evren',
    'dystopia': 'Distopya', 'post-apocalyptic future': 'Kıyamet sonrası', 'apocalypse': 'Kıyamet', 'end of the world': 'Dünyanın sonu',
    'artificial intelligence (a.i.)': 'Yapay zekâ', 'artificial intelligence': 'Yapay zekâ', 'robot': 'Robot', 'android': 'Android',
    'cyberpunk': 'Cyberpunk', 'virtual reality': 'Sanal gerçeklik', 'simulation': 'Simülasyon', 'hacker': 'Hacker',
    'space': 'Uzay', 'space travel': 'Uzay yolculuğu', 'space opera': 'Uzay operası', 'alien': 'Uzaylı', 'alien invasion': 'Uzaylı istilası',
    'spacecraft': 'Uzay gemisi', 'wormhole': 'Solucan deliği', 'black hole': 'Kara delik', 'mars': 'Mars',
    'superhero': 'Süper kahraman', 'superpower': 'Süper güç', 'mutant': 'Mutant', 'magic': 'Büyü', 'witch': 'Cadı', 'wizard': 'Büyücü',
    'vampire': 'Vampir', 'werewolf': 'Kurt adam', 'zombie': 'Zombi', 'ghost': 'Hayalet', 'demon': 'İblis', 'monster': 'Canavar',
    'dragon': 'Ejderha', 'supernatural': 'Doğaüstü', 'haunted house': 'Perili ev', 'possession': 'Ele geçirilme', 'curse': 'Lanet',
    'serial killer': 'Seri katil', 'murder': 'Cinayet', 'detective': 'Dedektif', 'investigation': 'Soruşturma', 'whodunit': 'Katil kim',
    'heist': 'Soygun', 'bank robbery': 'Banka soygunu', 'mafia': 'Mafya', 'gangster': 'Gangster', 'drug cartel': 'Uyuşturucu karteli',
    'organized crime': 'Organize suç', 'prison': 'Hapishane', 'prison escape': 'Hapisten kaçış', 'kidnapping': 'Kaçırılma',
    'revenge': 'İntikam', 'conspiracy': 'Komplo', 'spy': 'Casus', 'espionage': 'Casusluk', 'secret agent': 'Gizli ajan',
    'assassin': 'Suikastçı', 'hitman': 'Tetikçi', 'terrorism': 'Terör', 'police': 'Polis', 'fbi': 'FBI', 'cia': 'CIA', 'lawyer': 'Avukat',
    'courtroom': 'Mahkeme', 'political intrigue': 'Siyasi entrika', 'politics': 'Siyaset', 'corruption': 'Yolsuzluk',
    'survival': 'Hayatta kalma', 'pandemic': 'Salgın', 'virus': 'Virüs', 'disaster': 'Felaket', 'island': 'Ada', 'missing person': 'Kayıp kişi',
    'missing child': 'Kayıp çocuk', 'small town': 'Küçük kasaba', 'mystery': 'Gizem', 'secret': 'Sır', 'amnesia': 'Hafıza kaybı',
    'memory': 'Hafıza', 'dream': 'Rüya', 'psychological thriller': 'Psikolojik gerilim', 'mind control': 'Zihin kontrolü',
    'cult': 'Tarikat', 'religion': 'Din', 'mythology': 'Mitoloji', 'norse mythology': 'İskandinav mitolojisi', 'greek mythology': 'Yunan mitolojisi',
    'world war ii': '2. Dünya Savaşı', 'world war i': '1. Dünya Savaşı', 'war': 'Savaş', 'cold war': 'Soğuk Savaş', 'nazi': 'Naziler',
    'middle ages': 'Orta Çağ', 'medieval': 'Orta Çağ', 'viking': 'Vikingler', 'samurai': 'Samuray', 'ancient rome': 'Antik Roma',
    'ottoman empire': 'Osmanlı', 'kingdom': 'Krallık', 'royalty': 'Kraliyet', 'historical fiction': 'Tarihî kurgu', 'biography': 'Biyografi',
    'based on true story': 'Gerçek hikâye', 'true crime': 'Gerçek suç', 'coming of age': 'Büyüme hikâyesi', 'high school': 'Lise',
    'friendship': 'Dostluk', 'family': 'Aile', 'love triangle': 'Aşk üçgeni', 'road trip': 'Yol hikâyesi', 'sports': 'Spor',
    'martial arts': 'Dövüş sanatları', 'anime': 'Anime', 'based on manga': 'Mangadan uyarlama', 'based on comic': 'Çizgi romandan uyarlama',
    'based on video game': 'Oyundan uyarlama', 'video game': 'Video oyunu', 'chess': 'Satranç', 'music': 'Müzik', 'cooking': 'Yemek',
    'medical': 'Tıp', 'hospital': 'Hastane', 'doctor': 'Doktor', 'scientist': 'Bilim insanı', 'experiment': 'Deney', 'genetics': 'Genetik',
    'clone': 'Klon', 'nuclear power plant': 'Nükleer santral', 'cave': 'Mağara', 'forest': 'Orman', 'western': 'Western',
    'pirate': 'Korsan', 'treasure': 'Hazine', 'dinosaur': 'Dinozor', 'giant monster': 'Dev canavar', 'kaiju': 'Kaiju',
    'anthology': 'Antoloji', 'dark comedy': 'Kara mizah', 'satire': 'Hiciv', 'mockumentary': 'Sahte belgesel', 'sitcom': 'Sitcom',
    'neo-noir': 'Neo-noir', 'film noir': 'Kara film', 'steampunk': 'Steampunk', 'fairy tale': 'Masal', 'afterlife': 'Öbür dünya',
    'death': 'Ölüm', 'grief': 'Yas', 'immortality': 'Ölümsüzlük', 'reincarnation': 'Reenkarnasyon', 'fate': 'Kader', 'destiny': 'Kader',
    'secret society': 'Gizli örgüt', 'lost civilization': 'Kayıp uygarlık', 'ancient civilization': 'Antik uygarlık', 'archaeology': 'Arkeoloji', 'atlantis': 'Atlantis',
    'ancient egypt': 'Antik Mısır', 'ancient greece': 'Antik Yunan', 'joseon dynasty': 'Joseon hanedanı', 'period drama': 'Dönem draması', 'christmas': 'Noel ve yılbaşı',
    'halloween': 'Cadılar Bayramı', 'plot twist': 'Ters köşe', 'philosophy': 'Felsefe', 'existentialism': 'Varoluş', 'folklore': 'Halk efsanesi', 'gladiator': 'Gladyatör',
    'post-apocalyptic': 'Kıyamet sonrası', 'simulated reality': 'Simüle gerçeklik', 'romance': 'Aşk', 'winter': 'Kış', 'summer': 'Yaz', 'submarine': 'Denizaltı', 'desert': 'Çöl'
};
// Tema olmayan, yapım tekniğiyle ilgili anahtar kelimeler
const THEME_NOISE = /^(based on (novel|book|novel or book|play|short story|young adult novel)|woman director|duringcreditsstinger|aftercreditsstinger|sequel|remake|reboot|spin off|prequel|miniseries|mini-series|tv series|limited series|3d|imax|live action|black and white|independent film|netflix|.* tv series|.*ed$)/i;
const THEME_PAGE = 24; // bir seferde gösterilen kart
const THEME_SCORED = 8; // nokta atışı puanlamasına giren tema sayısı
// { kind, itemId, name, tmdbId, themes, mode: 'best' | 'similar' | 'themes', selected, typeFilter, limit, token, matches }
let themeExplorer = null;

function themeLabel(name) {
    const key = String(name || '').trim().toLowerCase();
    if (THEME_TR[key]) return THEME_TR[key];
    return key.charAt(0).toUpperCase() + key.slice(1);
}

// Bir yapımın temaları (TMDB anahtar kelimeleri, önbellekli)
async function fetchThemes(kind, tmdbId) {
    const cacheKey = 'themeCache:' + recKey(kind, tmdbId);
    const cached = safeParse(cacheKey, null);
    if (cached && Date.now() - cached.at < THEME_CACHE_TTL && Array.isArray(cached.items)) return cached.items;
    const data = await tmdbFetch((kind === 'series' ? '/tv/' : '/movie/') + tmdbId + '/keywords');
    const raw = (kind === 'series' ? data.results : data.keywords) || [];
    const seen = new Set();
    const all = raw
        .filter(k => k && k.id && k.name && !THEME_NOISE.test(k.name))
        .map(k => ({ id: k.id, name: k.name, label: themeLabel(k.name), known: !!THEME_TR[String(k.name).toLowerCase()] }))
        .filter(k => !seen.has(k.label) && seen.add(k.label));
    // Türkçesi bilinenler (genelde en tanımlayıcı temalar) öne gelir
    const items = [...all.filter(k => k.known), ...all.filter(k => !k.known)]
        .slice(0, THEME_MAX)
        .map(({ id, name, label }) => ({ id, name, label }));
    try { __origSetItem(cacheKey, JSON.stringify({ at: Date.now(), items })); } catch (_) {}
    return items;
}

// Verilen temaların HEPSİNİ taşıyan dizi ve filmler birlikte (önbellekli).
// total: temanın TMDB'de kaç yapımda geçtiği; nadir tema daha ayırt edicidir.
// options.country: yalnızca o ülkenin yapımları (tema verilmezse ülkenin en çok oy alanları)
async function fetchThemeTitles(keywordIds, pages = 2, options = {}) {
    const ids = [].concat(keywordIds).filter(x => x != null).map(Number).sort((x, y) => x - y);
    const country = options.country ? String(options.country).toUpperCase() : '';
    const cacheKey = 'themeTitles2:' + ids.join(',') + ':' + pages + (country ? ':' + country : '');
    const cached = safeParse(cacheKey, null);
    if (cached && Date.now() - cached.at < RECS_CACHE_TTL && Array.isArray(cached.items)) return cached;
    const jobs = [];
    for (const kind of ['series', 'movie']) {
        for (let page = 1; page <= pages; page++) {
            jobs.push(tmdbFetch(kind === 'series' ? '/discover/tv' : '/discover/movie',
                { with_keywords: ids.length ? ids.join(',') : undefined, with_origin_country: country || undefined, sort_by: 'vote_count.desc', 'vote_count.gte': 20, page })
                .then(data => ({ kind, page, data })));
        }
    }
    const settled = await Promise.allSettled(jobs);
    const ok = settled.filter(r => r.status === 'fulfilled').map(r => r.value);
    if (!ok.length) throw settled[0].reason;
    const byKind = kind => ok.filter(r => r.kind === kind).sort((x, y) => x.page - y.page)
        .flatMap(r => (r.data.results || []).map(x => mapTmdbResult(kind, x))).filter(r => r.title);
    const total = ['series', 'movie'].reduce((sum, kind) => {
        const first = ok.find(r => r.kind === kind);
        return sum + (first ? Number(first.data.total_results) || 0 : 0);
    }, 0);
    // Dizi ve filmi sırayla karıştır ki biri diğerini aşağı itmesin
    const a = byKind('series'), b = byKind('movie');
    const items = [];
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
        if (a[i]) items.push(a[i]);
        if (b[i]) items.push(b[i]);
    }
    const result = { at: Date.now(), items, total };
    try { __origSetItem(cacheKey, JSON.stringify(result)); } catch (_) {}
    return result;
}

// Benzerler, geniş: önerilerin iki sayfası + "similar" (önbellekli)
async function fetchRecommendationsDeep(kind, tmdbId) {
    const cacheKey = 'recsDeep:' + recKey(kind, tmdbId);
    const cached = safeParse(cacheKey, null);
    if (cached && Date.now() - cached.at < RECS_CACHE_TTL && Array.isArray(cached.items)) return cached.items;
    const base = (kind === 'series' ? '/tv/' : '/movie/') + tmdbId;
    const settled = await Promise.allSettled([
        tmdbFetch(base + '/recommendations', { page: 1 }),
        tmdbFetch(base + '/recommendations', { page: 2 }),
        tmdbFetch(base + '/similar', { page: 1 })
    ]);
    if (settled[0].status === 'rejected') throw settled[0].reason;
    const seen = new Set();
    const items = settled.filter(r => r.status === 'fulfilled').flatMap(r => r.value.results || [])
        .filter(r => r && r.id && !seen.has(r.id) && seen.add(r.id))
        .map(r => mapTmdbResult(kind, r))
        .filter(r => r.title);
    try { __origSetItem(cacheKey, JSON.stringify({ at: Date.now(), items })); } catch (_) {}
    return items;
}

// Nokta atışı: her temanın yapımlarını toplayıp ortak temaya göre puanlar.
// Nadir tema (ör. "zaman döngüsü") yaygın temadan (ör. "aile") daha çok puan getirir.
async function buildThemeMatches(st) {
    if (st.matches) return st.matches;
    const scored = st.themes.slice(0, THEME_SCORED);
    const index = new Map(); // "movie:1" -> { rec, themes: [id], inRecs }
    const weights = new Map();
    const touch = rec => {
        const key = recKey(rec.kind, rec.id);
        if (!index.has(key)) index.set(key, { rec, themes: [], inRecs: false });
        return index.get(key);
    };
    // TMDB'yi yormamak için temalar dörderli gruplar hâlinde istenir
    for (let i = 0; i < scored.length; i += 4) {
        const group = scored.slice(i, i + 4);
        const results = await Promise.allSettled(group.map(t => fetchThemeTitles(t.id)));
        results.forEach((res, j) => {
            if (res.status !== 'fulfilled') return;
            const theme = group[j];
            weights.set(theme.id, 1 / Math.log10(10 + (res.value.total || res.value.items.length)));
            res.value.items.forEach(rec => {
                const entry = touch(rec);
                if (!entry.themes.includes(theme.id)) entry.themes.push(theme.id);
            });
        });
    }
    const recs = await fetchRecommendationsDeep(st.kind, st.tmdbId).catch(() => []);
    recs.forEach(rec => { touch(rec).inRecs = true; });
    const avg = weights.size ? Array.from(weights.values()).reduce((x, y) => x + y, 0) / weights.size : 1;
    index.forEach(entry => {
        entry.score = entry.themes.reduce((sum, id) => sum + (weights.get(id) || 0), 0)
            + (entry.inRecs ? avg * 0.75 : 0)
            + (entry.rec.vote || 0) / 10 * avg * 0.3;
    });
    st.matches = { index, scoredIds: scored.map(t => t.id), recs };
    return st.matches;
}

function themeMatchHtml(st, rec) {
    if (!st.matches || !st.matches.scoredIds.length) return '';
    const entry = st.matches.index.get(recKey(rec.kind, rec.id));
    const shared = entry ? entry.themes : [];
    if (!shared.length) return '';
    const labels = st.themes.filter(t => shared.includes(t.id)).map(t => t.label);
    const total = st.matches.scoredIds.length;
    return `
        <div class="rec-match" title="${esc(st.name)} ile ortak temalar: ${esc(labels.join(', '))}">
            <div class="rec-match-bar" aria-hidden="true">${st.matches.scoredIds.map(id => `<span class="${shared.includes(id) ? 'is-on' : ''}"></span>`).join('')}</div>
            <div class="rec-match-text"><strong>${shared.length}/${total} ortak tema</strong> · ${esc(labels.join(' · '))}</div>
        </div>`;
}

function renderThemeChips() {
    const el = document.getElementById('recsModalThemes');
    if (!el) return;
    const st = themeExplorer;
    if (!st || !st.tmdbId) { el.innerHTML = ''; return; }
    const chip = (id, on, icon, text) => `<button type="button" class="theme-chip${on ? ' is-active' : ''}" data-theme-id="${esc(id)}" aria-pressed="${on}"><i class="fas ${icon}"></i> ${esc(text)}</button>`;
    const kinds = [['all', 'Hepsi'], ['series', 'Dizi'], ['movie', 'Film']];
    el.innerHTML = `
        <div class="theme-chips">
            ${st.themes.length ? chip('best', st.mode === 'best', 'fa-bullseye', 'Nokta atışı') : ''}
            ${chip('similar', st.mode === 'similar', 'fa-wand-magic-sparkles', 'Benzerleri')}
            ${st.themes.length ? '<span class="theme-sep" aria-hidden="true"></span>' : ''}
            ${st.themes.map(t => chip(t.id, st.mode === 'themes' && st.selected.includes(t.id), 'fa-hashtag', t.label)).join('')}
        </div>
        <div class="theme-toolbar">
            <div class="theme-kinds" role="group" aria-label="Tür">
                ${kinds.map(([k, text]) => `<button type="button" class="theme-kind${st.typeFilter === k ? ' is-active' : ''}" data-theme-kind="${k}">${text}</button>`).join('')}
            </div>
            ${st.themes.length ? '<span class="theme-hint">Birden fazla tema seçersen yalnızca hepsini taşıyanlar kalır.</span>' : ''}
        </div>`;
}

// Durum satırı: kaç yapım bulundu, kaçı listende yok (listeye eklenince yeniden hesaplanır)
function themeStatusText({ lead, recs }) {
    const notInList = recs.filter(r => !isInMyList(r.kind, r)).length;
    return `${lead}: ${recs.length} yapım, ${notInList} tanesi listende yok.`;
}

// Pencere geri açılınca: liste yeniden çekilmez, kartların düğmeleri ve sayı güncellenir
function refreshRecsModal(modal) {
    refreshRecCards(modal);
    const st = themeExplorer;
    const statusEl = document.getElementById('recsModalStatus');
    if (st && st.shown && statusEl) statusEl.textContent = themeStatusText(st.shown);
}

async function renderThemeResults() {
    const st = themeExplorer;
    if (!st) return;
    const statusEl = document.getElementById('recsModalStatus');
    const listEl = document.getElementById('recsModalList');
    const token = ++st.token;
    st.shown = null; // eski seçimin sayısı yeni sonuçların üstüne yazılmasın
    renderThemeChips();
    listEl.innerHTML = '';
    statusEl.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i>Getiriliyor...';
    try {
        let recs;
        let lead;
        if (st.mode === 'best') {
            const m = await buildThemeMatches(st);
            const all = Array.from(m.index.values()).sort((x, y) => y.score - x.score);
            // Önce gerçekten yakın olanlar; az kalırsa tek ortak temalılar da eklenir
            let close = all.filter(e => e.themes.length >= 2 || (e.themes.length === 1 && e.inRecs));
            if (close.length < THEME_PAGE) close = all.filter(e => e.themes.length >= 1 || e.inRecs);
            recs = close.map(e => e.rec);
            lead = `"${st.name}" ile en çok ortak teması olanlar`;
        } else if (st.mode === 'similar') {
            recs = await fetchRecommendationsDeep(st.kind, st.tmdbId);
            lead = `"${st.name}" sevenlerin izledikleri`;
        } else {
            const labels = st.themes.filter(t => st.selected.includes(t.id)).map(t => t.label);
            recs = (await fetchThemeTitles(st.selected, 3)).items;
            lead = `${labels.map(l => '"' + l + '"').join(' + ')} temalı yapımlar`;
        }
        if (token !== st.token) return; // bu arada başka seçime geçildi
        const dismissed = getDismissedRecs();
        const isSelf = r => r.kind === st.kind && Number(r.id) === Number(st.tmdbId);
        recs = recs.filter(r => !dismissed.has(recKey(r.kind, r.id)) && !isSelf(r)
            && (st.typeFilter === 'all' || r.kind === st.typeFilter));
        if (!recs.length) {
            statusEl.textContent = st.mode === 'themes' && st.selected.length > 1
                ? 'Bu temaların hepsini birden taşıyan yapım yok. Bir temayı kaldırmayı dene.'
                : 'Burada gösterecek yapım bulunamadı.';
            return;
        }
        const shown = recs.slice(0, st.limit);
        st.shown = { lead, recs };
        statusEl.textContent = themeStatusText(st.shown);
        listEl.innerHTML = shown.map(r => renderRecCard(r, null, { poster: true, matchHtml: themeMatchHtml(st, r) })).join('')
            + (recs.length > shown.length
                ? `<button type="button" class="btn btn-secondary theme-more" data-theme-more>Daha fazla göster (${recs.length - shown.length} yapım daha)</button>`
                : '');
    } catch (err) {
        if (token === st.token) statusEl.textContent = err.message;
    }
}

async function showSimilarFor(kind, id) {
    const list = kind === 'series' ? seriesData : moviesData;
    const item = list.find(x => String(x.id) === String(id));
    if (!item) return;
    const titleEl = document.getElementById('recsModalTitle');
    const statusEl = document.getElementById('recsModalStatus');
    const listEl = document.getElementById('recsModalList');
    titleEl.textContent = `"${item.name}" gibi: sırada ne var?`;
    listEl.innerHTML = '';
    themeExplorer = { kind, itemId: item.id, name: item.name, tmdbId: null, themes: [], mode: 'similar', selected: [],
        typeFilter: 'all', limit: THEME_PAGE, token: 0, matches: null };
    renderThemeChips();
    recsModal.classList.add('active');

    if (!hasTmdbKey()) {
        statusEl.innerHTML = 'Öneriler için TMDB anahtarı gerekli. <button type="button" class="helper-link" data-open-settings>Ayarlar\'dan ekle</button>.';
        return;
    }
    statusEl.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i>Öneriler getiriliyor...';
    const st = themeExplorer;
    try {
        const tmdbId = await resolveTmdbId(kind, item);
        if (themeExplorer !== st) return;
        if (!tmdbId) {
            statusEl.textContent = `"${item.name}" TMDB'de bulunamadı. Düzenle ekranındaki ✨ ile doğru yapımı seçersen öneriler çalışır.`;
            return;
        }
        st.tmdbId = tmdbId;
        // Temalar gelmezse yalnızca benzerler gösterilir
        st.themes = await fetchThemes(kind, tmdbId).catch(() => []);
        if (themeExplorer !== st) return;
        if (st.themes.length) st.mode = 'best';
        await renderThemeResults();
    } catch (err) {
        statusEl.textContent = err.message;
    }
}

// --- Keşfet: tüm listeye göre kişisel öneriler ---
const SEED_MIN_RATING = 6; // bunun altında puan verilen yapım "sevdiğin" sayılmaz
const LOVED_RATING = 7;

function pickSeedItems() {
    const candidates = [
        ...seriesData.map(s => ({ kind: 'series', item: s, status: getSeriesTotals(s).status })),
        ...moviesData.map(m => ({ kind: 'movie', item: m, status: m.watched ? 'completed' : 'planning' }))
    ].filter(c => c.status !== 'dropped' && !(c.item.myRating != null && c.item.myRating < SEED_MIN_RATING));

    const score = c => {
        let s = 0;
        // Puansız yapım ortalama sayılır; yüksek puan öne çıkarır, orta puan geri düşürür
        s += (c.item.myRating != null ? c.item.myRating : 6.5) * 2;
        if (c.status === 'completed') s += 6;
        else if (c.status === 'watching') s += 5;
        if (c.item.imdbRating) s += Number(c.item.imdbRating);
        const lastWatched = c.kind === 'series' ? getSeriesLastWatchedTimestamp(c.item) : getLastWatchedTimestamp(c.item);
        if (lastWatched) s += Math.max(0, 6 - (Date.now() - lastWatched) / (30 * 24 * 3600 * 1000)); // son 6 ay
        return s;
    };
    return candidates
        .filter(c => c.status !== 'planning' || c.item.myRating != null)
        .map(c => ({ ...c, weight: score(c) }))
        .sort((a, b) => b.weight - a.weight)
        .slice(0, 12);
}

async function buildDiscoverRecommendations(onProgress) {
    const seeds = pickSeedItems();
    const dismissed = getDismissedRecs();
    const pool = new Map();
    let done = 0;
    for (const seed of seeds) {
        onProgress && onProgress(`${++done}/${seeds.length}: "${seed.item.name}" için öneriler alınıyor...`);
        let tmdbId = null;
        try { tmdbId = await resolveTmdbId(seed.kind, seed.item); } catch (err) {
            if (/anahtar|sınır/i.test(err.message)) throw err;
        }
        if (!tmdbId) continue;
        let recs = [];
        try { recs = await fetchRecommendations(seed.kind, tmdbId); } catch (err) {
            if (/anahtar|sınır/i.test(err.message)) throw err;
        }
        recs.slice(0, 15).forEach((rec, index) => {
            const key = recKey(rec.kind, rec.id);
            if (dismissed.has(key) || isInMyList(rec.kind, rec)) return;
            const entry = pool.get(key) || { rec, score: 0, reasons: [], loved: false };
            // Birden fazla favoride çıkan ve listede üst sıralarda olanlar öne geçer
            entry.score += 1 + seed.weight / 20 + (15 - index) / 30;
            if (!entry.reasons.includes(seed.item.name)) entry.reasons.push(seed.item.name);
            if (seed.item.myRating >= LOVED_RATING) entry.loved = true;
            pool.set(key, entry);
        });
    }
    const profile = buildTasteProfile();
    const results = Array.from(pool.values())
        .map(e => ({ ...e, score: e.score + (e.rec.vote || 0) / 10 + Math.min(e.rec.voteCount, 5000) / 20000 + genreAffinity(profile, e.rec) }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 40)
        .map(e => ({ rec: e.rec, reason: e.reasons.slice(0, 2).join(' ve ') + (e.loved ? ' sevdiğin için' : ' izlediğin için') }));
    __origSetItem('discoverCache', JSON.stringify({ at: Date.now(), results }));
    return results;
}

function renderDiscoverList(results) {
    const listEl = document.getElementById('discoverList');
    const dismissed = getDismissedRecs();
    const filtered = results.filter(({ rec }) =>
        !dismissed.has(recKey(rec.kind, rec.id)) &&
        !isInMyList(rec.kind, rec) &&
        (currentDiscoverFilter === 'all' || (currentDiscoverFilter === 'series') === (rec.kind === 'series')));
    listEl.innerHTML = filtered.length
        ? filtered.map(({ rec, reason }) => renderRecCard(rec, reason)).join('')
        : '<p class="text-sm opacity-70 col-span-full">Gösterilecek öneri kalmadı. "Yenile" ile yeniden hesaplayabilirsin.</p>';
    document.querySelectorAll('[data-discover-filter]').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-discover-filter') === currentDiscoverFilter);
    });
}

async function renderDiscover(forceRefresh) {
    const statusEl = document.getElementById('discoverStatus');
    if (!statusEl) return;
    if (!hasTmdbKey()) {
        statusEl.innerHTML = '<i class="fas fa-info-circle mr-1"></i>Öneriler için TMDB anahtarı gerekli. <button type="button" class="helper-link" data-open-settings>Ayarlar\'dan ekle</button>.';
        document.getElementById('discoverList').innerHTML = '';
        return;
    }
    const cached = safeParse('discoverCache', null);
    if (!forceRefresh && cached && Array.isArray(cached.results) && Date.now() - cached.at < RECS_CACHE_TTL) {
        statusEl.textContent = 'Son hesaplama: ' + new Date(cached.at).toLocaleString('tr-TR');
        renderDiscoverList(cached.results);
        return;
    }
    if (discoverLoading) return;
    if (pickSeedItems().length === 0) {
        statusEl.textContent = 'Öneri üretmek için önce birkaç yapımı izlendi/tamamlandı olarak işaretle veya puan ver.';
        return;
    }
    discoverLoading = true;
    const refreshBtn = document.getElementById('refreshDiscoverBtn');
    if (refreshBtn) refreshBtn.disabled = true;
    try {
        const results = await buildDiscoverRecommendations(text => {
            statusEl.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i>' + esc(text);
        });
        statusEl.textContent = results.length
            ? `Beğendiğin ${pickSeedItems().length} yapıma göre ${results.length} öneri bulundu.`
            : 'Şu an öneri bulunamadı.';
        renderDiscoverList(results);
    } catch (err) {
        statusEl.textContent = err.message;
    } finally {
        discoverLoading = false;
        if (refreshBtn) refreshBtn.disabled = false;
    }
}

function setupRecommendations() {
    document.getElementById('closeRecsModal').addEventListener('click', () => closeModal(recsModal));
    registerModalRefresh('recsModal', refreshRecsModal);
    document.getElementById('refreshDiscoverBtn').addEventListener('click', () => renderDiscover(true));
    setupNewReleases();
    document.querySelectorAll('[data-discover-filter]').forEach(btn => {
        btn.addEventListener('click', () => {
            currentDiscoverFilter = btn.getAttribute('data-discover-filter');
            const cached = safeParse('discoverCache', null);
            if (cached && Array.isArray(cached.results)) renderDiscoverList(cached.results);
        });
    });

    document.addEventListener('click', e => {
        const target = e.target;
        if (!(target instanceof Element)) return;

        const similarBtn = target.closest('.similar-icon');
        if (similarBtn) {
            const kind = similarBtn.closest('.series-card') ? 'series' : 'movie';
            // Öneri penceresi detayın altında kalmasın
            if (similarBtn.closest('#cardDetailModal')) closeCardDetail();
            showSimilarFor(kind, similarBtn.getAttribute('data-id'));
            return;
        }

        const themeBtn = target.closest('[data-theme-id]');
        if (themeBtn && themeExplorer) {
            const st = themeExplorer;
            const raw = themeBtn.getAttribute('data-theme-id');
            if (raw === 'best' || raw === 'similar') {
                st.mode = raw;
                st.selected = [];
            } else {
                const id = Number(raw);
                st.selected = st.selected.includes(id) ? st.selected.filter(x => x !== id) : [...st.selected, id];
                st.mode = st.selected.length ? 'themes' : 'best';
            }
            st.limit = THEME_PAGE;
            renderThemeResults();
            return;
        }
        const themeKindBtn = target.closest('[data-theme-kind]');
        if (themeKindBtn && themeExplorer) {
            themeExplorer.typeFilter = themeKindBtn.getAttribute('data-theme-kind');
            themeExplorer.limit = THEME_PAGE;
            renderThemeResults();
            return;
        }
        if (target.closest('[data-theme-more]') && themeExplorer) {
            const listEl = document.getElementById('recsModalList');
            const scroller = listEl.closest('.modal-content');
            const top = scroller ? scroller.scrollTop : 0;
            themeExplorer.limit += THEME_PAGE;
            renderThemeResults().then(() => { if (scroller) scroller.scrollTop = top; });
            return;
        }

        const addBtn = target.closest('[data-rec-add]');
        if (addBtn) {
            const rec = recsIndex.get(addBtn.getAttribute('data-rec-add'));
            if (!rec) return;
            // Tema seçiliyken ekleniyorsa tema adları etiket olarak önerilir
            const fromThemes = addBtn.closest('#recsModalList') && themeExplorer && themeExplorer.mode === 'themes'
                ? themeExplorer.themes.filter(t => themeExplorer.selected.includes(t.id)).map(t => t.label.toLowerCase())
                : [];
            addRecToList(rec, fromThemes);
            return;
        }

        const queueBtn = target.closest('[data-rec-queue]');
        if (queueBtn) {
            const rec = recsIndex.get(queueBtn.getAttribute('data-rec-queue'));
            if (!rec) return;
            const added = toggleQueue(rec);
            document.querySelectorAll('[data-rec-queue]').forEach(btn => {
                if (btn.getAttribute('data-rec-queue') !== queueBtn.getAttribute('data-rec-queue')) return;
                btn.classList.toggle('is-queued', added);
                btn.setAttribute('aria-pressed', String(added));
                btn.title = added ? 'Sonra izle kuyruğundan çıkar' : 'Sonra izle kuyruğuna ekle';
            });
            showToast(added ? `"${rec.title}" sonra izle kuyruğuna eklendi.` : `"${rec.title}" kuyruktan çıkarıldı.`);
            return;
        }

        const trailerBtn = target.closest('[data-rec-trailer]');
        if (trailerBtn) {
            playRecTrailer(trailerBtn);
            return;
        }

        const dismissBtn = target.closest('[data-rec-dismiss]');
        if (dismissBtn) {
            const key = dismissBtn.getAttribute('data-rec-dismiss');
            dismissRec(key);
            const card = dismissBtn.closest('.rec-card');
            if (card && card.closest('#newReleasesList')) {
                renderNewReleasesList();
                showToast('Bu yapım yeni çıkanlarda bir daha gösterilmeyecek.');
                return;
            }
            if (card) card.remove();
            showToast('Bu yapım bir daha önerilmeyecek.');
        }
    });
}

// =====================================================================
// Yeni Çıkanlar: önümüzdeki 30 gün içinde çıkacak popüler yapımlar (TMDB discover)
// =====================================================================
const NEW_RELEASES_TTL = 6 * 60 * 60 * 1000; // 6 saat
const NEW_RELEASES_DAYS = 30;
const NEW_RELEASES_PER_KIND = 24;
let newReleasesItems = [];
let newReleasesLoading = false;
let newReleasesPeriod = 'all'; // all | week | month
let newReleasesKind = 'all'; // all | series | movies

function isoLocalDate(date) {
    const pad = n => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function renderRecDate(dateString) {
    const badge = getReleaseBadgeInfo(dateString);
    if (!badge) return '';
    const days = getDaysUntilRelease(dateString);
    const extra = days > 1 && days <= 30 ? ` · ${days} gün kaldı` : (days === 1 ? ' · yarın' : (days === 0 ? ' · bugün' : ''));
    return `<div class="rec-date ${badge.class === 'release-badge-soon' || badge.class === 'release-badge-today' ? 'is-soon' : ''}"><i class="fas fa-calendar-alt mr-1"></i>${esc(formatReleaseDate(dateString))}${esc(extra)}</div>`;
}

async function fetchNewReleases() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const end = new Date(today);
    end.setDate(end.getDate() + NEW_RELEASES_DAYS);
    const from = isoLocalDate(today);
    const to = isoLocalDate(end);

    const movieParams = page => ({
        'primary_release_date.gte': from, 'primary_release_date.lte': to,
        sort_by: 'popularity.desc', include_adult: 'false', page
    });
    // Talk-show, haber ve pembe dizileri ele: "yeni çıkan dizi" olarak ilgi çekmez
    const tvParams = page => ({
        'first_air_date.gte': from, 'first_air_date.lte': to,
        sort_by: 'popularity.desc', include_null_first_air_dates: 'false',
        without_genres: '10767,10763,10766', page
    });

    const jobs = [
        ['movie', tmdbFetch('/discover/movie', movieParams(1))],
        ['movie', tmdbFetch('/discover/movie', movieParams(2))],
        ['series', tmdbFetch('/discover/tv', tvParams(1))],
        ['series', tmdbFetch('/discover/tv', tvParams(2))]
    ];
    const settled = await Promise.allSettled(jobs.map(j => j[1]));
    const failed = settled.filter(r => r.status === 'rejected');
    if (failed.length === settled.length) throw failed[0].reason;

    const items = [];
    settled.forEach((res, i) => {
        if (res.status !== 'fulfilled') return;
        const kind = jobs[i][0];
        (res.value.results || []).forEach(r => {
            const rec = mapTmdbResult(kind, r);
            rec.date = (kind === 'series' ? r.first_air_date : r.release_date) || '';
            rec.popularity = r.popularity || 0;
            if (rec.id && rec.title && rec.date && rec.poster) items.push(rec);
        });
    });

    const seen = new Set();
    const result = [];
    ['movie', 'series'].forEach(kind => {
        items.filter(r => r.kind === kind)
            .sort((a, b) => b.popularity - a.popularity)
            .filter(r => !seen.has(recKey(r.kind, r.id)) && seen.add(recKey(r.kind, r.id)))
            .slice(0, NEW_RELEASES_PER_KIND)
            .forEach(r => result.push(r));
    });
    return result;
}

function renderNewReleasesList() {
    const listEl = document.getElementById('newReleasesList');
    const statusEl = document.getElementById('newReleasesStatus');
    if (!listEl) return;

    const dismissed = getDismissedRecs();
    const visible = newReleasesItems
        .map(rec => ({ rec, days: getDaysUntilRelease(rec.date) }))
        .filter(({ rec, days }) =>
            days !== null && days >= 0 &&
            !dismissed.has(recKey(rec.kind, rec.id)) &&
            !isInMyList(rec.kind, rec) &&
            (newReleasesKind === 'all' || (newReleasesKind === 'series') === (rec.kind === 'series')))
        .sort((a, b) => (a.days - b.days) || (b.rec.popularity - a.rec.popularity));

    document.querySelectorAll('[data-newrel-period]').forEach(btn => btn.classList.toggle('active', btn.getAttribute('data-newrel-period') === newReleasesPeriod));
    document.querySelectorAll('[data-newrel-kind]').forEach(btn => btn.classList.toggle('active', btn.getAttribute('data-newrel-kind') === newReleasesKind));

    const week = visible.filter(v => v.days <= 7);
    const month = visible.filter(v => v.days > 7);
    const groups = [];
    if (newReleasesPeriod !== 'month' && week.length) groups.push({ title: 'Bu Hafta', icon: 'fa-bolt', items: week });
    if (newReleasesPeriod !== 'week' && month.length) groups.push({ title: 'Bu Ay', icon: 'fa-calendar-day', items: month });

    if (!groups.length) {
        listEl.innerHTML = '<p class="text-sm opacity-70">Bu aralıkta gösterilecek yeni yapım yok. Listendekiler ve "gösterme" dediklerin hariç tutulur.</p>';
        return;
    }
    listEl.innerHTML = groups.map(g => `
        <section class="newrel-group">
            <h3 class="newrel-group-title"><i class="fas ${g.icon} mr-2"></i>${g.title}<span class="newrel-group-count">${g.items.length}</span></h3>
            <div class="recs-grid">${g.items.map(({ rec }) => renderRecCard(rec, null)).join('')}</div>
        </section>
    `).join('');
    if (statusEl && !newReleasesLoading) {
        statusEl.textContent = `${visible.length} yapım listelendi.`;
    }
}

async function renderNewReleases(forceRefresh) {
    const statusEl = document.getElementById('newReleasesStatus');
    const listEl = document.getElementById('newReleasesList');
    if (!statusEl || !listEl) return;
    if (!hasTmdbKey()) {
        statusEl.innerHTML = '<i class="fas fa-info-circle mr-1"></i>Yeni çıkanları görmek için TMDB anahtarı gerekli. <button type="button" class="helper-link" data-open-settings>Ayarlar\'dan ekle</button>.';
        listEl.innerHTML = '';
        return;
    }
    const today = isoLocalDate(new Date());
    const cached = safeParse('newReleasesCache', null);
    if (!forceRefresh && cached && cached.day === today && Array.isArray(cached.items) && Date.now() - cached.at < NEW_RELEASES_TTL) {
        newReleasesItems = cached.items;
        renderNewReleasesList();
        return;
    }
    if (newReleasesLoading) return;
    newReleasesLoading = true;
    const refreshBtn = document.getElementById('refreshNewReleasesBtn');
    if (refreshBtn) refreshBtn.disabled = true;
    statusEl.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i>Yeni çıkanlar getiriliyor...';
    try {
        const items = await fetchNewReleases();
        newReleasesItems = items;
        try { __origSetItem('newReleasesCache', JSON.stringify({ at: Date.now(), day: today, items })); } catch (_) {}
        newReleasesLoading = false;
        renderNewReleasesList();
    } catch (err) {
        // Eski önbellek varsa onu göster, yoksa hatayı bildir
        if (cached && Array.isArray(cached.items) && cached.items.length) {
            newReleasesItems = cached.items;
            newReleasesLoading = false;
            renderNewReleasesList();
            statusEl.textContent = err.message + ' Son kaydedilen liste gösteriliyor.';
        } else {
            statusEl.textContent = err.message;
            listEl.innerHTML = '';
        }
    } finally {
        newReleasesLoading = false;
        if (refreshBtn) refreshBtn.disabled = false;
    }
}

// Bir yapımın fragmanını TMDB'den bul (önbellekli) ve fragman penceresinde aç
async function resolveRecTrailer(rec) {
    if (typeof rec.trailerUrl === 'string') return rec.trailerUrl; // '' = fragman yok (daha önce soruldu)
    const vids = await tmdbFetch(`/${rec.kind === 'series' ? 'tv' : 'movie'}/${rec.id}/videos`, {
        language: 'en-US', include_video_language: 'tr,en'
    });
    rec.trailerUrl = pickTrailer(vids);
    // Bulunan fragmanı, bu yapımı tutan önbelleklere de yaz (yeni çıkanlar ve öneriler)
    const patch = (cacheKey, listKey, getRec) => {
        try {
            const cached = safeParse(cacheKey, null);
            if (!cached || !Array.isArray(cached[listKey])) return;
            let changed = false;
            cached[listKey].forEach(entry => {
                const r = getRec(entry);
                if (r && r.kind === rec.kind && r.id === rec.id && r.trailerUrl !== rec.trailerUrl) { r.trailerUrl = rec.trailerUrl; changed = true; }
            });
            if (changed) __origSetItem(cacheKey, JSON.stringify(cached));
        } catch (_) {}
    };
    patch('newReleasesCache', 'items', r => r);
    patch('discoverCache', 'results', e => e && e.rec);
    return rec.trailerUrl;
}

async function playRecTrailer(button) {
    const rec = recsIndex.get(button.getAttribute('data-rec-trailer'));
    if (!rec || button.disabled) return;
    button.disabled = true;
    button.classList.add('is-loading');
    try {
        const url = await resolveRecTrailer(rec);
        if (url) showTrailerModal(url, rec.title);
        else showToast(`"${rec.title}" için henüz fragman yok.`);
    } catch (err) {
        showToast(err.message);
    } finally {
        button.disabled = false;
        button.classList.remove('is-loading');
    }
}

function setupNewReleases() {
    const refreshBtn = document.getElementById('refreshNewReleasesBtn');
    if (!refreshBtn) return;
    refreshBtn.addEventListener('click', () => renderNewReleases(true));
    document.querySelectorAll('[data-newrel-period]').forEach(btn => btn.addEventListener('click', () => {
        newReleasesPeriod = btn.getAttribute('data-newrel-period');
        renderNewReleasesList();
    }));
    document.querySelectorAll('[data-newrel-kind]').forEach(btn => btn.addEventListener('click', () => {
        newReleasesKind = btn.getAttribute('data-newrel-kind');
        renderNewReleasesList();
    }));
}
