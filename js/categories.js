// İzlek — Otomatik kategoriler: TMDB tür, tema ve ülke bilgisinden standart kategoriler.
// Dosyalar index.html içindeki sırayla, aynı global kapsamda yüklenir.

// Numaralar sabittir: iki cihaz aynı kategoriyi ayrı ayrı oluşturursa eşitlenince tek kategori kalır.
// aliases: aynı kategori sayılan eski adlar (kategori korunur, adı ve rengi standartlaşır).
const STANDARD_CATEGORIES = [
    { id: 900028, name: 'Aksiyon', color: '#dc2626' },
    { id: 900012, name: 'Macera', color: '#0284c7' },
    { id: 900035, name: 'Komedi', color: '#b45309' },
    { id: 900018, name: 'Dram', color: '#047857', aliases: ['drama'] },
    { id: 900749, name: 'Romantik', color: '#db2777', aliases: ['aşk', 'romantizm'] },
    { id: 900080, name: 'Suç', color: '#4f46e5', aliases: ['polisiye'] },
    { id: 900648, name: 'Gizem', color: '#7c3aed' },
    { id: 900053, name: 'Gerilim', color: '#c2410c' },
    { id: 900027, name: 'Korku', color: '#9f1239' },
    { id: 900878, name: 'Bilim Kurgu', color: '#2563eb', aliases: ['bilimkurgu'] },
    { id: 900014, name: 'Fantastik', color: '#9333ea', aliases: ['fantazi'] },
    { id: 900036, name: 'Tarih', color: '#92400e', aliases: ['tarihi'] },
    { id: 900752, name: 'Savaş', color: '#57534e' },
    { id: 900099, name: 'Belgesel', color: '#0e7490' },
    { id: 900016, name: 'Animasyon', color: '#15803d' },
    { id: 900001, name: 'Anime', color: '#4d7c0f' },
    { id: 900751, name: 'Aile', color: '#be185d' },
    { id: 900402, name: 'Müzik', color: '#a21caf' },
    { id: 900037, name: 'Western', color: '#78350f', aliases: ['vahşi batı'] },
    { id: 900002, name: 'Program', color: '#475569' },
    { id: 900003, name: 'Yerli', color: '#0f766e' }
];
const MOVIE_GENRE_CATEGORY = {
    28: 'Aksiyon', 12: 'Macera', 16: 'Animasyon', 35: 'Komedi', 80: 'Suç', 99: 'Belgesel', 18: 'Dram', 10751: 'Aile', 14: 'Fantastik', 36: 'Tarih',
    27: 'Korku', 10402: 'Müzik', 9648: 'Gizem', 10749: 'Romantik', 878: 'Bilim Kurgu', 53: 'Gerilim', 10752: 'Savaş', 37: 'Western'
};
const TV_GENRE_CATEGORY = {
    16: 'Animasyon', 35: 'Komedi', 80: 'Suç', 99: 'Belgesel', 18: 'Dram', 10766: 'Dram', 10751: 'Aile', 10762: 'Aile', 9648: 'Gizem', 37: 'Western',
    10764: 'Program', 10767: 'Program', 10763: 'Program'
};
// TMDB dizilerde "Bilim Kurgu & Fantazi", "Aksiyon & Macera" gibi birleşik türler kullanır; korku, gerilim, tarih
// ve romantik ise hiç yoktur. Bunlar dizinin anahtar kelimelerinden (İngilizce) ayrılır.
const TV_THEME_RULES = {
    'Bilim Kurgu': /\b(space|outer space|alien|aliens|extraterrestrial|time travel|time loop|robots?|androids?|cyborg|artificial intelligence|dystopian?|cyberpunk|steampunk|science fiction|sci-fi|parallel (universe|world)|alternate (reality|universe|timeline)|multiverse|cloning|spacecraft|spaceship|space opera|post-apocalyptic|virtual reality|simulated reality|genetic|mutants?|near future|distant future|futuristic|technology|nanotechnology|ufo|superhuman)\b/i,
    'Fantastik': /\b(magic|magical|magician|witch(es|craft)?|wizards?|sorcer\w*|dragons?|vampires?|werewol\w+|demons?|fair(y|ies)|supernatural|ghosts?|mytholog\w*|mythical|fantasy|gods?|goddess|curse[ds]?|elves|elf|immortal(ity)?|spells?|angels?|afterlife|folklore|prophecy|undead|monsters?)\b/i,
    'Macera': /\b(adventure|quest|treasure\w*|expedition|pirates?|epic|explor\w+|journey|vikings?|swashbuckler|sword and sorcery|survival|road trip)\b/i,
    'Korku': /\b(horror|haunted|haunting|zombies?|slasher|demonic possession|exorcis\w+|body horror|gore|creature feature)\b/i,
    'Gerilim': /\b(thriller|suspense(ful)?|serial killer|conspiracy|spy|spies|espionage|hostage|kidnapping|manhunt|cat and mouse|undercover|terroris\w+)\b/i,
    'Tarih': /\b(historical( \w+)?|period drama|costume drama|ancient \w+|medieval|middle ages|vikings?|ottoman( empire)?|roman empire|world war i{1,2}|1\dth century|joseon dynasty|goryeo( dynasty)?|sageuk|\w+ dynasty|victorian \w+|renaissance|(korean|turkish|chinese|japanese|american|british) history|cold war|(1[5-8]\d0|19[0-6]0)s)\b/i,
    'Savaş': /\b(war|wars|warfare|battles?|battlefield|military|soldiers?|army|navy|marines|world war i{1,2})\b/i,
    'Romantik': /\b(romance|romantic( \w+)?|love story|love triangle|love affair|falling in love|forbidden love|first love|star crossed lovers)\b/i
};
// Bunlar kelime kalıplarına takılır ama o türü göstermez
const TV_THEME_IGNORE = /\b(alternate history|cold war era spy|war on drugs|star wars|love hate|gang war)\b/i;

