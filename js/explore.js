// İzlek — Özel kategoriler: ruh hâli, dönem, özel gün, ülke ve kendi kategorilerin.
// Dosyalar index.html içindeki sırayla, aynı global kapsamda yüklenir.
//
// Kategori alanları: kw (TMDB anahtar kelime adları, herhangi biri yeter), c (ülke ya da ülkeler), g (tür numaraları),
// from/to (yıl), min (en düşük puan), votes/maxVotes (oy sayısı), maxRuntime (dk). movie / tv o tür için farkları,
// false ise o türün hiç aranmayacağını söyler. plus: sonuçlara eklenen ek sorgular.
// Anahtar kelime numaraları çalışma anında adla bulunur (keywordIds önbelleği).

const DISCOVER_SETS_KEY = 'discoverSets';
const EXPLORE_VERSION = 1; // kategori tanımları değişince artır: eski sonuçlar kullanılmasın
const EXPLORE_TTL = 3 * DAY_MS;
const KEYWORD_TTL = 60 * DAY_MS;
const EXPLORE_GROUPS = [
    { id: 'mood', name: 'Ruh hâline göre', icon: 'fa-masks-theater' },
    { id: 'era', name: 'Dönem ve tarih', icon: 'fa-landmark' },
    { id: 'day', name: 'Özel günler', icon: 'fa-gift' },
    { id: 'land', name: 'Ülke sinemaları', icon: 'fa-earth-europe' },
    { id: 'theme', name: 'Konular', icon: 'fa-hashtag' },
    { id: 'mine', name: 'Seninkiler', icon: 'fa-user-pen' }
];
const EXPLORE_SETS = [
    // Ruh hâli
    { id: 'mind', group: 'mood', name: 'Beyin yakan', icon: 'fa-brain', hue: 275, desc: 'Gerçekliği, zamanı ve hafızayı sorgulatanlar', also: 'kafa karıştıran zihin mind fuck', kw: ['mindfuck', 'time loop', 'time paradox', 'alternate reality', 'parallel universe', 'simulated reality', 'surrealism', 'nonlinear timeline'], min: 6.5 },
    { id: 'twist', group: 'mood', name: 'Beklenmedik son', icon: 'fa-shuffle', hue: 345, desc: 'Finali ters köşe yapanlar', also: 'ters köşe sürpriz son şaşırtan final', kw: ['plot twist', 'twist ending', 'surprise ending', 'twist'], min: 6.5 },
    { id: 'dark', group: 'mood', name: 'Karanlık ve gizemli', icon: 'fa-moon', hue: 225, desc: 'Gizem ile suç ve gerilimin buluştuğu yapımlar', also: 'kasvetli gizem karanlık', min: 7, movie: { g: '9648,53' }, tv: { g: '9648,80' } },
    { id: 'truth', group: 'mood', name: 'Gerçek olaylardan', icon: 'fa-newspaper', hue: 30, desc: 'Yaşanmış hikâyelerden uyarlananlar', also: 'gerçek hikaye yaşanmış', kw: ['based on true story'], min: 6.5 },
    { id: 'think', group: 'mood', name: 'Felsefi ve düşündürücü', icon: 'fa-infinity', hue: 195, desc: 'Bittikten sonra da aklında kalanlar', also: 'felsefe varoluş derin anlamlı', kw: ['philosophy', 'philosophical', 'existentialism', 'meaning of life', 'existential crisis'], min: 6.5 },
    { id: 'pace', group: 'mood', name: 'Temposu yüksek', icon: 'fa-bolt', hue: 15, desc: 'Nefes aldırmayan aksiyon ve gerilim', also: 'sürükleyici aksiyon hızlı heyecanlı', min: 7, votes: 300, movie: { g: '28,53' }, tv: { g: '10759,80' } },
    { id: 'space', group: 'mood', name: 'Uzay ve bilim kurgu', icon: 'fa-user-astronaut', hue: 210, desc: 'Yıldızlararası yolculuklar, uzak gelecek', also: 'bilimkurgu gezegen yıldız galaksi', kw: ['space', 'outer space', 'space travel', 'spacecraft', 'space opera', 'space colony'], min: 6.5 },
    { id: 'hidden', group: 'mood', name: 'Az bilinen cevherler', icon: 'fa-gem', hue: 160, desc: 'Puanı yüksek ama az kişinin izledikleri', also: 'keşfedilmemiş başyapıt gizli kalmış', min: 7.5, votes: 60, maxVotes: 700, sort: 'top' },
    { id: 'laugh', group: 'mood', name: 'Kafa dağıtmalık', icon: 'fa-face-laugh-beam', hue: 45, desc: 'Kısa ve neşeli komediler', also: 'komedi eğlenceli hafif gülmek komik', min: 6.8, votes: 200, g: '35', movie: { maxRuntime: 110 } },
    { id: 'warm', group: 'mood', name: 'İç ısıtan', icon: 'fa-mug-hot', hue: 25, desc: 'Dostluk, aile ve umut hikâyeleri', also: 'sıcacık umut feel good mutlu duygusal', kw: ['feel good', 'feel-good', 'heartwarming', 'healing'], min: 6.5 },
    // Dönem ve tarih
    { id: 'korea', group: 'era', name: 'Kore tarihi dönem', icon: 'fa-torii-gate', hue: 350, desc: 'Joseon ve Goryeo sarayları, sageuk dizileri', also: 'güney kore saray joseon goryeo sageuk kral kostümlü', c: 'KR', kw: ['joseon dynasty', 'sageuk', 'goryeo dynasty', 'goryeo', 'korean history', 'historical drama', 'period drama'], plus: [{ kind: 'movie', c: 'KR', g: '36' }] },
    { id: 'ottoman', group: 'era', name: 'Osmanlı ve Türk tarihi', icon: 'fa-mosque', hue: 5, desc: 'Osmanlı, Selçuklu ve Kurtuluş Savaşı', also: 'türk tarih padişah selçuklu kurtuluş savaşı dönem', kw: ['ottoman empire', 'ottoman', 'turkish history', 'turkish war of independence', 'seljuk'], plus: [{ kind: 'movie', c: 'TR', g: '36' }] },
    { id: 'japan-era', group: 'era', name: 'Samuray ve Japon tarihi', icon: 'fa-khanda', hue: 355, desc: 'Edo dönemi, şogunlar ve kılıç ustaları', also: 'japonya samurai şogun edo dönem', kw: ['samurai', 'edo period', 'feudal japan', 'shogun', 'jidaigeki'] },
    { id: 'china-era', group: 'era', name: 'Çin sarayı ve wuxia', icon: 'fa-dragon', hue: 40, desc: 'Hanedan entrikaları, kılıçlı efsaneler', also: 'çin tarihi hanedan wuxia dönem saray', kw: ['wuxia', 'imperial china', 'ancient china', 'tang dynasty', 'qing dynasty', 'ming dynasty'] },
    { id: 'ancient', group: 'era', name: 'Antik çağ', icon: 'fa-landmark-dome', hue: 35, desc: 'Roma, Yunan ve Mısır', also: 'roma yunan mısır firavun gladyatör eski çağ tarih', kw: ['ancient rome', 'ancient greece', 'ancient egypt', 'roman empire', 'gladiator'] },
    { id: 'medieval', group: 'era', name: 'Orta Çağ ve Vikingler', icon: 'fa-shield-halved', hue: 205, desc: 'Şövalyeler, kaleler, kuzey denizleri', also: 'ortaçağ şövalye viking kale tarih dönem', kw: ['middle ages', 'medieval', 'viking', 'knight', 'crusades'] },
    { id: 'ww2', group: 'era', name: '2. Dünya Savaşı', icon: 'fa-person-military-rifle', hue: 85, desc: 'Cepheler, direniş ve savaşın gölgesi', also: 'ikinci dünya savaşı nazi savaş tarih', kw: ['world war ii'], min: 6.5 },
    { id: 'coldwar', group: 'era', name: 'Soğuk Savaş ve casuslar', icon: 'fa-user-secret', hue: 200, desc: 'Çift taraflı ajanlar, gizli dosyalar', also: 'casusluk ajan kgb cia soğuk savaş', kw: ['cold war', 'espionage'], min: 6.5 },
    { id: 'secret-history', group: 'era', name: 'Gizli tarih ve kayıp uygarlıklar', icon: 'fa-eye', hue: 170, desc: 'Gizli örgütler, kayıp şehirler, eski sırlar', also: 'gizlenen tarih illuminati tapınak şövalyeleri atlantis örgüt komplo antik', kw: ['secret society', 'lost civilization', 'ancient civilization', 'atlantis', 'knights templar', 'illuminati', 'archaeology', 'ancient astronaut'] },
    { id: 'myth', group: 'era', name: 'Mitoloji ve efsaneler', icon: 'fa-hammer', hue: 50, desc: 'Tanrılar, destanlar ve kahramanlar', also: 'mitolojik tanrı efsane destan iskandinav yunan', kw: ['mythology', 'greek mythology', 'norse mythology', 'egyptian mythology', 'folklore', 'mythical creature'] },
    { id: 'victorian', group: 'era', name: 'Kostümlü Avrupa dönemi', icon: 'fa-hat-cowboy', hue: 320, desc: 'Balolar, malikâneler, 18. ve 19. yüzyıl', also: 'viktorya dönem ingiltere kostümlü malikane', kw: ['victorian era', 'victorian england', 'regency era', 'costume drama', '19th century', '18th century'], c: ['GB', 'FR'] },
    // Özel günler
    { id: 'newyear', group: 'day', name: 'Yılbaşı özel', icon: 'fa-snowflake', hue: 150, desc: 'Kar, ışıklar ve yeni yıl hikâyeleri', also: 'yeni yıl noel christmas kış kar', season: ['12-01', '01-07'], kw: ['christmas', "new year's eve", 'new year', 'christmas party', 'santa claus'], min: 6 },
    { id: 'valentine', group: 'day', name: 'Sevgililer Günü', icon: 'fa-heart', hue: 340, desc: 'Birlikte izlemelik aşk hikâyeleri', also: '14 şubat aşk romantik sevgili çift', season: ['02-01', '02-14'], min: 7, votes: 300, movie: { g: '10749' }, tv: { kw: ['romance', 'love', 'romantic comedy'], votes: 50 } },
    { id: 'halloween', group: 'day', name: 'Cadılar Bayramı', icon: 'fa-ghost', hue: 28, desc: 'Balkabakları, cadılar ve perili evler', also: 'halloween cadı perili korku ekim', season: ['10-15', '10-31'], kw: ['halloween', 'haunted house', 'witch'], min: 6 },
    { id: 'family', group: 'day', name: 'Bayramda ailece', icon: 'fa-people-roof', hue: 120, desc: 'Büyük küçük herkesin izleyebileceği filmler', also: 'aile çocuk bayram birlikte ramazan kurban', min: 7, votes: 500, movie: { g: '10751' }, tv: { g: '10751', votes: 100 } },
    { id: 'summer', group: 'day', name: 'Yaz akşamı', icon: 'fa-umbrella-beach', hue: 190, desc: 'Deniz, tatil ve yolculuk', also: 'tatil deniz plaj yaz yol', season: ['06-15', '08-31'], kw: ['summer', 'summer vacation', 'road trip', 'beach', 'vacation'], min: 6.5 },
    // Ülke sinemaları
    { id: 'yesilcam', group: 'land', name: 'Yeşilçam', icon: 'fa-film', hue: 0, desc: '1990 öncesi Türk sineması', also: 'eski türk filmi klasik nostalji kemal sunal', c: 'TR', to: 1990, votes: 3, tv: false },
    { id: 'tr-new', group: 'land', name: 'Yeni Türk yapımları', icon: 'fa-star-and-crescent', hue: 358, desc: '2015 sonrası yerli dizi ve filmler', also: 'yerli türk dizi film türkiye', c: 'TR', from: 2015, votes: 10, min: 6 },
    { id: 'kr-thriller', group: 'land', name: 'Kore gerilimi', icon: 'fa-user-ninja', hue: 330, desc: 'Sert, zeki ve sürprizli', also: 'güney kore suç gerilim polisiye', c: 'KR', min: 6.8, votes: 20, movie: { g: '53' }, tv: { g: '80' } },
    { id: 'kr-romance', group: 'land', name: 'Kore romantik', icon: 'fa-heart-pulse', hue: 325, desc: 'K-drama aşkları', also: 'güney kore aşk k-drama kdrama romantik komedi', c: 'KR', votes: 10, movie: { g: '10749' }, tv: { kw: ['romance', 'romantic comedy', 'love'] } },
    { id: 'anime', group: 'land', name: 'Anime', icon: 'fa-wand-sparkles', hue: 300, desc: 'Japon animasyon dizileri ve filmleri', also: 'japon animasyon manga', c: 'JP', g: '16', min: 7.2, votes: 100 },
    { id: 'nordic', group: 'land', name: 'İskandinav polisiyesi', icon: 'fa-icicles', hue: 205, desc: 'Soğuk coğrafya, karanlık suçlar', also: 'nordic noir isveç norveç danimarka izlanda finlandiya kuzey suç', c: ['SE', 'NO', 'DK', 'FI', 'IS'], g: '80', votes: 15, min: 6.3 },
    { id: 'spanish', group: 'land', name: 'İspanyol gerilimi', icon: 'fa-mask', hue: 10, desc: 'Ters köşeleriyle ünlü İspanyol yapımları', also: 'ispanya gerilim', c: 'ES', votes: 40, min: 6.3, movie: { g: '53' }, tv: { g: '80' } },
    { id: 'india', group: 'land', name: 'Hint sineması', icon: 'fa-music', hue: 32, desc: 'Bollywood ve ötesi', also: 'hindistan bollywood', c: 'IN', votes: 100, min: 7 },
    { id: 'iran', group: 'land', name: 'İran sineması', icon: 'fa-feather-pointed', hue: 140, desc: 'Sade, derin insan hikâyeleri', also: 'iran', c: 'IR', votes: 15, min: 6.8, tv: false },
    // Konular
    { id: 'heist', group: 'theme', name: 'Büyük soygun', icon: 'fa-vault', hue: 45, desc: 'Kusursuz planlar, beklenmedik aksilikler', also: 'banka hırsız plan', kw: ['heist', 'bank robbery', 'bank heist'], min: 6.3 },
    { id: 'court', group: 'theme', name: 'Mahkeme salonu', icon: 'fa-scale-balanced', hue: 30, desc: 'Davalar, avukatlar, adalet', also: 'avukat dava hukuk', kw: ['courtroom', 'courtroom drama', 'trial', 'lawyer'], min: 6.8 },
    { id: 'prison', group: 'theme', name: 'Hapishane', icon: 'fa-link-slash', hue: 215, desc: 'Kaçış planları ve içerideki hayat', also: 'kaçış mahkum cezaevi', kw: ['prison', 'prison escape'], min: 6.5 },
    { id: 'serial', group: 'theme', name: 'Seri katil peşinde', icon: 'fa-fingerprint', hue: 350, desc: 'Dedektif ile katilin satrancı', also: 'dedektif cinayet polisiye', kw: ['serial killer'], min: 6.8 },
    { id: 'end', group: 'theme', name: 'Kıyamet sonrası', icon: 'fa-radiation', hue: 60, desc: 'Yıkılmış dünyada hayatta kalanlar', also: 'distopya apocalypse salgın zombi dünyanın sonu', kw: ['post-apocalyptic future', 'dystopia', 'apocalypse'], min: 6.5 },
    { id: 'time', group: 'theme', name: 'Zaman yolculuğu', icon: 'fa-hourglass-half', hue: 255, desc: 'Geçmişi değiştirmenin bedeli', also: 'zaman makinesi döngü geçmiş gelecek', kw: ['time travel', 'time loop', 'time machine'], min: 6.3 },
    { id: 'ai', group: 'theme', name: 'Yapay zekâ ve robotlar', icon: 'fa-robot', hue: 185, desc: 'Makineler düşünmeye başlayınca', also: 'yapay zeka robot android makine', kw: ['artificial intelligence (a.i.)', 'artificial intelligence', 'robot', 'android'], min: 6.3 },
    { id: 'survive', group: 'theme', name: 'Hayatta kalma', icon: 'fa-campground', hue: 100, desc: 'Doğaya ve şansa karşı tek başına', also: 'ıssız ada doğa dağ mahsur', kw: ['survival', 'wilderness', 'stranded'], min: 6.5 },
    { id: 'oneplace', group: 'theme', name: 'Tek mekân', icon: 'fa-door-closed', hue: 240, desc: 'Neredeyse tamamı bir yerde geçenler', also: 'tek mekan kapalı oda', kw: ['one location', 'single location', 'locked room', 'confined space', 'trapped'], min: 6.3 },
    { id: 'biopic', group: 'theme', name: 'Biyografi', icon: 'fa-id-badge', hue: 20, desc: 'Gerçek kişilerin hayatları', also: 'hayatı biyografik gerçek kişi', kw: ['biography', 'biopic'], min: 6.8 }
];
const EXPLORE_STOPWORDS = new Set(['film', 'filmi', 'filmler', 'filmleri', 'dizi', 'dizisi', 'diziler', 'dizileri', 'ozel', 'icin', 've', 'ile', 'gibi', 'tarzi', 'tarzı', 'konulu', 'temali', 'temalı', 'gecen', 'geçen', 'yapim', 'yapım', 'yapimlar', 'yapımlar', 'yapimlari', 'yapımları']);

