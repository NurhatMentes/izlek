// Uygulamayı jsdom içinde yükleyip temel veri mantığını test eder.
// Çalıştırmak için: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { JSDOM } from 'jsdom';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
    // Dış kaynakları (CDN) testte yükleme
    .replace(/<script src="https?:[^"]*"><\/script>/g, '')
    .replace(/<script src="js\/[a-z-]+\.js(\?v=[^"]*)?"><\/script>/g, '');
// Uygulama dosyaları index.html'deki sırayla
const appFiles = Array.from(readFileSync(new URL('../index.html', import.meta.url), 'utf8')
    .matchAll(/<script src="js\/([a-z-]+\.js)(?:\?v=[^"]*)?"><\/script>/g), m => m[1]);
const appSources = appFiles.map(f => readFileSync(new URL('../js/' + f, import.meta.url), 'utf8'));

// Her dosyayı tarayıcıdaki gibi ayrı bir <script> olarak sırayla çalıştır (let/const değişkenleri global kalsın)
function runApp(window) {
    appSources.forEach(source => {
        const script = window.document.createElement('script');
        script.textContent = source;
        window.document.body.appendChild(script);
    });
}

test('uygulama dosyaları: hepsi index.html\'de, main.js en sonda', () => {
    assert.ok(appFiles.length > 5);
    assert.equal(appFiles[appFiles.length - 1], 'main.js');
    assert.ok(!appFiles.includes('app.js'));
});

function createWindow() {
    const dom = new JSDOM(html, { url: 'http://localhost/', runScripts: 'dangerously', pretendToBeVisual: true });
    const { window } = dom;
    window.tailwind = {};
    window.alert = () => {};
    window.confirm = () => true;
    window.onerror = (message) => { throw new Error(message); };
    return window;
}

function loadApp(storage = {}) {
    const window = createWindow();
    Object.entries(storage).forEach(([key, value]) => window.localStorage.setItem(key, JSON.stringify(value)));
    runApp(window);
    return window;
}

const legacySeries = [
    { id: 1, name: 'İstanbul Masalı', season: 1, totalEpisodes: 8, watchedEpisodes: 8, platform: 'Netflix', categories: [3], tags: ['Gizem'], imageUrl: 'https://img/a.jpg', createdAt: '2024-01-01T00:00:00Z', updatedAt: '2024-01-01T00:00:00Z' },
    { id: 2, name: 'İstanbul Masalı', season: 2, totalEpisodes: 8, watchedEpisodes: 3, platform: 'Netflix', categories: [3, 1], tags: ['Gizem'], imageUrl: 'https://img/b.jpg', createdAt: '2024-02-01T00:00:00Z', updatedAt: '2024-03-01T00:00:00Z' },
    { id: 3, name: 'Dark', season: 1, totalEpisodes: 10, watchedEpisodes: 0, platform: 'Netflix', categories: [], tags: [] }
];

test('eski sezon-satırı verisi dizi başına tek kayda dönüştürülür', () => {
    const w = loadApp({ seriesData: legacySeries });
    // jsdom nesnelerini bu ortama kopyala (farklı realm karşılaştırması için)
    const series = JSON.parse(JSON.stringify(w.eval('seriesData')));
    assert.equal(series.length, 2);
    const ist = series.find(s => s.name === 'İstanbul Masalı');
    assert.deepEqual(ist.seasons.map(s => [s.season, s.totalEpisodes, s.watchedEpisodes]), [[1, 8, 8], [2, 8, 3]]);
    // En son güncellenen satırın bilgileri kazanır
    assert.equal(ist.imageUrl, 'https://img/b.jpg');
    assert.deepEqual(ist.categories, [3, 1]);
    // Eski veri yedeklenir
    assert.ok(w.localStorage.getItem('seriesData_v1_backup'));
    // İstatistik dizi sayısını gösterir, sezon sayısını değil
    assert.equal(w.document.getElementById('seriesStats').textContent, '2');
});

test('dizi durumu tüm sezonlara göre hesaplanır', () => {
    const w = loadApp({ seriesData: legacySeries });
    const ist = w.eval("seriesData.find(s => s.name === 'İstanbul Masalı')");
    assert.equal(w.getSeriesStatus(ist), 'watching');
    w.eval("currentSeriesFilter = 'completed'; filterSeries();");
    assert.equal(w.eval('filteredSeriesData.length'), 0);
});

test('Türkçe büyük/küçük harf duyarsız arama', () => {
    const w = loadApp({ seriesData: legacySeries });
    w.document.getElementById('searchSeries').value = 'istanbul';
    w.filterSeries();
    assert.equal(w.eval('filteredSeriesData.length'), 1);
});

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

test('senkron birleştirme: yeni olan kazanır, silinen geri gelmez, döngüye girmez', async () => {
    const w = loadApp({ seriesData: legacySeries });
    w.eval('rtcChannel = { readyState: "open", bufferedAmount: 0, send() { window.__sent = (window.__sent || 0) + 1; } }');
    const dark = w.eval("seriesData.find(s => s.name === 'Dark')");
    w.removeSeries(dark.id);
    await wait(700);
    const remoteSeries = JSON.parse(JSON.stringify(w.eval('seriesData'))).concat([{ ...dark }]);
    remoteSeries[0].name = 'Uzak Değişiklik';
    remoteSeries[0].updatedAt = '2030-01-01T00:00:00Z';
    const remote = { series: remoteSeries, movies: [], categories: w.eval('categoriesData'), tags: [] };

    w.__sent = 0;
    w.applyRemoteData(remote);
    const names = w.eval('seriesData.map(s => s.name)');
    assert.ok(names.includes('Uzak Değişiklik'));
    assert.ok(!names.includes('Dark'));
    await wait(700);
    // Değişiklik oldu: birleşmiş hali karşı tarafa bir kez gönderir
    const afterFirst = w.__sent;
    assert.ok(afterFirst >= 1);

    // Aynı veri tekrar gelirse artık hiçbir şey göndermez (sonsuz döngü yok)
    w.applyRemoteData(remote);
    await wait(700);
    assert.equal(w.__sent, afterFirst);
    w.close();
});

test('kullanıcı verisi HTML olarak çalıştırılmaz (XSS)', () => {
    const w = loadApp({ moviesData: [{ id: 1, name: '<img src=x onerror="window.__xss=1">', watched: false }] });
    assert.equal(w.document.querySelector('#moviesList img[src="x"]'), null);
    assert.ok(w.document.querySelector('#moviesList .card-title').textContent.includes('<img'));
});

test('bozuk localStorage verisi uygulamayı çökertmez', () => {
    const window = createWindow();
    window.localStorage.setItem('seriesData', '{bozuk json');
    runApp(window);
    assert.equal(window.eval('seriesData.length'), 0);
});

test('P2P: büyük veri (256 KB üstü) parçalar halinde eksiksiz aktarılır', async () => {
    const movies = Array.from({ length: 800 }, (_, i) => ({
        id: i + 1, name: 'Film ' + i, watched: i % 2 === 0, description: 'x'.repeat(400), createdAt: '2024-01-01T00:00:00Z'
    }));
    const sender = loadApp({ moviesData: movies });
    const receiver = loadApp({});
    const messages = [];
    const fakeChannel = { readyState: 'open', bufferedAmount: 0, send: m => messages.push(m) };

    const ok = await sender.sendSyncPayload(fakeChannel);
    assert.equal(ok, true);
    assert.ok(messages.length > 1, 'veri birden fazla parçaya bölünmeli');
    assert.ok(messages.every(m => m.length < 64 * 1024), 'her parça WebRTC sınırının altında olmalı');

    for (const m of messages) await receiver.handlePeerMessage(m);
    assert.equal(receiver.eval('moviesData.length'), 800);
    sender.close();
    receiver.close();
});

test('bulut senkronu: iki cihaz aynı gist üzerinden değişiklikleri paylaşır', async () => {
    // Sahte GitHub Gist API'si (iki cihaz aynı "sunucuyu" görür)
    const server = { gist: null };
    function installFakeGitHub(w) {
        w.fetch = async (url, options = {}) => {
            const method = options.method || 'GET';
            const json = body => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
            if (url.includes('/gists?')) return json(server.gist ? [server.gist] : []);
            if (method === 'POST') {
                const body = JSON.parse(options.body);
                server.gist = { id: 'g1', files: { 'izleme-takip-data.json': { content: body.files['izleme-takip-data.json'].content } } };
                return json(server.gist);
            }
            if (method === 'PATCH') {
                const body = JSON.parse(options.body);
                server.gist.files['izleme-takip-data.json'].content = body.files['izleme-takip-data.json'].content;
                return json(server.gist);
            }
            return json(server.gist);
        };
    }

    const phone = loadApp({ moviesData: [{ id: 1, name: 'Telefondaki Film', createdAt: '2024-01-01T00:00:00Z', updatedAt: '2024-01-01T00:00:00Z' }] });
    const pc = loadApp({ moviesData: [{ id: 2, name: 'Bilgisayardaki Film', createdAt: '2024-01-01T00:00:00Z', updatedAt: '2024-01-01T00:00:00Z' }] });
    for (const w of [phone, pc]) {
        installFakeGitHub(w);
        w.localStorage.setItem('gistToken', 'test-token');
    }

    await phone.cloudSync(); // gist'i oluşturur
    await pc.cloudSync();    // telefonun verisini alır, kendi verisini ekler
    await phone.cloudSync(); // bilgisayarın verisini alır

    const names = w => w.eval('moviesData.map(m => m.name)').slice().sort();
    assert.deepEqual(JSON.parse(JSON.stringify(names(phone))), ['Bilgisayardaki Film', 'Telefondaki Film']);
    assert.deepEqual(JSON.parse(JSON.stringify(names(pc))), ['Bilgisayardaki Film', 'Telefondaki Film']);

    // Bilgisayarda silinen film telefonda da silinir
    pc.eval("removeMovie(1)");
    await pc.cloudSync();
    await phone.cloudSync();
    assert.deepEqual(JSON.parse(JSON.stringify(names(phone))), ['Bilgisayardaki Film']);
    phone.close();
    pc.close();
});

test('öneriler: ortak öneri üste çıkar, listede olan ve reddedilen gösterilmez', async () => {
    const w = loadApp({
        moviesData: [
            { id: 1, name: 'Favori Film', watched: true, myRating: 9, tmdbId: 10, tmdbType: 'movie', createdAt: '2024-01-01T00:00:00Z' },
            { id: 2, name: 'İkinci Film', watched: true, tmdbId: 20, tmdbType: 'movie', createdAt: '2024-01-01T00:00:00Z' }
        ]
    });
    w.localStorage.setItem('tmdbKey', 'test');
    const movie = (id, title) => ({ id, title, original_title: title, release_date: '2020-01-01', vote_average: 7, vote_count: 100, overview: '' });
    const responses = {
        '/movie/10/recommendations': [movie(100, 'Ortak Öneri'), movie(200, 'Sadece Birincisi'), movie(20, 'İkinci Film')],
        '/movie/20/recommendations': [movie(100, 'Ortak Öneri'), movie(300, 'Sadece İkincisi')]
    };
    w.fetch = async url => {
        const path = new URL(url).pathname.replace('/3', '');
        const results = responses[path] || [];
        return { ok: true, status: 200, json: async () => ({ results }) };
    };

    const results = JSON.parse(JSON.stringify(await w.buildDiscoverRecommendations()));
    const titles = results.map(r => r.rec.title);
    assert.equal(titles[0], 'Ortak Öneri');
    assert.ok(results[0].reason.includes('Favori Film') && results[0].reason.includes('İkinci Film'));
    assert.ok(!titles.includes('İkinci Film'), 'listede olan yapım önerilmemeli');

    w.dismissRec('movie:100');
    w.localStorage.removeItem('discoverCache');
    const again = JSON.parse(JSON.stringify(await w.buildDiscoverRecommendations())).map(r => r.rec.title);
    assert.ok(!again.includes('Ortak Öneri'), 'reddedilen öneri bir daha çıkmamalı');
    w.close();
});

test('kartlarda çıkış yılı varsa başlığın yanında gösterilir', () => {
    const w = loadApp({
        moviesData: [
            { id: 1, name: 'Yıllı Film', releaseDate: '2014-11-05' },
            { id: 2, name: 'Yılsız Film' }
        ]
    });
    const titles = Array.from(w.document.querySelectorAll('#moviesList .card-title')).map(el => el.textContent.trim());
    assert.ok(titles.includes('Yıllı Film (2014)'));
    assert.ok(titles.includes('Yılsız Film'));
    w.close();
});

test('yeni çıkanlar: tarih aralığıyla sorgulanır, haftalara ayrılır, listedekiler gizlenir', async () => {
    const w = loadApp({
        moviesData: [{ id: 1, name: 'Listedeki Film', createdAt: '2024-01-01T00:00:00Z', updatedAt: '2024-01-01T00:00:00Z' }]
    });
    w.localStorage.setItem('tmdbKey', 'test');
    const day = n => { const d = new Date(); d.setDate(d.getDate() + n); const p = x => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
    const requested = [];
    w.fetch = async url => {
        const u = new URL(url);
        requested.push(u);
        const page = u.searchParams.get('page');
        let results = [];
        if (page === '1' && u.pathname.endsWith('/discover/movie')) {
            results = [
                { id: 11, title: 'Bu Hafta Filmi', release_date: day(2), poster_path: '/a.jpg', popularity: 50 },
                { id: 12, title: 'Bu Ay Filmi', release_date: day(15), poster_path: '/b.jpg', popularity: 40 },
                { id: 13, title: 'Listedeki Film', release_date: day(3), poster_path: '/c.jpg', popularity: 30 },
                { id: 14, title: 'Afişsiz Film', release_date: day(4), poster_path: null, popularity: 20 }
            ];
        } else if (page === '1' && u.pathname.endsWith('/discover/tv')) {
            results = [{ id: 21, name: 'Yeni Dizi', first_air_date: day(5), poster_path: '/d.jpg', popularity: 60 }];
        }
        return { ok: true, status: 200, json: async () => ({ results }) };
    };

    await w.renderNewReleases(true);

    const movieReq = requested.find(u => u.pathname.endsWith('/discover/movie'));
    assert.equal(movieReq.searchParams.get('primary_release_date.gte'), day(0));
    assert.equal(movieReq.searchParams.get('primary_release_date.lte'), day(30));
    const tvReq = requested.find(u => u.pathname.endsWith('/discover/tv'));
    assert.equal(tvReq.searchParams.get('first_air_date.gte'), day(0));

    const doc = w.document;
    const titles = Array.from(doc.querySelectorAll('#newReleasesList .rec-title')).map(el => el.textContent.replace(/\s+/g, ' ').trim());
    assert.deepEqual(titles.sort(), ['Bu Ay Filmi', 'Bu Hafta Filmi', 'Yeni Dizi']);
    const groups = Array.from(doc.querySelectorAll('.newrel-group')).map(g => g.querySelector('.newrel-group-title').textContent.replace(/\d+$/, '').trim());
    assert.deepEqual(groups, ['Bu Hafta', 'Bu Ay']);
    assert.ok(doc.querySelector('#newReleasesList [data-rec-add="series:21"]'), 'dizi için "Listeme Ekle" olmalı');

    // Sadece diziler
    doc.querySelector('[data-newrel-kind="series"]').click();
    assert.equal(doc.querySelectorAll('#newReleasesList .rec-card').length, 1);

    // Ağ hatasında anlaşılır mesaj, önbellek varsa liste korunur
    w.fetch = async () => { throw new TypeError('network'); };
    await w.renderNewReleases(true);
    assert.ok(doc.getElementById('newReleasesStatus').textContent.includes('Son kaydedilen liste'));
    assert.ok(doc.querySelectorAll('#newReleasesList .rec-card').length >= 1);
    w.close();
});

test('yedek: posterler yedeğe gömülür ve geri yüklemede görsel önbelleğine yazılır', async () => {
    const w = loadApp({
        seriesData: [{ id: 1, name: 'Dizi', imageUrl: 'https://img.example/a.jpg', seasons: [{ season: 1, totalEpisodes: 1, watchedEpisodes: 0 }], createdAt: '2024-01-01T00:00:00Z' }],
        moviesData: [
            { id: 2, name: 'Film', imageUrl: 'https://img.example/b.jpg', createdAt: '2024-01-01T00:00:00Z' },
            { id: 3, name: 'Bozuk', imageUrl: 'https://img.example/yok.jpg', createdAt: '2024-01-01T00:00:00Z' },
            { id: 4, name: 'Aynı', imageUrl: 'https://img.example/a.jpg', createdAt: '2024-01-01T00:00:00Z' }
        ]
    });
    const stores = new Map();
    w.caches = { open: async name => {
        if (!stores.has(name)) stores.set(name, new Map());
        const m = stores.get(name);
        return { match: async u => m.get(u), put: async (u, r) => { m.set(u, r); } };
    } };
    w.Response = class { constructor(body, init) { this.body = body; this.headers = init.headers; } };
    const fetched = [];
    w.fetch = async url => {
        fetched.push(url);
        if (url.startsWith('data:')) {
            const [head, b64] = url.split(',');
            return { ok: true, blob: async () => new w.Blob([Buffer.from(b64, 'base64')], { type: head.slice(5, head.indexOf(';')) }) };
        }
        if (url.endsWith('yok.jpg')) return { ok: false, status: 404 };
        return { ok: true, blob: async () => new w.Blob([Buffer.from('fake-image-bytes')], { type: 'image/png' }) };
    };

    const result = await w.buildPosterBackup();
    assert.equal(result.total, 3, 'aynı poster tek sayılır');
    assert.equal(result.failed, 1);
    assert.deepEqual(Object.keys(result.posters).sort(), ['https://img.example/a.jpg', 'https://img.example/b.jpg']);
    assert.ok(result.posters['https://img.example/a.jpg'].startsWith('data:image/'));

    const restored = await w.restorePosters({ ...result.posters, 'javascript:alert(1)': 'data:image/png;base64,AAAA', 'https://img.example/c.jpg': 'data:text/html;base64,AAAA' });
    assert.equal(restored, 2, 'sadece geçerli adres + görsel verisi yazılır');
    const cache = await w.caches.open('izleme-takip-posters-v1');
    assert.ok(await cache.match('https://img.example/a.jpg'));
    assert.ok(!(await cache.match('https://img.example/c.jpg')));
    w.close();
});

test('yeni çıkanlar: poster üstündeki oynat düğmesi fragmanı bulup açar, yoksa bildirir', async () => {
    const w = loadApp({});
    w.localStorage.setItem('tmdbKey', 'test');
    const day = n => { const d = new Date(); d.setDate(d.getDate() + n); const p = x => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
    const requested = [];
    w.fetch = async url => {
        const u = new URL(url);
        requested.push(u);
        let body = { results: [] };
        if (u.pathname.endsWith('/discover/movie')) body = { results: [
            { id: 11, title: 'Fragmanlı Film', release_date: day(2), poster_path: '/a.jpg', popularity: 50 },
            { id: 12, title: 'Fragmansız Film', release_date: day(3), poster_path: '/b.jpg', popularity: 40 }
        ] };
        if (u.pathname.endsWith('/movie/11/videos')) body = { results: [
            { site: 'YouTube', key: 'abc123XYZ_-', type: 'Trailer', official: true, iso_639_1: 'en', published_at: '2026-01-01T00:00:00Z' },
            { site: 'Vimeo', key: 'nope', type: 'Trailer' }
        ] };
        return { ok: true, status: 200, json: async () => body };
    };
    await w.renderNewReleases(true);
    const doc = w.document;

    doc.querySelector('[data-rec-trailer="movie:11"]').click();
    await new Promise(r => setTimeout(r, 20));
    const videoReq = requested.find(u => u.pathname.endsWith('/movie/11/videos'));
    assert.ok(videoReq, 'videolar TMDB’den istenmeli');
    assert.equal(videoReq.searchParams.get('include_video_language'), 'tr,en');
    assert.ok(doc.querySelector('.close-trailer-btn'), 'fragman penceresi açılmalı');
    assert.ok(doc.body.innerHTML.includes('abc123XYZ_-'));
    // Sonuç önbelleğe yazılır: ikinci tıklamada yeniden istek atılmaz
    const before = requested.length;
    doc.querySelector('.close-trailer-btn').click();
    doc.querySelector('[data-rec-trailer="movie:11"]').click();
    await new Promise(r => setTimeout(r, 20));
    assert.equal(requested.length, before);
    assert.equal(JSON.parse(w.localStorage.getItem('newReleasesCache')).items.find(i => i.id === 11).trailerUrl, 'https://www.youtube.com/watch?v=abc123XYZ_-');

    doc.querySelector('[data-rec-trailer="movie:12"]').click();
    await new Promise(r => setTimeout(r, 20));
    assert.ok(doc.getElementById('toastContainer').textContent.includes('henüz fragman yok'));
    w.close();
});

test('öneriler: kartlardaki oynat düğmesi fragmanı açar ve öneri önbelleğine yazar', async () => {
    const w = loadApp({});
    w.localStorage.setItem('tmdbKey', 'test');
    const rec = { kind: 'movie', id: 77, title: 'Önerilen Film', originalTitle: 'Rec', year: '2020', poster: 'https://img/p.jpg', overview: '', vote: 7.5, voteCount: 100 };
    w.localStorage.setItem('discoverCache', JSON.stringify({ at: Date.now(), results: [{ rec, reason: 'X sevdiğin için' }] }));
    w.fetch = async url => {
        const u = new URL(url);
        const body = u.pathname.endsWith('/movie/77/videos')
            ? { results: [{ site: 'YouTube', key: 'rec77KEYabc', type: 'Trailer', iso_639_1: 'tr', published_at: '2026-01-01T00:00:00Z' }] }
            : { results: [] };
        return { ok: true, status: 200, json: async () => body };
    };
    w.renderDiscoverList(JSON.parse(w.localStorage.getItem('discoverCache')).results);
    const btn = w.document.querySelector('#discoverList [data-rec-trailer="movie:77"]');
    assert.ok(btn, 'öneri kartında oynat düğmesi olmalı');
    btn.click();
    await new Promise(r => setTimeout(r, 20));
    assert.ok(w.document.body.innerHTML.includes('rec77KEYabc'), 'fragman penceresi açılmalı');
    const saved = JSON.parse(w.localStorage.getItem('discoverCache')).results[0].rec.trailerUrl;
    assert.equal(saved, 'https://www.youtube.com/watch?v=rec77KEYabc');
    w.close();
});

test('ne izlesem: bitmemiş yapımlardan seçer, filtreler ve izledim işaretler', () => {
    const w = loadApp({
        seriesData: [
            { id: 1, name: 'Biten Dizi', platform: 'Netflix', categories: [1], seasons: [{ season: 1, totalEpisodes: 2, watchedEpisodes: 2 }], createdAt: '2024-01-01T00:00:00Z' },
            { id: 2, name: 'Devam Eden', platform: 'Netflix', categories: [1], runtime: 50, seasons: [{ season: 1, totalEpisodes: 10, watchedEpisodes: 3 }], createdAt: '2024-01-01T00:00:00Z' },
            { id: 3, name: 'Bırakılan', platform: 'Max', userStatus: 'dropped', categories: [], seasons: [{ season: 1, totalEpisodes: 10, watchedEpisodes: 1 }], createdAt: '2024-01-01T00:00:00Z' }
        ],
        moviesData: [
            { id: 10, name: 'İzlenmemiş Film', platform: 'Max', watched: false, runtime: 130, categories: [], createdAt: '2024-01-01T00:00:00Z' },
            { id: 11, name: 'İzlenmiş Film', platform: 'Max', watched: true, categories: [], createdAt: '2024-01-01T00:00:00Z' }
        ]
    });
    const doc = w.document;
    doc.getElementById('pickForMeBtn').click();
    assert.ok(doc.getElementById('pickModal').classList.contains('active'));

    const names = () => JSON.parse(JSON.stringify(w.pickCandidates().map(e => e.item.name).sort()));
    assert.deepEqual(names(), ['Devam Eden', 'İzlenmemiş Film'], 'biten, bırakılan ve izlenmiş olanlar aday değil');

    doc.getElementById('pickKind').value = 'series';
    assert.deepEqual(names(), ['Devam Eden']);

    doc.getElementById('pickKind').value = 'all';
    doc.getElementById('pickDuration').value = 'long';
    assert.deepEqual(names(), ['İzlenmemiş Film'], '120 dk üstü sadece film');

    doc.getElementById('pickDuration').value = '';
    doc.getElementById('pickPlatform').value = 'Netflix';
    assert.deepEqual(names(), ['Devam Eden']);

    // Sonuç kartından "bu bölümü izledim"
    doc.getElementById('pickRollBtn').click();
    const watchBtn = doc.querySelector('#pickResult [data-pick-watch]');
    assert.ok(watchBtn, 'izledim düğmesi olmalı');
    watchBtn.click();
    assert.equal(w.eval('seriesData.find(s => s.id === 2).seasons[0].watchedEpisodes'), 4);
    const log = JSON.parse(w.localStorage.getItem('watchLog'));
    assert.equal(log.length, 1);
    assert.equal(log[0].m, 50, 'günlüğe bölüm süresi yazılır');
    w.close();
});

test('takvim: çıkışlar doğru güne düşer ve .ics geçerli üretilir', () => {
    const w = loadApp({
        seriesData: [{ id: 1, name: 'Dizi; Virgüllü, Ad', platform: 'Netflix', categories: [], seasons: [
            { season: 1, totalEpisodes: 8, watchedEpisodes: 0, releaseDate: '2026-03-05' },
            { season: 2, totalEpisodes: 8, watchedEpisodes: 0, releaseDate: '2026-03-20' }
        ], createdAt: '2024-01-01T00:00:00Z' }],
        moviesData: [{ id: 2, name: 'Mart Filmi', releaseDate: '2026-03-20', createdAt: '2024-01-01T00:00:00Z' }]
    });
    const doc = w.document;
    doc.getElementById('upcomingTab').click();
    doc.getElementById('upcomingViewCalendar').click();
    assert.ok(!doc.getElementById('upcomingCalendar').classList.contains('hidden'));
    assert.ok(doc.getElementById('upcomingList').classList.contains('view-hidden'), 'takvimde liste gizlenir');

    w.eval('calendarMonth = new Date(2026, 2, 1); renderCalendar();');
    assert.equal(doc.getElementById('calendarTitle').textContent, 'Mart 2026');
    const cells = Array.from(doc.querySelectorAll('.calendar-cell:not(.is-empty)'));
    assert.equal(cells.length, 31);
    // 1 Mart 2026 pazar: önünde 6 boş hücre olmalı
    assert.equal(doc.querySelectorAll('.calendar-cell.is-empty').length, 6);
    const day5 = cells[4].textContent.replace(/\s+/g, ' ');
    assert.ok(day5.includes('Dizi; Virgüllü, Ad') && day5.includes('Sezon 1'));
    const day20 = cells[19].querySelectorAll('.calendar-chip');
    assert.equal(day20.length, 2, '20 Mart\'ta hem sezon hem film var');

    const ics = w.buildIcs(JSON.parse(JSON.stringify(w.getDatedReleases())));
    assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.trimEnd().endsWith('END:VCALENDAR'));
    assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 3);
    assert.ok(ics.includes('DTSTART;VALUE=DATE:20260305'));
    assert.ok(ics.includes('DTEND;VALUE=DATE:20260306'), 'tüm gün etkinliği ertesi gün biter');
    assert.ok(ics.includes('SUMMARY:Dizi\; Virgüllü\\, Ad — Sezon 1'), 'noktalı virgül ve virgül kaçışlanır');
    assert.ok(!/[^\r]\n/.test(ics), 'satırlar CRLF ile biter');
    w.close();
});