function categoryKey(name) {
    return trLower(name).replace(/-/g, ' ').trim();
}

// Kayıtlı bir kategorinin standart karşılığı (yoksa null)
function standardOf(category) {
    const key = categoryKey(category.name);
    return STANDARD_CATEGORIES.find(s => s.id === category.id || categoryKey(s.name) === key || (s.aliases || []).includes(key)) || null;
}

// Yapımın kategori adları. info: { genreIds, keywords (İngilizce adlar), countries, language }
function classifyTitle(kind, info) {
    const ids = (info.genreIds || []).map(Number);
    const words = (info.keywords || []).filter(k => !TV_THEME_IGNORE.test(k));
    const hits = name => words.filter(k => TV_THEME_RULES[name].test(k)).length;
    const names = new Set();
    ids.forEach(id => { const name = (kind === 'series' ? TV_GENRE_CATEGORY : MOVIE_GENRE_CATEGORY)[id]; if (name) names.add(name); });

    if (kind === 'series') {
        if (ids.includes(10759)) {
            names.add('Aksiyon');
            if (hits('Macera')) names.add('Macera');
        }
        if (ids.includes(10765)) {
            const sci = hits('Bilim Kurgu');
            const fantasy = hits('Fantastik');
            // Biri belirgin önde değilse iki tür de geçerlidir
            if (sci >= fantasy * 2 && sci) names.add('Bilim Kurgu');
            else if (fantasy >= sci * 2 && fantasy) names.add('Fantastik');
            else { names.add('Bilim Kurgu'); names.add('Fantastik'); }
        }
        if (ids.includes(10768) && (hits('Savaş') || ids.length === 1)) names.add('Savaş');
        ['Korku', 'Gerilim', 'Tarih', 'Romantik'].forEach(name => { if (hits(name)) names.add(name); });
    }
    const countries = (info.countries || []).map(c => String(c).toUpperCase());
    if (names.has('Animasyon') && (info.language === 'ja' || countries[0] === 'JP')) {
        names.delete('Animasyon');
        names.add('Anime');
    }
    if (names.size && (info.language === 'tr' || (!info.language && countries.includes('TR')))) names.add('Yerli');
    return STANDARD_CATEGORIES.filter(s => names.has(s.name)).map(s => s.name);
}

// TMDB yanıtından sınıflandırma bilgisi
function categoryFacts(kind, d) {
    const keywords = (d.keywords && (d.keywords.keywords || d.keywords.results)) || [];
    return {
        genreIds: (d.genres || []).map(g => g.id).filter(Boolean),
        keywords: keywords.map(k => k.name).filter(Boolean),
        countries: (d.origin_country && d.origin_country.length) ? d.origin_country : (d.production_countries || []).map(c => c.iso_3166_1),
        language: d.original_language || ''
    };
}