let exploreGroup = 'mood';
let exploreQuery = '';
let exploreState = null; // { set, type, sort, hideMine, page, items, done, token }
let exploreEditing = null;

// --- Kendi kategorilerin ---
function normalizeDiscoverSet(set) {
    const year = v => { const n = Number(v); return n >= 1900 && n <= 2100 ? n : null; };
    return {
        id: set.id != null ? set.id : newId(),
        name: String(set.name || '').trim().slice(0, 60),
        kind: ['movie', 'series'].includes(set.kind) ? set.kind : 'all',
        country: COUNTRY_NAMES[set.country] ? set.country : '',
        genre: GENRE_NAMES[set.genre] ? Number(set.genre) : null,
        from: year(set.from), to: year(set.to),
        min: Number(set.min) > 0 ? Math.min(10, Number(set.min)) : null,
        keywords: (Array.isArray(set.keywords) ? set.keywords : []).map(k => String(k).trim().toLowerCase()).filter(Boolean).slice(0, 8),
        createdAt: set.createdAt || null,
        updatedAt: set.updatedAt || set.createdAt || null,
        ...(set.ft ? { ft: set.ft } : {})
    };
}

function normalizeDiscoverSets(list) {
    return (Array.isArray(list) ? list : []).filter(s => s && typeof s === 'object' && String(s.name || '').trim()).map(normalizeDiscoverSet);
}

