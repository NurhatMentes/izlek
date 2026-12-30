// İzlek — Bağlantı haritası: bir yapımdan ya da bir konudan dallanan, her bağın nedenini yazan harita.
// Dosyalar index.html içindeki sırayla, aynı global kapsamda yüklenir.
//
// Veriler mevcut yardımcılardan gelir (yeni TMDB mantığı yazılmaz):
//   fetchTitleExtras / fetchPerson (titles.js)  -> yaratıcılar, yönetmenler, oyuncular ve işleri
//   fetchThemes / buildThemeMatches (recommendations.js) -> ortak temalar ve "sevenler bunu da izledi"
//   fetchThemeTitles / resolveKeywords (recommendations.js, explore.js) -> konuya göre başlatma
// Bir düğüme dokununca nedenleri görünür; "Buradan dallan" o yapımı merkeze alır ve zincire ekler.

const MAP_NODE_LIMIT = 18;
// Her bağ türünden en az bu kadarı haritaya girer (biri ötekileri ezmesin); kalan yer güce göre dolar
const MAP_QUOTA = { creator: 5, cast: 4, theme: 6, similar: 3, country: 0 };
const MAP_CAST_COUNT = 5; // işlerine bakılan oyuncu sayısı (kadronun başından)
const MAP_CAST_WORKS = 6; // oyuncu başına en çok iş
const MAP_CAST_MIN_VOTES = 30; // daha az oy almış işler (konuk rolleri, kısa filmler) sayılmaz
const MAP_TOPIC_PARTS = 4;
const MAP_SEARCH_DELAY = 350;
// Bağ türleri: haritadaki iplik rengi, simge ve sayfada görünen açıklama
const MAP_REASONS = {
    creator: { label: 'Aynı yaratıcı', short: 'Yaratıcı', icon: 'fa-pen-nib', hint: 'Diziyi yaratan ya da filmi yöneten kişinin başka işleri' },
    cast: { label: 'Ortak oyuncu', short: 'Oyuncu', icon: 'fa-masks-theater', hint: `Kadronun ilk ${MAP_CAST_COUNT} oyuncusunun rol aldığı başka yapımlar` },
    theme: { label: 'Ortak tema', short: 'Tema', icon: 'fa-hashtag', hint: 'TMDB temalarından (anahtar kelimeler) en az ikisini paylaşanlar' },
    similar: { label: 'Sevenler bunu da izledi', short: 'Sevenler', icon: 'fa-users', hint: 'TMDB\'de bu yapımı sevenlerin sık izledikleri' },
    country: { label: 'Ülke', short: 'Ülke', icon: 'fa-earth-europe', hint: 'Yazdığın ülkenin yapımları' }
};
// Önem sırası: düğümün ana rengi ve haritadaki dilimi buna göre seçilir
const MAP_TYPE_ORDER = ['creator', 'cast', 'theme', 'similar', 'country'];
const MAP_TOPIC_EXAMPLES = ['zaman yolculuğu + gizem', 'Almanya + zaman döngüsü', 'Kore + intikam', 'yapay zekâ + distopya', 'kıyamet sonrası + hayatta kalma'];
// "Alman", "Kore" gibi yazılışlar için ülke kodları (COUNTRY_NAMES'teki adlar da tanınır)
const MAP_COUNTRY_ALIASES = {
    'alman': 'DE', 'kore': 'KR', 'kore dizisi': 'KR', 'türk': 'TR', 'yerli': 'TR', 'japon': 'JP', 'ispanyol': 'ES', 'fransız': 'FR',
    'italyan': 'IT', 'ingiliz': 'GB', 'amerikan': 'US', 'amerika': 'US', 'hint': 'IN', 'çin': 'CN', 'danimarka': 'DK', 'isveç': 'SE',
    'norveç': 'NO', 'rus': 'RU', 'meksika': 'MX', 'iran': 'IR', 'polonya': 'PL', 'belçika': 'BE', 'izlanda': 'IS', 'fin': 'FI'
};

const mapGraphs = new Map(); // grafik önbelleği (oturum boyunca): "title:series:70523" / "topic:..." -> grafik
// { trail: [{ key, start, graph, via }], index, selected, hidden: Set, token, status, error }
let mapView = null;
let mapStartMode = 'title';
let mapSearchTimer = null;
let mapSearchToken = 0;

function emptyMapLinks() {
    return { creator: [], cast: [], theme: [], similar: false, country: [] };
}

function mapTypesOf(node) {
    return MAP_TYPE_ORDER.filter(t => t === 'similar' ? node.links.similar : node.links[t].length);
}

// Ortak bağ sayısı: paylaşılan her kişi, tema ve ülke bir bağdır
function mapBondCount(node) {
    const l = node.links;
    return l.creator.length + l.cast.length + l.theme.length + l.country.length + (l.similar ? 1 : 0);
}

function mapWeight(node) {
    const l = node.links;
    const rec = node.rec;
    return (l.creator.length ? 6 + l.creator.length : 0) + l.cast.length * 2 + l.theme.length * 1.3 + (l.similar ? 1.5 : 0)
        + l.country.length * 1.5 + (rec.vote || 0) / 10 + Math.min(rec.voteCount || 0, 3000) / 6000;
}

// Daire büyüklüğü bağ sayısıyla büyür (haritanın genişliğine oranla, 5 bağdan sonra sabit)
function mapNodeSize(bonds) {
    return 9 + Math.min(Math.max(bonds, 1) - 1, 4) * 1.4;
}