// Yeni eklenen yapımın kategorileri; eksik kategori kendiliğinden oluşur.
// TMDB dışındaki kaynaklarda (tür numarası yok) ad eşlemesi kullanılır.
function categoriesForInfo(kind, info) {
    const names = info.facts ? classifyTitle(kind, info.facts) : [];
    if (!names.length) return matchGenres(info.genres, { countries: info.countries });
    let created = false;
    const categoryIds = names.map(name => {
        const standard = STANDARD_CATEGORIES.find(s => s.name === name);
        let category = categoriesData.find(c => standardOf(c) === standard);
        if (!category) {
            category = { id: standard.id, name, color: standard.color, updatedAt: new Date().toISOString() };
            categoriesData.push(category);
            created = true;
        }
        return category.id;
    });
    if (created) {
        localStorage.setItem('categoriesData', JSON.stringify(categoriesData));
        const selected = ['seriesCategorySelector', 'movieCategorySelector'].map(id => [id, getSelectedCategories(id)]);
        updateSeriesCategorySelector();
        updateMovieCategorySelector();
        selected.forEach(([id, ids]) => setSelectedCategories(id, ids));
        renderCategoriesList();
        renderCategoryFilters();
    }
    return { categoryIds, tagNames: [] };
}

// =====================================================================
// Tüm arşivi yeniden kategorilere ayır: önce önizleme, onaydan sonra uygulama
// =====================================================================
let recategorizeRun = null; // { facts: Map, failed: [], stop, busy, plan }

function recategorizeItems() {
    return [...seriesData.map(item => ({ kind: 'series', item })), ...moviesData.map(item => ({ kind: 'movie', item }))];
}