test('sezonu bitir / geri al: toplu işaretleme ve tek tıkla geri alma', () => {
    const w = loadApp({
        seriesData: [{ id: 1, name: 'Dizi', platform: 'Netflix', categories: [], runtime: 40, seasons: [
            { season: 1, totalEpisodes: 6, watchedEpisodes: 2 },
            { season: 2, totalEpisodes: 4, watchedEpisodes: 0 }
        ], createdAt: '2024-01-01T00:00:00Z' }]
    });
    const doc = w.document;
    const watched = () => JSON.parse(JSON.stringify(w.eval('seriesData[0].seasons.map(s => s.watchedEpisodes)')));

    // Detaydaki sıradaki bölüm satırında "Sezonu bitir" 1. sezonu tamamlar
    w.openCardDetail('series', 1);
    doc.querySelector('#cardDetailBody .next-episode .complete-season').click();
    assert.deepEqual(watched(), [6, 0]);
    const log = JSON.parse(w.localStorage.getItem('watchLog'));
    assert.equal(log[0].n, 4, 'günlüğe 4 bölüm yazılır');
    assert.equal(log[0].m, 160, '4 x 40 dk');

    // Toast üzerindeki "Geri Al" eski haline döndürür
    const undo = Array.from(doc.querySelectorAll('#toastContainer button')).find(b => b.textContent === 'Geri Al');
    assert.ok(undo, 'geri al düğmesi olmalı');
    undo.click();
    assert.deepEqual(watched(), [2, 0]);

    // Sıradaki satırındaki geri alma düğmesi son bölümü düşer
    doc.querySelector('#cardDetailBody .next-episode .undo-episode').click();
    assert.deepEqual(watched(), [1, 0]);

    // Sezon panelindeki "sıfırla"
    doc.querySelector('#cardDetailBody .season-item .reset-season').click();
    assert.deepEqual(watched(), [0, 0]);
    assert.equal(w.eval('seriesData[0].seasons[0].lastWatchedAt'), null);
    w.close();
});

test('platform filtresi: seçenekler veriden üretilir ve liste süzülür', () => {
    const w = loadApp({
        seriesData: [
            { id: 1, name: 'Netflix Dizi', platform: 'Netflix', categories: [], seasons: [{ season: 1, totalEpisodes: 2, watchedEpisodes: 0 }], createdAt: '2024-01-01T00:00:00Z' },
            { id: 2, name: 'Max Dizi', platform: 'Max', categories: [], seasons: [{ season: 1, totalEpisodes: 2, watchedEpisodes: 0 }], createdAt: '2024-01-01T00:00:00Z' }
        ],
        moviesData: [
            { id: 3, name: 'Netflix Film', platform: 'Netflix', categories: [], createdAt: '2024-01-01T00:00:00Z' },
            { id: 4, name: 'Platformsuz Film', categories: [], createdAt: '2024-01-01T00:00:00Z' }
        ]
    });
    const doc = w.document;
    const seriesSelect = doc.getElementById('seriesPlatformFilter');
    assert.deepEqual(
        JSON.parse(JSON.stringify(Array.from(seriesSelect.options).map(o => o.textContent))),
        ['Tümü (2)', 'Max (1)', 'Netflix (1)']
    );
    const movieSelect = doc.getElementById('moviesPlatformFilter');
    assert.ok(Array.from(movieSelect.options).some(o => o.textContent === 'Diğer (1)'), 'platformsuz film "Diğer" sayılır');

    seriesSelect.value = 'Netflix';
    seriesSelect.dispatchEvent(new w.Event('change'));
    const shown = () => JSON.parse(JSON.stringify(Array.from(doc.querySelectorAll('#seriesList .card-title')).map(e => e.textContent.trim())));
    assert.deepEqual(shown(), ['Netflix Dizi']);
    assert.equal(w.localStorage.getItem('seriesPlatformFilter'), 'Netflix');

    // Son Netflix dizisi silinince filtre kendini temizler
    w.eval("removeSeries(1)");
    assert.equal(doc.getElementById('seriesPlatformFilter').value, '');
    assert.equal(shown().length, 1);
    w.close();
});

test('araç çubuğu: Diziler ve Filmler aynı bileşenden çizilir, eski kimlikler korunur', () => {
    const w = loadApp();
    const doc = w.document;
    const structure = kind => Array.from(doc.querySelectorAll(`.library-toolbar[data-library="${kind}"] .lib-row-main, .library-toolbar[data-library="${kind}"] .lib-row-filters, .library-toolbar[data-library="${kind}"] .lib-chips-row, .library-toolbar[data-library="${kind}"] .lib-active`)).map(el => el.className.split(' ').pop());
    assert.deepEqual(structure('series'), structure('movies'));
    assert.deepEqual(structure('series'), ['lib-row-main', 'lib-row-filters', 'lib-chips-row', 'lib-chips-row', 'lib-active']);
    ['searchSeries', 'searchSeriesHint', 'openSeasonScan', 'view1Col', 'view4Col', 'posterAspectSelectSeries', 'layoutModeSelectSeries', 'layoutToggleGridSeries', 'layoutToggleMasonrySeries', 'openBulkEditFromSeries', 'addSeriesBtn', 'seriesPlatformFilter', 'seriesSortSelect', 'seriesCategoryFilters', 'seriesTagCloud',
        'searchMovies', 'searchMoviesHint', 'openCollections', 'view1ColMovies', 'view4ColMovies', 'posterAspectSelectMovies', 'layoutModeSelectMovies', 'layoutToggleGridMovies', 'layoutToggleMasonryMovies', 'openBulkEditFromMovies', 'addMovieBtn', 'moviesPlatformFilter', 'moviesSortSelect', 'moviesCategoryFilters', 'moviesTagCloud']
        .forEach(id => assert.equal(doc.querySelectorAll('#' + id).length, 1, id));
    // Durum sekmeleri ve sıralama seçenekleri sayfaya özgü kalır
    assert.deepEqual(Array.from(doc.querySelectorAll('#moviesContent .filter-button')).map(b => b.getAttribute('data-filter')), ['all', 'watched', 'not-watched']);
    assert.equal(doc.querySelectorAll('#seriesContent .filter-button').length, 6);
    assert.ok(doc.querySelector('#seriesSortSelect option[value="near-end"]'));
    assert.equal(doc.querySelector('#moviesSortSelect option[value="near-end"]'), null);
    // Görünüm paneli düğmeyle açılır, dışarı tıklayınca kapanır
    const toggle = doc.querySelector('#moviesContent .lib-view-toggle');
    const pop = doc.querySelector('#moviesContent .lib-view-popover');
    assert.equal(pop.hidden, true);
    toggle.click();
    assert.equal(pop.hidden, false);
    assert.equal(toggle.getAttribute('aria-expanded'), 'true');
    doc.body.click();
    assert.equal(pop.hidden, true);
    w.close();
});

test('araç çubuğu: etikete tıklamak aramaya etiket süzgeci ekler ve kaldırır', () => {
    const w = loadApp({
        moviesData: [
            { id: 1, name: 'Uzay Filmi', platform: 'Netflix', tags: ['Bilim Kurgu'], categories: [], createdAt: '2024-01-01T00:00:00Z' },
            { id: 2, name: 'Bilim Kurgu Belgeseli', platform: 'Netflix', tags: ['Belgesel'], categories: [], createdAt: '2024-01-02T00:00:00Z' }
        ]
    });
    const doc = w.document;
    const search = doc.getElementById('searchMovies');
    const tag = () => doc.querySelector('#moviesTagCloud .tag[data-tag="Bilim Kurgu"]');
    tag().click();
    assert.equal(search.value, 'etiket:"Bilim Kurgu"');
    // Yalnızca etiketi taşıyan film kalır (adında geçen değil)
    assert.deepEqual(JSON.parse(JSON.stringify(w.eval('filteredMoviesData.map(m => m.name)'))), ['Uzay Filmi']);
    assert.ok(tag().classList.contains('active'));
    assert.equal(doc.querySelector('#moviesContent .lib-active').hidden, false);
    tag().click();
    assert.equal(search.value, '');
    assert.ok(!tag().classList.contains('active'));
    assert.equal(w.eval('filteredMoviesData.length'), 2);
    w.close();
});

test('araç çubuğu: seçili süzgeçler özetlenir, tek tek ya da hepsi birden kaldırılır', () => {
    const w = loadApp({
        categoriesData: [{ id: 1, name: 'Dram', color: '#047857' }],
        seriesData: [
            { id: 1, name: 'Biten', platform: 'Netflix', categories: [1], seasons: [{ season: 1, totalEpisodes: 2, watchedEpisodes: 2 }], createdAt: '2024-01-01T00:00:00Z' },
            { id: 2, name: 'Süren', platform: 'Max', categories: [1], seasons: [{ season: 1, totalEpisodes: 4, watchedEpisodes: 1 }], createdAt: '2024-01-02T00:00:00Z' },
            { id: 3, name: 'Başlanmamış', platform: 'Netflix', categories: [], seasons: [{ season: 1, totalEpisodes: 4, watchedEpisodes: 0 }], createdAt: '2024-01-03T00:00:00Z' }
        ]
    });
    const doc = w.document;
    const active = doc.querySelector('#seriesContent .lib-active');
    assert.equal(active.hidden, true, 'süzgeç yokken özet görünmez');

    doc.querySelector('#seriesCategoryFilters .category-option').click();
    const platform = doc.getElementById('seriesPlatformFilter');
    platform.value = 'Netflix';
    platform.dispatchEvent(new w.Event('change'));
    doc.querySelector('#seriesContent .filter-button[data-filter="completed"]').click();

    assert.equal(active.hidden, false);
    assert.match(active.querySelector('.lib-result').textContent, /1\s*\/ 3 dizi gösteriliyor/);
    const chipTexts = () => Array.from(active.querySelectorAll('.lib-active-chip')).map(c => c.textContent.replace(/\s+/g, ' ').trim());
    assert.deepEqual(chipTexts(), ['Durum: Tamamlanan', 'Kategori: Dram', 'Platform: Netflix']);

    active.querySelector('[data-clear="platform"]').click();
    assert.equal(platform.value, '');
    assert.equal(w.localStorage.getItem('seriesPlatformFilter'), '');
    assert.deepEqual(chipTexts(), ['Durum: Tamamlanan', 'Kategori: Dram']);

    active.querySelector('[data-clear="all"]').click();
    assert.equal(active.hidden, true);
    assert.equal(w.eval('currentSeriesFilter'), 'all');
    assert.equal(w.eval('currentSeriesCategory'), null);
    assert.ok(doc.querySelector('#seriesContent .filter-button[data-filter="all"]').classList.contains('active'));
    assert.equal(w.eval('filteredSeriesData.length'), 3);
    w.close();
});

test('yıllık özet: günlükten sayar, eski kayıtları iki kez saymaz', () => {
    const w = loadApp({
        categoriesData: [{ id: 1, name: 'Gerilim', color: '#ff0000' }, { id: 2, name: 'Komedi', color: '#00ff00' }],
        seriesData: [
            // Günlüğü olan dizi: yalnızca günlükteki bölümler sayılır
            { id: 1, name: 'Günlüklü Dizi', platform: 'Netflix', categories: [1], runtime: 50,
              seasons: [{ season: 1, totalEpisodes: 10, watchedEpisodes: 10, lastWatchedAt: '2026-02-01T00:00:00Z' }],
              lastWatchedAt: '2026-02-01T00:00:00Z', createdAt: '2024-01-01T00:00:00Z' },
            // Günlük öncesi dizi: son izleme tarihine göre sayılır
            { id: 2, name: 'Eski Dizi', platform: 'Max', categories: [1, 2], myRating: 9,
              seasons: [{ season: 1, totalEpisodes: 4, watchedEpisodes: 4, lastWatchedAt: '2026-05-01T00:00:00Z' }],
              lastWatchedAt: '2026-05-01T00:00:00Z', createdAt: '2024-01-01T00:00:00Z' },
            // Başka yıl: sayılmaz
            { id: 3, name: 'Geçen Yıl', platform: 'Max', categories: [],
              seasons: [{ season: 1, totalEpisodes: 3, watchedEpisodes: 3, lastWatchedAt: '2025-05-01T00:00:00Z' }],
              lastWatchedAt: '2025-05-01T00:00:00Z', createdAt: '2024-01-01T00:00:00Z' }
        ],
        moviesData: [{ id: 10, name: 'Eski Film', platform: 'Netflix', watched: true, runtime: 120, categories: [2],
            lastWatchedAt: '2026-06-01T00:00:00Z', createdAt: '2024-01-01T00:00:00Z' }],
        watchLog: [
            { t: '2026-02-01T10:00:00Z', k: 'series', id: 1, n: 3, m: 150 },
            { t: '2025-12-01T10:00:00Z', k: 'series', id: 1, n: 2, m: 100 }
        ]
    });

    const s2026 = JSON.parse(JSON.stringify(w.buildYearSummary(2026)));
    assert.equal(s2026.episodes, 3 + 4, 'günlükteki 3 bölüm + günlüksüz dizinin 4 bölümü');
    assert.equal(s2026.movies, 1);
    assert.equal(s2026.minutes, 150 + 4 * 45 + 120, 'süresi bilinmeyen dizi bölüm başına 45 dk sayılır');
    assert.equal(s2026.titles, 3);
    assert.equal(s2026.estimated, 2, 'günlük öncesi iki kayıt tahmini');
    assert.equal(s2026.categories[0].name, 'Gerilim');
    assert.equal(s2026.topRated[0].item.name, 'Eski Dizi');

    const s2025 = JSON.parse(JSON.stringify(w.buildYearSummary(2025)));
    assert.equal(s2025.episodes, 2 + 3, 'günlükteki 2 bölüm + o yıl izlenen dizi');

    const doc = w.document;
    doc.getElementById('statsTab').click();
    assert.ok(doc.getElementById('yearSummaryBody').textContent.includes('İzlenen bölüm'));
    const years = JSON.parse(JSON.stringify(Array.from(doc.getElementById('yearSummarySelect').options).map(o => o.value)));
    assert.ok(years.includes('2026') && years.includes('2025'));
    w.close();
});

test('bakım: yinelenenleri birleştirir, kopuk bağları temizler, kopya alır', () => {
    const w = loadApp({
        categoriesData: [{ id: 1, name: 'Dram', color: '#111111' }],
        tagsData: [{ id: 5, name: 'Kullanılmayan' }],
        seriesData: [
            { id: 1, name: 'Aynı Dizi', platform: 'Diğer', categories: [1], tags: ['Gizem'], imageUrl: 'https://img/a.jpg',
              seasons: [{ season: 1, totalEpisodes: 8, watchedEpisodes: 5 }], createdAt: '2024-01-01T00:00:00Z' },
            { id: 2, name: 'aynı dizi', platform: 'Netflix', categories: [99], tags: [], description: 'Açıklama', myRating: 8,
              seasons: [{ season: 1, totalEpisodes: 8, watchedEpisodes: 2 }, { season: 2, totalEpisodes: 6, watchedEpisodes: 6 }], createdAt: '2024-02-01T00:00:00Z' },
            { id: 3, name: 'Sayısız Sezon', platform: 'Max', categories: [], tags: [],
              seasons: [{ season: 1, totalEpisodes: 0, watchedEpisodes: 9 }], createdAt: '2024-01-01T00:00:00Z' }
        ],
        moviesData: []
    });
    const doc = w.document;
    doc.getElementById('openMaintenance').click();
    const titles = () => JSON.parse(JSON.stringify(Array.from(doc.querySelectorAll('.maintenance-issue-title')).map(e => e.textContent.trim())));
    assert.ok(titles().some(t => t.includes('yinelenen kayıt')));
    assert.ok(titles().some(t => t.includes('silinmiş kategori')));
    assert.ok(titles().some(t => t.includes('etiket listede yok')));
    assert.ok(titles().some(t => t.includes('kullanılmayan etiket')));
    assert.ok(titles().some(t => t.includes('bölüm sayısı eksik')));

    const fixByText = text => {
        const row = Array.from(doc.querySelectorAll('.maintenance-issue'))
            .find(el => el.querySelector('.maintenance-issue-title').textContent.includes(text));
        assert.ok(row, 'sorun bulunamadı: ' + text);
        row.querySelector('[data-issue-fix]').click();
    };

    fixByText('yinelenen kayıt');
    const series = JSON.parse(JSON.stringify(w.eval('seriesData')));
    assert.equal(series.length, 2, 'yinelenen kayıt silindi');
    // Daha çok alanı dolu olan (açıklama + puan) kayıt korunur
    const merged = series.find(s => s.id === 2);
    assert.ok(merged, 'daha dolu olan kayıt korunur');
    assert.equal(merged.platform, 'Netflix');
    assert.equal(merged.imageUrl, 'https://img/a.jpg', 'eksik poster diğerinden alınır');
    assert.deepEqual(JSON.parse(JSON.stringify(merged.tags)), ['Gizem'], 'etiketler birleşir');
    assert.equal(merged.seasons.length, 2);
    assert.equal(merged.seasons[0].watchedEpisodes, 5, 'izleme ilerlemesinde yüksek olan kalır');
    assert.deepEqual(JSON.parse(JSON.stringify(merged.categories)), [99, 1]);

    fixByText('silinmiş kategori');
    assert.deepEqual(JSON.parse(JSON.stringify(w.eval('seriesData.find(s => s.id === 2).categories'))), [1]);

    fixByText('bölüm sayısı eksik');
    assert.equal(w.eval('seriesData.find(s => s.id === 3).seasons[0].totalEpisodes'), 9);

    fixByText('etiket listede yok');
    assert.ok(JSON.parse(JSON.stringify(w.eval('tagsData'))).some(t => t.name === 'Gizem'));

    // Her düzeltmeden önce kopya alındı, geçmişten geri yüklenebilir
    const snapshots = JSON.parse(w.localStorage.getItem('dataSnapshots'));
    assert.ok(snapshots.length >= 4 && snapshots.length <= 5, 'en çok 5 kopya saklanır');
    assert.ok(doc.querySelector('[data-snapshot-restore]'));
    const oldest = snapshots[0];
    assert.equal(oldest.counts.series, 3);

    w.eval(`applySnapshot(${JSON.stringify(snapshots[0])})`);
    assert.equal(w.eval('seriesData.length'), 3, 'kopyadan geri yükleme eski hali getirir');

    // Sorun kalmayınca olumlu mesaj
    w.eval("seriesData = []; moviesData = []; tagsData = []; renderMaintenance();");
    assert.ok(doc.querySelector('.maintenance-ok'));
    w.close();
});

