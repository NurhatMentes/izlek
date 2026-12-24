// İzlek — Zevk haritası: izlenen ve puanlanan yapımların türleri, temaları, kişileri.
// Dosyalar index.html içindeki sırayla, aynı global kapsamda yüklenir.

const TASTE_KEY = 'tasteFacts';
const TASTE_TTL = 120 * DAY_MS;
const TASTE_RETRY = 14 * DAY_MS;
const TASTE_MIN_TITLES = 5;   // bundan az yapımla harita çizilmez
const TASTE_AUTO_MAX = 20;    // bu kadar eksik varsa sormadan tamamlanır
const GENRE_NAMES = {
    28: 'Aksiyon', 12: 'Macera', 16: 'Animasyon', 35: 'Komedi', 80: 'Suç', 99: 'Belgesel', 18: 'Dram', 10751: 'Aile', 14: 'Fantastik',
    36: 'Tarih', 27: 'Korku', 10402: 'Müzik', 9648: 'Gizem', 10749: 'Romantik', 878: 'Bilim kurgu', 53: 'Gerilim', 10752: 'Savaş', 37: 'Western'
};
// Dizilerin birleşik türleri film türlerine açılır ki ikisi aynı haritada toplansın
const TV_GENRE_PARTS = { 10759: [28, 12], 10765: [878, 14], 10768: [10752], 10762: [10751] };
const COUNTRY_NAMES = {
    US: 'ABD', GB: 'İngiltere', TR: 'Türkiye', KR: 'Güney Kore', JP: 'Japonya', FR: 'Fransa', DE: 'Almanya', ES: 'İspanya', IT: 'İtalya', IN: 'Hindistan',
    CN: 'Çin', HK: 'Hong Kong', SE: 'İsveç', NO: 'Norveç', DK: 'Danimarka', FI: 'Finlandiya', IS: 'İzlanda', IR: 'İran', RU: 'Rusya', BR: 'Brezilya',
    MX: 'Meksika', AR: 'Arjantin', CA: 'Kanada', AU: 'Avustralya', PL: 'Polonya', BE: 'Belçika', NL: 'Hollanda', IE: 'İrlanda', TW: 'Tayvan', TH: 'Tayland',
    NZ: 'Yeni Zelanda', AT: 'Avusturya', CZ: 'Çekya', IL: 'İsrail', GR: 'Yunanistan', PT: 'Portekiz'
};
let tasteLoading = false;

function plainGenres(ids) {
    return Array.from(new Set((ids || []).flatMap(id => TV_GENRE_PARTS[id] || [id]))).filter(id => GENRE_NAMES[id]);
}

// --- Yapım bilgileri (tür, tema, ülke, yıl, yönetmen, oyuncu) ---
function getTasteFacts() {
    return safeParse(TASTE_KEY, {}) || {};
}

// İzlenmiş sayılanlar: yalnızca listeye eklenenler sevilmiş sayılmaz
function tasteItems() {
    return [
        ...seriesData.map(item => ({ kind: 'series', item, totals: getSeriesTotals(item) }))
            .filter(x => x.totals.watched > 0 || x.item.myRating != null)
            .map(x => ({ kind: 'series', item: x.item, state: x.totals.status })),
        ...moviesData.filter(m => m.watched || m.myRating != null).map(item => ({ kind: 'movie', item, state: 'completed' }))
    ];
}

function factOf(facts, x) {
    return x.item.tmdbId ? facts[recKey(x.kind, x.item.tmdbId)] : null;
}

function missingTasteItems() {
    const facts = getTasteFacts();
    return tasteItems().filter(x => {
        const fact = factOf(facts, x);
        if (fact) return Date.now() - fact.at > TASTE_TTL;
        const notFound = facts['none:' + recKey(x.kind, x.item.id)];
        return !notFound || Date.now() - notFound.at > TASTE_RETRY; // TMDB'de bulunamayan her açılışta yeniden aranmaz
    });
}

async function fetchTasteFact(kind, tmdbId) {
    const d = await tmdbFetch((kind === 'series' ? '/tv/' : '/movie/') + tmdbId, { append_to_response: 'keywords,credits' });
    const people = list => (list || []).filter(p => p && p.id && p.name).map(p => [p.id, p.name]);
    const keywords = (d.keywords && (d.keywords.keywords || d.keywords.results)) || [];
    const makers = kind === 'series' ? d.created_by : ((d.credits && d.credits.crew) || []).filter(c => c.job === 'Director');
    return {
        at: Date.now(),
        g: plainGenres((d.genres || []).map(g => g.id)),
        k: keywords.filter(k => k && k.id && k.name && !THEME_NOISE.test(k.name)).slice(0, 20).map(k => [k.id, k.name]),
        c: (d.origin_country && d.origin_country.length ? d.origin_country : (d.production_countries || []).map(c => c.iso_3166_1)).slice(0, 2),
        y: Number(String(d.release_date || d.first_air_date || '').slice(0, 4)) || null,
        d: people(makers).slice(0, 3),
        a: people(d.credits && d.credits.cast).slice(0, 6)
    };
}