function mapListState(rec) {
    const item = findInMyList(rec.kind, rec);
    if (!item) return { state: 'new', text: 'Listende yok', item: null };
    const done = rec.kind === 'series' ? getSeriesStatus(item) === 'completed' : !!item.watched;
    if (done) return { state: 'watched', text: 'İzledin', item };
    const watching = rec.kind === 'series' && getSeriesStatus(item) === 'watching';
    return { state: 'listed', text: watching ? 'İzliyorsun' : 'Listende', item };
}

function mapTypeLabel(kind) {
    return kind === 'series' ? 'Dizi' : 'Film';
}

function mapJoinNames(names) {
    if (names.length < 2) return names[0] || '';
    return names.slice(0, -1).join(', ') + ' ve ' + names[names.length - 1];
}

// =====================================================================
// Grafik: bir yapımdan
// =====================================================================
async function buildTitleGraph(center, onStep) {
    const { kind, id } = center;
    const selfKey = recKey(kind, id);
    const store = new Map();
    const touch = rec => {
        const key = recKey(rec.kind, rec.id);
        if (key === selfKey || !rec.title) return null;
        let node = store.get(key);
        if (!node) { node = { key, rec, links: emptyMapLinks() }; store.set(key, node); }
        else if (!node.rec.poster && rec.poster) node.rec = { ...node.rec, poster: rec.poster };
        return node;
    };

    onStep('Yaratıcılar ve kadro getiriliyor');
    const extras = await fetchTitleExtras(kind, id);
    const makers = (extras.people || []).filter(p => p.maker);
    const cast = (extras.people || []).filter(p => !p.maker).slice(0, MAP_CAST_COUNT);
    onStep('Yaratıcıların işleri, ortak temalar ve oyuncular taranıyor');
    const themes = await fetchThemes(kind, id).catch(() => []);
    const [makerRes, castRes, matches] = await Promise.all([
        Promise.allSettled(makers.map(p => fetchPerson(p.id))),
        Promise.allSettled(cast.map(p => fetchPerson(p.id))),
        buildThemeMatches({ kind, tmdbId: id, themes, matches: null }).catch(() => null)
    ]);

    makerRes.forEach((res, i) => {
        if (res.status !== 'fulfilled') return;
        res.value.works.filter(w => /Yaratıcı|Yönetmen/.test(w.role || '')).forEach(w => {
            const node = touch(w);
            if (node && !node.links.creator.includes(makers[i].name)) node.links.creator.push(makers[i].name);
        });
    });
    castRes.forEach((res, i) => {
        if (res.status !== 'fulfilled') return;
        const actor = cast[i];
        res.value.works
            .filter(w => !/^(Yaratıcı|Yönetmen)/.test(w.role || '') && (w.voteCount || 0) >= MAP_CAST_MIN_VOTES)
            .slice(0, MAP_CAST_WORKS)
            .forEach(w => {
                const node = touch(w);
                if (node && !node.links.cast.some(c => c.name === actor.name)) node.links.cast.push({ name: actor.name, here: actor.role || '', there: w.role || '' });
            });
    });
    if (matches) {
        const labelOf = new Map(themes.map(t => [t.id, t.label]));
        matches.index.forEach(entry => {
            const strong = entry.themes.length >= 2;
            if (!strong && !entry.inRecs) return;
            const node = touch(entry.rec);
            if (!node) return;
            if (strong || entry.inRecs) node.links.theme = entry.themes.map(tid => labelOf.get(tid)).filter(Boolean);
            if (entry.inRecs) node.links.similar = true;
        });
    }
    return {
        key: 'title:' + selfKey,
        center: { type: 'title', rec: center },
        themeCount: Math.min(themes.length, THEME_SCORED),
        nodes: pickMapNodes(Array.from(store.values()))
    };
}

// =====================================================================
// Grafik: bir konudan ("zaman yolculuğu + Almanya + gizem")
// =====================================================================
function parseTopicParts(query) {
    const seen = new Set();
    return String(query || '').split(/\s*(?:\+|,|&|\bve\b)\s*/i)
        .map(p => p.trim()).filter(p => p && !seen.has(normalizeTitle(p)) && seen.add(normalizeTitle(p)))
        .slice(0, MAP_TOPIC_PARTS);
}

function topicCountryCode(text) {
    const q = normalizeTitle(text);
    if (!q) return '';
    const byName = Object.entries(COUNTRY_NAMES).find(([, name]) => normalizeTitle(name) === q);
    if (byName) return byName[0];
    const alias = Object.entries(MAP_COUNTRY_ALIASES).find(([name]) => normalizeTitle(name) === q);
    return alias ? alias[1] : '';
}

// Yazılan parça: ülke mi, TMDB teması mı? (Türkçe tema adları İngilizce anahtar kelimeye çevrilir)
async function resolveTopicPart(text) {
    const code = topicCountryCode(text);
    if (code) return { ok: true, type: 'country', code, label: COUNTRY_NAMES[code] || text, text };
    const name = toKeywordName(text);
    const ids = await resolveKeywords([name]).catch(() => []);
    if (ids.length) return { ok: true, type: 'keyword', id: ids[0], label: themeLabel(name), text };
    const data = await tmdbFetch('/search/keyword', { query: name }).catch(() => null);
    const hit = data && (data.results || [])[0];
    return hit ? { ok: true, type: 'keyword', id: hit.id, label: themeLabel(hit.name), text } : { ok: false, text };
}