test('yedek hatırlatması: hiç yedek yoksa uyarır, yedek alınınca kaybolur', () => {
    const w = loadApp({ moviesData: [{ id: 1, name: 'Film', createdAt: '2024-01-01T00:00:00Z' }] });
    const doc = w.document;
    const banner = doc.getElementById('backupBanner');
    assert.ok(!banner.classList.contains('hidden'), 'hiç yedek alınmamışken uyarı görünür');
    assert.ok(banner.textContent.includes('henüz hiç yedek almadın'));

    // Erteleme uyarıyı gizler
    banner.querySelector('[data-backup-snooze]').click();
    assert.ok(banner.classList.contains('hidden'));

    // Eski bir yedek tarihi tekrar uyarı çıkarır
    w.localStorage.removeItem('backupReminderSnoozedAt');
    w.localStorage.setItem('lastBackupAt', new Date(Date.now() - 45 * 86400000).toISOString());
    w.eval('renderBackupReminder()');
    assert.ok(doc.getElementById('backupBanner').textContent.includes('45 gün geçti'));

    // Yedek alınınca uyarı kalkar
    w.eval('markBackupTaken()');
    assert.ok(doc.getElementById('backupBanner').classList.contains('hidden'));
    assert.equal(JSON.parse(JSON.stringify(w.eval('backupStatus().state'))), 'ok');
    w.close();
});

test('tekrar izleme: diziyi baştan başlatır, filmi tekrar işaretler, günlüğü bozmaz', () => {
    const w = loadApp({
        seriesData: [{ id: 1, name: 'Bitmiş Dizi', platform: 'Netflix', categories: [], runtime: 50,
            seasons: [{ season: 1, totalEpisodes: 4, watchedEpisodes: 4, lastWatchedAt: '2026-01-01T00:00:00Z' }],
            createdAt: '2024-01-01T00:00:00Z' }],
        moviesData: [{ id: 2, name: 'İzlenmiş Film', watched: true, runtime: 100, categories: [],
            lastWatchedAt: '2026-01-01T00:00:00Z', createdAt: '2024-01-01T00:00:00Z' }]
    });
    const doc = w.document;

    w.openCardDetail('series', 1);
    doc.querySelector('#cardDetailBody .start-rewatch').click();
    w.closeCardDetail();
    assert.equal(w.eval('seriesData[0].rewatchCount'), 1);
    assert.equal(w.eval('seriesData[0].seasons[0].watchedEpisodes'), 0, 'ilerleme sıfırlanır');
    assert.equal(w.localStorage.getItem('watchLog'), null, 'baştan izleme günlüğe eksi bölüm yazmaz');
    assert.ok(doc.querySelector('.series-card .rewatch-badge'), 'kartta tekrar rozeti görünür');

    // Bildirimden geri alma eski ilerlemeyi getirir
    Array.from(doc.querySelectorAll('#toastContainer button')).find(b => b.textContent === 'Geri Al').click();
    assert.equal(w.eval('seriesData[0].seasons[0].watchedEpisodes'), 4);
    assert.equal(w.eval('seriesData[0].rewatchCount'), 0);

    w.openCardDetail('movie', 2);
    doc.querySelector('#cardDetailBody .movie-card .movie-rewatch').click();
    w.closeCardDetail();
    assert.equal(w.eval('moviesData[0].rewatchCount'), 1);
    const log = JSON.parse(w.localStorage.getItem('watchLog'));
    assert.deepEqual([log.length, log[0].k, log[0].n, log[0].m], [1, 'movie', 1, 100]);
    w.close();
});

test('arama filtreleri: y:, platform:, etiket:, puan:>, durum:', () => {
    const w = loadApp({
        categoriesData: [{ id: 1, name: 'Dram', color: '#111111' }],
        seriesData: [
            { id: 1, name: 'Eski Dizi', platform: 'Netflix', categories: [1], tags: ['Gizem'], imdbRating: 9,
              releaseDate: '2008-05-01', seasons: [{ season: 1, totalEpisodes: 4, watchedEpisodes: 2 }], createdAt: '2024-01-01T00:00:00Z' },
            { id: 2, name: 'Yeni Dizi', platform: 'Max', categories: [], tags: [], imdbRating: 6,
              releaseDate: '2024-05-01', seasons: [{ season: 1, totalEpisodes: 4, watchedEpisodes: 4 }], createdAt: '2024-01-01T00:00:00Z' }
        ],
        moviesData: []
    });
    const doc = w.document;
    const search = doc.getElementById('searchSeries');
    const shown = () => JSON.parse(JSON.stringify(Array.from(doc.querySelectorAll('#seriesList .card-title')).map(e => e.textContent.trim())));
    const find = q => { search.value = q; search.dispatchEvent(new w.Event('input')); return shown(); };

    assert.deepEqual(find('y:2008'), ['Eski Dizi (2008)']);
    assert.deepEqual(find('y:2000-2010'), ['Eski Dizi (2008)']);
    assert.deepEqual(find('platform:netflix'), ['Eski Dizi (2008)']);
    assert.deepEqual(find('etiket:gizem'), ['Eski Dizi (2008)']);
    assert.deepEqual(find('kategori:dram'), ['Eski Dizi (2008)']);
    assert.deepEqual(find('puan:>8'), ['Eski Dizi (2008)']);
    assert.deepEqual(find('durum:tamamlandı'), ['Yeni Dizi (2024)']);
    assert.deepEqual(find('durum:izleniyor'), ['Eski Dizi (2008)']);
    assert.deepEqual(find('dizi puan:<7'), ['Yeni Dizi (2024)'], 'serbest metin ve filtre birlikte çalışır');
    assert.equal(find('y:1999').length, 0);
    // Tanınmayan anahtar düz metin sayılır, uygulamayı kırmaz
    assert.equal(find('saat:12').length, 0);

    const parsed = JSON.parse(JSON.stringify(w.parseSearchQuery('etiket:"bilim kurgu" dark y:2020')));
    assert.equal(parsed.text, 'dark');
    assert.deepEqual(parsed.filters, [{ key: 'tag', op: '', value: 'bilim kurgu' }, { key: 'year', op: '', value: '2020' }]);
    w.close();
});

test('sabitleme: sabitlenen kayıt sıralamadan bağımsız üstte kalır', () => {
    const w = loadApp({
        moviesData: [
            { id: 1, name: 'Alfa', watched: false, categories: [], createdAt: '2024-03-01T00:00:00Z' },
            { id: 2, name: 'Zeta', watched: false, categories: [], createdAt: '2024-01-01T00:00:00Z' }
        ]
    });
    const doc = w.document;
    const sort = doc.getElementById('moviesSortSelect');
    sort.value = 'alphabetical';
    sort.dispatchEvent(new w.Event('change'));
    const titles = sel => JSON.parse(JSON.stringify(Array.from(doc.querySelectorAll(sel + ' .card-title')).map(e => e.textContent.trim())));
    const shown = () => titles('#moviesList');
    const pinnedShown = () => JSON.parse(JSON.stringify(Array.from(doc.querySelectorAll('#moviesPinnedList .pinned-title')).map(e => e.textContent.trim())));
    assert.deepEqual(shown(), ['Alfa', 'Zeta']);
    assert.ok(doc.getElementById('moviesPinnedWrap').classList.contains('hidden'), 'sabitlenen yokken satır gizli');

    const zetaCard = Array.from(doc.querySelectorAll('.movie-card')).find(c => c.textContent.includes('Zeta'));
    zetaCard.querySelector('.pin-icon').click();
    // Sabitlenenler ayrı bir ızgara satırında durur: masonry sütunlarında alt alta kalmasınlar
    assert.deepEqual(pinnedShown(), ['Zeta']);
    assert.deepEqual(shown(), ['Alfa'], 'sabitlenen ana listeden çıkar');
    assert.ok(!doc.getElementById('moviesPinnedWrap').classList.contains('hidden'));
    assert.equal(doc.getElementById('moviesPinnedCount').textContent, '1');
    assert.equal(doc.getElementById('moviesPinnedList').className, 'pinned-grid', 'sabitlenenler her zaman ızgara şeritte');
    assert.equal(doc.querySelectorAll('#moviesPinnedList .poster-wrapper').length, 0, 'şeritte tam kart değil kompakt kart kullanılır');
    assert.equal(w.eval('moviesData.find(m => m.id === 2).pinned'), true);
    assert.ok(doc.querySelector('#moviesPinnedList .movie-card').classList.contains('is-pinned'));

    // İkinci kaydı da sabitleyince ikisi de aynı satırda
    Array.from(doc.querySelectorAll('#moviesList .movie-card')).find(c => c.textContent.includes('Alfa')).querySelector('.pin-icon').click();
    assert.deepEqual(pinnedShown(), ['Alfa', 'Zeta']);
    assert.equal(shown().length, 0);

    // Tekrar basınca sabitleme kalkar
    Array.from(doc.querySelectorAll('#moviesPinnedList .movie-card')).find(c => c.textContent.includes('Zeta')).querySelector('.pin-icon').click();
    assert.deepEqual(pinnedShown(), ['Alfa']);
    assert.deepEqual(shown(), ['Zeta']);
    w.close();
});

test('nerede izlenir: TMDB sağlayıcıları ayrıştırılır ve kartta gösterilir', async () => {
    const w = loadApp({ moviesData: [{ id: 1, name: 'Film', categories: [], tmdbId: 55, createdAt: '2024-01-01T00:00:00Z' }] });
    w.localStorage.setItem('tmdbKey', 'test');
    w.fetch = async url => {
        const u = new URL(url);
        if (!u.pathname.includes('/movie/55')) return { ok: true, status: 200, json: async () => ({ results: [] }) };
        return { ok: true, status: 200, json: async () => ({
            id: 55, title: 'Film', overview: 'Açıklama', runtime: 120, release_date: '2020-01-01',
            'watch/providers': { results: { TR: {
                flatrate: [{ provider_name: 'Netflix', display_priority: 2 }, { provider_name: 'BluTV', display_priority: 1 }],
                ads: [{ provider_name: 'Tabii', display_priority: 5 }],
                rent: [{ provider_name: 'Apple TV', display_priority: 1 }],
                buy: [{ provider_name: 'Google Play Movies', display_priority: 1 }]
            }, US: { flatrate: [{ provider_name: 'Hulu' }] } } }
        }) };
    };

    const info = JSON.parse(JSON.stringify(await w.fetchTitleDetails('movie', { source: 'tmdb', id: 55, title: 'Film' })));
    assert.deepEqual(info.providers.flatrate, ['BluTV', 'Netflix', 'Tabii'], 'öncelik sırasına göre, abonelik ve reklamlı birlikte');
    assert.deepEqual(info.providers.rent, ['Apple TV+']);
    assert.deepEqual(info.providers.buy, ['Google Play Movies']);
    assert.equal(info.platform, 'BluTV', 'tek platform alanı en öncelikli olandan gelir');

    // Toplu doldurma kayda yazar ve kart gösterir
    const result = JSON.parse(JSON.stringify(await w.fillItem('movie', w.eval('moviesData[0]'), {})));
    assert.ok(result.filled.includes('nerede izlenir'));
    w.eval('refreshAll()');
    w.openCardDetail('movie', 1);
    const row = w.document.querySelector('#cardDetailBody .movie-card .providers-row');
    assert.ok(row, 'kartta sağlayıcı satırı olmalı');
    const text = row.textContent.replace(/\s+/g, ' ');
    assert.ok(text.includes('Abonelikte') && text.includes('Netflix') && text.includes('Kiralık') && text.includes('Apple TV+'));
    assert.ok(!text.includes('Hulu'), 'başka ülkenin sağlayıcıları gelmez');

    // Arama filtresi sağlayıcı adlarını da görür
    const search = w.document.getElementById('searchMovies');
    search.value = 'platform:blutv';
    search.dispatchEvent(new w.Event('input'));
    assert.equal(w.document.querySelectorAll('#moviesList .movie-card').length, 1);
    await new Promise(r => setTimeout(r, 60)); // detayın arka plan istekleri bitsin
    w.close();
});

test('takvim aboneliği: gist\'e yazar, sabit adres verir, yayından kaldırır', async () => {
    const w = loadApp({
        seriesData: [{ id: 1, name: 'Dizi', platform: 'Netflix', categories: [],
            seasons: [{ season: 1, totalEpisodes: 4, watchedEpisodes: 0, releaseDate: '2030-04-01' }], createdAt: '2024-01-01T00:00:00Z' }]
    });
    w.localStorage.setItem('gistToken', 'test-token');
    w.localStorage.setItem('gistId', 'abc123');
    const calls = [];
    w.fetch = async (url, options = {}) => {
        calls.push({ url, method: options.method || 'GET', body: options.body ? JSON.parse(options.body) : null });
        return { ok: true, status: 200, json: async () => ({ id: 'abc123', owner: { login: 'nurhat' }, files: {} }) };
    };

    const result = JSON.parse(JSON.stringify(await w.publishCalendarToGist()));
    assert.equal(result.count, 1);
    assert.equal(result.url, 'https://gist.githubusercontent.com/nurhat/abc123/raw/izleme-takip-takvim.ics');
    assert.equal(w.localStorage.getItem('calendarIcsUrl'), result.url);
    assert.equal(calls[0].method, 'PATCH');
    const written = calls[0].body.files['izleme-takip-takvim.ics'].content;
    assert.ok(written.includes('DTSTART;VALUE=DATE:20300401') && written.includes('SUMMARY:Dizi — Sezon 1'));
    assert.ok(!written.includes('myRating') && !written.includes('watchLog'), 'kişisel veriler takvime yazılmaz');

    // Değişiklik yoksa otomatik tazeleme istek atmaz
    w.localStorage.setItem('calendarAutoPublish', '1');
    calls.length = 0;
    await w.refreshPublishedCalendar();
    assert.equal(calls.length, 0, 'içerik aynıysa tekrar yazılmaz');

    // Tarih değişince yazar
    w.eval("seriesData[0].seasons[0].releaseDate = '2030-05-05';");
    await w.refreshPublishedCalendar();
    assert.equal(calls.length, 1);
    assert.ok(calls[0].body.files['izleme-takip-takvim.ics'].content.includes('20300505'));

    // Yayından kaldırma dosyayı siler ve adresi unutur
    calls.length = 0;
    await w.unpublishCalendar();
    assert.equal(calls[0].body.files['izleme-takip-takvim.ics'], null);
    assert.equal(w.localStorage.getItem('calendarIcsUrl'), null);
    w.close();
});

test('sezon grupları: 3 üstü sezonlar gruplanır, sıradaki grup açık gelir', () => {
    const seasons = n => Array.from({ length: n }, (_, k) => ({ season: k + 1, totalEpisodes: 10, watchedEpisodes: k < 5 ? 10 : k === 5 ? 3 : 0 }));
    const w = loadApp({
        seriesData: [
            { id: 1, name: 'Uzun Dizi', platform: 'Netflix', categories: [], seasons: seasons(14), createdAt: '2024-01-01T00:00:00Z' },
            { id: 2, name: 'Kısa Dizi', platform: 'Netflix', categories: [], seasons: seasons(3), createdAt: '2024-01-01T00:00:00Z' }
        ]
    });
    const doc = w.document;
    const card = name => { const item = JSON.parse(JSON.stringify(w.eval('seriesData'))).find(x => x.name === name); w.openCardDetail('series', item.id); return doc.querySelector('#cardDetailBody .series-card'); };

    assert.equal(card('Kısa Dizi').querySelectorAll('.season-group').length, 0, '3 sezonda gruplama yok');

    const groups = card('Uzun Dizi').querySelectorAll('.season-group');
    assert.equal(groups.length, 3, '14 sezon 5\'erli 3 gruba bölünür');
    const titles = JSON.parse(JSON.stringify(Array.from(groups).map(g => g.querySelector('.season-group-title').textContent)));
    assert.deepEqual(titles, ['Sezon 1-5', 'Sezon 6-10', 'Sezon 11-14']);

    // Sıradaki bölüm 6. sezonda: o grup açık, diğerleri kapalı
    assert.ok(!groups[0].classList.contains('is-open'));
    assert.ok(groups[1].classList.contains('is-open'), 'sıradaki bölümün grubu açık gelir');
    assert.equal(groups[1].querySelectorAll('.season-item').length, 5);

    // Grup başlığı toplu ilerlemeyi gösterir
    assert.ok(groups[0].querySelector('.season-group-count').textContent.includes('50/50'));
    assert.ok(groups[1].querySelector('.season-group-count').textContent.includes('3/50'));
    const pips = groups[0].querySelectorAll('.season-pip');
    assert.equal(pips.length, 5);
    assert.ok(pips[0].classList.contains('completed'));
    assert.ok(groups[1].querySelectorAll('.season-pip')[0].classList.contains('watching'));

    // Başlığa tıklayınca kapanır ve yeniden çizimde kapalı kalır
    groups[1].querySelector('.season-group-header').click();
    assert.ok(!card('Uzun Dizi').querySelectorAll('.season-group')[1].classList.contains('is-open'));
    w.eval('filterSeries()');
    assert.ok(!card('Uzun Dizi').querySelectorAll('.season-group')[1].classList.contains('is-open'), 'seçim yeniden çizimde korunur');

    // Göstergeye tıklayınca grubu ve o sezonu açar
    card('Uzun Dizi').querySelectorAll('.season-group')[2].querySelectorAll('.season-pip')[1].click();
    const reopened = card('Uzun Dizi').querySelectorAll('.season-group')[2];
    assert.ok(reopened.classList.contains('is-open'));
    assert.ok(reopened.querySelectorAll('.season-item')[1].querySelector('.season-content').classList.contains('show'));
    w.close();
});

test('görünüm: renk teması ve açık/koyu seçimi saklanır', () => {
    const w = loadApp({});
    const doc = w.document;
    assert.equal(doc.body.getAttribute('data-accent'), 'mor', 'varsayılan tema mor');

    doc.getElementById('openAppearance').click();
    const options = doc.querySelectorAll('#accentOptions [data-accent-id]');
    assert.equal(options.length, 6);
    assert.ok(doc.querySelector('[data-accent-id="mor"]').classList.contains('active'));

    doc.querySelector('[data-accent-id="orman"]').click();
    assert.equal(doc.body.getAttribute('data-accent'), 'orman');
    assert.equal(doc.documentElement.getAttribute('data-accent-boot'), 'orman', 'açılışta renk sıçraması olmasın diye html\'e de yazılır');
    assert.equal(w.localStorage.getItem('accent'), 'orman');
    assert.ok(doc.querySelector('[data-accent-id="orman"]').classList.contains('active'));

    // Koyu tema düğmesi hem gövdeyi hem Tailwind sınıfını günceller
    doc.querySelector('.mode-option[data-mode="dark"]').click();
    assert.ok(doc.body.classList.contains('dark-theme'));
    assert.ok(doc.documentElement.classList.contains('dark'));
    assert.equal(w.localStorage.getItem('theme'), 'dark');
    assert.equal(doc.querySelector('#themeToggle i').className, 'fas fa-sun');
    assert.equal(doc.body.getAttribute('data-accent'), 'orman', 'tema değişince renk seçimi korunur');

    // Başlıktaki düğme ile geri dön
    doc.getElementById('themeToggle').click();
    assert.ok(!doc.body.classList.contains('dark-theme'));
    assert.ok(!doc.documentElement.classList.contains('dark'));

    // Bilinmeyen değer varsayılana düşer
    w.localStorage.setItem('accent', 'uydurma');
    assert.equal(JSON.parse(JSON.stringify(w.currentAccent())), 'mor');
    w.close();
});

test('sabitlenenler şeridi: kompakt kartlar, boşluk bırakmadan yan yana', () => {
    const w = loadApp({
        seriesData: [
            // Biri 14 sezonlu (tam kartta çok uzun), diğeri tek sezonlu
            { id: 1, name: 'Uzun Dizi', platform: 'Netflix', categories: [], pinned: true, imdbRating: 8,
              seasons: Array.from({ length: 14 }, (_, k) => ({ season: k + 1, totalEpisodes: 10, watchedEpisodes: k < 2 ? 10 : 0 })),
              createdAt: '2024-01-01T00:00:00Z' },
            { id: 2, name: 'Kısa Dizi', platform: 'Max', categories: [], pinned: true,
              seasons: [{ season: 1, totalEpisodes: 4, watchedEpisodes: 4 }], createdAt: '2024-01-01T00:00:00Z' },
            { id: 3, name: 'Sabitsiz', platform: 'Max', categories: [],
              seasons: [{ season: 1, totalEpisodes: 4, watchedEpisodes: 0 }], createdAt: '2024-01-01T00:00:00Z' }
        ]
    });
    const doc = w.document;
    const cards = doc.querySelectorAll('#seriesPinnedList .pinned-card');
    assert.equal(cards.length, 2);
    assert.equal(doc.querySelectorAll('#seriesPinnedList .season-group').length, 0, 'şeritte sezon listesi yok');
    assert.equal(doc.querySelectorAll('#seriesPinnedList .providers-row').length, 0);

    // Sıradaki bölüm düğmesi şeritten de çalışır
    const pinnedCard = name => Array.from(doc.querySelectorAll('#seriesPinnedList .pinned-card')).find(c => c.textContent.includes(name));
    const next = pinnedCard('Uzun Dizi').querySelector('.increase-episode');
    assert.ok(next, 'sıradaki bölüm düğmesi olmalı');
    assert.ok(next.textContent.includes('S3·B1'));
    next.click();
    assert.equal(w.eval('seriesData[0].seasons[2].watchedEpisodes'), 1);

    // Biten dizide düğme yok, ilerleme %100
    const finished = pinnedCard('Kısa Dizi');
    assert.equal(finished.querySelectorAll('.increase-episode').length, 0);
    assert.ok(finished.querySelector('.pinned-progress').textContent.includes('4/4'));

    // Başlığa tıklayınca kartın tam hâli pencerede açılır
    finished.querySelector('.pinned-title').click();
    assert.ok(doc.getElementById('cardDetailModal').classList.contains('active'));
    assert.ok(doc.getElementById('cardDetailBody').textContent.includes('Kısa Dizi'));
    w.eval("closeModal(document.getElementById('cardDetailModal'))");

    // Şeritteki raptiye sabitlemeyi kaldırır
    pinnedCard('Kısa Dizi').querySelector('.pin-icon').click();
    assert.equal(doc.querySelectorAll('#seriesPinnedList .pinned-card').length, 1);
    assert.equal(w.eval('seriesData.find(s => s.id === 2).pinned'), false);
    w.close();
});