async function loadTasteFacts() {
    if (tasteLoading) return;
    tasteLoading = true;
    const status = document.getElementById('tasteStatus');
    const queue = missingTasteItems();
    const total = queue.length;
    let done = 0;
    let failed = 0;
    let lastError = '';
    const collected = {};
    const worker = async () => {
        while (queue.length) {
            const x = queue.shift();
            try {
                const id = await resolveTmdbId(x.kind, x.item);
                if (id) collected[recKey(x.kind, id)] = await fetchTasteFact(x.kind, id);
                else { failed++; collected['none:' + recKey(x.kind, x.item.id)] = { at: Date.now() }; }
            } catch (err) {
                failed++;
                lastError = err.message;
                if (/anahtar|sınır/i.test(err.message)) queue.length = 0; // devamı da aynı hatayı verir
            }
            done++;
            if (status) status.textContent = `${done}/${total} yapım inceleniyor...`;
        }
    };
    try {
        renderTaste();
        await Promise.all([worker(), worker(), worker(), worker()]);
        try { __origSetItem(TASTE_KEY, JSON.stringify({ ...getTasteFacts(), ...collected })); } catch (_) { lastError = 'Tarayıcı depolaması dolu, harita kaydedilemedi.'; failed++; }
    } finally {
        tasteLoading = false;
        if (status) status.textContent = failed ? (lastError || `${failed} yapım TMDB'de bulunamadı, haritaya girmedi.`) : '';
        renderTaste({ auto: false });
    }
}

// --- Hesap ---
// Bir yapımın beğeni değeri: puanın kendi ortalamana göre nerede olduğu (-1 ile 1 arası).
// Puansız bitirilen hafif olumlu, bırakılan olumsuz sayılır.
function likeValue(x, average) {
    if (x.item.myRating != null) return Math.max(-1, Math.min(1, 0.35 + (x.item.myRating - average) / 3));
    if (x.state === 'dropped') return -0.5;
    return x.state === 'completed' ? 0.3 : 0.2;
}

// Az örnekli olanın puanı ortalamaya çekilir: tek yapımla "en sevdiğin" çıkmasın
function rankFeature(stats) {
    return (stats.sum / (stats.n + 2)) * Math.log2(1 + stats.n);
}

function buildTasteProfile() {
    const facts = getTasteFacts();
    const items = tasteItems();
    const known = items.map(x => ({ ...x, fact: factOf(facts, x) })).filter(x => x.fact);
    const rated = items.filter(x => x.item.myRating != null);
    const average = rated.length >= 5 ? rated.reduce((s, x) => s + x.item.myRating, 0) / rated.length : 7;
    const tables = { genres: new Map(), themes: new Map(), makers: new Map(), actors: new Map(), countries: new Map(), decades: new Map() };
    const add = (table, id, name, x, value) => {
        if (!tables[table].has(id)) tables[table].set(id, { id, name, n: 0, sum: 0, ratings: [], titles: [] });
        const s = tables[table].get(id);
        s.n++;
        s.sum += value;
        if (x.item.myRating != null) s.ratings.push(x.item.myRating);
        s.titles.push({ name: x.item.name, value });
    };
    known.forEach(x => {
        const v = likeValue(x, average);
        const { fact } = x;
        fact.g.forEach(id => add('genres', id, GENRE_NAMES[id], x, v));
        const labels = new Set();
        fact.k.forEach(([id, name]) => {
            const label = themeLabel(name);
            if (!labels.has(label)) { labels.add(label); add('themes', label, label, x, v); tables.themes.get(label).keyword = { id, name }; }
        });
        fact.d.forEach(([id, name]) => add('makers', id, name, x, v));
        fact.a.forEach(([id, name]) => add('actors', id, name, x, v));
        fact.c.forEach(code => add('countries', code, COUNTRY_NAMES[code] || code, x, v));
        if (fact.y) { const decade = Math.floor(fact.y / 10) * 10; add('decades', decade, decadeLabel(decade), x, v); }
    });
    const finish = (table, min) => Array.from(tables[table].values()).filter(s => s.n >= min).map(s => ({
        ...s,
        titles: s.titles.sort((a, b) => b.value - a.value).map(t => t.name),
        average: s.ratings.length ? s.ratings.reduce((a, b) => a + b, 0) / s.ratings.length : null,
        score: rankFeature(s)
    })).sort((a, b) => b.score - a.score || b.n - a.n);
    const scaled = list => {
        const max = list.length ? list[0].score : 0;
        return list.map(s => ({ ...s, power: max > 0 ? Math.max(0, Math.round(s.score / max * 100)) : 0 }));
    };
    return {
        total: items.length, known: known.length, rated: rated.length, average,
        genres: scaled(finish('genres', 1)),
        themes: scaled(finish('themes', 2)).filter(t => t.score > 0),
        makers: scaled(finish('makers', 2)).filter(t => t.score > 0),
        actors: scaled(finish('actors', 2)).filter(t => t.score > 0),
        countries: scaled(finish('countries', 1)),
        decades: scaled(finish('decades', 1)),
        // Puan verdiğin ama kendi ortalamanın belirgin altında kalanlar
        weak: [...finish('genres', 3), ...finish('themes', 3)].filter(s => s.ratings.length >= 3 && s.average <= average - 0.8)
            .sort((a, b) => a.average - b.average).slice(0, 4)
    };
}