async function buildTopicGraph(query, onStep) {
    const raw = parseTopicParts(query);
    if (!raw.length) throw new Error('Bir konu yaz: örneğin "zaman yolculuğu + Almanya".');
    onStep('Yazdıkların TMDB temalarıyla eşleştiriliyor');
    const parts = await Promise.all(raw.map(resolveTopicPart));
    const ok = parts.filter(p => p.ok);
    const missing = parts.filter(p => !p.ok).map(p => p.text);
    if (!ok.length) throw new Error(`"${raw.join(' + ')}" için TMDB'de bir tema bulunamadı. TMDB temaları İngilizcedir; örneğin "time travel" yazmayı dene.`);
    const keywords = ok.filter(p => p.type === 'keyword');
    const countries = ok.filter(p => p.type === 'country');
    const country = countries.map(c => c.code).join('|'); // birden çok ülke VEYA ile sorulur
    const countryLabels = countries.map(c => c.label);

    onStep('Konuya uyan yapımlar getiriliyor');
    // Hepsini birden taşıyanlar + (birden çok tema varsa) temaların her biri ayrı ayrı: kısmen uyanlar da görünsün
    const jobs = [fetchThemeTitles(keywords.map(k => k.id), 2, { country }).then(r => ({ labels: keywords.map(k => k.label), r }))];
    if (keywords.length > 1) keywords.forEach(k => jobs.push(fetchThemeTitles([k.id], 1, { country }).then(r => ({ labels: [k.label], r }))));
    const settled = await Promise.allSettled(jobs);
    if (settled.every(s => s.status === 'rejected')) throw settled[0].reason;

    const store = new Map();
    settled.filter(s => s.status === 'fulfilled').forEach(({ value }) => {
        value.r.items.forEach(rec => {
            const key = recKey(rec.kind, rec.id);
            let node = store.get(key);
            if (!node) { node = { key, rec, links: emptyMapLinks() }; node.links.country = countryLabels.slice(); store.set(key, node); }
            value.labels.forEach(label => { if (!node.links.theme.includes(label)) node.links.theme.push(label); });
        });
    });
    return {
        key: 'topic:' + ok.map(p => p.type === 'country' ? 'c' + p.code : 'k' + p.id).sort().join(','),
        center: { type: 'topic', label: ok.map(p => p.label).join(' + '), parts: ok, missing },
        nodes: pickMapNodes(Array.from(store.values()))
    };
}

// =====================================================================
// Seçim ve yerleşim
// =====================================================================
function pickMapNodes(nodes) {
    const dismissed = getDismissedRecs();
    const usable = nodes
        .filter(n => !dismissed.has(n.key))
        .map(n => { const types = mapTypesOf(n); return { ...n, types, primary: types[0], bonds: mapBondCount(n), weight: mapWeight(n) }; })
        .filter(n => n.types.length)
        .sort((a, b) => b.weight - a.weight);
    const chosen = new Set();
    MAP_TYPE_ORDER.forEach(t => usable.filter(n => n.primary === t).slice(0, MAP_QUOTA[t]).forEach(n => chosen.add(n)));
    for (const n of usable) { if (chosen.size >= MAP_NODE_LIMIT) break; chosen.add(n); }
    const picked = usable.filter(n => chosen.has(n)).slice(0, MAP_NODE_LIMIT);
    layoutMapNodes(picked);
    return picked;
}

// Merkezin çevresinde dilimler: her bağ türü kendi yayında, en güçlüsü yayın ortasında ve merkeze daha yakın.
// Konumlar haritanın genişliğine oranla 0-100 arasıdır.
function layoutMapNodes(nodes) {
    if (!nodes.length) return;
    const groups = MAP_TYPE_ORDER.map(t => nodes.filter(n => n.primary === t)).filter(g => g.length);
    const gap = groups.length > 1 ? 0.7 : 0;
    const slots = nodes.length + gap * groups.length;
    const weights = nodes.map(n => n.weight);
    const maxW = Math.max(...weights);
    const minW = Math.min(...weights);
    let cursor = gap / 2;
    groups.forEach(group => {
        const arranged = [];
        group.forEach((n, i) => (i % 2 ? arranged.push(n) : arranged.unshift(n)));
        arranged.forEach((n, i) => {
            const angle = -Math.PI / 2 + ((cursor + i + 0.5) / slots) * Math.PI * 2;
            const t = maxW === minW ? 0.3 : (maxW - n.weight) / (maxW - minW);
            const r = 25 + t * 12 + (i % 2 ? 4 : 0);
            n.size = mapNodeSize(n.bonds);
            n.x = 50 + Math.cos(angle) * r;
            n.y = 50 + Math.sin(angle) * r;
        });
        cursor += group.length + gap;
    });
    relaxMapNodes(nodes);
}

// Üst üste binenleri birbirinden it (başlık yazısı için de pay bırakılır)
function relaxMapNodes(nodes) {
    const CENTER_SIZE = 18;
    for (let step = 0; step < 60; step++) {
        let moved = false;
        for (let i = 0; i < nodes.length; i++) {
            const a = nodes[i];
            for (let j = i + 1; j < nodes.length; j++) {
                const b = nodes[j];
                const need = (a.size + b.size) / 2 + 4.5;
                const dx = b.x - a.x, dy = b.y - a.y;
                const dist = Math.hypot(dx, dy) || 0.01;
                if (dist >= need) continue;
                const push = (need - dist) / 2;
                a.x -= dx / dist * push; a.y -= dy / dist * push;
                b.x += dx / dist * push; b.y += dy / dist * push;
                moved = true;
            }
            const cx = a.x - 50, cy = a.y - 50;
            const cd = Math.hypot(cx, cy) || 0.01;
            const minC = (CENTER_SIZE + a.size) / 2 + 5;
            if (cd < minC) { a.x = 50 + cx / cd * minC; a.y = 50 + cy / cd * minC; moved = true; }
            const half = a.size / 2 + 1;
            a.x = Math.min(100 - half, Math.max(half, a.x));
            a.y = Math.min(100 - half - 5, Math.max(half, a.y)); // altta başlık yazısına yer
        }
        if (!moved) break;
    }
}

// =====================================================================
// Çizim
// =====================================================================
function currentMapStep() {
    return mapView && mapView.trail[mapView.index];
}