test('kart detayı: sabitlenene tıklayınca düzenleme değil tam kart açılır', () => {
    const w = loadApp({
        seriesData: [{ id: 1, name: 'Sabit Dizi', platform: 'Netflix', categories: [], pinned: true,
            description: 'Açıklama metni',
            seasons: [{ season: 1, totalEpisodes: 6, watchedEpisodes: 2 }], createdAt: '2024-01-01T00:00:00Z' }]
    });
    const doc = w.document;
    const detail = doc.getElementById('cardDetailModal');
    const body = doc.getElementById('cardDetailBody');

    doc.querySelector('#seriesPinnedList .pinned-title').click();
    assert.ok(detail.classList.contains('active'), 'detay penceresi açılır');
    assert.ok(!doc.getElementById('seriesModal').classList.contains('active'), 'düzenleme penceresi açılmaz');
    assert.ok(body.querySelector('.series-card'), 'pencerede tam kart var');
    assert.ok(body.querySelector('.season-item'), 'sezonlar da görünür');
    assert.ok(body.textContent.includes('Açıklama metni'));

    // Penceredeki bölüm düğmesi çalışır ve kart yerinde güncellenir
    body.querySelector('.next-episode .increase-episode').click();
    assert.equal(w.eval('seriesData[0].seasons[0].watchedEpisodes'), 3);
    assert.ok(doc.getElementById('cardDetailBody').textContent.includes('3/6'), 'kart tazelenir');
    assert.ok(detail.classList.contains('active'), 'pencere açık kalır');

    // Düzenle düğmesi detayı kapatıp düzenleme penceresini açar
    doc.querySelector('#cardDetailBody .edit-icon').click();
    assert.ok(!detail.classList.contains('active'));
    assert.ok(doc.getElementById('seriesModal').classList.contains('active'));
    assert.equal(doc.getElementById('seriesName').value, 'Sabit Dizi');
    w.eval("closeModal(document.getElementById('seriesModal'))");

    // Posterden de açılır; kayıt silinince pencere kendini kapatır
    doc.querySelector('#seriesPinnedList .pinned-poster').click();
    assert.ok(detail.classList.contains('active'));
    w.eval('removeSeries(1)');
    assert.ok(!detail.classList.contains('active'), 'kayıt gidince pencere kapanır');
    w.close();
});

test('poster önizlemesi: fragmanı olan film posterleri işaretlenir, önizleme açılıp kapanır', () => {
    const w = loadApp({
        moviesData: [
            { id: 1, name: 'Fragmanlı Film', imageUrl: 'https://img/a.jpg', categories: [],
              trailerUrl: 'https://www.youtube.com/watch?v=abcdefghij1', createdAt: '2024-01-01T00:00:00Z' },
            { id: 2, name: 'Fragmansız Film', imageUrl: 'https://img/b.jpg', categories: [], createdAt: '2024-01-01T00:00:00Z' },
            { id: 3, name: 'Postersiz Film', categories: [],
              trailerUrl: 'https://www.youtube.com/watch?v=abcdefghij2', createdAt: '2024-01-01T00:00:00Z' }
        ],
        seriesData: [
            { id: 9, name: 'Dizi', imageUrl: 'https://img/c.jpg', categories: [],
              trailerUrl: 'https://www.youtube.com/watch?v=abcdefghij3',
              seasons: [{ season: 1, totalEpisodes: 2, watchedEpisodes: 0 }], createdAt: '2024-01-01T00:00:00Z' }
        ]
    });
    const doc = w.document;
    const marked = doc.querySelectorAll('#moviesList [data-hover-trailer]');
    assert.equal(marked.length, 1, 'yalnızca fragmanı ve posteri olan film işaretlenir');
    assert.equal(marked[0].getAttribute('data-hover-trailer'), 'abcdefghij1');
    assert.equal(marked[0].getAttribute('data-hover-title'), 'Fragmanlı Film');
    assert.equal(doc.querySelectorAll('#seriesList [data-hover-trailer]').length, 0, 'dizi kartlarında yok');

    // Önizleme katmanı açılır
    w.eval("startPosterPreview(document.querySelector('#moviesList [data-hover-trailer]'))");
    const wrapper = doc.querySelector('#moviesList [data-hover-trailer]');
    assert.ok(wrapper.classList.contains('is-previewing'));
    const iframe = wrapper.querySelector('.poster-preview iframe');
    assert.ok(iframe, 'önizleme iframe\'i eklenir');
    assert.ok(iframe.src.includes('abcdefghij1') && iframe.src.includes('mute=1') && iframe.src.includes('autoplay=1'));

    // Durdurunca katman ve sınıf temizlenir
    w.eval('stopPosterPreview()');
    assert.ok(!wrapper.classList.contains('is-previewing'));
    assert.equal(wrapper.querySelectorAll('.poster-preview').length, 0);

    // Liste yeniden çizilince önizleme kapanır
    w.eval("startPosterPreview(document.querySelector('#moviesList [data-hover-trailer]'))");
    w.eval('filterMovies()');
    assert.equal(doc.querySelectorAll('.poster-preview').length, 0, 'yeniden çizimde artık kalmaz');
    w.close();
});

test('yeni sezon rozeti: eklenen sezon bitirilene kadar görünür', () => {
    const w = loadApp({
        seriesData: [{ id: 1, name: 'Süren Dizi', platform: 'Netflix', categories: [],
            seasons: [{ season: 1, totalEpisodes: 4, watchedEpisodes: 4 }, { season: 2, totalEpisodes: 6, watchedEpisodes: 0 }],
            newSeasons: [2], createdAt: '2024-01-01T00:00:00Z' },
        { id: 2, name: 'Eski Dizi', platform: 'Netflix', categories: [],
            seasons: [{ season: 1, totalEpisodes: 4, watchedEpisodes: 0 }], createdAt: '2024-01-01T00:00:00Z' }]
    });
    const doc = w.document;
    const badges = () => doc.querySelectorAll('.series-card .new-season-badge').length;
    assert.equal(badges(), 1, 'yalnızca yeni sezonu olan dizide rozet var');
    assert.ok(doc.querySelector('.new-season-badge').textContent.includes('S2'));

    // Sezon bitince rozet kalkar
    w.eval('setSeasonWatched(seriesData[0].id, seriesData[0].seasons[1].id, 6); refreshAll()');
    assert.equal(badges(), 0);
    w.close();
});

test('yeni sezon rozeti: formdan elle eklenen sezon da işaretlenir', () => {
    const w = loadApp({
        seriesData: [{ id: 1, name: 'Elle Dizi', platform: 'Netflix', categories: [],
            seasons: [{ season: 1, totalEpisodes: 4, watchedEpisodes: 4 }], createdAt: '2024-01-01T00:00:00Z' }]
    });
    const doc = w.document;
    assert.equal(doc.querySelectorAll('.series-card .new-season-badge').length, 0);
    doc.querySelector('.series-card .edit-icon').click();
    doc.getElementById('addNewSeasonBtn').click();
    const rows = doc.querySelectorAll('#seasonsContainer .season-form-item');
    assert.equal(rows.length, 2, 'yeni sezon satırı eklendi');
    rows[1].querySelector('.season-total-episodes').value = '8';
    doc.getElementById('seriesForm').dispatchEvent(new w.Event('submit', { cancelable: true }));
    assert.equal(doc.querySelectorAll('.series-card .new-season-badge').length, 1);
    w.close();
});

test('tema gezgini: nokta atışı ortak temaya göre sıralar, temalar birlikte seçilir, eklerken etiket önerilir', async () => {
    const w = loadApp({ seriesData: [{ id: 1, name: 'Dark', categories: [], tmdbId: 70523, tmdbType: 'tv',
        seasons: [{ season: 1, totalEpisodes: 10, watchedEpisodes: 10 }], createdAt: '2024-01-01T00:00:00Z' }] });
    w.localStorage.setItem('tmdbKey', 'test');
    const json = body => ({ ok: true, status: 200, json: async () => body });
    const seenKeywords = [];
    w.fetch = async url => {
        const u = new URL(url);
        const page = u.searchParams.get('page') || '1';
        const kw = u.searchParams.get('with_keywords');
        if (u.pathname.endsWith('/tv/70523/keywords')) return json({ results: [
            { id: 4379, name: 'time travel' }, { id: 818, name: 'based on novel or book' }, { id: 9999, name: 'small town' }] });
        if (u.pathname.endsWith('/tv/70523/recommendations')) return json({ results: page === '1' ? Array.from({ length: 9 }, (_, i) => ({ id: 100 + i, name: 'Benzer ' + i })) : [] });
        if (u.pathname.includes('/discover/')) {
            seenKeywords.push(kw);
            if (page !== '1') return json({ results: [], total_results: 0 });
            const tv = u.pathname.endsWith('/tv');
            if (kw === '4379') return json({ total_results: 40, results: tv
                ? [{ id: 70523, name: 'Dark' }, { id: 201, name: 'İki Temalı Dizi' }, { id: 202, name: 'Tek Temalı Dizi' }]
                : [{ id: 301, title: 'Zaman Filmi' }] });
            if (kw === '9999') return json({ total_results: 5000, results: tv ? [{ id: 201, name: 'İki Temalı Dizi' }] : [] });
            if (kw === '4379,9999') return json({ total_results: 1, results: tv ? [{ id: 201, name: 'İki Temalı Dizi' }] : [] });
        }
        return json({ results: [] });
    };
    const doc = w.document;
    const tick = () => new Promise(r => setTimeout(r, 30));
    const titles = () => Array.from(doc.querySelectorAll('#recsModalList .rec-title')).map(e => e.textContent.trim());

    await w.showSimilarFor('series', 1);
    const chips = Array.from(doc.querySelectorAll('#recsModalThemes .theme-chip')).map(c => c.textContent.trim());
    assert.deepEqual(chips, ['Nokta atışı', 'Benzerleri', 'Zaman yolculuğu', 'Küçük kasaba'], 'gürültü anahtar kelimeler elenir, Türkçeleştirilir');
    assert.equal(titles()[0], 'İki Temalı Dizi', 'en çok ortak teması olan başta');
    assert.ok(!titles().includes('Dark'), 'yapımın kendisi listede yok');
    assert.ok(doc.querySelector('#recsModalList .rec-card--poster .rec-match-text').textContent.includes('2/2 ortak tema'));

    doc.querySelector('#recsModalThemes [data-theme-id="similar"]').click();
    await tick();
    assert.equal(titles().length, 9);

    // Tek tema: dizi ve film birlikte; ikinci tema eklenince yalnızca ikisini de taşıyan kalır
    doc.querySelector('#recsModalThemes [data-theme-id="4379"]').click();
    await tick();
    assert.deepEqual(titles().sort(), ['Tek Temalı Dizi', 'Zaman Filmi', 'İki Temalı Dizi'].sort());
    doc.querySelector('#recsModalThemes [data-theme-id="9999"]').click();
    await tick();
    assert.deepEqual(titles(), ['İki Temalı Dizi']);
    assert.ok(seenKeywords.includes('4379,9999'), 'temalar VE ile sorgulanır');

    doc.querySelector('#recsModalList [data-rec-add]').click();
    for (let i = 0; i < 10; i++) await tick(); // otomatik doldurma bitsin
    assert.deepEqual(JSON.parse(JSON.stringify(w.getTagsFromContainer('seriesTagsContainer'))), ['zaman yolculuğu', 'küçük kasaba']);
    w.close();
});

test('yeni sezon kontrolü: çıkan sezon karttan eklenir, gelecek sezonun tarihi gösterilir', async () => {
    const w = loadApp({ seriesData: [{ id: 1, name: 'Süren Dizi', categories: [], tmdbId: 77, tmdbType: 'tv',
        seasons: [{ season: 1, totalEpisodes: 8, watchedEpisodes: 8 }], createdAt: '2024-01-01T00:00:00Z' }] });
    w.localStorage.setItem('tmdbKey', 'test');
    const future = new Date(Date.now() + 40 * 86400000).toISOString().slice(0, 10);
    w.fetch = async url => {
        const u = new URL(url);
        if (/\/tv\/77$/.test(u.pathname)) return { ok: true, status: 200, json: async () => ({
            id: 77, name: 'Süren Dizi', status: 'Returning Series',
            seasons: [{ season_number: 1, episode_count: 10, air_date: '2020-01-01' },
                { season_number: 2, episode_count: 6, air_date: '2022-01-01' },
                { season_number: 3, episode_count: 0, air_date: future }]
        }) };
        return { ok: true, status: 200, json: async () => ({ results: [] }) };
    };
    const doc = w.document;
    assert.equal(doc.querySelectorAll('.series-card .season-check').length, 0);
    await w.checkNewSeason(1);

    assert.equal(w.eval('seriesData[0].seasons.length'), 1, 'sezon kendiliğinden eklenmez');
    assert.equal(w.eval('seriesData[0].seasons[0].totalEpisodes'), 10, 'mevcut sezonun bölüm sayısı güncellenir');
    assert.ok(doc.querySelector('.series-card .season-check.is-available').textContent.includes('Sezon 2 çıktı'));
    assert.ok(doc.querySelector('.series-card .season-check.is-upcoming').textContent.includes('Sezon 3'));
    assert.ok(JSON.parse(JSON.stringify(w.getDatedReleases())).some(e => e.date === future && e.label === 'Sezon 3'), 'takvime de düşer');

    doc.querySelector('.series-card .add-found-seasons').click();
    assert.deepEqual(JSON.parse(JSON.stringify(w.eval('seriesData[0].seasons.map(s => s.season)'))), [1, 2]);
    assert.equal(doc.querySelectorAll('.series-card .season-check.is-available').length, 0);
    assert.ok(doc.querySelector('.series-card .new-season-badge'), 'eklenen sezon rozet alır');
    assert.ok(doc.querySelector('.series-card .season-check.is-upcoming'), 'gelecek sezon bilgisi kalır');
    w.close();
});

test('kart: açıklama düğmeyle açılır, küçük kart görünümü seçilip hatırlanır', () => {
    const w = loadApp({ seriesData: [{ id: 1, name: 'Dizi', categories: [], description: 'Uzun açıklama',
        seasons: [{ season: 1, totalEpisodes: 4, watchedEpisodes: 1 }], createdAt: '2024-01-01T00:00:00Z' }] });
    const doc = w.document;
    const content = () => doc.querySelector('.series-card .desc-content');
    assert.ok(!content().classList.contains('show'), 'açıklama kapalı gelir');
    doc.querySelector('.series-card .desc-toggle').click();
    assert.ok(content().classList.contains('show'));
    w.eval('refreshAll()');
    assert.ok(content().classList.contains('show'), 'liste yeniden çizilince açık kalır');
    assert.ok(content().textContent.includes('Uzun açıklama'));

    doc.querySelector('#seriesContent .view-button[data-view="4"]').click();
    assert.ok(doc.getElementById('seriesList').classList.contains('is-compact'));
    assert.equal(w.localStorage.getItem('seriesView'), '4');
    w.close();
});

test('kart: biten dizi rozetli ve renkli, ayrıntılar yalnızca detayda, poster detayı açar', () => {
    const w = loadApp({ seriesData: [
        { id: 1, name: 'Biten Dizi', platform: 'Netflix', categories: [], tags: ['etiket1'], trailerUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', imageUrl: 'https://example.com/p.jpg',
          seasons: [{ season: 1, totalEpisodes: 4, watchedEpisodes: 4 }], createdAt: '2024-01-01T00:00:00Z' },
        { id: 2, name: 'Süren Dizi', platform: 'Netflix', categories: [],
          seasons: [{ season: 1, totalEpisodes: 4, watchedEpisodes: 1 }], createdAt: '2024-01-01T00:00:00Z' }] });
    const doc = w.document;
    const cards = Array.from(doc.querySelectorAll('#seriesList .series-card'));
    const done = cards.find(c => c.textContent.includes('Biten Dizi'));
    const going = cards.find(c => c.textContent.includes('Süren Dizi'));

    assert.ok(done.classList.contains('is-completed') && done.querySelector('.finished-ribbon'), 'biten dizi renkli ve rozetli');
    assert.ok(!going.classList.contains('is-completed') && !going.querySelector('.finished-ribbon'));
    assert.ok(!done.textContent.includes('Bu diziyi bitirdin'), 'ana sayfada "Bu diziyi bitirdin" yok');
    assert.ok(!done.querySelector('.seasons-container') && !done.querySelector('.start-rewatch'), 'sezon listesi ve baştan izle yalnızca detayda');
    assert.ok(!going.querySelector('.next-episode'), 'sıradaki bölüm kutusu ana kartta yok');

    // Fragman düğmesi yalnızca simge; eylem düğmeleri aynı satırda
    const actions = done.querySelector('.card-actions');
    assert.equal(actions.querySelector('.trailer-btn').textContent.trim(), '');
    assert.ok(['.pin-icon', '.edit-icon', '.delete-icon', '.similar-icon'].every(sel => actions.querySelector(sel)));

    done.querySelector('.poster-wrapper').click();
    const body = doc.getElementById('cardDetailBody');
    assert.ok(body.querySelector('.seasons-container'), 'detayda sezonlar var');
    assert.ok(body.textContent.includes('Bu diziyi bitirdin') && body.querySelector('.start-rewatch'));
    w.openCardDetail('series', 2);
    assert.ok(doc.querySelector('#cardDetailBody .next-episode .increase-episode'), 'sıradaki bölüm kutusu detayda');
    assert.ok(!body.querySelector('.poster-wrapper[data-open-card]'), 'detayda poster tekrar detay açmaz');
    w.close();
});

test('detay penceresi: önceki/sonraki düğmeleri ve klavye okları listede gezdirir', () => {
    const w = loadApp({ seriesData: ['A', 'B', 'C'].map((n, i) => ({ id: i + 1, name: n, categories: [],
        seasons: [{ season: 1, totalEpisodes: 4, watchedEpisodes: 1 }], createdAt: '2024-01-0' + (i + 1) + 'T00:00:00Z' })) });
    const doc = w.document;
    doc.getElementById('seriesSortSelect').value = 'alphabetical';
    doc.getElementById('seriesSortSelect').dispatchEvent(new w.Event('change'));
    w.openCardDetail('series', 1);
    const title = () => doc.querySelector('#cardDetailBody .card-title').textContent.trim();
    assert.ok(title().startsWith('A'));
    assert.equal(doc.getElementById('cardDetailPos').textContent, '1 / 3');
    assert.ok(doc.getElementById('cardDetailPrev').disabled);
    doc.getElementById('cardDetailNext').click();
    assert.ok(title().startsWith('B'));
    doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    assert.ok(title().startsWith('C'));
    assert.ok(doc.getElementById('cardDetailNext').disabled);
    doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    assert.ok(title().startsWith('B'));
    w.close();
});

test('toplu yeni sezon kontrolü: tüm diziler taranır, bulunanlar listelenir ve eklenir', async () => {
    const w = loadApp({ seriesData: [
        { id: 1, name: 'Biten', categories: [], tmdbId: 11, tmdbType: 'tv', seasons: [{ season: 1, totalEpisodes: 8, watchedEpisodes: 8 }], createdAt: '2024-01-01T00:00:00Z' },
        { id: 2, name: 'Aynı', categories: [], tmdbId: 12, tmdbType: 'tv', seasons: [{ season: 1, totalEpisodes: 8, watchedEpisodes: 2 }], createdAt: '2024-01-01T00:00:00Z' },
        { id: 3, name: 'Bırakılan', categories: [], tmdbId: 13, tmdbType: 'tv', userStatus: 'dropped', seasons: [{ season: 1, totalEpisodes: 8, watchedEpisodes: 1 }], createdAt: '2024-01-01T00:00:00Z' }] });
    w.localStorage.setItem('tmdbKey', 'test');
    const asked = [];
    w.fetch = async url => {
        const u = new URL(url);
        const m = /\/tv\/(\d+)$/.exec(u.pathname);
        if (m) asked.push(m[1]);
        const seasons = m && m[1] === '11'
            ? [{ season_number: 1, episode_count: 8, air_date: '2020-01-01' }, { season_number: 2, episode_count: 6, air_date: '2022-01-01' }]
            : [{ season_number: 1, episode_count: 8, air_date: '2020-01-01' }];
        return { ok: true, status: 200, json: async () => (m ? { id: Number(m[1]), name: 'x', seasons } : { results: [] }) };
    };
    const doc = w.document;
    doc.getElementById('openSeasonScan').click();
    const scan = JSON.parse(JSON.stringify(await w.scanAllSeasons({})));
    w.renderSeasonScanResults();
    assert.deepEqual([...new Set(asked)].sort(), ['11', '12'], 'bırakılan dizi taranmaz');
    assert.equal(scan.results.length, 1);
    const rows = doc.querySelectorAll('#seasonScanResults .scan-row');
    assert.equal(rows.length, 1);
    assert.ok(rows[0].textContent.includes('Biten') && rows[0].textContent.includes('Sezon 2 çıkmış'));
    rows[0].querySelector('.add-found-seasons').click();
    assert.equal(w.eval('seriesData[0].seasons.length'), 2);
    assert.ok(doc.querySelector('#seasonScanResults .scan-added'), 'eklenince "Eklendi" yazar');

    // Haftalık otomatik: ayar kapatılabilir ve hatırlanır
    const auto = doc.getElementById('seasonAutoScan');
    assert.ok(auto.checked, 'varsayılan açık');
    auto.checked = false;
    auto.dispatchEvent(new w.Event('change'));
    assert.equal(w.localStorage.getItem('seasonAutoScan'), 'off');
    w.close();
});

test('sonra izle kuyruğu: önerilerden eklenir, sıralanır, Ne izlesem kuyruktan seçer, listeye eklenince düşer', () => {
    const w = loadApp({});
    const doc = w.document;
    const recA = { kind: 'movie', id: 501, title: 'Kuyruk Filmi', year: '2014' };
    const recB = { kind: 'series', id: 601, title: 'Kuyruk Dizisi', year: '2019' };
    assert.equal(w.toggleQueue(recA), true);
    w.toggleQueue(recB);
    const titles = () => Array.from(doc.querySelectorAll('#queueList .queue-title')).map(e => e.textContent.trim().split(' (')[0]);
    assert.deepEqual(titles(), ['Kuyruk Filmi', 'Kuyruk Dizisi']);
    doc.querySelectorAll('#queueList .queue-item')[1].querySelector('[data-queue-move="-1"]').click();
    assert.deepEqual(titles(), ['Kuyruk Dizisi', 'Kuyruk Filmi']);

    doc.getElementById('pickKind').value = 'queue';
    const picks = JSON.parse(JSON.stringify(w.pickCandidates().map(c => c.item.name))).sort();
    assert.deepEqual(picks, ['Kuyruk Dizisi', 'Kuyruk Filmi']);

    // Listeye eklenen yapım kuyruktan düşer
    w.eval("moviesData.push(normalizeMovie({ id: 9, name: 'Kuyruk Filmi', categories: [] })); refreshAll();");
    assert.deepEqual(titles(), ['Kuyruk Dizisi']);
    doc.querySelector('#queueList [data-queue-remove]').click();
    assert.ok(doc.querySelector('#queueList .queue-empty'));
    w.close();
});