function decadeLabel(decade) {
    const suffix = { 0: decade === 2000 ? 'ler' : 'lar', 10: 'lar', 20: 'ler', 30: 'lar', 40: 'lar', 50: 'ler', 60: 'lar', 70: 'ler', 80: 'ler', 90: 'lar' }[decade % 100];
    return `${decade}'${suffix}`;
}

// Öneri puanına eklenen küçük pay: yapımın türleri zevkine ne kadar yakın (yaklaşık -0,5 ile 1)
function genreAffinity(profile, rec) {
    if (!profile || profile.known < TASTE_MIN_TITLES) return 0;
    const ids = plainGenres(rec.genres);
    if (!ids.length) return 0;
    const values = ids.map(id => {
        const g = profile.genres.find(x => x.id === id);
        return !g ? 0 : g.score < 0 ? -0.5 : g.power / 100;
    });
    return values.reduce((a, b) => a + b, 0) / values.length;
}

function lovedGenresOf(profile, rec) {
    if (!profile || profile.known < TASTE_MIN_TITLES) return [];
    const ids = plainGenres(rec.genres);
    return profile.genres.slice(0, 5).filter(g => g.power >= 45 && ids.includes(g.id)).map(g => g.name);
}

// --- Çizim ---
function tasteSentence(p) {
    const join = list => list.length > 1 ? list.slice(0, -1).join(', ') + ' ve ' + list[list.length - 1] : list[0];
    const parts = [];
    const genres = p.genres.filter(g => g.score > 0).slice(0, 2).map(g => trLower(g.name));
    if (genres.length) parts.push(`En çok <b>${esc(join(genres))}</b> seviyorsun.`);
    const themes = p.themes.slice(0, 3).map(t => trLower(t.name));
    if (themes.length) parts.push(`Beğendiklerinde öne çıkan temalar: <b>${esc(join(themes))}</b>.`);
    const maker = p.makers[0];
    if (maker) parts.push(`Aynı kişinin işlerine dönüyorsun: <b>${esc(maker.name)}</b> (${maker.n} yapım).`);
    return parts.join(' ');
}