function getDiscoverSets() {
    return normalizeDiscoverSets(safeParse(DISCOVER_SETS_KEY, []));
}

function saveDiscoverSets(list) {
    stampChanges(list, getDiscoverSets());
    localStorage.setItem(DISCOVER_SETS_KEY, JSON.stringify(list));
}

const MOVIE_TO_TV_GENRE = { 28: 10759, 12: 10759, 878: 10765, 14: 10765, 10752: 10768 };

// Kullanıcının kategorisini hazır kategorilerle aynı biçime çevirir
function mineToSet(mine) {
    const parts = [
        mine.country ? COUNTRY_NAMES[mine.country] : '', mine.genre ? GENRE_NAMES[mine.genre] : '',
        mine.from || mine.to ? `${mine.from || '…'}-${mine.to || '…'}` : '', ...mine.keywords.map(themeLabel), mine.min ? `${String(mine.min).replace('.', ',')}+ puan` : ''
    ].filter(Boolean);
    // Dizilerde karşılığı olmayan türler (gerilim, korku, tarih, romantik) TMDB'de yalnızca filmlerde aranabilir
    const tvGenre = mine.genre ? (MOVIE_TO_TV_GENRE[mine.genre] || ([16, 35, 80, 99, 18, 10751, 9648, 37].includes(mine.genre) ? mine.genre : null)) : null;
    return {
        id: 'mine-' + mine.id, mineId: mine.id, group: 'mine', name: mine.name, icon: 'fa-user-pen', hue: 262, desc: parts.join(' · ') || 'Süzgeç yok', also: parts.join(' '),
        kw: mine.keywords.length ? mine.keywords : undefined, c: mine.country || undefined, from: mine.from, to: mine.to, min: mine.min,
        movie: mine.kind === 'series' ? false : { g: mine.genre || undefined },
        tv: mine.kind === 'movie' || (mine.genre && !tvGenre) ? false : { g: tvGenre || undefined }
    };
}