test('nerede kaldım notu: detayda yazılır, kartta görünür', () => {
    const w = loadApp({ seriesData: [{ id: 1, name: 'Dizi', categories: [], seasons: [{ season: 1, totalEpisodes: 4, watchedEpisodes: 1 }], createdAt: '2024-01-01T00:00:00Z' }] });
    const doc = w.document;
    assert.ok(!doc.querySelector('#seriesList .where-note-chip'));
    w.openCardDetail('series', 1);
    const input = doc.querySelector('#cardDetailBody .where-note-input');
    input.value = '3. bölümde, kilise sahnesi';
    input.dispatchEvent(new w.Event('change', { bubbles: true }));
    assert.equal(w.eval('seriesData[0].progressNote'), '3. bölümde, kilise sahnesi');
    assert.ok(doc.querySelector('#seriesList .where-note-chip').textContent.includes('kilise sahnesi'));
    w.close();
});

test('durum sayıları ve bitmeye en yakın sıralaması', () => {
    const mk = (id, name, watched, total) => ({ id, name, categories: [], seasons: [{ season: 1, totalEpisodes: total, watchedEpisodes: watched }], createdAt: '2024-01-01T00:00:00Z' });
    const w = loadApp({ seriesData: [mk(1, 'Çok kaldı', 1, 20), mk(2, 'Az kaldı', 9, 10), mk(3, 'Bitti', 5, 5), mk(4, 'Başlanmadı', 0, 3)] });
    const doc = w.document;
    const count = f => doc.querySelector(`#seriesContent .filter-button[data-filter="${f}"] .filter-count`).textContent;
    assert.equal(count('all'), '4');
    assert.equal(count('watching'), '2');
    assert.equal(count('completed'), '1');
    doc.getElementById('seriesSortSelect').value = 'near-end';
    doc.getElementById('seriesSortSelect').dispatchEvent(new w.Event('change'));
    // Masonry sütunlarında okuma sırası: satır satır, soldan sağa
    const cols = Array.from(doc.querySelectorAll('#seriesList > .masonry-col')).map(c => Array.from(c.querySelectorAll('.card-title')));
    assert.ok(cols.length > 1, 'kartlar sütunlara dağıtılır');
    const order = [];
    for (let row = 0; order.length < 4; row++) cols.forEach(c => { if (c[row]) order.push(c[row].textContent.trim().split(' (')[0]); });
    assert.deepEqual(order, ['Az kaldı', 'Çok kaldı', 'Başlanmadı', 'Bitti']);
    assert.ok(cols[0][0].textContent.includes('Az kaldı') && cols[1][0].textContent.includes('Çok kaldı'), 'ilk iki kart yan yana');
    w.close();
});

test('büyük liste: kartlar parça parça çizilir, kaydırınca devamı gelir', () => {
    const window = createWindow();
    let trigger = null;
    window.IntersectionObserver = class { constructor(cb) { trigger = cb; } observe() {} disconnect() {} };
    const many = Array.from({ length: 80 }, (_, i) => ({ id: i + 1, name: 'Dizi ' + (i + 1), categories: [],
        seasons: [{ season: 1, totalEpisodes: 2, watchedEpisodes: 1 }], createdAt: '2024-01-01T00:00:00Z' }));
    window.localStorage.setItem('seriesData', JSON.stringify(many));
    runApp(window);
    const doc = window.document;
    assert.equal(doc.querySelectorAll('#seriesList .series-card').length, 36);
    assert.ok(doc.querySelector('.list-sentinel[data-list="series"]'));
    trigger([{ isIntersecting: true }]);
    assert.equal(doc.querySelectorAll('#seriesList .series-card').length, 72);
    // Yeniden çizimde açılmış kartlar korunur
    window.eval('refreshAll()');
    assert.equal(doc.querySelectorAll('#seriesList .series-card').length, 72);
    trigger([{ isIntersecting: true }]);
    assert.equal(doc.querySelectorAll('#seriesList .series-card').length, 80);
    assert.ok(!doc.querySelector('.list-sentinel[data-list="series"]'));
    window.close();
});

test('sonra izle kuyruğu senkronu: daha yeni olan cihazın kuyruğu alınır, eski olan ezmez', () => {
    const w = loadApp({});
    w.toggleQueue({ kind: 'movie', id: 1, title: 'Yerel' });
    const localAt = Number(w.localStorage.getItem('watchQueueAt'));
    assert.ok(localAt > 0);
    const state = JSON.parse(JSON.stringify(w.getSyncState()));
    assert.deepEqual(state.queue.items.map(r => r.title), ['Yerel'], 'kuyruk senkron verisinde');

    // Eski tarihli uzak kuyruk yereli ezmez
    w.mergeIncomingData({ series: [], movies: [], categories: [], tags: [], queue: { at: localAt - 1000, items: [{ kind: 'movie', id: 2, title: 'Eski' }] } });
    assert.deepEqual(JSON.parse(JSON.stringify(w.getQueue().map(r => r.title))), ['Yerel']);

    // Daha yeni uzak kuyruk alınır ve ekranda görünür
    w.mergeIncomingData({ series: [], movies: [], categories: [], tags: [], queue: { at: localAt + 1000, items: [{ kind: 'series', id: 3, title: 'Uzak' }, { kind: 'movie', id: 1, title: 'Yerel' }] } });
    assert.deepEqual(JSON.parse(JSON.stringify(w.getQueue().map(r => r.title))), ['Uzak', 'Yerel']);
    assert.equal(Number(w.localStorage.getItem('watchQueueAt')), localAt + 1000);
    assert.ok(w.document.querySelector('#queueList').textContent.includes('Uzak'));
    w.close();
});

test('film kartı: izlenen film renkli ve rozetli, ayrıntılar yalnızca detayda, poster detayı açar', () => {
    const w = loadApp({ moviesData: [
        { id: 1, name: 'İzlenen Film', watched: true, categories: [], tags: ['etiket'], imageUrl: 'https://example.com/p.jpg', releaseDate: '2014-11-07', createdAt: '2024-01-01T00:00:00Z' },
        { id: 2, name: 'Bekleyen Film', watched: false, categories: [], createdAt: '2024-01-01T00:00:00Z' }] });
    const doc = w.document;
    const cards = Array.from(doc.querySelectorAll('#moviesList .movie-card'));
    const done = cards.find(c => c.textContent.includes('İzlenen Film'));
    const todo = cards.find(c => c.textContent.includes('Bekleyen Film'));
    assert.ok(done.classList.contains('is-completed') && done.querySelector('.finished-ribbon'));
    assert.ok(!todo.classList.contains('is-completed') && !todo.querySelector('.finished-ribbon'));
    assert.ok(!done.querySelector('.movie-rewatch') && !done.querySelector('.watched-indicator') && !done.querySelector('.tag-badge, .tag'), 'ayrıntılar ana kartta yok');
    done.querySelector('.poster-wrapper').click();
    const body = doc.getElementById('cardDetailBody');
    assert.ok(body.querySelector('.movie-rewatch') && body.querySelector('.watched-indicator'), 'detayda tekrar izledim ve durum var');
    assert.ok(!body.querySelector('.poster-wrapper[data-open-card]'));
    assert.equal(doc.getElementById('cardDetailPos').textContent.split(' / ')[1], '2', 'detayda filmler arasında gezilir');
    w.close();
});

test('poster: çıkışa kalan süre rozeti (film tarihi ve dizinin gelecek sezonu)', () => {
    const day = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
    const w = loadApp({
        moviesData: [{ id: 1, name: 'Yakında Film', categories: [], imageUrl: 'https://example.com/a.jpg', releaseDate: day(12) },
            { id: 2, name: 'Eski Film', categories: [], imageUrl: 'https://example.com/b.jpg', releaseDate: '2010-01-01' }],
        seriesData: [{ id: 3, name: 'Süren', categories: [], imageUrl: 'https://example.com/c.jpg', releaseDate: '2019-01-01',
            seasons: [{ season: 1, totalEpisodes: 8, watchedEpisodes: 8 }],
            seasonCheck: { at: new Date().toISOString(), available: [], upcoming: { season: 2, totalEpisodes: 0, releaseDate: day(3) } } }]
    });
    const doc = w.document;
    const movie = name => Array.from(doc.querySelectorAll('#moviesList .movie-card')).find(c => c.textContent.includes(name));
    assert.ok(movie('Yakında Film').querySelector('.poster-wrapper .poster-countdown').textContent.includes('12 gün kaldı'));
    assert.ok(!movie('Eski Film').querySelector('.poster-countdown'), 'çıkmış yapımda rozet yok');
    const badge = doc.querySelector('#seriesList .series-card .poster-countdown');
    assert.ok(badge.textContent.includes('S2') && badge.textContent.includes('3 gün kaldı') && badge.classList.contains('is-soon'));
    w.close();
});

const settle = (ms = 30) => new Promise(r => setTimeout(r, ms));
const plain = x => JSON.parse(JSON.stringify(x));
const dayFromNow = n => { const d = new Date(Date.now() + n * 86400000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// Yol -> yanıt eşlemesiyle sahte TMDB
function mockTmdb(w, routes) {
    w.localStorage.setItem('tmdbKey', 'test');
    const calls = [];
    w.fetch = async url => {
        const u = new URL(url);
        const path = u.pathname.replace(/^\/3/, '');
        calls.push(path + (u.searchParams.get('language') === 'en-US' ? '#en' : ''));
        const body = routes[path + (u.searchParams.get('language') === 'en-US' ? '#en' : '')] || routes[path];
        if (!body) return { ok: false, status: 404, text: async () => '', json: async () => ({}) };
        return { ok: true, status: 200, json: async () => body };
    };
    return calls;
}

test('bölüm listesi: adlar gelir, konu gizli başlar, bölüme kadar işaretlenir ve geri alınır', async () => {
    const w = loadApp({ seriesData: [{ id: 1, name: 'Haftalık', categories: [], tmdbId: 9, tmdbType: 'tv',
        seasons: [{ id: 11, season: 1, totalEpisodes: 4, watchedEpisodes: 1 }], createdAt: '2024-01-01T00:00:00Z' }] });
    const eps = names => ({ episodes: names.map((name, i) => ({ episode_number: i + 1, name, overview: i === 2 ? '' : 'Konu ' + (i + 1), air_date: i === 3 ? dayFromNow(3) : '2020-01-0' + (i + 1), runtime: 50 })) });
    const calls = mockTmdb(w, {
        '/tv/9/season/1': eps(['Sırlar', 'Yalanlar', '3. Bölüm', '4. Bölüm']),
        '/tv/9/season/1#en': { episodes: [{ episode_number: 3, name: 'Past', overview: 'English plot', air_date: '2020-01-03' }] },
        '/tv/9': { id: 9, aggregate_credits: { cast: [] } }
    });
    const doc = w.document;
    w.eval("openSeasonIds.add('11')");
    w.openCardDetail('series', 1);
    await settle();
    const rows = () => Array.from(doc.querySelectorAll('#cardDetailBody .episode-row'));
    assert.equal(rows().length, 4);
    assert.ok(rows()[2].textContent.includes('Past') && rows()[2].textContent.includes('English plot'), 'Türkçesi eksik olan İngilizceyle tamamlanır');
    assert.ok(!rows()[0].querySelector('.is-hidden') && rows()[1].querySelector('.episode-overview.is-hidden'), 'yalnızca izlenmeyenin konusu gizli');
    assert.ok(rows()[3].querySelector('.episode-check').disabled, 'yayınlanmamış bölüm işaretlenemez');
    assert.ok(doc.querySelector('#cardDetailBody .next-episode-info').textContent.includes('Yalanlar'));

    rows()[1].querySelector('[data-episode-reveal]').click();
    assert.ok(!rows()[1].querySelector('.is-hidden'));

    rows()[2].querySelector('.episode-check').click();
    assert.equal(w.eval('seriesData[0].seasons[0].watchedEpisodes'), 3, '3. bölüme kadar işaretlenir');
    assert.ok(doc.querySelector('#cardDetailBody .next-episode-date').textContent.includes('yayınlanacak'));
    rows()[2].querySelector('.episode-check').click();
    assert.equal(w.eval('seriesData[0].seasons[0].watchedEpisodes'), 2, 'işaretli bölüme basınca geri alınır');
    doc.querySelector('#cardDetailBody .season-item .complete-season').click();
    assert.equal(w.eval('seriesData[0].seasons[0].watchedEpisodes'), 3, '"Sezonu bitir" yayınlanmamış bölümü işaretlemez');
    assert.equal(calls.filter(c => c === '/tv/9/season/1').length, 1, 'yeniden çizim tekrar istek atmaz');
    assert.ok(plain(w.getDatedReleases()).some(e => e.date === dayFromNow(3) && e.label === 'S1 · B4'), 'gelecek bölüm takvime düşer');
    w.close();
});

test('haftalık yeni bölüm: kontrol tarihi kaydeder; kartta, detayda ve yaklaşanlarda görünür', async () => {
    const w = loadApp({ seriesData: [{ id: 1, name: 'Haftalık', categories: [], tmdbId: 9, tmdbType: 'tv', imageUrl: 'https://example.com/a.jpg',
        seasons: [{ id: 11, season: 1, totalEpisodes: 8, watchedEpisodes: 4 }], createdAt: '2024-01-01T00:00:00Z' }] });
    mockTmdb(w, { '/tv/9': { id: 9, name: 'Haftalık', seasons: [{ season_number: 1, episode_count: 8, air_date: '2020-01-01' }],
        next_episode_to_air: { season_number: 1, episode_number: 5, name: 'Beş', air_date: dayFromNow(2) } } });
    await w.checkNewSeason(1);
    assert.deepEqual(plain(w.eval('seriesData[0].nextEpisode')), { season: 1, episode: 5, name: 'Beş', date: dayFromNow(2) });
    assert.ok(w.document.querySelector('#seriesList .poster-countdown').textContent.includes('S1 B5'));
    assert.ok(plain(w.getUpcomingContent()).some(x => x.releaseLabel === 'S1 · B5'));
    w.openCardDetail('series', 1);
    assert.ok(w.document.querySelector('#cardDetailBody').textContent.includes('Yeni bölüm S1 · B5'));
    await settle();
    w.close();
});

test('film serisi: detayda sırayla görünür, eksikler tek tıkla eklenir', async () => {
    const w = loadApp({ moviesData: [{ id: 1, name: 'Üçleme 1', watched: true, categories: [], tmdbId: 101, tmdbType: 'movie', createdAt: '2024-01-01T00:00:00Z' }] });
    const part = (n, date) => ({ id: 100 + n, title: 'Üçleme ' + n, release_date: date });
    const col = { id: 7, name: 'Üçleme [Seri]' };
    const movie = n => ({ ...part(n, '200' + n + '-01-01'), genres: [], belongs_to_collection: col, videos: { results: [{ site: 'YouTube', key: 'dQw4w9WgXcQ', type: 'Trailer' }] },
        credits: { cast: [{ id: 50, name: 'Oyuncu Bir', character: 'Kahraman' }], crew: [{ id: 51, name: 'Yönetmen Bir', job: 'Director' }] } });
    mockTmdb(w, { '/movie/101': movie(1), '/movie/102': movie(2), '/movie/103': movie(3), '/collection/7': { ...col, parts: [part(3, '2003-01-01'), part(1, '2001-01-01'), part(2, '2002-01-01')] } });
    const doc = w.document;
    w.openCardDetail('movie', 1);
    await settle();
    const names = () => Array.from(doc.querySelectorAll('#cardDetailBody .collection-name')).map(e => e.textContent);
    assert.deepEqual(names(), ['Üçleme 1', 'Üçleme 2', 'Üçleme 3'], 'çıkış sırasıyla');
    assert.ok(doc.querySelector('.collection-count').textContent.includes('3 filmden 1 tanesi izlendi'));
    assert.deepEqual(Array.from(doc.querySelectorAll('#cardDetailBody .cast-name')).map(e => e.textContent), ['Yönetmen Bir', 'Oyuncu Bir']);
    doc.querySelector('#cardDetailBody [data-collection-add]').click();
    await settle(80);
    assert.equal(w.eval('moviesData.length'), 3);
    assert.ok(!doc.querySelector('#cardDetailBody [data-collection-add]'), 'eksik kalmayınca düğme kalkar');
    assert.equal(w.eval('moviesData[1].collection.name'), 'Üçleme');

    doc.getElementById('openCollections').click();
    await settle();
    assert.equal(doc.querySelectorAll('#collectionsBody .collection').length, 1);
    w.close();
});

test('kişi penceresi: listendekiler ayrılır, konuk olduğu programlar sayılmaz', async () => {
    const w = loadApp({ seriesData: [{ id: 5, name: 'Bende Var', categories: [], tmdbId: 1, tmdbType: 'tv', seasons: [{ season: 1, totalEpisodes: 4, watchedEpisodes: 1 }] }] });
    mockTmdb(w, { '/person/50': { id: 50, name: 'Oyuncu Bir', birthday: '1980-05-05', combined_credits: { cast: [
        { id: 1, media_type: 'tv', name: 'Bende Var', character: 'Ana', vote_count: 5 },
        { id: 2, media_type: 'movie', title: 'Yeni Film', character: 'Yan', vote_count: 90 },
        { id: 3, media_type: 'tv', name: 'Gece Programı', character: 'Self', vote_count: 900 },
        { id: 4, media_type: 'tv', name: 'Sohbet', character: 'Konuk', genre_ids: [10767], vote_count: 900 }] } } });
    await w.openPerson('50');
    const body = w.document.getElementById('personBody');
    assert.ok(body.querySelector('.person-mine').textContent.includes('Bende Var'));
    assert.deepEqual(Array.from(body.querySelectorAll('.rec-title')).map(e => e.textContent.trim()), ['Yeni Film']);
    body.querySelector('[data-go-card]').click();
    assert.ok(w.document.getElementById('cardDetailModal').classList.contains('active') && !w.document.getElementById('personModal').classList.contains('active'));
    await settle();
    w.close();
});

test('izleme haritası: günler, en uzun seri ve rekor', () => {
    const y = 2025;
    const at = (m, d) => new Date(y, m - 1, d, 21).toISOString();
    const w = loadApp({ seriesData: [{ id: 1, name: 'A', categories: [], seasons: [{ season: 1, totalEpisodes: 20, watchedEpisodes: 9 }] }],
        watchLog: [{ t: at(3, 1), k: 'series', id: 1, n: 1, m: 45 }, { t: at(3, 2), k: 'series', id: 1, n: 5, m: 225 }, { t: at(3, 3), k: 'series', id: 1, n: 2, m: 90 },
            { t: at(6, 10), k: 'series', id: 1, n: 1, m: 45 }, { t: at(7, 1), k: 'series', id: 1, n: 1, m: 45 }, { t: at(7, 1), k: 'series', id: 1, n: -1, m: -45 }] });
    const map = plain(w.buildHeatmap(y));
    assert.equal(map.cells.length, 365);
    assert.equal(map.active, 4, 'geri alınan gün sayılmaz');
    assert.equal(map.longest, 3);
    assert.equal(map.longestStart, '2025-03-01');
    assert.deepEqual(map.best, { date: '2025-03-02', count: 5 });
    assert.equal(map.topWeekday, 6, '2 Mart 2025 pazar');
    w.renderHeatmap(y);
    assert.equal(w.document.querySelectorAll('#heatmapBody .heat-grid .heat-cell').length, 365);
    w.close();
});

test('yıl sonu hikâyesi: ekranlar arasında gezilir, son ekranda kalır', () => {
    const year = new Date().getFullYear();
    const w = loadApp({ seriesData: [{ id: 1, name: '<b>Dizi</b>', categories: [], myRating: 9, seasons: [{ season: 1, totalEpisodes: 20, watchedEpisodes: 9 }] }],
        watchLog: [{ t: new Date().toISOString(), k: 'series', id: 1, n: 3, m: 135 }] });
    const doc = w.document;
    w.openStory(year);
    const text = () => doc.getElementById('storyStage').textContent;
    assert.ok(text().includes(String(year)));
    const key = k => doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true }));
    key('ArrowRight');
    assert.ok(text().includes('saat') && text().includes('3bölüm'.slice(1)));
    for (let i = 0; i < 12; i++) key('ArrowRight');
    assert.ok(doc.querySelector('[data-story-share]'), 'son ekranda durur');
    assert.ok(!doc.querySelector('#storyStage b b'), 'adlar kaçışlı yazılır');
    key('Escape');
    assert.ok(!doc.getElementById('storyModal').classList.contains('active'));
    w.close();
});

test('paylaşımdan ekleme: bağlantı ve metin çözümü', () => {
    const w = loadApp({});
    const p = x => plain(w.parseShared(x));
    assert.deepEqual(p({ text: 'https://m.imdb.com/title/tt5753856/?ref_=ext_shr' }), { imdbId: 'tt5753856' });
    assert.deepEqual(p({ url: 'https://www.themoviedb.org/tv/70523-dark?language=tr' }), { kind: 'series', tmdbId: 70523 });
    assert.equal(p({ text: 'Check out "Dark" on Netflix https://www.netflix.com/title/80100172' }).query, 'Dark');
    assert.deepEqual(p({ text: 'https://letterboxd.com/film/dune-part-two/' }), { query: 'dune part two', year: '' });
    const yt = p({ title: 'Dune: Part Two | Official Trailer 3', text: 'https://youtu.be/Way9Dexny3w' });
    assert.equal(yt.videoId, 'Way9Dexny3w');
    assert.equal(yt.query, 'Dune: Part Two');
    assert.equal(p({ text: 'https://youtu.be/Way9Dexny3w' }).query, '', 'ad yoksa YouTube\'a sorulur');
    assert.equal(w.cleanVideoTitle('Kuru Otlar Üstüne - Resmi Fragman (4K)'), 'Kuru Otlar Üstüne');
    assert.equal(w.cleanVideoTitle('Blade Runner 2049 Official Trailer'), 'Blade Runner 2049');
    assert.equal(p({ text: 'Interstellar' }).query, 'Interstellar');
    w.close();
});

test('paylaşımdan ekleme: listede olan kartını açar, olmayan dolu form açar', async () => {
    const w = loadApp({ moviesData: [{ id: 1, name: 'Var Olan', categories: [], tmdbId: 101, tmdbType: 'movie' }] });
    mockTmdb(w, { '/movie/101': { id: 101, title: 'Var Olan' }, '/find/tt1234567': { movie_results: [{ id: 102, title: 'Yeni Film' }], tv_results: [] },
        '/movie/102': { id: 102, title: 'Yeni Film', overview: 'Konu', genres: [] } });
    const doc = w.document;
    await w.handleShared({ url: 'https://www.themoviedb.org/movie/101' });
    assert.ok(doc.getElementById('cardDetailModal').classList.contains('active'));
    await w.handleShared({ text: 'https://www.imdb.com/title/tt1234567/' });
    await settle(60);
    assert.ok(doc.getElementById('movieModal').classList.contains('active') && !doc.getElementById('shareModal').classList.contains('active'));
    assert.equal(doc.getElementById('movieDescription').value, 'Konu');
    w.close();
});