function tasteRadar(genres) {
    const list = genres.filter(g => g.score > 0).slice(0, 8);
    if (list.length < 3) return '';
    const cx = 190, cy = 150, r = 98;
    const point = (i, k) => { const a = -Math.PI / 2 + i * 2 * Math.PI / list.length; return [cx + Math.cos(a) * r * k, cy + Math.sin(a) * r * k]; };
    const ring = k => list.map((_, i) => point(i, k).map(n => n.toFixed(1)).join(',')).join(' ');
    return `
        <svg class="taste-radar" viewBox="0 0 380 300" role="img" aria-label="Tür haritası: ${esc(list.map(g => `${g.name} ${g.power}`).join(', '))}">
            ${[0.25, 0.5, 0.75, 1].map(k => `<polygon class="ring" points="${ring(k)}"/>`).join('')}
            ${list.map((_, i) => { const [x, y] = point(i, 1); return `<line class="ring" x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"/>`; }).join('')}
            <polygon class="area" points="${list.map((g, i) => point(i, Math.max(0.06, g.power / 100)).map(n => n.toFixed(1)).join(',')).join(' ')}"/>
            ${list.map((g, i) => { const [x, y] = point(i, Math.max(0.06, g.power / 100)); return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4"/>`; }).join('')}
            ${list.map((g, i) => { const [x, y] = point(i, 1.17); return `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="${Math.abs(x - cx) < 12 ? 'middle' : x > cx ? 'start' : 'end'}">${esc(g.name)}</text>`; }).join('')}
        </svg>`;
}

function tasteDetail(s) {
    return `${s.n} yapım${s.average != null ? ` · ort. ${s.average.toFixed(1).replace('.', ',')}` : ''}`;
}

function tasteBars(list) {
    return list.map(s => `
        <li title="${esc(s.titles.slice(0, 5).join(', '))}">
            <span class="taste-name">${esc(s.name)}</span>
            <span class="taste-bar" aria-hidden="true"><i style="width:${s.power}%"></i></span>
            <span class="taste-info">${esc(tasteDetail(s))}</span>
        </li>`).join('');
}

function renderTaste({ auto = true } = {}) {
    const body = document.getElementById('tasteBody');
    if (!body) return;
    const items = tasteItems();
    const missing = missingTasteItems().length;
    const button = document.getElementById('tasteLoad');
    const canLoad = missing > 0 && hasTmdbKey();
    const profile = buildTasteProfile();
    button.classList.toggle('hidden', !canLoad || tasteLoading);
    button.innerHTML = `<i class="fas fa-wand-magic-sparkles mr-1"></i>${profile.known ? `${missing} yapımı daha incele` : `Haritayı çıkar (${missing} yapım)`}`;

    if (items.length < TASTE_MIN_TITLES) {
        body.innerHTML = `<p class="journal-empty">Harita için en az ${TASTE_MIN_TITLES} izlenmiş yapım gerekiyor, şu an ${items.length} var. Yalnızca listene eklediklerin sayılmaz.</p>`;
        button.classList.add('hidden');
        return;
    }
    if (profile.known < TASTE_MIN_TITLES) {
        body.innerHTML = tasteLoading ? '' : `<p class="journal-empty">${hasTmdbKey()
            ? 'İzlediklerinin tür ve temaları henüz getirilmedi. Düğmeye bir kez basman yeterli, sonrakiler kendiliğinden eklenir.'
            : 'Zevk haritası için TMDB anahtarı gerekli. <button type="button" class="helper-link" data-open-settings>Ayarlar\'dan ekle</button>.'}</p>`;
        return;
    }
    const people = [...profile.makers.slice(0, 3).map(p => ({ ...p, role: 'Yönetmen / yaratıcı' })), ...profile.actors.slice(0, 5).map(p => ({ ...p, role: 'Oyuncu' }))];
    body.innerHTML = `
        <p class="taste-sentence">${tasteSentence(profile)}</p>
        <div class="taste-grid">
            <div>${tasteRadar(profile.genres)}</div>
            <div><h4>Türler</h4><ul class="taste-list">${tasteBars(profile.genres.slice(0, 8))}</ul></div>
        </div>
        ${profile.themes.length ? `
            <h4>Temalar</h4>
            <p class="taste-help">En az iki beğendiğin yapımda geçenler. Birine basınca aynı temalı yapımlar açılır.</p>
            <div class="taste-themes">${profile.themes.slice(0, 18).map(t => `
                <button type="button" class="theme-chip" data-explore-keyword="${esc(t.keyword.id)}" data-label="${esc(t.name)}" title="${esc(t.titles.slice(0, 5).join(', '))}">${esc(t.name)} <b>${t.n}</b></button>`).join('')}</div>` : ''}
        <div class="taste-grid taste-grid--three">
            ${people.length ? `<div><h4>Kişiler</h4><ul class="taste-people">${people.map(p => `<li><button type="button" data-person="${esc(p.id)}">${esc(p.name)}</button><span>${p.role} · ${esc(tasteDetail(p))}</span></li>`).join('')}</ul></div>` : ''}
            <div><h4>Ülkeler</h4><ul class="taste-list">${tasteBars(profile.countries.slice(0, 5))}</ul></div>
            <div><h4>Dönemler</h4><ul class="taste-list">${tasteBars(profile.decades.slice(0, 5))}</ul></div>
        </div>
        ${profile.weak.length ? `<p class="taste-weak"><i class="fas fa-arrow-trend-down"></i> Kendi ortalamanın altında kalanlar: ${profile.weak.map(w => `<b>${esc(w.name)}</b> (${esc(tasteDetail(w))})`).join(', ')}.</p>` : ''}
        <p class="taste-help">Hesap: ${profile.known} izlenmiş yapım${profile.known < profile.total ? ` (toplam ${profile.total})` : ''}, ${profile.rated} tanesi puanlı${profile.rated >= 5 ? `, puan ortalaman ${profile.average.toFixed(1).replace('.', ',')}` : ''}. Çubuk uzunluğu ilgini gösterir: ne kadar çok izlediğin ve kendi ortalamana göre kaç verdiğin birlikte sayılır, en güçlüsü 100 kabul edilir.
        ${profile.rated < 10 ? 'Puanlı yapım az olduğu için harita şimdilik daha çok izleme sayına dayanıyor; puan verdikçe netleşir.' : ''}</p>`;
    if (auto && canLoad && !tasteLoading && missing <= TASTE_AUTO_MAX) loadTasteFacts();
}

function setupTaste() {
    const button = document.getElementById('tasteLoad');
    if (button) button.addEventListener('click', loadTasteFacts);
}