function allExploreSets() {
    return [...getDiscoverSets().map(mineToSet), ...EXPLORE_SETS];
}

// Tarih aralığı yıl sonunu aşabilir (12-01 ile 01-07 arası)
function isInSeason(set, today = isoLocalDate(new Date()).slice(5)) {
    if (!set.season) return false;
    const [from, to] = set.season;
    return from <= to ? today >= from && today <= to : today >= from || today <= to;
}

// --- Arama: "kore tarihi dönem filmleri" gibi yazılanı kategoriyle eşler ---
function exploreTokens(text) {
    return normalizeTitle(text).split(' ').filter(t => t.length > 1 && !EXPLORE_STOPWORDS.has(t));
}

function findExploreSets(query) {
    const tokens = exploreTokens(query);
    if (!tokens.length) return [];
    const stem = t => t.slice(0, Math.max(4, t.length - 3)); // Türkçe ekler: "tarihi" ~ "tarih"
    return allExploreSets().map(set => {
        const name = normalizeTitle(set.name).split(' ');
        const all = [...name, ...normalizeTitle(`${set.also || ''} ${set.desc}`).split(' ')];
        const hit = (words, t) => words.some(w => w.startsWith(t) || (t.length > 4 && w.startsWith(stem(t))));
        const matched = tokens.filter(t => hit(all, t)).length;
        const inName = tokens.filter(t => hit(name, t)).length;
        return { set, matched, score: matched + inName };
    }).filter(x => x.matched === tokens.length).sort((a, b) => b.score - a.score).map(x => x.set);
}