test('depolama dolunca önbellek silinir, kullanıcının verisi kaydedilir', () => {
    const w = loadApp({});
    w.writeApiCache('extras:movie:1', { x: 1 }, 'extras:', 10);
    w.writeApiCache('person:1', { x: 1 }, 'person:', 10);
    assert.equal(w.purgeApiCaches(), 2);
    for (let i = 0; i < 6; i++) w.writeApiCache('person:' + i, { i }, 'person:', 3);
    assert.equal(Object.keys(w.localStorage).filter(k => k.startsWith('person:')).length, 3);
    w.close();
});

// --- Alan bazında birleştirme ve kişisel veriler ---
const twoDevices = (storage) => {
    const a = loadApp(storage);
    const b = loadApp({ ...storage });
    const state = w => plain(w.eval('getSyncState()'));
    const exchange = () => { a.mergeIncomingData(state(b)); b.mergeIncomingData(state(a)); };
    const same = () => a.eval('canonicalData(getSyncState())') === b.eval('canonicalData(getSyncState())');
    return { a, b, exchange, same };
};

test('birleştirme: iki cihaz aynı dizinin farklı alanlarını değiştirirse ikisi de korunur', () => {
    const { a, b, exchange, same } = twoDevices({ seriesData: [{ id: 1, name: 'Ortak', updatedAt: '2024-01-01T00:00:00Z', seasons: [
        { id: 11, season: 1, totalEpisodes: 8, watchedEpisodes: 8 }, { id: 12, season: 2, totalEpisodes: 8, watchedEpisodes: 0 }] }] });
    a.setSeasonWatched(1, 12, 3);
    b.eval("seriesData[0].myRating = 9; seriesData[0].updatedAt = new Date(Date.now() + 5000).toISOString(); localStorage.setItem('seriesData', JSON.stringify(seriesData));");
    exchange();
    for (const w of [a, b]) {
        assert.equal(w.eval('seriesData[0].myRating'), 9);
        assert.equal(w.eval('seriesData[0].seasons[1].watchedEpisodes'), 3);
    }
    assert.ok(same(), 'iki cihaz aynı sonuca varır');
    assert.equal(a.mergeIncomingData(plain(b.eval('getSyncState()'))), false, 'ikinci tur değişiklik üretmez');
    a.close(); b.close();
});

test('birleştirme: silinen sezon ve temizlenen alan geri gelmez, eski sürümün kaydı bütün sayılır', () => {
    const { a, b, exchange, same } = twoDevices({ seriesData: [{ id: 1, name: 'Dizi', notes: 'eski not', updatedAt: '2024-01-01T00:00:00Z', seasons: [
        { id: 11, season: 1, totalEpisodes: 8, watchedEpisodes: 1 }, { id: 12, season: 2, totalEpisodes: 8, watchedEpisodes: 0 }] }] });
    a.eval("seriesData[0].seasons.pop(); seriesData[0].notes = ''; localStorage.setItem('seriesData', JSON.stringify(seriesData));");
    b.eval("seriesData[0].myRating = 7; localStorage.setItem('seriesData', JSON.stringify(seriesData));");
    exchange();
    assert.equal(b.eval('seriesData[0].seasons.length'), 1);
    assert.equal(b.eval('seriesData[0].notes'), '');
    assert.equal(a.eval('seriesData[0].myRating'), 7);
    assert.ok(same());
    // "ft" taşımayan eski sürüm kaydı, daha yeni tarihliyse geçerlidir
    a.mergeIncomingData({ series: [{ id: 1, name: 'Eski Sürümde Adlandırıldı', updatedAt: '2031-01-01T00:00:00Z', seasons: [] }] });
    assert.equal(a.eval('seriesData[0].name'), 'Eski Sürümde Adlandırıldı');
    a.close(); b.close();
});

test('izleme günlüğü: eşitlenir, tekrar sayılmaz, 3000 satırda kırpılmaz', () => {
    const old = Array.from({ length: 3500 }, (_, i) => ({ t: new Date(1.6e12 + i * 6e6).toISOString(), k: 'movie', id: 1, n: 1, m: 100 }));
    const { a, b, exchange, same } = twoDevices({ watchLog: old, moviesData: [{ id: 1, name: 'A' }, { id: 2, name: 'B' }] });
    a.setMovieWatched(1, true);
    b.setMovieWatched(2, true);
    exchange();
    assert.equal(a.getWatchLog().length, 3502);
    assert.equal(b.getWatchLog().length, 3502);
    a.dismissRec('movie:5');
    exchange();
    assert.ok(b.getDismissedRecs().has('movie:5'));
    assert.ok(same());
    a.close(); b.close();
});

test('yinelenen kontrolü: TMDB numarası ve yıl farklıysa aynı adlı filmler ayrı kalır', () => {
    const w = loadApp();
    const names = list => plain(w.duplicateGroups(list)).map(g => g.map(x => x.id));
    assert.deepEqual(names([{ id: 1, name: 'Dune', tmdbId: 841 }, { id: 2, name: 'Dune', tmdbId: 438631 }]), []);
    assert.deepEqual(names([{ id: 1, name: 'Dune', releaseDate: '1984-12-14' }, { id: 2, name: 'Dune', releaseDate: '2021-09-15' }]), []);
    assert.deepEqual(names([{ id: 1, name: 'Çöl Gezegeni', tmdbId: 5 }, { id: 2, name: 'Dune', tmdbId: 5 }]), [[1, 2]]);
    assert.deepEqual(names([{ id: 1, name: 'Aynı' }, { id: 2, name: 'aynı' }]), [[1, 2]]);
    w.close();
});

test('öneriler: düşük puan verilen yapım tohum olmaz, puansız olan "izlediğin için" der', async () => {
    const w = loadApp({ moviesData: [
        { id: 1, name: 'Kötü', watched: true, myRating: 2, imdbRating: 9, tmdbId: 10, tmdbType: 'movie' },
        { id: 2, name: 'Puansız', watched: true, tmdbId: 20, tmdbType: 'movie' }] });
    assert.deepEqual(plain(w.pickSeedItems()).map(s => s.item.name), ['Puansız']);
    mockTmdb(w, { '/movie/20/recommendations': { results: [{ id: 9, title: 'Öneri' }] }, '/movie/20/similar': { results: [] } });
    const [first] = plain(await w.buildDiscoverRecommendations());
    assert.equal(first.reason, 'Puansız izlediğin için');
    w.close();
});

test('güvenlik kuralı: satır içi betiğin özeti doğru, sayfada satır içi olay yok', () => {
    const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const inline = page.match(/<script>([\s\S]*?)<\/script>/)[1];
    assert.ok(page.includes(`'sha256-${createHash('sha256').update(inline).digest('base64')}'`), 'betik değiştiyse CSP içindeki sha256 da güncellenmeli');
    assert.ok(!/\son(error|click|load)=/.test(page + appSources.join('')));
});

// --- Sinema günlüğü ---
test('günlük: film izlenince ve sezon bitince kayıt açılır, geri alınca boş kayıt silinir', () => {
    const w = loadApp({ moviesData: [{ id: 1, name: 'Film' }], seriesData: [{ id: 2, name: 'Dizi', seasons: [{ id: 21, season: 1, totalEpisodes: 3, watchedEpisodes: 0 }] }] });
    w.setMovieWatched(1, true);
    w.setSeasonWatched(2, 21, 2);
    assert.equal(w.getJournal().length, 1, 'yarım sezon kayıt açmaz');
    w.setSeasonWatched(2, 21, 3);
    assert.deepEqual(plain(w.getJournal()).map(e => [e.name, e.season]), [['Film', null], ['Dizi', 1]]);
    w.setSeasonWatched(2, 21, 2);
    w.setMovieWatched(1, false);
    assert.equal(w.getJournal().length, 0);
    w.close();
});

test('günlük: form puanı filme yansır, tekrar izleyiş eski kaydı korur, spoiler gizli başlar', () => {
    const w = loadApp({ moviesData: [{ id: 1, name: 'Film', watched: true, lastWatchedAt: '2024-05-01T18:00:00Z' }] });
    const doc = w.document;
    const set = (id, v) => { doc.getElementById(id).value = v; };
    w.showTab(doc.getElementById('journalTab'));
    assert.equal(doc.querySelectorAll('.journal-entry').length, 1, 'eski izleyiş son izleme tarihinden görünür');
    doc.querySelector('[data-journal-edit="v1"]').click();
    set('journalRating', '7'); set('journalNote', 'İlk izleyiş'); set('journalWho', 'Ayşe');
    doc.getElementById('journalForm').dispatchEvent(new w.Event('submit', { cancelable: true }));
    w.openJournalForm({ kind: 'movie', ref: 1 });
    set('journalRating', '9.5'); set('journalNote', 'Katil <b>uşak</b>');
    doc.getElementById('journalSpoiler').checked = true;
    doc.getElementById('journalForm').dispatchEvent(new w.Event('submit', { cancelable: true }));
    const entries = doc.querySelectorAll('.journal-entry');
    assert.equal(entries.length, 2);
    assert.ok(entries[0].textContent.includes('2. izleyiş') && !entries[0].textContent.includes('uşak'));
    assert.ok(entries[1].textContent.includes('İlk izleyiş') && entries[1].textContent.includes('Ayşe'));
    assert.equal(w.eval('moviesData[0].myRating'), 9.5);
    assert.equal(w.eval('moviesData[0].rewatchCount'), 1);
    doc.querySelector('[data-journal-reveal]').click();
    assert.ok(doc.querySelector('.journal-entry').textContent.includes('<b>uşak</b>'), 'not HTML olarak çalışmaz');
    // Silinen kayıt türetilmiş satır olarak geri gelmez, diğer kayda dokunulmaz
    w.openJournalForm({ id: w.getJournal()[0].id });
    doc.getElementById('journalDelete').click();
    assert.equal(doc.querySelectorAll('.journal-entry').length, 1);
    w.openCardDetail('movie', 1);
    assert.equal(doc.querySelectorAll('#cardDetailBody .journal-history li').length, 1);
    w.close();
});

test('günlük: iki cihazda aynı kaydın notu ve puanı ayrı ayrı değişirse ikisi de kalır, silinen geri gelmez', () => {
    const { a, b, exchange, same } = twoDevices({ watchJournal: [{ id: 5, k: 'movie', ref: 1, name: 'F', at: '2024-01-01T10:00:00Z', updatedAt: '2024-01-01T10:00:00Z' }] });
    a.eval("saveJournal(getJournal().map(e => ({ ...e, note: 'güzel' })))");
    b.eval('saveJournal(getJournal().map(e => ({ ...e, rating: 8 })))');
    exchange();
    assert.deepEqual([a, b].map(w => { const e = w.getJournal()[0]; return [e.note, e.rating]; }), [['güzel', 8], ['güzel', 8]]);
    a.removeJournalEntry(5);
    exchange();
    assert.equal(b.getJournal().length, 0);
    assert.ok(same());
    a.close(); b.close();
});

// --- Zevk haritası ---
test('zevk haritası: yalnızca izlenenler, puana göre; düşük puanlı tür öne çıkmaz', () => {
    const fact = (g, k = []) => ({ at: Date.now(), g, k, c: ['US'], y: 1999, d: [[1, 'Yönetmen']], a: [] });
    const facts = {};
    const moviesData = [];
    const add = (id, watched, myRating, f) => { moviesData.push({ id, name: 'F' + id, watched, myRating, tmdbId: id, tmdbType: 'movie' }); facts['movie:' + id] = f; };
    for (let i = 1; i <= 4; i++) add(i, true, 9, fact([878], [[7, 'time travel']]));
    for (let i = 5; i <= 8; i++) add(i, true, 4, fact([35], [[8, 'sitcom']]));
    for (let i = 9; i <= 15; i++) add(i, false, null, fact([27]));
    const w = loadApp({ moviesData, tasteFacts: facts });
    const p = plain(w.buildTasteProfile());
    assert.equal(p.known, 8, 'izlenmeyenler sayılmaz');
    assert.equal(p.genres[0].name, 'Bilim kurgu');
    assert.ok(!p.genres.some(g => g.name === 'Korku'));
    assert.deepEqual(p.themes.map(t => t.name), ['Zaman yolculuğu']);
    assert.ok(p.weak.some(x => x.name === 'Komedi'));
    assert.ok(w.genreAffinity(w.buildTasteProfile(), { genres: [878] }) > w.genreAffinity(w.buildTasteProfile(), { genres: [35] }));
    w.showTab(w.document.getElementById('statsTab'));
    assert.ok(w.document.querySelector('.taste-sentence').textContent.includes('bilim kurgu'));
    w.close();
});

test('zevk haritası: bilgiler TMDB\'den toplanır, bulunamayan sürekli yeniden aranmaz', async () => {
    const moviesData = Array.from({ length: 5 }, (_, i) => ({ id: i + 1, name: 'F' + (i + 1), watched: true, tmdbId: i + 1, tmdbType: 'movie' }));
    moviesData.push({ id: 99, name: 'Bilinmeyen', watched: true });
    const w = loadApp({ moviesData });
    const routes = { '/search/movie': { results: [] }, '/search/multi': { results: [] } };
    for (let i = 1; i <= 5; i++) routes['/movie/' + i] = { id: i, genres: [{ id: 18 }], keywords: { keywords: [{ id: 3, name: 'heist' }] }, credits: { crew: [{ id: 4, name: 'Y', job: 'Director' }], cast: [] }, origin_country: ['KR'], release_date: '2003-01-01' };
    mockTmdb(w, routes);
    await w.loadTasteFacts();
    const p = plain(w.buildTasteProfile());
    assert.equal(p.known, 5);
    assert.deepEqual([p.genres[0].name, p.themes[0].name, p.countries[0].name, p.decades[0].name, p.makers[0].name], ['Dram', 'Soygun', 'Güney Kore', "2000'ler", 'Y']);
    assert.equal(w.missingTasteItems().length, 0);
    w.close();
});

// --- Özel kategoriler ---
test('özel kategoriler: yazılan cümle doğru kategoriyi bulur, tanımlar tutarlı', () => {
    const w = loadApp();
    const first = q => (w.findExploreSets(q)[0] || {}).id;
    assert.equal(first('Kore Tarihi dönem filmleri'), 'korea');
    assert.equal(first('yılbaşı özel'), 'newyear');
    assert.equal(first('zaman yolculuğu filmleri'), 'time');
    assert.equal(first('beyin yakan'), 'mind');
    assert.equal(first('film'), undefined);
    const sets = plain(w.eval('EXPLORE_SETS'));
    assert.equal(new Set(sets.map(s => s.id)).size, sets.length);
    const groups = plain(w.eval('EXPLORE_GROUPS')).map(g => g.id);
    sets.forEach(s => assert.ok(groups.includes(s.group) && s.name && s.desc && s.icon && (s.kw || s.c || s.g || s.movie || s.votes), s.id));
    assert.ok(w.isInSeason({ season: ['12-01', '01-07'] }, '12-24') && w.isInSeason({ season: ['12-01', '01-07'] }, '01-03') && !w.isInSeason({ season: ['12-01', '01-07'] }, '02-01'));
    w.close();
});

test('özel kategoriler: anahtar kelime ve ülke birlikte sorulur, listedekiler gizlenir, sayfa sayfa gelir', async () => {
    const w = loadApp({ seriesData: [{ id: 1, name: 'Bende Var', tmdbId: 500, seasons: [] }] });
    w.localStorage.setItem('tmdbKey', 'test');
    const asked = [];
    w.fetch = async url => {
        const u = new URL(url);
        const path = u.pathname.replace('/3', '');
        const q = Object.fromEntries(u.searchParams);
        if (path === '/search/keyword') return { ok: true, status: 200, json: async () => ({ results: q.query === 'joseon dynasty' ? [{ id: 1, name: 'joseon dynasty bath' }, { id: 232421, name: 'joseon dynasty' }] : [] }) };
        asked.push({ path, ...q });
        const base = Number(q.page) * 100;
        const results = path === '/discover/tv' ? [{ id: 500, name: 'Bende Var' }, ...Array.from({ length: 15 }, (_, i) => ({ id: base + i, name: `Dizi ${base + i}`, genre_ids: [18], vote_average: 8, vote_count: 50 }))] : [];
        return { ok: true, status: 200, json: async () => ({ results, total_pages: 2 }) };
    };
    const doc = w.document;
    w.showTab(doc.getElementById('discoverTab'));
    const input = doc.getElementById('exploreSearch');
    input.value = 'kore tarihi dönem filmleri';
    input.dispatchEvent(new w.Event('input'));
    doc.querySelector('[data-explore="korea"]').click();
    await settle(60);
    const tv = asked.find(x => x.path === '/discover/tv');
    assert.equal(tv.with_keywords, '232421', 'yalnızca adı birebir tutan anahtar kelime');
    assert.equal(tv.with_origin_country, 'KR');
    assert.ok(asked.some(x => x.path === '/discover/movie' && x.with_genres === '36' && !x.with_keywords), 'tarih türündeki Kore filmleri de sorulur');
    const cards = () => doc.querySelectorAll('#exploreResults .rec-card').length;
    assert.equal(cards(), 15);
    assert.ok(doc.getElementById('exploreStatus').textContent.includes('1 tanesi gizli'));
    doc.querySelector('[data-explore-more]').click();
    await settle(60);
    assert.equal(cards(), 30);
    assert.ok(!doc.querySelector('[data-explore-more]'), 'son sayfada düğme kalkar');
    w.close();
});

test('özel kategoriler: kendi kategorin kurulur, eşitlenir, silinir', async () => {
    const { a, b, exchange } = twoDevices({});
    const calls = mockTmdb(a, { '/search/keyword': { results: [{ id: 77, name: 'haunted house' }] }, '/discover/movie': { results: [{ id: 1, title: 'Evdeki' }] } });
    const doc = a.document;
    a.openExploreForm();
    doc.getElementById('exploreFormName').value = 'Japon korkusu';
    doc.getElementById('exploreFormCountry').value = 'JP';
    doc.getElementById('exploreFormGenre').value = '27';
    doc.getElementById('exploreFormKeywords').value = 'Perili ev';
    doc.getElementById('exploreForm').dispatchEvent(new a.Event('submit', { cancelable: true }));
    await settle(60);
    assert.deepEqual(plain(a.getDiscoverSets()[0].keywords), ['haunted house']);
    assert.ok(doc.getElementById('exploreResults').textContent.includes('Evdeki'));
    assert.ok(!calls.includes('/discover/tv'), 'TMDB dizilerinde korku türü yok');
    exchange();
    assert.equal(b.getDiscoverSets()[0].name, 'Japon korkusu');
    a.openExploreForm(a.getDiscoverSets()[0].id);
    doc.getElementById('exploreFormDelete').click();
    exchange();
    assert.equal(b.getDiscoverSets().length, 0);
    a.close(); b.close();
});

test('arama kutusu: yazılan bir özel kategoriye uyuyorsa altında önerilir', () => {
    const w = loadApp();
    const input = w.document.getElementById('searchMovies');
    input.value = 'yılbaşı';
    input.dispatchEvent(new w.Event('input'));
    const hint = w.document.getElementById('searchMoviesHint');
    assert.ok(!hint.classList.contains('hidden') && hint.querySelector('[data-explore="newyear"]'));
    input.value = '';
    input.dispatchEvent(new w.Event('input'));
    assert.ok(hint.classList.contains('hidden'));
    w.close();
});

test('kırık poster: düzenleme formu bozulmaz, dizi ve film kaydedilir', () => {
    const imageUrl = 'https://ornek.com/yok.jpg';
    const w = loadApp({ seriesData: [{ id: 1, name: 'Bozkır', imageUrl, seasons: [{ id: 11, season: 1, totalEpisodes: 10, watchedEpisodes: 2 }] }], moviesData: [{ id: 2, name: 'Film', imageUrl }] });
    const doc = w.document;
    const fail = img => img.dispatchEvent(new w.Event('error'));
    for (const [kind, id, list] of [['series', 1, 'seriesData'], ['movie', 2, 'moviesData']]) {
        kind === 'series' ? w.editSeries(id) : w.editMovie(id);
        const preview = doc.getElementById(kind + 'ImagePreview');
        const note = preview.parentElement.querySelector('.image-broken-note');
        fail(preview);
        assert.equal(doc.getElementById(kind + 'ImageUrl').value, imageUrl);
        assert.ok(!note.classList.contains('hidden'));
        doc.getElementById(kind + 'MyRating').value = '8';
        doc.getElementById(kind + 'Form').dispatchEvent(new w.Event('submit', { cancelable: true }));
        assert.equal(w.eval(list + '[0].myRating'), 8);
        assert.equal(w.eval(list + '[0].imageUrl'), imageUrl);
        // Sonraki açılışta önizleme yeniden denenir
        kind === 'series' ? w.editSeries(id) : w.editMovie(id);
        assert.ok(note.classList.contains('hidden') && preview.style.display === '' && !preview.hasAttribute('data-image-failed'));
        w.closeAllModals();
    }
    w.close();
});

test('kırık poster: karttaki rozet ve diğer öğeler yerinde kalır', () => {
    const w = loadApp({ seriesData: [{ id: 1, name: 'A', imageUrl: 'https://ornek.com/yok.jpg', seasons: [] }] });
    const wrapper = w.document.querySelector('.poster-wrapper');
    wrapper.querySelector('img').dispatchEvent(new w.Event('error'));
    assert.ok(wrapper.querySelector('.poster-badge') && wrapper.querySelector('.poster-info') && wrapper.querySelector('.image-missing'));
    w.close();
});

// --- Otomatik kategoriler ---
test('kategoriler: TMDB tür ve temaları doğru kategorilere ayrılır', () => {
    const w = loadApp();
    const c = (kind, genreIds, keywords = [], language = 'en', countries = ['US']) => plain(w.classifyTitle(kind, { genreIds, keywords, language, countries }));
    assert.deepEqual(c('series', [10765, 18, 80], ['time travel', 'parallel universe', 'small town', 'supernatural']), ['Dram', 'Suç', 'Bilim Kurgu']);
    assert.deepEqual(c('series', [10765, 10759], ['dragon', 'magic', 'epic']), ['Aksiyon', 'Macera', 'Fantastik']);
    assert.deepEqual(c('series', [10765]), ['Bilim Kurgu', 'Fantastik'], 'tema yoksa ikisi de');
    assert.deepEqual(c('series', [10768, 18], ['politics', 'president']), ['Dram'], 'siyaset dizisi savaş sayılmaz');
    assert.deepEqual(c('series', [18], ['joseon dynasty', 'historical drama'], 'ko', ['KR']), ['Dram', 'Tarih']);
    assert.deepEqual(c('series', [16, 10759], [], 'ja', ['JP']), ['Aksiyon', 'Anime']);
    assert.deepEqual(c('movie', [53, 80, 18], [], 'tr', ['TR']), ['Dram', 'Suç', 'Gerilim', 'Yerli']);
    assert.deepEqual(c('movie', [28], [], 'en', ['US', 'TR']), ['Aksiyon'], 'Türkiye ortaklığı tek başına yerli yapmaz');
    assert.deepEqual(c('movie', [], [], 'tr', ['TR']), [], 'türü olmayan yapım tahminle doldurulmaz');
    w.close();
});