function mapVisibleTypes(node) {
    return node.types.filter(t => !mapView.hidden.has(t));
}

function mapCenterTitle(graphOrStart) {
    const c = graphOrStart.center || graphOrStart;
    return c.type === 'topic' ? c.label : c.rec.title;
}

function renderMap() {
    const modal = document.getElementById('mapModal');
    if (!modal || !mapView) return;
    const step = currentMapStep();
    const title = document.getElementById('mapTitle');
    const graph = step && step.graph;
    if (title) {
        title.textContent = graph
            ? (graph.center.type === 'topic' ? `"${graph.center.label}" konusundan ${graph.nodes.length} yapım` : `"${graph.center.rec.title}" çevresinde ${graph.nodes.length} bağlantı`)
            : mapStepTitle(step);
    }
    renderMapTrail();
    renderMapTools();
    renderMapStage();
    renderMapPanel();
}

function mapStepTitle(step) {
    if (!step) return '';
    return step.start.type === 'topic' ? `"${step.start.query}" konusu` : `"${step.start.rec.title}"`;
}

function mapOrb(rec, cls = '') {
    const poster = safeUrl(rec && rec.poster);
    return `<span class="cm-orb ${cls}">${poster ? `<img src="${esc(poster)}" alt="" loading="lazy" data-drop-on-error>` : `<i class="fas ${rec && rec.kind === 'series' ? 'fa-tv' : 'fa-film'}"></i>`}</span>`;
}