// Türkçe tema adından TMDB anahtar kelimesine
function findThemesByLabel(query) {
    const q = normalizeTitle(query);
    if (q.length < 3) return [];
    const seen = new Set();
    return Object.entries(THEME_TR).filter(([, label]) => normalizeTitle(label).startsWith(q) && !seen.has(label) && seen.add(label)).slice(0, 6)
        .map(([keyword, label]) => ({ keyword, label }));
}

function toKeywordName(text) {
    const q = normalizeTitle(text);
    const found = Object.entries(THEME_TR).find(([, label]) => normalizeTitle(label) === q);
    return found ? found[0] : String(text).trim().toLowerCase();
}

// --- TMDB sorguları ---
async function resolveKeywords(names) {
    const cache = safeParse('keywordIds', {}) || {};
    const wanted = names.map(n => String(n).toLowerCase());
    const missing = wanted.filter(n => !cache[n] || Date.now() - cache[n].at > KEYWORD_TTL);
    if (missing.length) {
        const settled = await Promise.allSettled(missing.map(name => tmdbFetch('/search/keyword', { query: name })));
        settled.forEach((r, i) => {
            if (r.status !== 'fulfilled') return;
            const hit = (r.value.results || []).find(k => String(k.name).toLowerCase() === missing[i]);
            cache[missing[i]] = { id: hit ? hit.id : 0, at: Date.now() };
        });
        if (settled.every(r => r.status === 'rejected') && !wanted.some(n => cache[n])) throw settled[0].reason;
        try { __origSetItem('keywordIds', JSON.stringify(cache)); } catch (_) {}
    }
    return wanted.map(n => cache[n] && cache[n].id).filter(Boolean);
}

function exploreVariants(set, kind) {
    const own = kind === 'series' ? set.tv : set.movie;
    const list = own === false ? [] : [{ ...set, ...(own || {}) }];
    (set.plus || []).filter(p => p.kind === kind).forEach(p => list.push(p));
    // Birden çok ülke ayrı ayrı sorulur
    return list.flatMap(v => Array.isArray(v.c) ? v.c.map(c => ({ ...v, c })) : [v]);
}

async function exploreParams(kind, v, sort, page) {
    let keywords = '';
    if (v.keywordId) keywords = String(v.keywordId);
    else if (v.kw) {
        keywords = (await resolveKeywords(v.kw)).join('|');
        if (!keywords) return null; // hiçbir anahtar kelime TMDB'de yoksa ilgisiz sonuç getirmektense atla
    }
    const date = kind === 'series' ? 'first_air_date' : 'primary_release_date';
    const today = isoLocalDate(new Date());
    const votes = v.votes || (v.c || keywords ? 10 : 50);
    return {
        sort_by: sort === 'new' ? date + '.desc' : sort === 'top' ? 'vote_average.desc' : 'vote_count.desc',
        page,
        with_keywords: keywords || undefined, with_origin_country: v.c, with_genres: v.g,
        'vote_count.gte': sort === 'top' ? Math.max(votes, v.c ? 25 : 60) : votes,
        'vote_count.lte': v.maxVotes, 'vote_average.gte': v.min,
        [date + '.gte']: v.from ? v.from + '-01-01' : undefined,
        [date + '.lte']: v.to ? v.to + '-12-31' : today,
        'with_runtime.lte': v.maxRuntime, 'with_runtime.gte': v.maxRuntime ? 40 : undefined
    };
}

// Bir sayfalık sonuç: her tür ve ek sorgu birlikte, tekrarlar ayıklanmış
async function fetchExplorePage(set, type, sort, page) {
    const key = `explore:${EXPLORE_VERSION}:${set.id}:${set.updatedKey || ''}:${type}:${sort}:${page}`;
    return cachedApi(key, 'explore:', 40, EXPLORE_TTL, async () => {
        const kinds = type === 'all' ? ['series', 'movie'] : [type];
        const queries = (await Promise.all(kinds.flatMap(kind => exploreVariants(set, kind).map(async v => ({ kind, params: await exploreParams(kind, v, sort, page) }))))).filter(q => q.params);
        if (!queries.length) return { items: [], more: false };
        const settled = await Promise.allSettled(queries.map(q => tmdbFetch(q.kind === 'series' ? '/discover/tv' : '/discover/movie', q.params)));
        const ok = settled.map((r, i) => ({ r, kind: queries[i].kind })).filter(x => x.r.status === 'fulfilled');
        if (!ok.length) throw settled[0].reason;
        const seen = new Set();
        const items = ok.flatMap(({ r, kind }) => (r.value.results || []).map(x => ({ ...mapTmdbResult(kind, x), released: x.release_date || x.first_air_date || '' })))
            .filter(rec => rec.title && !seen.has(recKey(rec.kind, rec.id)) && seen.add(recKey(rec.kind, rec.id)))
            .map(rec => ({ ...rec, overview: rec.overview.slice(0, 260) }));
        return { items, more: ok.some(({ r }) => (r.value.total_pages || 1) > page) };
    });
}

// Az oylu yapımın puanı ortalamaya çekilir; "önerilen" sırada zevk haritası da pay alır
function exploreScore(rec, profile) {
    const votes = rec.voteCount || 0;
    return (votes * (rec.vote || 0) + 150 * 6.3) / (votes + 150) + genreAffinity(profile, rec) * 0.9;
}

function sortExplore(items, sort, profile) {
    if (sort === 'new') return [...items].sort((a, b) => b.released.localeCompare(a.released));
    if (sort === 'top') return [...items].sort((a, b) => (b.vote || 0) - (a.vote || 0));
    return [...items].sort((a, b) => exploreScore(b, profile) - exploreScore(a, profile));
}