const RECAT = {
    categoriesData: [{ id: 1, name: 'Aksiyon', color: '#000000' }, { id: 6, name: 'Polisiye', color: '#000000' }, { id: 7, name: 'Savaş', color: '#000000' }, { id: 8, name: 'Özel Liste', color: '#123456' }],
    seriesData: [{ id: 1, name: 'Eşleşen', categories: [1, 7], tmdbId: 10, tmdbType: 'tv', seasons: [{ id: 11, season: 1, totalEpisodes: 4, watchedEpisodes: 2 }] }],
    moviesData: [{ id: 2, name: 'Film', categories: [7], tmdbId: 20, tmdbType: 'movie' }, { id: 3, name: 'Bulunmayan', categories: [6, 8] }]
};
const RECAT_ROUTES = {
    '/tv/10': { id: 10, genres: [{ id: 80 }, { id: 9648 }], keywords: { results: [] }, original_language: 'tr', origin_country: ['TR'] },
    '/movie/20': { id: 20, genres: [{ id: 878 }], keywords: { keywords: [] }, original_language: 'en' },
    '/search/movie': { results: [] }, '/search/multi': { results: [] }, '/search/tv': { results: [] }
};

test('kategoriler: yeniden düzenleme önce gösterir, onayla uygular, geri alınır', async () => {
    const w = loadApp(RECAT);
    mockTmdb(w, RECAT_ROUTES);
    const doc = w.document;
    const names = item => plain(w.eval(`${item}.categories.map(id => (categoriesData.find(c => c.id === id) || {}).name)`));
    const start = w.eval('JSON.stringify([seriesData[0].categories, moviesData.map(m => m.categories), categoriesData])');
    doc.getElementById('openRecategorize').click();
    await settle(80);
    assert.equal(w.eval('JSON.stringify([seriesData[0].categories, moviesData.map(m => m.categories), categoriesData])'), start, 'onaydan önce veri değişmez');
    const text = doc.getElementById('recategorizeBody').textContent;
    assert.ok(text.includes('Polisiye → Suç') && text.includes('Bulunmayan'));
    doc.querySelector('[data-recat-apply]').click();
    assert.deepEqual(names('seriesData[0]'), ['Suç', 'Gizem', 'Yerli']);
    assert.deepEqual(names('moviesData[0]'), ['Bilim Kurgu']);
    assert.deepEqual(names('moviesData[1]'), ['Suç', 'Özel Liste'], 'bulunamayan yapımın kategorisi korunur');
    assert.deepEqual(plain(w.eval('categoriesData.map(c => c.name)')), ['Suç', 'Gizem', 'Bilim Kurgu', 'Yerli', 'Özel Liste']);
    assert.equal(w.eval("categoriesData.find(c => c.name === 'Suç').id"), 6, 'Polisiye aynı numarayla Suç olur');
    assert.equal(w.eval('seriesData[0].seasons[0].watchedEpisodes'), 2);
    assert.deepEqual(Array.from(doc.querySelectorAll('#seriesCategoryFilters .category-option')).map(x => x.textContent.trim()), ['Suç (1)', 'Gizem (1)', 'Yerli (1)']);
    assert.equal(w.getSnapshots().length, 1);
    Array.from(doc.querySelectorAll('button')).find(b => b.textContent.trim() === 'Geri Al').click();
    assert.deepEqual(names('seriesData[0]'), ['Aksiyon', 'Savaş']);
    assert.deepEqual(plain(w.eval('categoriesData.map(c => c.name)')), ['Aksiyon', 'Polisiye', 'Savaş', 'Özel Liste']);
    w.close();
});

test('kategoriler: yeni düzen öbür cihaza geçer, eski kategoriler geri gelmez', async () => {
    const { a, b, exchange, same } = twoDevices(RECAT);
    mockTmdb(a, RECAT_ROUTES);
    a.openRecategorize();
    await settle(80);
    a.document.querySelector('[data-recat-apply]').click();
    b.setSeasonWatched(1, 11, 3);
    exchange();
    assert.deepEqual(plain(b.eval('categoriesData.map(c => c.name).sort()')), plain(a.eval('categoriesData.map(c => c.name).sort()')));
    assert.ok(!b.eval("categoriesData.some(c => c.name === 'Aksiyon' || c.name === 'Polisiye')"));
    assert.equal(a.eval('seriesData[0].seasons[0].watchedEpisodes'), 3);
    assert.ok(same());
    a.close(); b.close();
});

test('kategoriler: yeni eklenen yapımın kategorisi yoksa oluşur, "Polisiye" varken ikinci bir "Suç" açılmaz', () => {
    const w = loadApp({ categoriesData: [{ id: 6, name: 'Polisiye', color: '#112233' }] });
    const r = plain(w.categoriesForInfo('movie', { genres: ['Suç', 'Gizem'], facts: { genreIds: [80, 9648], keywords: [], language: 'en', countries: ['US'] } }));
    assert.deepEqual(r.categoryIds, [6, 900648]);
    assert.equal(w.eval('categoriesData.length'), 2);
    w.close();
});

test('film kartı: türler liste kartında görünür, fazlası "+N" olur, detayda tamamı kalır', () => {
    const categoriesData = [
        { id: 1, name: 'Komedi', color: '#b45309' }, { id: 2, name: 'Dram', color: '#047857' },
        { id: 3, name: 'Aile', color: '#be185d' }, { id: 4, name: 'Yerli', color: '#0f766e' }
    ];
    const w = loadApp({
        categoriesData,
        moviesData: [
            { id: 1, name: 'Çok Türlü', platform: 'Netflix', watched: false, categories: [1, 2, 3, 4], createdAt: '2024-01-01T00:00:00Z' },
            { id: 2, name: 'Türsüz', platform: 'Netflix', watched: false, categories: [], createdAt: '2024-01-02T00:00:00Z' },
            { id: 3, name: 'Silinmiş Türlü', platform: 'Netflix', watched: false, categories: [99], createdAt: '2024-01-03T00:00:00Z' }
        ]
    });
    const doc = w.document;
    const card = name => Array.from(doc.querySelectorAll('#moviesList .movie-card')).find(c => c.querySelector('.card-title').textContent.includes(name));
    const genres = card('Çok Türlü').querySelector('.card-genres');
    assert.ok(genres);
    assert.deepEqual(Array.from(genres.querySelectorAll('.category-badge')).map(b => b.textContent.trim()), ['Komedi', 'Dram', 'Aile']);
    assert.equal(genres.querySelector('.card-genres-more').textContent.trim(), '+1');
    assert.equal(genres.getAttribute('title'), 'Tür: Komedi, Dram, Aile, Yerli');
    // Tür yoksa (ya da kategori silinmişse) boş satır çizilmez
    assert.equal(card('Türsüz').querySelector('.card-genres'), null);
    assert.equal(card('Silinmiş Türlü').querySelector('.card-genres'), null);
    // Detay penceresinde tüm türler bir kez görünür, kısa satır tekrar edilmez
    const detail = new w.DOMParser().parseFromString(w.renderMovieCard(w.eval('moviesData[0]'), { detail: true }), 'text/html');
    assert.equal(detail.querySelector('.card-genres'), null);
    assert.deepEqual(Array.from(detail.querySelectorAll('.category-badge')).map(b => b.textContent.trim()), ['Komedi', 'Dram', 'Aile', 'Yerli']);
    w.close();
});

test('dizi kartı: aynı tür satırı liste kartında görünür, detayda tekrar edilmez', () => {
    const w = loadApp({
        categoriesData: [{ id: 1, name: 'Dram', color: '#047857' }, { id: 2, name: 'Suç', color: '#4f46e5' }, { id: 3, name: 'Gizem', color: '#7c3aed' }, { id: 4, name: 'Yerli', color: '#0f766e' }, { id: 5, name: 'Gerilim', color: '#c2410c' }],
        seriesData: [
            { id: 1, name: 'Beş Türlü', platform: 'Netflix', categories: [1, 2, 3, 4, 5], seasons: [{ season: 1, totalEpisodes: 8, watchedEpisodes: 2 }], createdAt: '2024-01-01T00:00:00Z' },
            { id: 2, name: 'Türsüz Dizi', platform: 'Netflix', categories: [], seasons: [{ season: 1, totalEpisodes: 8, watchedEpisodes: 0 }], createdAt: '2024-01-02T00:00:00Z' }
        ]
    });
    const card = name => Array.from(w.document.querySelectorAll('#seriesList .series-card')).find(c => c.querySelector('.card-title').textContent.includes(name));
    const genres = card('Beş Türlü').querySelector('.card-genres');
    assert.deepEqual(Array.from(genres.querySelectorAll('.category-badge')).map(b => b.textContent.trim()), ['Dram', 'Suç', 'Gizem']);
    assert.equal(genres.querySelector('.card-genres-more').textContent.trim(), '+2');
    assert.equal(card('Türsüz Dizi').querySelector('.card-genres'), null);
    const detail = new w.DOMParser().parseFromString(w.renderSeriesCard(w.eval('seriesData[0]'), { detail: true }), 'text/html');
    assert.equal(detail.querySelector('.card-genres'), null);
    assert.equal(detail.querySelectorAll('.category-badge').length, 5);
    w.close();
});

test('pencereye geri dönüş: tema penceresinden eklenince form kapanınca pencere aynı süzgeç ve yerle geri gelir', async () => {
    const w = loadApp({});
    w.localStorage.setItem('tmdbKey', 'test');
    const json = body => ({ ok: true, status: 200, json: async () => body });
    const movies = Array.from({ length: 6 }, (_, i) => ({ id: 900 + i, title: 'Uzaylı Filmi ' + i, vote_average: 9 - i * 0.5, vote_count: 500, release_date: '2010-01-01', genre_ids: [878] }));
    w.fetch = async url => {
        const u = new URL(url);
        if (u.pathname.endsWith('/discover/movie')) return json({ results: u.searchParams.get('page') === '1' ? movies : [], total_pages: 1 });
        if (u.pathname.endsWith('/discover/tv')) return json({ results: [], total_pages: 1 });
        return json({ results: [] });
    };
    const doc = w.document;
    const tick = () => new Promise(r => setTimeout(r, 30));
    const settle = async () => { for (let i = 0; i < 6; i++) await tick(); };
    const modal = doc.getElementById('exploreModal');
    const scroller = modal.querySelector('.modal-content');
    const cards = () => Array.from(doc.querySelectorAll('#exploreResults .rec-card'));
    const keys = () => cards().map(c => c.getAttribute('data-rec-key'));

    // Basit yerleşim: kartlar alt alta, her biri 100 piksel
    w.HTMLElement.prototype.getBoundingClientRect = function () {
        const list = cards();
        const i = list.indexOf(this);
        const top = i >= 0 ? i * 100 - scroller.scrollTop : 0;
        return { top, bottom: top + 90, left: 0, right: 0, width: 0, height: 90 };
    };
    Object.defineProperty(w.HTMLElement.prototype, 'offsetHeight', { configurable: true, get() { return 90; } });

    w.openExplore({ id: 'kw-1', temporary: true, name: 'Uzaylı istilası', icon: 'fa-hashtag', desc: 'Bu temayı taşıyan dizi ve filmler', keywordId: 1 });
    await settle();
    doc.querySelector('[data-explore-sort="top"]').click();
    await settle();
    assert.equal(cards().length, 6);
    scroller.scrollTop = 200; // üçüncü kart en üstte

    // Ekle: pencere gizlenir ama durumu silinmez
    cards()[2].querySelector('[data-rec-add]').click();
    assert.ok(doc.getElementById('movieModal').classList.contains('active'), 'ekleme formu açılır');
    assert.ok(!modal.classList.contains('active'), 'pencere askıda');
    assert.equal(doc.getElementById('movieName').value, 'Uzaylı Filmi 2');
    await settle();

    // Vazgeç: pencere aynı yerden döner, kart duruyor
    doc.getElementById('cancelMovie').click();
    assert.ok(modal.classList.contains('active'), 'vazgeçince pencere geri gelir');
    assert.equal(w.eval('exploreState.sort'), 'top', 'sıralama korunur');
    assert.equal(scroller.scrollTop, 200, 'kaydırma yeri korunur');
    assert.equal(keys().length, 6);

    // Kaydet: "Listemdekileri gizle" açık olduğu için kart düşer, komşusu yerinde kalır
    const addedKey = keys()[2];
    const nextKey = keys()[3];
    cards()[2].querySelector('[data-rec-add]').click();
    await settle();
    doc.getElementById('movieForm').dispatchEvent(new w.Event('submit', { cancelable: true }));
    assert.ok(w.eval("moviesData.some(m => m.name === 'Uzaylı Filmi 2')"), 'film listeye eklendi');
    assert.ok(modal.classList.contains('active'), 'kaydedince pencere geri gelir');
    assert.ok(!doc.getElementById('movieModal').classList.contains('active'));
    assert.ok(!keys().includes(addedKey), 'eklenen kart gizlenir');
    assert.ok(doc.getElementById('exploreHideMine').checked, 'gizle kutusu korunur');
    assert.ok(doc.querySelector('[data-explore-sort="top"]').classList.contains('is-active'), 'sıralama düğmesi seçili kalır');
    assert.match(doc.getElementById('exploreStatus').textContent, /5 yapım gösteriliyor, 1 tanesi gizli/);
    assert.equal(keys().indexOf(nextKey) * 100 - scroller.scrollTop, 100, 'sonraki kart ekrandaki yerinde kalır');
    await settle();
    assert.equal(keys().indexOf(nextKey) * 100 - scroller.scrollTop, 100, 'sonradan da kaymaz');
    w.close();
});

test('pencereye geri dönüş: benzerler, Ne izlesem ve başka yere geçiş', async () => {
    const w = loadApp({ seriesData: [{ id: 1, name: 'Dark', categories: [], tmdbId: 70523, tmdbType: 'tv',
        seasons: [{ season: 1, totalEpisodes: 10, watchedEpisodes: 10 }], createdAt: '2024-01-01T00:00:00Z' }] });
    w.localStorage.setItem('tmdbKey', 'test');
    const json = body => ({ ok: true, status: 200, json: async () => body });
    w.fetch = async url => {
        const u = new URL(url);
        if (u.pathname.endsWith('/tv/70523/recommendations')) return json({ results: (u.searchParams.get('page') || '1') === '1' ? Array.from({ length: 9 }, (_, i) => ({ id: 100 + i, name: 'Benzer ' + i })) : [] });
        return json({ results: [] });
    };
    const doc = w.document;
    const tick = () => new Promise(r => setTimeout(r, 30));
    const settle = async () => { for (let i = 0; i < 8; i++) await tick(); };
    const recs = doc.getElementById('recsModal');

    await w.showSimilarFor('series', 1);
    await settle();
    assert.match(doc.getElementById('recsModalStatus').textContent, /9 yapım, 9 tanesi listende yok/);
    const card = () => doc.querySelector('#recsModalList .rec-card[data-rec-key="series:104"]');
    assert.ok(card().querySelector('[data-rec-add]'));
    card().querySelector('[data-rec-add]').click();
    assert.ok(!recs.classList.contains('active'));
    await settle();
    doc.querySelector('#seasonsContainer .season-total-episodes').value = '8';
    doc.getElementById('seriesForm').dispatchEvent(new w.Event('submit', { cancelable: true }));
    assert.ok(recs.classList.contains('active'), 'benzerler penceresi geri gelir');
    assert.equal(doc.querySelectorAll('#recsModalList .rec-card').length, 9, 'liste yeniden çekilmez');
    assert.ok(card().querySelector('.rec-inlist'), 'eklenen kart "Listende var" olur');
    assert.match(doc.getElementById('recsModalStatus').textContent, /9 yapım, 8 tanesi listende yok/, 'sayı da güncellenir');
    assert.ok(!card().querySelector('[data-rec-add]'));

    // Başka yere geçilirse askıdaki pencere geri açılmaz
    doc.querySelector('#recsModalList .rec-card[data-rec-key="series:105"] [data-rec-add]').click();
    w.closeAllModals();
    assert.ok(!recs.classList.contains('active'));
    w.addSeries();
    doc.getElementById('cancelSeries').click();
    assert.ok(!recs.classList.contains('active'), 'eski askı kalmaz');

    // Ne izlesem: kuyruktaki yapım eklenince pencere döner ve yerine başkası seçilir
    w.toggleQueue({ kind: 'movie', id: 501, title: 'Kuyruk Filmi', year: '2014' });
    w.toggleQueue({ kind: 'movie', id: 502, title: 'Öbür Film', year: '2015' });
    doc.getElementById('pickKind').value = 'queue';
    w.openPickModal();
    const pick = doc.getElementById('pickModal');
    const shown = () => doc.querySelector('#pickResult .pick-title').textContent.trim().replace(/\s*\d{4}$/, '');
    const first = shown();
    doc.getElementById('pickResult').querySelector('[data-pick-queue-add]').click();
    assert.ok(!pick.classList.contains('active'));
    doc.getElementById('cancelMovie').click();
    assert.ok(pick.classList.contains('active'), 'vazgeçince Ne izlesem geri gelir');
    assert.equal(shown(), first, 'vazgeçince seçim değişmez');
    doc.getElementById('pickResult').querySelector('[data-pick-queue-add]').click();
    await settle();
    doc.getElementById('movieForm').dispatchEvent(new w.Event('submit', { cancelable: true }));
    assert.ok(pick.classList.contains('active'), 'kaydedince Ne izlesem geri gelir');
    assert.notEqual(shown(), first, 'eklenenin yerine kuyruktan başkası gelir');
    w.close();
});

test('pencereye geri dönüş: seriler, kişi ve paylaşım pencereleri de geri gelir', async () => {
    const w = loadApp({ moviesData: [{ id: 1, name: 'Bir', tmdbId: 1, categories: [], collection: { id: 10, name: 'Seri' }, createdAt: '2024-01-01T00:00:00Z' }] });
    w.localStorage.setItem('tmdbKey', 'test');
    const json = body => ({ ok: true, status: 200, json: async () => body });
    w.fetch = async url => {
        const u = new URL(url);
        if (u.pathname.endsWith('/collection/10')) return json({ id: 10, name: 'Seri Collection', parts: [
            { id: 1, title: 'Bir', release_date: '1999-01-01' }, { id: 2, title: 'İki', release_date: '2001-01-01' }] });
        return json({ results: [] });
    };
    const doc = w.document;
    const tick = () => new Promise(r => setTimeout(r, 30));
    const settle = async () => { for (let i = 0; i < 8; i++) await tick(); };
    const submitMovie = () => doc.getElementById('movieForm').dispatchEvent(new w.Event('submit', { cancelable: true }));

    // Seriler: eksik film eklenince pencere döner ve "Listende" olur
    const collections = doc.getElementById('collectionsModal');
    doc.getElementById('openCollections').click();
    await settle();
    doc.querySelector('#collectionsBody [data-rec-add="movie:2"]').click();
    assert.ok(!collections.classList.contains('active'));
    await settle();
    submitMovie();
    assert.ok(collections.classList.contains('active'), 'seriler penceresi geri gelir');
    await settle();
    assert.ok(!doc.querySelector('#collectionsBody [data-rec-add="movie:2"]'), 'eklenen film artık eksik değil');
    assert.match(doc.getElementById('collectionsBody').textContent, /Listende/);
    w.closeAllModals();

    // Kişi penceresi: eklenen iş "Listendekiler" bölümüne geçer
    w.eval(`personView = { id: 7, kind: 'all', limit: 12, data: { name: 'Oyuncu', works: [
        { kind: 'movie', id: 31, title: 'Kişi Filmi', role: 'Baş rol' }, { kind: 'movie', id: 32, title: 'Öbür İş' }] } };
        openModal(document.getElementById('personModal')); renderPersonModal();`);
    const person = doc.getElementById('personModal');
    doc.querySelector('#personBody [data-rec-add="movie:31"]').click();
    await settle();
    submitMovie();
    assert.ok(person.classList.contains('active'), 'kişi penceresi geri gelir');
    assert.ok(doc.querySelector('#personBody .person-mine').textContent.includes('Kişi Filmi'));
    assert.ok(doc.querySelector('#personBody [data-rec-add="movie:32"]'), 'diğer işler yerinde');
    w.closeAllModals();

    // Paylaşım arama sonuçları: eklenen sonuç "Listende var" olur
    w.openShareModal();
    const share = doc.getElementById('shareModal');
    doc.getElementById('shareResults').innerHTML = w.renderRecCard({ kind: 'movie', id: 41, title: 'Paylaşılan Film' }, null, { poster: true });
    doc.querySelector('#shareResults [data-rec-add]').click();
    await settle();
    submitMovie();
    assert.ok(share.classList.contains('active'), 'paylaşım penceresi geri gelir');
    assert.ok(doc.querySelector('#shareResults .rec-inlist'));
    w.close();
});

test('pencereye geri dönüş: detay penceresi durumunu korur, Esc ile kapanan form da geri getirir', async () => {
    const w = loadApp({ moviesData: [{ id: 1, name: 'Bir', categories: [], createdAt: '2024-01-01T00:00:00Z' }] });
    const doc = w.document;
    const detail = doc.getElementById('cardDetailModal');
    w.openCardDetail('movie', 1);
    // Detaydaki seri şeridi gibi bir ekleme düğmesi
    w.eval("recsIndex.set('movie:2', { kind: 'movie', id: 2, title: 'Devam Filmi' })");
    doc.getElementById('cardDetailBody').insertAdjacentHTML('beforeend', '<button type="button" data-rec-add="movie:2">Ekle</button>');
    doc.querySelector('#cardDetailBody [data-rec-add]').click();
    assert.ok(!detail.classList.contains('active'));
    doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape' }));
    assert.ok(!doc.getElementById('movieModal').classList.contains('active'), 'Esc formu kapatır');
    assert.ok(detail.classList.contains('active'), 'detay penceresi geri gelir');
    assert.equal(w.eval('cardDetail && cardDetail.id'), 1, 'detaydaki kart aynı');
    assert.ok(doc.querySelector('#cardDetailBody .movie-card, #cardDetailBody .card'), 'kart içeriği yerinde');
    for (let i = 0; i < 8; i++) await new Promise(r => setTimeout(r, 30)); // otomatik doldurma bitsin
    w.close();
});