async function collectCategoryFacts() {
    const run = recategorizeRun;
    const queue = recategorizeItems().filter(x => !run.facts.has(recKey(x.kind, x.item.id)));
    const total = run.facts.size + queue.length;
    run.failed = [];
    run.error = '';
    run.busy = true;
    run.plan = null;
    renderRecategorize();
    const worker = async () => {
        while (queue.length && !run.stop) {
            const { kind, item } = queue.shift();
            try {
                const id = await resolveTmdbId(kind, item);
                const facts = id ? categoryFacts(kind, await tmdbFetch((kind === 'series' ? '/tv/' : '/movie/') + id, { append_to_response: 'keywords' })) : null;
                run.facts.set(recKey(kind, item.id), facts); // null: TMDB'de bulunamadı
            } catch (err) {
                run.failed.push(item.name);
                run.error = err.message;
                if (/anahtar|sınır/i.test(err.message)) { run.failed.push(...queue.map(x => x.item.name)); queue.length = 0; }
            }
            const bar = document.getElementById('recategorizeBar');
            if (bar) {
                bar.max = total;
                bar.value = run.facts.size;
                document.getElementById('recategorizeCount').textContent = `${run.facts.size}/${total} yapım incelendi`;
            }
        }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    run.busy = false;
    if (run.stop || recategorizeRun !== run) return;
    run.plan = buildCategoryPlan(run.facts);
    renderRecategorize();
}

// Hiçbir şeyi değiştirmeden yapılacakları hesaplar
function buildCategoryPlan(facts) {
    const nameOf = id => { const c = categoriesData.find(x => x.id === id); return c ? c.name : null; };
    const rows = recategorizeItems().map(({ kind, item }) => {
        const known = facts.get(recKey(kind, item.id));
        const found = known ? classifyTitle(kind, known) : [];
        const before = (item.categories || []).map(nameOf).filter(Boolean);
        // Bilgisi bulunamayan yapımın kategorileri korunur, yalnızca adları standartlaşır
        const kept = (item.categories || []).map(id => categoriesData.find(c => c.id === id)).filter(Boolean)
            .map(c => { const s = standardOf(c); return s ? s.name : c.name; });
        const after = found.length ? found : Array.from(new Set(kept));
        return { kind, id: item.id, name: item.name, before, after, matched: found.length > 0 };
    });
    const changed = rows.filter(r => [...r.before].sort().join('|') !== [...r.after].sort().join('|'));
    const count = name => ({ series: rows.filter(r => r.kind === 'series' && r.after.includes(name)).length, movies: rows.filter(r => r.kind === 'movie' && r.after.includes(name)).length });
    const used = new Set(rows.flatMap(r => r.after));
    const standard = STANDARD_CATEGORIES.filter(s => used.has(s.name)).map(s => ({ name: s.name, color: s.color, id: s.id, ...count(s.name) }));
    const custom = categoriesData.filter(c => !standardOf(c) && used.has(c.name)).map(c => ({ name: c.name, color: c.color, id: c.id, custom: true, ...count(c.name) }));
    const list = [...standard, ...custom];
    const names = new Set(list.map(c => c.name));
    const existing = new Set(categoriesData.map(c => c.name));
    return {
        rows, changed, categories: list,
        added: list.filter(c => !existing.has(c.name) && !categoriesData.some(x => (standardOf(x) || {}).name === c.name)).map(c => c.name),
        renamed: categoriesData.filter(c => { const s = standardOf(c); return s && s.name !== c.name && names.has(s.name); }).map(c => `${c.name} → ${standardOf(c).name}`),
        removed: categoriesData.filter(c => { const s = standardOf(c); return !names.has(s ? s.name : c.name); }).map(c => c.name),
        unmatched: rows.filter(r => !r.matched).map(r => r.name)
    };
}

function applyCategoryPlan(plan) {
    const backup = {
        categories: categoriesData.map(c => ({ ...c })),
        items: new Map(recategorizeItems().map(({ kind, item }) => [recKey(kind, item.id), [...(item.categories || [])]]))
    };
    createSnapshot('Kategoriler yeniden düzenlenmeden önce');
    const now = new Date().toISOString();
    // Standart karşılığı olan ilk kategori kendi numarasıyla kalır, ad ve rengi yenilenir
    const next = plan.categories.map(c => {
        const old = categoriesData.find(x => { const s = standardOf(x); return s ? s.name === c.name : x.name === c.name; });
        return { ...(old || {}), id: old ? old.id : c.id, name: c.name, color: c.color, updatedAt: now };
    });
    const idByName = new Map(next.map(c => [c.name, c.id]));
    const keep = new Set(next.map(c => c.id));
    categoriesData.filter(c => !keep.has(c.id)).forEach(c => markDeleted('categories', c.id));
    categoriesData = next;
    const rows = new Map(plan.rows.map(r => [recKey(r.kind, r.id), r]));
    recategorizeItems().forEach(({ kind, item }) => {
        const row = rows.get(recKey(kind, item.id));
        if (row) item.categories = row.after.map(name => idByName.get(name)).filter(id => id != null);
    });
    saveCategoryChanges();
    return () => {
        const restored = new Date().toISOString();
        const old = new Set(backup.categories.map(c => c.id));
        categoriesData.filter(c => !old.has(c.id)).forEach(c => markDeleted('categories', c.id));
        backup.categories.forEach(c => { delete deletedItems.categories[String(c.id)]; });
        localStorage.setItem('deletedItems', JSON.stringify(deletedItems));
        categoriesData = backup.categories.map(c => ({ ...c, updatedAt: restored }));
        recategorizeItems().forEach(({ kind, item }) => {
            const before = backup.items.get(recKey(kind, item.id));
            if (before) item.categories = before;
        });
        saveCategoryChanges();
    };
}

function saveCategoryChanges() {
    currentSeriesCategory = null;
    currentMoviesCategory = null;
    localStorage.setItem('categoriesData', JSON.stringify(categoriesData));
    localStorage.setItem('seriesData', JSON.stringify(seriesData));
    localStorage.setItem('moviesData', JSON.stringify(moviesData));
    refreshAll();
}

// --- Pencere ---
function openRecategorize() {
    if (!hasTmdbKey()) { showToast('Bunun için TMDB anahtarı gerekli. Ayarlar\'dan ekleyebilirsin.'); return; }
    if (!recategorizeItems().length) { showToast('Listende henüz yapım yok.'); return; }
    recategorizeRun = { facts: new Map(), failed: [], stop: false, busy: false, plan: null };
    openModal(document.getElementById('recategorizeModal'));
    collectCategoryFacts();
}

function closeRecategorize() {
    if (recategorizeRun) recategorizeRun.stop = true;
    recategorizeRun = null;
    closeModal(document.getElementById('recategorizeModal'));
}

function planNames(list) {
    return list.length ? list.map(n => `<span class="recat-name">${esc(n)}</span>`).join('') : '<span class="recat-none">kategorisiz</span>';
}

function renderRecategorize() {
    const body = document.getElementById('recategorizeBody');
    const run = recategorizeRun;
    if (!body || !run) return;
    if (run.busy) {
        body.innerHTML = `
            <p class="recat-lead">Dizi ve filmlerinin türleri TMDB'den getiriliyor. Henüz hiçbir şey değişmiyor.</p>
            <progress id="recategorizeBar" class="recat-bar" value="0" max="1" aria-labelledby="recategorizeCount"></progress>
            <p id="recategorizeCount" class="recat-count" role="status">Başlıyor...</p>`;
        return;
    }
    const { plan } = run;
    if (!plan) return;
    const facts = [
        plan.added.length ? `<li><b>Yeni:</b> ${esc(plan.added.join(', '))}</li>` : '',
        plan.renamed.length ? `<li><b>Adı değişen:</b> ${esc(plan.renamed.join(', '))}</li>` : '',
        plan.removed.length ? `<li><b>Kalkan (hiçbir yapımda kalmıyor):</b> ${esc(plan.removed.join(', '))}</li>` : ''
    ].join('');
    body.innerHTML = `
        <p class="recat-lead">${plan.changed.length ? `<b>${plan.changed.length}</b> yapımın kategorisi değişecek, ${plan.rows.length - plan.changed.length} tanesi aynı kalacak.` : 'Yapımların kategorileri zaten güncel.'} Onaylayana kadar hiçbir şey değişmez.</p>
        ${run.failed.length ? `<p class="recat-warn"><i class="fas fa-triangle-exclamation"></i> ${run.failed.length} yapımın bilgisi alınamadı${run.error ? `: ${esc(run.error)}` : ''} <button type="button" class="helper-link" data-recat-retry>Yeniden dene</button></p>` : ''}
        <h3>Yeni kategoriler</h3>
        <ul class="recat-cats">${plan.categories.map(c => `
            <li><span class="category-badge" style="--cat: ${safeColor(c.color)}">${esc(c.name)}</span> <small>${c.series} dizi, ${c.movies} film</small></li>`).join('')}</ul>
        ${facts ? `<ul class="recat-facts">${facts}</ul>` : ''}
        ${plan.changed.length ? `<details class="recat-details"><summary>Değişecek yapımları gör (${plan.changed.length})</summary>
            <ul>${plan.changed.map(r => `<li><b>${esc(r.name)}</b><span>${planNames(r.before)} <i class="fas fa-arrow-right" aria-label="yeni:"></i> ${planNames(r.after)}</span></li>`).join('')}</ul></details>` : ''}
        ${plan.unmatched.length ? `<details class="recat-details"><summary>Türü bulunamayanlar, kategorileri korunuyor (${plan.unmatched.length})</summary><p>${esc(plan.unmatched.join(', '))}</p></details>` : ''}
        <div class="form-actions">
            <button type="button" class="btn btn-secondary" data-recat-cancel>Vazgeç</button>
            <button type="button" class="btn btn-primary" data-recat-apply><i class="fas fa-check mr-1"></i> Kategorileri güncelle</button>
        </div>`;
}

function setupCategories() {
    const modal = document.getElementById('recategorizeModal');
    if (!modal) return;
    document.getElementById('openRecategorize').addEventListener('click', openRecategorize);
    document.getElementById('closeRecategorizeModal').addEventListener('click', closeRecategorize);
    modal.addEventListener('click', e => {
        if (e.target.closest('[data-recat-cancel]')) closeRecategorize();
        else if (e.target.closest('[data-recat-retry]')) collectCategoryFacts();
        else if (e.target.closest('[data-recat-apply]') && recategorizeRun && recategorizeRun.plan) {
            // Pencere açıkken liste değişmiş olabilir: güncel hâliyle yeniden hesapla
            const plan = buildCategoryPlan(recategorizeRun.facts);
            const undo = applyCategoryPlan(plan);
            closeRecategorize();
            showToast(`${plan.changed.length} yapımın kategorisi güncellendi.`, { actionLabel: 'Geri Al', duration: 15000, onAction: () => { undo(); showToast('Eski kategoriler geri geldi.'); } });
        }
    });
}