function renderMapTrail() {
    const el = document.getElementById('mapTrail');
    if (!el) return;
    if (mapView.trail.length < 2) {
        el.innerHTML = '<span class="cm-trail-hint"><i class="fas fa-route"></i> Bir yapıma dokunup "Buradan dallan" dedikçe izlediğin zincir burada birikir.</span>';
        return;
    }
    el.innerHTML = mapView.trail.map((step, i) => {
        const via = step.via ? `<span class="cm-trail-link is-${esc(step.via)}" title="${esc(MAP_REASONS[step.via].label)}"><i class="fas ${MAP_REASONS[step.via].icon}"></i><span>${esc(MAP_REASONS[step.via].short)}</span></span>` : '';
        const isTopic = step.start.type === 'topic';
        return `${via}<button type="button" class="cm-step${i === mapView.index ? ' is-current' : ''}" data-map-step="${i}" aria-current="${i === mapView.index}" title="${esc(isTopic ? step.start.query : step.start.rec.title)}">
            ${isTopic ? '<span class="cm-orb cm-orb--topic"><i class="fas fa-hashtag"></i></span>' : mapOrb(step.start.rec)}
            <span class="cm-step-name">${esc(isTopic ? step.start.query : step.start.rec.title)}</span>
        </button>`;
    }).join('');
    const current = el.querySelector('.is-current');
    if (current && current.scrollIntoView) current.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function renderMapTools() {
    const el = document.getElementById('mapTools');
    if (!el) return;
    const graph = currentMapStep() && currentMapStep().graph;
    if (!graph || !graph.nodes.length) { el.innerHTML = ''; return; }
    const counts = {};
    graph.nodes.forEach(n => n.types.forEach(t => { counts[t] = (counts[t] || 0) + 1; }));
    const filters = MAP_TYPE_ORDER.filter(t => counts[t]).map(t => {
        const on = !mapView.hidden.has(t);
        return `<button type="button" class="cm-filter is-${t}${on ? ' is-on' : ''}" data-map-filter="${t}" aria-pressed="${on}" title="${esc(MAP_REASONS[t].hint)}. Gizlemek ya da göstermek için dokun.">
            <span class="cm-dot" aria-hidden="true"></span>${esc(MAP_REASONS[t].label)} <b>${counts[t]}</b></button>`;
    }).join('');
    el.innerHTML = `
        <div class="cm-filters" role="group" aria-label="Bağ türleri">${filters}</div>
        <div class="cm-legend">
            <span><i class="cm-ring is-watched"></i>İzledin</span>
            <span><i class="cm-ring is-listed"></i>Listende</span>
            <span><i class="cm-ring is-new"></i>Yeni</span>
            <span class="cm-legend-size" title="Paylaşılan her kişi, tema ve ülke bir bağdır"><i class="cm-size"></i>Büyük daire ve içindeki sayı: kaç ortak bağı olduğu</span>
        </div>`;
}

// İplik: merkezden düğüme hafif kavisli yol; aynı düğüme birden çok bağ varsa iplikler yan yana açılır
function mapThreadPath(node, index, count) {
    const dx = node.x - 50, dy = node.y - 50;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const bend = 3 + (index - (count - 1) / 2) * 3.2;
    const cx = 50 + dx / 2 + nx * bend, cy = 50 + dy / 2 + ny * bend;
    // Yazı ipliğin ortasına (eğrinin t=0.5 noktası) konur
    const mx = 0.25 * 50 + 0.5 * cx + 0.25 * node.x, my = 0.25 * 50 + 0.5 * cy + 0.25 * node.y;
    return { d: `M50 50 Q${cx.toFixed(2)} ${cy.toFixed(2)} ${node.x.toFixed(2)} ${node.y.toFixed(2)}`, mx, my };
}

function renderMapStage() {
    const el = document.getElementById('mapStage');
    if (!el) return;
    const step = currentMapStep();
    if (!step) { el.innerHTML = ''; return; }
    const centerHtml = mapCenterHtml(step);
    if (!step.graph) {
        el.innerHTML = `<div class="cm-sky${step.error ? '' : ' is-loading'}">${centerHtml}
            <p class="cm-stage-note" aria-live="polite">${step.error ? esc(step.error) : `<i class="fas fa-spinner fa-spin mr-1"></i>${esc(step.status || 'Bağlar aranıyor')}...`}</p></div>`;
        return;
    }
    const graph = step.graph;
    if (!graph.nodes.length) {
        el.innerHTML = `<div class="cm-sky">${centerHtml}<p class="cm-stage-note">Bu yapım için bağ bulunamadı. TMDB'de kadrosu ve temaları az olan yapımlarda bu olabilir.</p></div>`;
        return;
    }
    const selected = mapView.selected;
    const threads = [];
    const labels = [];
    graph.nodes.forEach(node => {
        const types = mapVisibleTypes(node);
        types.forEach((t, i) => {
            const p = mapThreadPath(node, i, types.length);
            const on = node.key === selected;
            threads.push(`<path class="cm-thread is-${t}${on ? ' is-on' : ''}" d="${p.d}" style="--d:${(graph.nodes.indexOf(node) * 40)}ms"></path>`);
            if (on) labels.push(`<span class="cm-thread-label is-${t}" style="left:${p.mx.toFixed(2)}%;top:${p.my.toFixed(2)}%">${esc(MAP_REASONS[t].short)}</span>`);
        });
    });
    const nodes = graph.nodes.map((node, i) => {
        const visible = mapVisibleTypes(node).length > 0;
        const { state, text } = mapListState(node.rec);
        recsIndex.set(node.key, node.rec);
        const reasonText = node.types.map(t => MAP_REASONS[t].label).join(', ');
        return `<button type="button" class="cm-node is-${state} is-${node.primary}${node.bonds >= 2 ? ' is-strong' : ''}${node.key === selected ? ' is-selected' : ''}${visible ? '' : ' is-hidden'}"
                data-map-node="${esc(node.key)}" style="--x:${node.x.toFixed(2)};--y:${node.y.toFixed(2)};--s:${node.size};--d:${120 + i * 45}ms"
                aria-pressed="${node.key === selected}" ${visible ? '' : 'tabindex="-1" aria-hidden="true"'}
                title="${esc(node.rec.title)}${node.rec.year ? ' (' + esc(node.rec.year) + ')' : ''}: ${esc(reasonText)} · ${esc(text)}">
            ${mapOrb(node.rec)}
            ${node.bonds >= 2 ? `<span class="cm-bonds" aria-label="${node.bonds} ortak bağ">${node.bonds}</span>` : ''}
            <span class="cm-cap">${esc(node.rec.title)}</span>
        </button>`;
    }).join('');
    // Aynı harita yeniden çiziliyorsa (seçim, süzgeç, listeye ekleme) giriş animasyonu tekrar oynamaz
    const settled = mapView.drawnKey === graph.key;
    mapView.drawnKey = graph.key;
    el.innerHTML = `
        <div class="cm-sky${selected ? ' has-selection' : ''}${settled ? ' is-settled' : ''}" data-map-sky>
            <svg class="cm-threads" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${threads.join('')}</svg>
            ${centerHtml}
            ${nodes}
            ${labels.join('')}
        </div>`;
}

function mapCenterHtml(step) {
    if (step.start.type === 'topic') {
        const label = step.graph ? step.graph.center.label : step.start.query;
        return `<div class="cm-center cm-center--topic"><span class="cm-orb cm-orb--topic"><i class="fas fa-hashtag"></i></span><span class="cm-cap">${esc(label)}</span></div>`;
    }
    const rec = step.start.rec;
    const { state } = mapListState(rec);
    return `<div class="cm-center is-${state}">${mapOrb(rec)}<span class="cm-cap">${esc(rec.title)}${rec.year ? ` <small>${esc(rec.year)}</small>` : ''}</span></div>`;
}

function mapReasonItems(node, graph) {
    const l = node.links;
    const centerName = graph.center.type === 'topic' ? graph.center.label : graph.center.rec.title;
    const items = [];
    if (l.creator.length) {
        items.push({ type: 'creator', head: MAP_REASONS.creator.label,
            text: `"${centerName}" ile "${node.rec.title}" yapımlarının ikisinde de ${mapJoinNames(l.creator)} imzası var.` });
    }
    if (l.cast.length) {
        items.push({ type: 'cast', head: `${l.cast.length} ortak oyuncu`,
            text: l.cast.map(c => `${c.name}${c.there ? ` (burada ${c.there})` : ''}`).join(' · ') });
    }
    if (l.theme.length) {
        const total = graph.center.type === 'topic' ? graph.center.parts.filter(p => p.type === 'keyword').length : graph.themeCount;
        items.push({ type: 'theme', head: total ? `${l.theme.length}/${total} ortak tema` : `${l.theme.length} ortak tema`,
            text: l.theme.join(' · '),
            hint: graph.center.type === 'topic' ? 'Yazdığın konulardan bunları taşıyor' : `"${centerName}" yapımının TMDB temalarından bunları paylaşıyor` });
    }
    if (l.similar) items.push({ type: 'similar', head: MAP_REASONS.similar.label, text: `TMDB'de "${centerName}" sevenlerin sık izledikleri arasında.` });
    if (l.country.length) items.push({ type: 'country', head: MAP_REASONS.country.label, text: l.country.join(', ') });
    return items;
}

function mapActionsHtml(node) {
    const { item } = mapListState(node.rec);
    const key = node.key;
    const queued = !item && isQueued(node.rec);
    return `
        <button type="button" class="btn btn-primary btn-sm" data-map-expand="${esc(key)}"><i class="fas fa-code-branch mr-1"></i>Buradan dallan</button>
        ${item
            ? `<button type="button" class="btn btn-secondary btn-sm" data-go-card="${node.rec.kind}:${esc(item.id)}"><i class="fas fa-circle-info mr-1"></i>Listendekini aç</button>`
            : `<button type="button" class="btn btn-secondary btn-sm" data-rec-add="${esc(key)}"><i class="fas fa-plus mr-1"></i>Listeme ekle</button>
               <button type="button" class="btn btn-secondary btn-sm rec-queue${queued ? ' is-queued' : ''}" data-rec-queue="${esc(key)}" title="${queued ? 'Sonra izle kuyruğundan çıkar' : 'Sonra izle kuyruğuna ekle'}" aria-pressed="${queued}"><i class="fas fa-bookmark"></i></button>`}
        <button type="button" class="btn btn-secondary btn-sm" data-rec-trailer="${esc(key)}" title="Fragmanı izle" aria-label="${esc(node.rec.title)} fragmanını izle"><i class="fas fa-play"></i></button>`;
}

function renderMapPanel() {
    const el = document.getElementById('mapPanel');
    if (!el) return;
    const step = currentMapStep();
    const graph = step && step.graph;
    if (!graph) {
        el.innerHTML = step && step.error ? '' : `<p class="cm-panel-note">Bağlar bulunuyor. Yaratıcıların işleri, ortak temalar ve oyuncuların diğer yapımları birlikte taranır; ilk açılış birkaç saniye sürebilir, sonraki açılışlar önbellekten gelir.</p>`;
        return;
    }
    const node = graph.nodes.find(n => n.key === mapView.selected);
    el.innerHTML = node ? mapNodePanelHtml(node, graph) : mapSummaryPanelHtml(graph);
}

function mapNodePanelHtml(node, graph) {
    const rec = node.rec;
    const { state, text } = mapListState(rec);
    const meta = [mapTypeLabel(rec.kind), rec.year, rec.vote ? `TMDB ${rec.vote}` : ''].filter(Boolean).join(' · ');
    return `
        <div class="cm-panel-head">
            ${mapOrb(rec, 'cm-orb--poster')}
            <div>
                <h3 class="cm-panel-title">${esc(rec.title)}</h3>
                <p class="cm-panel-meta">${esc(meta)}</p>
                <span class="cm-state is-${state}">${esc(text)}</span>
            </div>
            <button type="button" class="cm-panel-close" data-map-node="${esc(node.key)}" aria-label="Seçimi kaldır">&times;</button>
        </div>
        <h4 class="cm-panel-section">Neden bağlantılı? <span>${node.bonds} ortak bağ</span></h4>
        <ul class="cm-reasons">
            ${mapReasonItems(node, graph).map(r => `
                <li class="is-${r.type}">
                    <i class="fas ${MAP_REASONS[r.type].icon}" aria-hidden="true"></i>
                    <div><b>${esc(r.head)}</b><span>${esc(r.text)}</span>${r.hint ? `<small>${esc(r.hint)}</small>` : ''}</div>
                </li>`).join('')}
        </ul>
        ${rec.overview ? `<p class="cm-overview">${esc(rec.overview)}</p>` : ''}
        <div class="cm-actions">${mapActionsHtml(node)}</div>`;
}

function mapSummaryPanelHtml(graph) {
    const name = mapCenterTitle(graph);
    if (!graph.nodes.length) return '';
    const counts = MAP_TYPE_ORDER.map(t => [t, graph.nodes.filter(n => n.types.includes(t)).length]).filter(([, c]) => c);
    // En güçlü bağ: henüz izlemediklerin arasından en çok ortak bağı olan
    const fresh = graph.nodes.filter(n => mapListState(n.rec).state !== 'watched');
    const best = (fresh.length ? fresh : graph.nodes).slice().sort((a, b) => b.bonds - a.bonds || b.weight - a.weight)[0];
    return `
        <p class="cm-eyebrow">${graph.center.type === 'topic' ? 'Konu' : 'Merkez'}</p>
        <h3 class="cm-panel-title">${esc(name)}</h3>
        <ul class="cm-counts">
            ${counts.map(([t, c]) => `<li class="is-${t}"><span class="cm-dot" aria-hidden="true"></span><b>${c}</b><div><strong>${esc(MAP_REASONS[t].label)}</strong><small>${esc(MAP_REASONS[t].hint)}</small></div></li>`).join('')}
        </ul>
        ${graph.center.missing && graph.center.missing.length ? `<p class="cm-panel-note">TMDB'de karşılığı bulunamayan: ${esc(graph.center.missing.join(', '))}. TMDB temaları İngilizcedir; İngilizcesini yazmayı dene.</p>` : ''}
        ${best ? `
        <button type="button" class="cm-best" data-map-node="${esc(best.key)}">
            ${mapOrb(best.rec)}
            <span><small>${graph.center.type === 'topic' ? 'Konuya en çok uyan' : `"${esc(name)}" sevdiysen önce bunu dene`}</small><b>${esc(best.rec.title)}</b><em>${best.bonds} ortak bağ · ${esc(best.types.map(t => MAP_REASONS[t].short).join(', '))}</em></span>
            <i class="fas fa-chevron-right" aria-hidden="true"></i>
        </button>` : ''}
        <p class="cm-panel-note">Bir daireye dokun: neden bağlantılı olduğunu gör, listene ekle ya da oradan dallan. Sayılar haritadaki yapımlar içindir; bir yapımın birden çok bağı olabilir.</p>`;
}

// =====================================================================
// Akış: aç, dallan, geri dön
// =====================================================================
async function loadMapStep(step) {
    const view = mapView;
    const cacheKey = step.start.type === 'topic' ? 'q:' + normalizeTitle(step.start.query) : 'title:' + recKey(step.start.rec.kind, step.start.rec.id);
    if (mapGraphs.has(cacheKey)) { step.graph = mapGraphs.get(cacheKey); return; }
    const onStep = text => { if (mapView !== view) return; step.status = text; if (currentMapStep() === step) renderMapStage(); };
    try {
        const graph = step.start.type === 'topic'
            ? await buildTopicGraph(step.start.query, onStep)
            : await buildTitleGraph(step.start.rec, onStep);
        mapGraphs.set(cacheKey, graph);
        step.graph = graph;
    } catch (err) {
        step.error = err.message;
    }
}

async function showMapStep(index) {
    if (!mapView) return;
    mapView.index = index;
    mapView.selected = null;
    mapView.drawnKey = null;
    const step = currentMapStep();
    renderMap();
    const content = document.querySelector('#mapModal .modal-content');
    if (content) content.scrollTop = 0;
    if (step.graph || step.error) return;
    await loadMapStep(step);
    if (mapView && currentMapStep() === step) renderMap();
}

function openConnectionMap(start) {
    const modal = document.getElementById('mapModal');
    if (!modal) return;
    closeAllModals();
    mapView = { trail: [{ start, graph: null, via: null }], index: 0, selected: null, hidden: new Set() };
    openModal(modal);
    if (!hasTmdbKey()) {
        mapView.trail[0].error = 'Bağlantı haritası için TMDB anahtarı gerekli. Sağ üstteki ⚙ Ayarlar\'dan ekleyebilirsin.';
        renderMap();
        return Promise.resolve();
    }
    return showMapStep(0);
}

function mapExpand(key) {
    const graph = currentMapStep() && currentMapStep().graph;
    const node = graph && graph.nodes.find(n => n.key === key);
    if (!node) return;
    // Geçmişteki bir adımdan dallanılırsa sonrası yeni dalla değişir
    mapView.trail = mapView.trail.slice(0, mapView.index + 1);
    mapView.trail.push({ start: { type: 'title', rec: node.rec }, graph: null, via: node.primary });
    return showMapStep(mapView.trail.length - 1);
}

// Listedeki bir yapımdan başlat (detay penceresi, benzerler penceresi, Keşfet önerileri)
async function openMapForItem(kind, id) {
    const list = kind === 'series' ? seriesData : moviesData;
    const item = list.find(x => String(x.id) === String(id));
    if (!item) return;
    if (!hasTmdbKey()) return openConnectionMap({ type: 'title', rec: { kind, id: 0, title: item.name, poster: item.imageUrl } });
    let tmdbId = null;
    try { tmdbId = await resolveTmdbId(kind, item); } catch (err) { showToast(err.message); return; }
    if (!tmdbId) { showToast(`"${item.name}" TMDB'de bulunamadı. Düzenle ekranındaki ✨ ile doğru yapımı seçersen harita çalışır.`); return; }
    const year = String(item.releaseDate || item.firstAirDate || '').slice(0, 4);
    return openConnectionMap({ type: 'title', rec: { kind, id: tmdbId, title: item.name, originalTitle: item.originalName || '', year,
        poster: item.imageUrl || '', overview: item.description || '', vote: null, voteCount: 0, genres: [] } });
}

// =====================================================================
// Keşfet sekmesindeki başlatma kutusu
// =====================================================================
function renderMapStartSuggest() {
    const box = document.getElementById('mapStartSuggest');
    const input = document.getElementById('mapStartInput');
    if (!box || !input) return;
    document.querySelectorAll('[data-map-mode]').forEach(btn => {
        const on = btn.getAttribute('data-map-mode') === mapStartMode;
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-pressed', String(on));
    });
    input.placeholder = mapStartMode === 'topic' ? 'Örn. zaman yolculuğu + Almanya + gizem' : 'Bir dizi ya da film adı yaz...';
    input.setAttribute('aria-label', mapStartMode === 'topic' ? 'Konu yaz' : 'Dizi ya da film adı yaz');
    const query = input.value.trim();
    if (mapStartMode === 'topic') {
        box.innerHTML = `<span class="cm-suggest-label">Konuları + ile birleştir; ülke de yazabilirsin (Almanya, Kore, Türkiye).</span>
            ${MAP_TOPIC_EXAMPLES.map(t => `<button type="button" class="theme-chip" data-map-topic="${esc(t)}"><i class="fas fa-hashtag"></i> ${esc(t)}</button>`).join('')}`;
        return;
    }
    if (!query) {
        const seeds = pickSeedItems().slice(0, 8);
        box.innerHTML = seeds.length
            ? `<span class="cm-suggest-label">Listenden başla:</span>${seeds.map(s => mapPickHtml({ kind: s.kind, title: s.item.name, poster: s.item.imageUrl, year: '' }, `data-map-item="${s.kind}:${esc(s.item.id)}"`)).join('')}`
            : '<span class="cm-suggest-label">Bir yapım adı yaz; örneğin "Dark".</span>';
        return;
    }
    const q = normalizeTitle(query);
    const own = [...seriesData.map(s => ['series', s]), ...moviesData.map(m => ['movie', m])]
        .filter(([, it]) => normalizeTitle(it.name).includes(q)).slice(0, 4);
    box.innerHTML = (own.length ? `<span class="cm-suggest-label">Listende:</span>${own.map(([kind, it]) => mapPickHtml({ kind, title: it.name, poster: it.imageUrl }, `data-map-item="${kind}:${esc(it.id)}"`)).join('')}` : '')
        + '<span class="cm-suggest-tmdb" id="mapStartTmdb"></span>';
    clearTimeout(mapSearchTimer);
    if (!hasTmdbKey()) { document.getElementById('mapStartTmdb').innerHTML = '<span class="cm-suggest-label">TMDB\'de aramak için Ayarlar\'dan anahtar ekle.</span>'; return; }
    const token = ++mapSearchToken;
    mapSearchTimer = setTimeout(() => searchMapStart(query, token), MAP_SEARCH_DELAY);
}

function mapPickHtml(rec, attrs) {
    return `<button type="button" class="cm-pick" ${attrs} title="${esc(rec.title)}: bağlantı haritasını aç">
        ${mapOrb(rec)}<span><b>${esc(rec.title)}</b><small>${esc([mapTypeLabel(rec.kind), rec.year].filter(Boolean).join(' · '))}</small></span></button>`;
}

async function searchMapStart(query, token) {
    const host = document.getElementById('mapStartTmdb');
    if (!host) return;
    host.innerHTML = '<span class="cm-suggest-label"><i class="fas fa-spinner fa-spin mr-1"></i>TMDB\'de aranıyor...</span>';
    const settled = await Promise.allSettled([searchTitles('series', query), searchTitles('movie', query)]);
    if (token !== mapSearchToken) return;
    const results = [];
    const lists = settled.map((r, i) => (r.status === 'fulfilled' ? r.value : []).filter(x => x.source === 'tmdb').slice(0, 4)
        .map(x => ({ kind: i === 0 ? 'series' : 'movie', id: x.id, title: x.title, originalTitle: x.originalTitle, year: x.year, poster: x.poster, overview: x.overview })));
    for (let i = 0; i < 4; i++) lists.forEach(l => { if (l[i]) results.push(l[i]); });
    const target = document.getElementById('mapStartTmdb');
    if (!target) return;
    if (!results.length) {
        const failed = settled.find(r => r.status === 'rejected');
        target.innerHTML = `<span class="cm-suggest-label">${failed ? esc(failed.reason.message) : 'TMDB\'de bulunamadı.'}</span>`;
        return;
    }
    results.forEach(r => recsIndex.set(recKey(r.kind, r.id), r));
    target.innerHTML = `<span class="cm-suggest-label">TMDB'de:</span>${results.map(r => mapPickHtml(r, `data-map-rec="${esc(recKey(r.kind, r.id))}"`)).join('')}`;
}

function submitMapStart(e) {
    e.preventDefault();
    const input = document.getElementById('mapStartInput');
    const query = input ? input.value.trim() : '';
    if (!query) { if (input) input.focus(); return; }
    if (mapStartMode === 'topic') { openConnectionMap({ type: 'topic', query }); return; }
    // Yapım modunda Enter: ilk öneriyi aç
    const first = document.querySelector('#mapStartSuggest [data-map-item], #mapStartSuggest [data-map-rec]');
    if (first) first.click();
}

// =====================================================================
// Kurulum
// =====================================================================
function setupConnections() {
    const modal = document.getElementById('mapModal');
    if (!modal) return;
    document.getElementById('closeMapModal').addEventListener('click', () => closeModal(modal));
    // Listeye eklenince (form kapanıp pencere geri gelince) halkaların rengi ve düğmeler güncellenir
    registerModalRefresh('mapModal', () => renderMap());
    const form = document.getElementById('mapStartForm');
    const input = document.getElementById('mapStartInput');
    if (form) form.addEventListener('submit', submitMapStart);
    if (input) input.addEventListener('input', renderMapStartSuggest);
    renderMapStartSuggest();

    document.addEventListener('click', e => {
        const target = e.target;
        if (!(target instanceof Element)) return;
        const attr = name => { const el = target.closest(`[${name}]`); return el ? el.getAttribute(name) : null; };

        const mode = attr('data-map-mode');
        if (mode) { mapStartMode = mode; renderMapStartSuggest(); if (input) input.focus(); return; }
        const topic = attr('data-map-topic');
        if (topic) { if (input) input.value = topic; openConnectionMap({ type: 'topic', query: topic }); return; }
        const item = attr('data-map-item');
        if (item) { const [kind, ...rest] = item.split(':'); openMapForItem(kind, rest.join(':')); return; }
        const recAttr = attr('data-map-rec');
        if (recAttr) { const rec = recsIndex.get(recAttr); if (rec) openConnectionMap({ type: 'title', rec }); return; }
        if (target.closest('#recsModalMap') && themeExplorer) { openMapForItem(themeExplorer.kind, themeExplorer.itemId); return; }

        if (!mapView || !target.closest('#mapModal')) return;
        const nodeKey = attr('data-map-node');
        if (nodeKey) {
            mapView.selected = mapView.selected === nodeKey ? null : nodeKey;
            renderMapStage();
            renderMapPanel();
            // Yeniden çizimden sonra klavye odağı seçilen dairede kalsın
            const again = mapView.selected && document.querySelector(`#mapStage [data-map-node="${mapView.selected}"]`);
            if (again && again.focus) again.focus({ preventScroll: true });
            // Dar ekranda bilgi kartı haritanın altında: görünür olsun
            const panel = document.getElementById('mapPanel');
            if (mapView.selected && panel && window.matchMedia && window.matchMedia('(max-width: 860px)').matches && panel.scrollIntoView) {
                panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }
            return;
        }
        const expand = attr('data-map-expand');
        if (expand) { mapExpand(expand); return; }
        const stepIndex = attr('data-map-step');
        if (stepIndex != null) { showMapStep(Number(stepIndex)); return; }
        const filter = attr('data-map-filter');
        if (filter) {
            if (mapView.hidden.has(filter)) mapView.hidden.delete(filter); else mapView.hidden.add(filter);
            const graph = currentMapStep().graph;
            const sel = graph && graph.nodes.find(n => n.key === mapView.selected);
            if (sel && !mapVisibleTypes(sel).length) mapView.selected = null;
            renderMap();
            return;
        }
        // Boş yere dokununca seçim kalkar
        if (target.hasAttribute('data-map-sky') && mapView.selected) { mapView.selected = null; renderMapStage(); renderMapPanel(); }
    });
}