// --- Bağlantı haritası ---
function mockConnectionTmdb(w) {
    w.localStorage.setItem('tmdbKey', 'test');
    const json = body => ({ ok: true, status: 200, json: async () => body });
    const calls = [];
    w.fetch = async url => {
        const u = new URL(url);
        const p = u.pathname.replace(/^\/3/, '');
        calls.push(p + u.search);
        const kw = u.searchParams.get('with_keywords');
        const country = u.searchParams.get('with_origin_country');
        const tv = p.endsWith('/tv');
        if (p === '/tv/70523') return json({ id: 70523, created_by: [{ id: 11, name: 'Baran bo Odar' }, { id: 12, name: 'Jantje Friese' }],
            aggregate_credits: { cast: [{ id: 21, name: 'Louis Hofmann', roles: [{ character: 'Jonas' }] }] } });
        if (p === '/person/11' || p === '/person/12') return json({ id: Number(p.slice(-2)), name: p.endsWith('11') ? 'Baran bo Odar' : 'Jantje Friese', combined_credits: {
            cast: [], crew: [
                { id: 70523, media_type: 'tv', name: 'Dark', job: 'Creator', vote_count: 9000 },
                { id: 90669, media_type: 'tv', name: '1899', job: 'Creator', vote_count: 1500, first_air_date: '2022-11-17', poster_path: '/a.jpg' },
                { id: 555, media_type: 'tv', name: 'Sonnental', job: 'Creator', vote_count: 0, first_air_date: '2027-01-01' }] } });
        if (p === '/person/21') return json({ id: 21, name: 'Louis Hofmann', combined_credits: { cast: [
            { id: 70523, media_type: 'tv', name: 'Dark', character: 'Jonas', vote_count: 9000 },
            { id: 801, media_type: 'movie', title: 'Kara Toprak', character: 'Sebastian', vote_count: 900 },
            { id: 802, media_type: 'movie', title: 'Kısa Film', character: 'Çocuk', vote_count: 3 }] } });
        if (p === '/tv/70523/keywords') return json({ results: [{ id: 4379, name: 'time travel' }, { id: 9999, name: 'small town' }] });
        if (p === '/tv/70523/recommendations') return json({ results: u.searchParams.get('page') === '1' ? [{ id: 900, name: 'Sevenlerin Dizisi' }] : [] });
        if (p === '/search/keyword') {
            const q = u.searchParams.get('query');
            return json({ results: q === 'time travel' ? [{ id: 4379, name: 'time travel' }] : q === 'mystery' ? [{ id: 9840, name: 'mystery' }] : [] });
        }
        if (p.startsWith('/discover/')) {
            if (u.searchParams.get('page') !== '1') return json({ results: [], total_results: 0 });
            if (kw === '4379' && !country) return json({ total_results: 40, results: tv ? [{ id: 70523, name: 'Dark' }, { id: 201, name: 'İki Temalı Dizi' }] : [] });
            if (kw === '9999' && !country) return json({ total_results: 5000, results: tv ? [{ id: 201, name: 'İki Temalı Dizi' }, { id: 90669, name: '1899' }] : [] });
            if (kw === '4379' && country === 'DE') return json({ total_results: 3, results: tv ? [{ id: 70523, name: 'Dark', vote_count: 9000 }, { id: 301, name: 'Alman Zaman Dizisi', vote_count: 80 }] : [] });
            if (kw === '4379,9840' && country === 'DE') return json({ total_results: 1, results: tv ? [{ id: 70523, name: 'Dark', vote_count: 9000 }] : [] });
            if (kw === '9840' && country === 'DE') return json({ total_results: 2, results: tv ? [{ id: 70523, name: 'Dark', vote_count: 9000 }, { id: 302, name: 'Alman Gizem Dizisi', vote_count: 60 }] : [] });
        }
        return json({ results: [] });
    };
    return calls;
}

test('bağlantı haritası: aynı yaratıcı, ortak oyuncu ve tema bağları nedenleriyle gösterilir, dallanınca zincir oluşur', async () => {
    const w = loadApp({ seriesData: [{ id: 1, name: 'Dark', categories: [], tmdbId: 70523, tmdbType: 'tv',
        seasons: [{ season: 1, totalEpisodes: 10, watchedEpisodes: 10 }], createdAt: '2024-01-01T00:00:00Z' }] });
    mockConnectionTmdb(w);
    const doc = w.document;
    await w.openMapForItem('series', 1);
    const modal = doc.getElementById('mapModal');
    assert.ok(modal.classList.contains('active'));
    const node = key => doc.querySelector(`#mapStage [data-map-node="${key}"]`);
    const graph = w.eval('currentMapStep().graph');

    // 1899: iki yaratıcı tek bağda değil, iki ayrı bağ; ortak tema (küçük kasaba) tek olduğu için tema sayılmaz
    const n1899 = graph.nodes.find(n => n.key === 'series:90669');
    assert.deepEqual(plain(n1899.links.creator), ['Baran bo Odar', 'Jantje Friese']);
    assert.equal(n1899.primary, 'creator');
    assert.equal(n1899.bonds, 2);
    assert.ok(node('series:90669').querySelector('.cm-bonds').textContent.trim() === '2', 'çok bağlı olanın üstünde bağ sayısı yazar');
    // Henüz çıkmamış, oy almamış yaratıcı işi de görünür (Sonnental)
    assert.ok(node('series:555'));
    // Oyuncu: az oy almış kısa film sayılmaz, kendisi (Dark) haritada yok
    assert.ok(node('movie:801'));
    assert.ok(!node('movie:802'));
    assert.ok(!node('series:70523'));
    // İki ortak tema: tema bağı; yalnızca TMDB benzerlerinde çıkan: "sevenler" bağı
    assert.deepEqual(plain(graph.nodes.find(n => n.key === 'series:201').links.theme), ['Zaman yolculuğu', 'Küçük kasaba']);
    assert.equal(graph.nodes.find(n => n.key === 'series:900').primary, 'similar');
    // Büyük daire: daha çok bağ
    assert.ok(n1899.size > graph.nodes.find(n => n.key === 'movie:801').size);
    // Merkezdeki yapım izlendi: halkası yeşil
    assert.ok(doc.querySelector('#mapStage .cm-center').classList.contains('is-watched'));

    // Süzgeç çubuğu sayıları ve açıklamalar
    const filters = Array.from(doc.querySelectorAll('#mapTools .cm-filter')).map(b => b.textContent.replace(/\s+/g, ' ').trim());
    assert.deepEqual(filters, ['Aynı yaratıcı 2', 'Ortak oyuncu 1', 'Ortak tema 1', 'Sevenler bunu da izledi 1']);
    // Özet: izlemediklerin arasından en çok bağı olan önerilir
    assert.ok(doc.querySelector('#mapPanel .cm-best').textContent.includes('1899'));

    // Düğüme dokun: nedenler ve iplik etiketleri
    node('series:90669').click();
    const panel = doc.getElementById('mapPanel');
    assert.ok(panel.textContent.includes('Baran bo Odar ve Jantje Friese imzası var'));
    assert.ok(panel.querySelector('[data-rec-add="series:90669"]'), 'listede değilse tek dokunuşla eklenir');
    assert.equal(doc.querySelectorAll('#mapStage .cm-thread.is-on').length, 1);
    assert.ok(doc.querySelector('#mapStage .cm-thread-label').textContent.includes('Yaratıcı'));

    // Süzgeç: yaratıcı bağını gizleyince seçim de kalkar, düğüm gizlenir
    doc.querySelector('#mapTools [data-map-filter="creator"]').click();
    assert.ok(node('series:90669').classList.contains('is-hidden'));
    assert.ok(!doc.querySelector('#mapPanel .cm-reasons'));
    doc.querySelector('#mapTools [data-map-filter="creator"]').click();

    // Dallan: 1899 merkeze geçer, zincir Dark → 1899
    node('series:90669').click();
    await w.mapExpand('series:90669');
    const steps = Array.from(doc.querySelectorAll('#mapTrail .cm-step')).map(s => s.textContent.trim());
    assert.deepEqual(steps, ['Dark', '1899']);
    assert.ok(doc.querySelector('#mapTrail .cm-trail-link').classList.contains('is-creator'));
    assert.ok(doc.querySelector('#mapTrail .cm-step:last-of-type').classList.contains('is-current'));
    assert.ok(doc.querySelector('#mapStage .cm-center').textContent.includes('1899'));
    // Zincirdeki ilk adıma dönünce harita önbellekten gelir
    doc.querySelector('#mapTrail [data-map-step="0"]').click();
    await settle();
    assert.ok(doc.querySelector('#mapStage .cm-center').textContent.includes('Dark'));
    w.close();
});

test('bağlantı haritası: listeye eklenince pencere geri gelir ve halka rengi değişir', async () => {
    const w = loadApp({ seriesData: [{ id: 1, name: 'Dark', categories: [], tmdbId: 70523, tmdbType: 'tv',
        seasons: [{ season: 1, totalEpisodes: 10, watchedEpisodes: 2 }], createdAt: '2024-01-01T00:00:00Z' }] });
    mockConnectionTmdb(w);
    const doc = w.document;
    await w.openMapForItem('series', 1);
    assert.ok(doc.querySelector('#mapStage [data-map-node="series:201"]').classList.contains('is-new'));
    doc.querySelector('#mapStage [data-map-node="series:201"]').click();
    doc.querySelector('#mapPanel [data-rec-add="series:201"]').click();
    assert.ok(!doc.getElementById('mapModal').classList.contains('active'), 'ekleme formu açılınca harita askıya alınır');
    w.eval(`seriesData.push(normalizeSeriesItem({ id: 2, name: 'İki Temalı Dizi', tmdbId: 201, tmdbType: 'tv', categories: [], seasons: [{ season: 1, totalEpisodes: 8, watchedEpisodes: 0 }] }))`);
    w.closeModal(doc.getElementById('seriesModal'));
    assert.ok(doc.getElementById('mapModal').classList.contains('active'));
    assert.ok(doc.querySelector('#mapStage [data-map-node="series:201"]').classList.contains('is-listed'));
    assert.ok(doc.querySelector('#mapPanel [data-go-card="series:2"]'), 'listedekinin detayı açılabilir');
    await settle();
    w.close();
});

test('bağlantı haritası: konudan başlar, ülke ve temalar ayrılır, hepsine uyan daha büyük görünür', async () => {
    const w = loadApp();
    const calls = mockConnectionTmdb(w);
    const doc = w.document;
    assert.deepEqual(plain(w.parseTopicParts('zaman yolculuğu + Almanya, gizem ve zaman yolculuğu')), ['zaman yolculuğu', 'Almanya', 'gizem']);
    assert.equal(w.topicCountryCode('alman'), 'DE');
    assert.equal(w.topicCountryCode('Güney Kore'), 'KR');
    await w.openConnectionMap({ type: 'topic', query: 'zaman yolculuğu + Almanya + gizem' });
    const graph = w.eval('currentMapStep().graph');
    assert.equal(graph.center.label, 'Zaman yolculuğu + Almanya + Gizem');
    assert.ok(calls.some(c => c.includes('with_keywords=4379%2C9840') && c.includes('with_origin_country=DE')), 'temalar VE, ülke süzgeç olarak sorulur');
    const dark = graph.nodes.find(n => n.key === 'series:70523');
    const partial = graph.nodes.find(n => n.key === 'series:301');
    assert.deepEqual(plain(dark.links.theme).sort(), ['Gizem', 'Zaman yolculuğu'].sort());
    assert.deepEqual(plain(partial.links.theme), ['Zaman yolculuğu']);
    assert.deepEqual(plain(partial.links.country), ['Almanya']);
    assert.ok(dark.size > partial.size);
    assert.ok(doc.querySelector('#mapStage .cm-center--topic').textContent.includes('Almanya'));
    doc.querySelector('#mapStage [data-map-node="series:70523"]').click();
    assert.ok(doc.getElementById('mapPanel').textContent.includes('2/2 ortak tema'));
    w.close();
});

test('bağlantı haritası: düğümler üst üste binmez, harita dışına taşmaz', () => {
    const w = loadApp();
    const nodes = Array.from({ length: 18 }, (_, i) => ({ key: 'k' + i, rec: { title: 'T' + i, vote: 7 },
        links: { creator: i < 3 ? ['A'] : [], cast: i >= 3 && i < 7 ? [{ name: 'B' }] : [], theme: i >= 7 ? ['x', 'y'].slice(0, 1 + (i % 2)) : [], similar: i % 5 === 0, country: [] } }));
    const picked = w.pickMapNodes(nodes);
    assert.equal(picked.length, 18);
    for (let i = 0; i < picked.length; i++) {
        const a = picked[i];
        assert.ok(a.x - a.size / 2 >= 0 && a.x + a.size / 2 <= 100 && a.y - a.size / 2 >= 0 && a.y + a.size / 2 <= 100, 'harita içinde');
        assert.ok(Math.hypot(a.x - 50, a.y - 50) >= (18 + a.size) / 2, 'merkezle çakışmaz');
        for (let j = i + 1; j < picked.length; j++) {
            const b = picked[j];
            assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= (a.size + b.size) / 2, `${a.key} ile ${b.key} çakışmıyor`);
        }
    }
    w.close();
});

test('bağlantı haritası: Keşfet kutusu listeden ve konudan başlatır, benzerler penceresinden açılır', async () => {
    const w = loadApp({ seriesData: [{ id: 1, name: 'Dark', categories: [], tmdbId: 70523, tmdbType: 'tv', myRating: 9,
        seasons: [{ season: 1, totalEpisodes: 10, watchedEpisodes: 10 }], createdAt: '2024-01-01T00:00:00Z' }] });
    mockConnectionTmdb(w);
    const doc = w.document;
    w.renderMapStartSuggest();
    assert.ok(doc.querySelector('#mapStartSuggest [data-map-item="series:1"]'), 'listenden başla önerisi');
    doc.querySelector('[data-map-mode="topic"]').click();
    assert.ok(doc.getElementById('mapStartInput').placeholder.includes('Almanya'));
    assert.ok(doc.querySelectorAll('#mapStartSuggest [data-map-topic]').length >= 3);
    doc.querySelector('[data-map-mode="title"]').click();
    doc.querySelector('#mapStartSuggest [data-map-item="series:1"]').click();
    for (let i = 0; i < 10; i++) await settle();
    assert.ok(doc.getElementById('mapModal').classList.contains('active'));
    assert.ok(doc.getElementById('mapTitle').textContent.includes('Dark'));
    w.closeModal(doc.getElementById('mapModal'));
    await w.showSimilarFor('series', 1);
    doc.getElementById('recsModalMap').click();
    for (let i = 0; i < 10; i++) await settle();
    assert.ok(doc.getElementById('mapModal').classList.contains('active') && !doc.getElementById('recsModal').classList.contains('active'));
    w.close();
});

// =====================================================================
// "Farkı ne?" kartları
// =====================================================================
const diffResponse = {
    kind: 'series', tmdbId: 82856, wiki: 'starwars', cached: false, model: 'm',
    pairs: [
        { a: { name: 'Mandalorian', url: 'https://starwars.fandom.com/wiki/Mandalorian', verified: true },
          b: { name: 'Ödül avcısı', url: 'https://evil.example/x', verified: false },
          type: 'kavram', difference: 'Mandalorian bir inanç, ödül avcılığı bir meslektir.', season: null, spoiler: false },
        { a: { name: '<img src=x onerror=alert(1)>', verified: false }, b: { name: 'Grogu', verified: false },
          type: 'karakter', difference: 'Üçüncü sezonun sırrı.', season: 3, spoiler: false },
        { a: { name: 'Razor Crest', verified: false }, b: { name: 'N-1', verified: false },
          type: 'araç', difference: 'Final sürprizi.', season: null, spoiler: true }
    ]
};

const mandoSeries = { id: 1, name: 'The Mandalorian', tmdbId: 82856, tmdbType: 'tv', categories: [], createdAt: '2024-01-01T00:00:00Z',
    seasons: [{ season: 1, totalEpisodes: 8, watchedEpisodes: 8 }, { season: 2, totalEpisodes: 8, watchedEpisodes: 2 }, { season: 3, totalEpisodes: 8, watchedEpisodes: 0 }] };

test('Farkı ne?: Worker bağlı değilken detayda yalnızca açıklama ve ayar bağlantısı görünür', () => {
    const w = loadApp({ seriesData: [mandoSeries] });
    const doc = w.document;
    w.openCardDetail('series', 1);
    const section = doc.querySelector('#cardDetailBody .differences');
    assert.ok(section, 'bölüm eklenir');
    assert.ok(section.textContent.includes('Farkı ne?'));
    assert.ok(section.querySelector('[data-diff-settings]'), 'ayar düğmesi var');
    assert.ok(!section.querySelector('[data-diff-load]'), 'bağlı değilken üretim düğmesi yok');
    section.querySelector('[data-diff-settings]').click();
    assert.ok(doc.getElementById('settingsModal').classList.contains('active'));
    assert.ok(doc.getElementById('farkiNeUrlInput'), 'ayarlarda Worker alanı var');
    w.close();
});

test('Farkı ne?: Worker adresi yalnızca https olabilir', () => {
    const w = loadApp();
    assert.equal(w.normalizeWorkerUrl('https://a.workers.dev/'), 'https://a.workers.dev');
    assert.equal(w.normalizeWorkerUrl('http://a.workers.dev'), '');
    assert.equal(w.normalizeWorkerUrl('https://user:pw@a.workers.dev'), '');
    assert.equal(w.normalizeWorkerUrl('https://a.workers.dev/?x=1'), '');
    assert.equal(w.normalizeWorkerUrl('javascript:alert(1)'), '');
    assert.equal(w.normalizeWorkerUrl('https://evil.example'), '', 'sayfa kuralı yalnızca workers.dev adreslerine izin verir');
    const csp = w.document.querySelector('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
    assert.ok(/connect-src[^;]*https:\/\/\*\.workers\.dev/.test(csp), 'CSP Worker isteğine izin verir');
    w.close();
});

test('Farkı ne?: istek Worker\'a erişim koduyla gider, kartlar önbelleğe yazılır, spoiler kalkanı çalışır', async () => {
    const w = loadApp({ seriesData: [mandoSeries] });
    w.localStorage.setItem('farkiNeUrl', 'https://izlek-farki-ne.test.workers.dev');
    w.localStorage.setItem('farkiNeToken', 'gizli-kod');
    const calls = [];
    w.fetch = async (url, options = {}) => {
        calls.push({ url, options });
        return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(diffResponse)) };
    };
    const doc = w.document;
    w.openCardDetail('series', 1);
    doc.querySelector('#cardDetailBody [data-diff-load]').click();
    for (let i = 0; i < 5; i++) await new Promise(r => setTimeout(r, 10));

    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://izlek-farki-ne.test.workers.dev/v1/differences');
    assert.equal(calls[0].options.headers.Authorization, 'Bearer gizli-kod');
    const sent = JSON.parse(calls[0].options.body);
    assert.deepEqual(Object.keys(sent).sort(), ['kind', 'originalTitle', 'title', 'tmdbId', 'year'], 'istem veya model gönderilmez');
    assert.equal(sent.tmdbId, 82856);
    assert.ok(w.localStorage.getItem('differences:series:82856'), 'önbelleğe yazılır');

    const cards = doc.querySelectorAll('#cardDetailBody .diff-card');
    assert.equal(cards.length, 3);
    assert.ok(!cards[0].classList.contains('is-hidden'), 'spoiler olmayan açık');
    assert.ok(cards[1].classList.contains('is-hidden'), '3. sezon bilgisi, 2. sezondaki kullanıcıya gizli');
    assert.ok(cards[1].textContent.includes('3. sezon'));
    assert.ok(cards[2].classList.contains('is-hidden'), 'büyük sürpriz, dizi bitmediği için gizli');
    assert.equal(doc.querySelector('#cardDetailBody .diff-card img'), null, 'model metni HTML olarak işlenmez');
    // Güvenilmeyen bağlantı Fandom dışındaysa wiki içi aramaya düşer
    const links = Array.from(cards[0].querySelectorAll('a.diff-wiki')).map(a => a.getAttribute('href'));
    assert.deepEqual(links, ['https://starwars.fandom.com/wiki/Mandalorian', 'https://starwars.fandom.com/wiki/Special:Search?query=%C3%96d%C3%BCl%20avc%C4%B1s%C4%B1']);

    cards[1].querySelector('[data-diff-reveal]').click();
    assert.ok(!doc.querySelectorAll('#cardDetailBody .diff-card')[1].classList.contains('is-hidden'), 'dokununca açılır');

    // Detay yeniden açılınca önbellekten gelir, tekrar istek atılmaz
    w.closeCardDetail();
    w.eval('diffState.clear()');
    w.openCardDetail('series', 1);
    assert.equal(doc.querySelectorAll('#cardDetailBody .diff-card').length, 3);
    assert.equal(calls.length, 1);
    w.close();
});

test('Farkı ne?: Worker hatası açıklayıcı mesajla gösterilir, tekrar denenebilir', async () => {
    const w = loadApp({ moviesData: [{ id: 5, name: 'Film', tmdbId: 9, tmdbType: 'movie', categories: [], createdAt: '2024-01-01T00:00:00Z' }] });
    w.localStorage.setItem('farkiNeUrl', 'https://x.workers.dev');
    w.localStorage.setItem('farkiNeToken', 'yanlis');
    w.fetch = async () => ({ ok: false, status: 401, json: async () => ({ error: 'unauthorized', message: 'x' }) });
    const doc = w.document;
    w.openCardDetail('movie', 5);
    doc.querySelector('#cardDetailBody [data-diff-load]').click();
    for (let i = 0; i < 5; i++) await new Promise(r => setTimeout(r, 10));
    const section = doc.querySelector('#cardDetailBody .differences');
    assert.ok(section.querySelector('.diff-error').textContent.includes('Erişim kodu hatalı'));
    assert.ok(section.querySelector('[data-diff-load]').textContent.includes('Tekrar dene'));
    w.close();
});

test('Farkı ne?: erişim kodu kaydedilince senkrona girmez', async () => {
    const w = loadApp();
    const doc = w.document;
    w.fetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: true, today: { generations: 0, generationLimit: 30, usd: 0, usdLimit: 0.1 } }) });
    doc.getElementById('openSettings').click();
    doc.getElementById('farkiNeUrlInput').value = 'https://x.workers.dev/';
    doc.getElementById('farkiNeTokenInput').value = 'kod';
    doc.getElementById('saveFarkiNeBtn').click();
    for (let i = 0; i < 5; i++) await new Promise(r => setTimeout(r, 10));
    assert.equal(w.localStorage.getItem('farkiNeUrl'), 'https://x.workers.dev');
    assert.equal(w.localStorage.getItem('farkiNeToken'), 'kod');
    assert.ok(!w.eval('DATA_KEYS').includes('farkiNeToken') && !w.eval('DATA_KEYS').includes('farkiNeUrl'));
    const payload = JSON.stringify(await w.buildCloudPayload());
    assert.ok(!payload.includes('farkiNe') && !payload.includes('"kod"'), 'senkron yüküne girmez');
    assert.ok(doc.getElementById('farkiNeStatus').textContent.includes('Worker çalışıyor'));
    w.close();
});