// --- Kategori kutuları (Öneriler sekmesi) ---
function exploreTile(set) {
    const posters = (safeParse('explorePosters', {}) || {})[set.id] || [];
    return `
        <button type="button" class="explore-tile" data-explore="${esc(set.id)}" style="--h:${Number(set.hue) || 250}">
            <span class="explore-icon"><i class="fas ${set.icon}"></i></span>
            <span class="explore-text">
                <b>${esc(set.name)}</b>
                <small>${esc(set.desc)}</small>
            </span>
            ${posters.length ? `<span class="explore-fan" aria-hidden="true">${posters.slice(0, 3).map(p => `<img src="${esc(safeUrl(p))}" alt="" loading="lazy" data-drop-on-error>`).join('')}</span>` : ''}
            ${isInSeason(set) ? '<span class="explore-now">Tam zamanı</span>' : ''}
        </button>`;
}

function renderExploreHome() {
    const list = document.getElementById('exploreList');
    if (!list) return;
    document.getElementById('exploreGroups').innerHTML = EXPLORE_GROUPS.map(g =>
        `<button type="button" class="theme-chip${!exploreQuery && g.id === exploreGroup ? ' is-active' : ''}" data-explore-group="${g.id}" aria-pressed="${!exploreQuery && g.id === exploreGroup}"><i class="fas ${g.icon}"></i> ${esc(g.name)}</button>`).join('');
    if (exploreQuery) {
        const sets = findExploreSets(exploreQuery);
        const themes = findThemesByLabel(exploreQuery);
        list.innerHTML = sets.map(exploreTile).join('')
            + `<div class="explore-more-row">
                ${themes.map(t => `<button type="button" class="theme-chip" data-explore-name="${esc(t.keyword)}" data-label="${esc(t.label)}"><i class="fas fa-hashtag"></i> ${esc(t.label)}</button>`).join('')}
                <button type="button" class="theme-chip" data-explore-search><i class="fas fa-magnifying-glass"></i> TMDB temalarında "${esc(exploreQuery)}" ara</button>
                <button type="button" class="theme-chip" data-explore-new><i class="fas fa-plus"></i> Bu adla kategori kur</button>
                <span id="exploreKeywords" class="explore-keywords" aria-live="polite"></span>
            </div>`
            + (sets.length || themes.length ? '' : '<p class="journal-empty">Hazır kategorilerde yok. TMDB temaları İngilizcedir; örneğin "chess" ya da "submarine" yazıp arayabilir veya kendi kategorini kurabilirsin.</p>');
        return;
    }
    const sets = allExploreSets();
    // Zamanı gelen özel gün hangi grupta olursan ol en başta görünür
    const now = sets.filter(s => isInSeason(s) && s.group !== exploreGroup);
    const own = sets.filter(s => s.group === exploreGroup).sort((a, b) => isInSeason(b) - isInSeason(a));
    list.innerHTML = (exploreGroup === 'mine' ? '' : now.map(exploreTile).join('')) + own.map(exploreTile).join('')
        + (exploreGroup === 'mine' ? '<button type="button" class="explore-tile explore-new" data-explore-new><span class="explore-icon"><i class="fas fa-plus"></i></span><span class="explore-text"><b>Kendi kategorini kur</b><small>Ülke, tür, yıl ve temaları birleştir</small></span></button>' : '');
}

async function searchExploreKeywords() {
    const box = document.getElementById('exploreKeywords');
    if (!box) return;
    if (!hasTmdbKey()) { box.textContent = 'Bunun için TMDB anahtarı gerekli.'; return; }
    box.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';
    try {
        const data = await tmdbFetch('/search/keyword', { query: toKeywordName(exploreQuery) });
        const hits = (data.results || []).slice(0, 12);
        box.innerHTML = hits.length
            ? hits.map(k => `<button type="button" class="theme-chip" data-explore-keyword="${esc(k.id)}" data-label="${esc(themeLabel(k.name))}"><i class="fas fa-hashtag"></i> ${esc(themeLabel(k.name))}</button>`).join('')
            : 'Bu adda bir tema bulunamadı.';
    } catch (err) {
        box.textContent = err.message;
    }
}

// --- Sonuç penceresi ---
function openExplore(set) {
    const modal = document.getElementById('exploreModal');
    exploreState = { set, type: 'all', sort: set.sort || 'best', hideMine: true, page: 0, items: [], done: false, token: 0 };
    closeAllModals();
    modal.classList.add('active');
    modal.querySelector('.modal-content').scrollTop = 0;
    reloadExplore();
}

function reloadExplore() {
    Object.assign(exploreState, { page: 0, items: [], done: false });
    renderExplore();
    loadExplorePage();
}

async function loadExplorePage() {
    const st = exploreState;
    const token = ++st.token;
    const status = document.getElementById('exploreStatus');
    if (!hasTmdbKey()) {
        status.innerHTML = 'Kategoriler için TMDB anahtarı gerekli. <button type="button" class="helper-link" data-open-settings>Ayarlar\'dan ekle</button>.';
        return;
    }
    status.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i>Getiriliyor...';
    try {
        const profile = buildTasteProfile();
        // Hepsi listende çıkarsa boş sayfa göstermek yerine birkaç sayfa ileri bak
        for (let i = 0; i < 3; i++) {
            const { items, more } = await fetchExplorePage(st.set, st.type, st.sort, st.page + 1);
            if (exploreState !== st || token !== st.token) return;
            st.page++;
            st.done = !more;
            const known = new Set(st.items.map(r => recKey(r.kind, r.id)));
            st.items.push(...sortExplore(items.filter(r => !known.has(recKey(r.kind, r.id))), st.sort, profile));
            if (st.done || visibleExplore().length >= 12 * st.page) break;
        }
        rememberExplorePosters(st.set, st.items);
        renderExplore();
    } catch (err) {
        if (exploreState === st && token === st.token) status.textContent = err.message;
    }
}

function visibleExplore() {
    const dismissed = getDismissedRecs();
    return exploreState.items.filter(r => !dismissed.has(recKey(r.kind, r.id)) && !(exploreState.hideMine && isInMyList(r.kind, r)));
}

function rememberExplorePosters(set, items) {
    const posters = items.filter(r => r.poster).slice(0, 3).map(r => r.poster);
    if (!posters.length || set.temporary) return;
    try { __origSetItem('explorePosters', JSON.stringify({ ...(safeParse('explorePosters', {}) || {}), [set.id]: posters })); } catch (_) {}
}

function renderExplore() {
    const st = exploreState;
    if (!st) return;
    const { set } = st;
    const el = id => document.getElementById(id);
    el('exploreTitle').innerHTML = `<i class="fas ${set.icon} mr-2"></i>${esc(set.name)}`;
    el('exploreDesc').textContent = set.desc;
    const segment = (attr, current, options) => `<div class="theme-kinds">${options.map(([v, t]) => `<button type="button" class="theme-kind${current === v ? ' is-active' : ''}" ${attr}="${v}" aria-pressed="${current === v}">${t}</button>`).join('')}</div>`;
    const types = [['all', 'Hepsi'], ['series', 'Dizi'], ['movie', 'Film']].filter(([k]) => k === 'all' || exploreVariants(set, k).length);
    el('exploreTools').innerHTML = (types.length > 2 ? segment('data-explore-type', st.type, types) : '')
        + segment('data-explore-sort', st.sort, [['best', 'Sana uygun'], ['top', 'En yüksek puan'], ['new', 'En yeni']])
        + `<label class="explore-hide"><input type="checkbox" id="exploreHideMine"${st.hideMine ? ' checked' : ''}> Listemdekileri gizle</label>`
        + (set.mineId != null ? `<button type="button" class="btn btn-secondary btn-sm" data-explore-edit="${esc(set.mineId)}"><i class="fas fa-pen mr-1"></i>Düzenle</button>` : '');
    const profile = buildTasteProfile();
    const visible = visibleExplore();
    if (st.page) {
        const hidden = st.items.length - visible.length;
        el('exploreStatus').textContent = visible.length
            ? `${visible.length} yapım gösteriliyor${hidden ? `, ${hidden} tanesi gizli (listende ya da "önerme" dediklerin)` : ''}.`
            : st.items.length ? 'Bulunanların hepsi zaten listende.' : 'Bu kategoride yapım bulunamadı.';
    }
    el('exploreResults').innerHTML = visible.map(rec => {
        const loved = lovedGenresOf(profile, rec);
        return renderRecCard(rec, null, { poster: true, matchHtml: loved.length ? `<div class="explore-loved"><i class="fas fa-heart"></i> Sevdiğin türden: ${esc(loved.join(', '))}</div>` : '' });
    }).join('') + (st.page && !st.done ? '<button type="button" class="btn btn-secondary theme-more" data-explore-more>Daha fazla göster</button>' : '');
}

// --- Kendi kategorini kurma formu ---
function openExploreForm(id) {
    const mine = id != null ? getDiscoverSets().find(s => String(s.id) === String(id)) : null;
    exploreEditing = mine;
    const field = name => document.getElementById('exploreForm' + name);
    const options = (map, empty) => `<option value="">${empty}</option>` + Object.entries(map).sort((a, b) => a[1].localeCompare(b[1], 'tr')).map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
    field('Country').innerHTML = options(COUNTRY_NAMES, 'Fark etmez');
    field('Genre').innerHTML = options(GENRE_NAMES, 'Fark etmez');
    field('Title').textContent = mine ? 'Kategoriyi düzenle' : 'Kendi kategorini kur';
    field('Name').value = mine ? mine.name : exploreQuery;
    field('Kind').value = mine ? mine.kind : 'all';
    field('Country').value = mine ? mine.country : '';
    field('Genre').value = mine && mine.genre ? mine.genre : '';
    field('From').value = mine && mine.from ? mine.from : '';
    field('To').value = mine && mine.to ? mine.to : '';
    field('Min').value = mine && mine.min ? mine.min : '';
    field('Keywords').value = mine ? mine.keywords.map(themeLabel).join(', ') : '';
    field('Error').textContent = '';
    field('Delete').classList.toggle('hidden', !mine);
    document.getElementById('exploreThemes').innerHTML = Array.from(new Set(Object.values(THEME_TR))).map(t => `<option value="${esc(t)}"></option>`).join('');
    document.getElementById('exploreFormModal').classList.add('active');
}

async function submitExploreForm(e) {
    e.preventDefault();
    const value = name => document.getElementById('exploreForm' + name).value.trim();
    const error = document.getElementById('exploreFormError');
    const now = new Date().toISOString();
    const typed = value('Keywords').split(',').map(k => k.trim()).filter(Boolean);
    const set = normalizeDiscoverSet({
        ...(exploreEditing || { createdAt: now }), name: value('Name'), kind: value('Kind'), country: value('Country'), genre: value('Genre'),
        from: value('From'), to: value('To'), min: value('Min').replace(',', '.'), keywords: typed.map(toKeywordName), updatedAt: now
    });
    if (!set.name) { error.textContent = 'Kategoriye bir ad ver.'; return; }
    if (!set.country && !set.genre && !set.from && !set.to && !set.min && !set.keywords.length) { error.textContent = 'En az bir süzgeç seç: ülke, tür, yıl, tema ya da puan.'; return; }
    if (set.from && set.to && set.from > set.to) { error.textContent = 'Başlangıç yılı bitiş yılından büyük olamaz.'; return; }
    if (set.kind === 'series' && set.genre && mineToSet(set).tv === false) { error.textContent = `TMDB dizileri "${GENRE_NAMES[set.genre]}" türüyle ayırmıyor. Tür yerine tema yaz ya da filmlerde ara.`; return; }
    if (typed.length && hasTmdbKey()) {
        error.textContent = 'Temalar kontrol ediliyor...';
        try {
            for (let i = 0; i < typed.length; i++) {
                if (!(await resolveKeywords([set.keywords[i]])).length) { error.textContent = `"${typed[i]}" adında bir TMDB teması yok. İngilizcesini dene ya da listeden seç.`; return; }
            }
        } catch (err) { error.textContent = err.message; return; }
    }
    const list = getDiscoverSets();
    saveDiscoverSets(exploreEditing ? list.map(s => s.id === set.id ? set : s) : [...list, set]);
    exploreGroup = 'mine';
    clearExploreQuery();
    renderExploreHome();
    openExplore({ ...mineToSet(set), updatedKey: set.updatedAt });
}

function deleteExploreSet() {
    if (!exploreEditing) return;
    const removed = exploreEditing;
    markDeleted('sets', removed.id);
    saveDiscoverSets(getDiscoverSets().filter(s => s.id !== removed.id));
    closeAllModals();
    renderExploreHome();
    showToast(`"${removed.name}" kategorisi silindi.`, { actionLabel: 'Geri Al', duration: 8000, onAction: () => {
        delete deletedItems.sets[String(removed.id)];
        localStorage.setItem('deletedItems', JSON.stringify(deletedItems));
        saveDiscoverSets([...getDiscoverSets(), { ...removed, updatedAt: new Date().toISOString() }]);
        renderExploreHome();
    } });
}

function clearExploreQuery() {
    exploreQuery = '';
    const input = document.getElementById('exploreSearch');
    if (input) input.value = '';
}

// Dizi/film arama kutusuna yazılan bir kategoriye uyuyorsa altında önerilir
function renderSearchHint(input, host) {
    const tokens = exploreTokens(input.value);
    const sets = tokens.join('').length >= 4 ? findExploreSets(input.value).slice(0, 3) : [];
    host.classList.toggle('hidden', !sets.length);
    host.innerHTML = sets.length ? `<span>Yeni bir şey mi arıyorsun?</span>${sets.map(s => `<button type="button" class="theme-chip" data-explore="${esc(s.id)}"><i class="fas ${s.icon}"></i> ${esc(s.name)}</button>`).join('')}` : '';
}

function setupExplore() {
    const modal = document.getElementById('exploreModal');
    if (!modal) return;
    document.getElementById('closeExploreModal').addEventListener('click', () => closeModal(modal));
    // Listeye eklenen yapım "Listemdekileri gizle" açıksa listeden düşer, sayı da güncellenir
    registerModalRefresh('exploreModal', () => renderExplore());
    document.getElementById('closeExploreForm').addEventListener('click', () => closeModal(document.getElementById('exploreFormModal')));
    document.getElementById('exploreForm').addEventListener('submit', submitExploreForm);
    document.getElementById('exploreFormDelete').addEventListener('click', deleteExploreSet);
    document.getElementById('exploreSearch').addEventListener('input', e => { exploreQuery = e.target.value.trim(); renderExploreHome(); });
    ['Series', 'Movies'].forEach(name => {
        const input = document.getElementById('search' + name);
        const host = document.getElementById(`search${name}Hint`);
        if (input && host) input.addEventListener('input', () => renderSearchHint(input, host));
    });
    document.addEventListener('change', e => {
        if (e.target.id === 'exploreHideMine' && exploreState) { exploreState.hideMine = e.target.checked; renderExplore(); }
    });
    document.addEventListener('click', e => {
        const target = e.target;
        if (!(target instanceof Element)) return;
        const attr = name => { const el = target.closest(`[${name}]`); return el && el.getAttribute(name); };
        const setId = attr('data-explore');
        if (setId) {
            const set = allExploreSets().find(s => s.id === setId);
            const mine = set && set.mineId != null ? getDiscoverSets().find(s => s.id === set.mineId) : null;
            if (set) openExplore(mine ? { ...set, updatedKey: mine.updatedAt } : set);
            return;
        }
        const chip = target.closest('[data-explore-keyword], [data-explore-name]');
        if (chip) {
            const id = chip.getAttribute('data-explore-keyword');
            const name = chip.getAttribute('data-explore-name');
            openExplore({ id: 'kw-' + (id || name), temporary: true, name: chip.getAttribute('data-label'), icon: 'fa-hashtag', desc: 'Bu temayı taşıyan dizi ve filmler', ...(id ? { keywordId: Number(id) } : { kw: [name] }) });
            return;
        }
        const group = attr('data-explore-group');
        if (group) { exploreGroup = group; clearExploreQuery(); renderExploreHome(); return; }
        if (target.closest('[data-explore-search]')) { searchExploreKeywords(); return; }
        if (target.closest('[data-explore-new]')) { openExploreForm(); return; }
        const edit = attr('data-explore-edit');
        if (edit) { closeModal(modal); openExploreForm(edit); return; }
        if (!exploreState) return;
        const type = attr('data-explore-type');
        if (type) { exploreState.type = type; reloadExplore(); return; }
        const sort = attr('data-explore-sort');
        if (sort) { exploreState.sort = sort; reloadExplore(); return; }
        const more = target.closest('[data-explore-more]');
        if (more) { more.disabled = true; loadExplorePage(); }
    });
}
