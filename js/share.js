// İzlek — Paylaşılan bağlantı ya da metinden ekleme (Android "Paylaş" menüsü ve "Bağlantıdan ekle").
// Dosyalar index.html içindeki sırayla, aynı global kapsamda yüklenir.

const SHARE_PARAMS = ['share_title', 'share_text', 'share_url'];
let shareSeq = 0;

function findUrls(text) {
    return (String(text || '').match(/https?:\/\/[^\s"'<>]+/gi) || []).map(u => u.replace(/[).,;!?]+$/, ''));
}

// Fragman başlığından yapım adını ayıkla: "Dune: Part Two | Official Trailer 3 (4K)" -> "Dune: Part Two"
function cleanVideoTitle(title) {
    let text = String(title || '').replace(/[“”„]/g, '"').trim();
    const parts = text.split(/\s*[|•·]\s*|\s+[-–—]\s+/).map(p => p.trim()).filter(Boolean);
    const noise = /\b(official|resmi|resmî|final|new|yeni|ilk|main|teaser|trailer|fragman[ıi]?|tan[ıi]t[ıi]m[ıi]?|clip|klip|sneak peek|türkçe|altyaz[ıi]l[ıi]|dublaj(?:l[ıi])?|subtitled|sezon|season|only (?:on|in) .*|coming soon|yak[ıi]nda|çok yak[ıi]nda|sinemalarda|in (?:theaters|cinemas).*|hd|4k|uhd|1080p|imax|netflix|prime video|disney\+?|hbo(?: max)?|max|apple tv\+?|blutv|exxen|gain|tabii)\b/giu;
    // \b Türkçe harflerde şaşar; kalan ek ve sayıları ayrıca temizle
    const strip = p => p.replace(/[([{][^)\]}]*[)\]}]/g, ' ').replace(noise, ' ').replace(/#\S+/g, ' ')
        .replace(/\s(?:\d+\.?|[ıi])(?=\s*$)/gu, m => /\d{2,}/.test(m) ? m : ' ')
        .replace(/["'«»]/g, ' ').replace(/\s{2,}/g, ' ').replace(/^[\s:,.!-]+|[\s:,.!-]+$/g, '').trim();
    const cleaned = parts.map(strip).filter(p => p.length > 1);
    return cleaned[0] || strip(text) || text;
}

function yearFrom(text) {
    const m = /[(\[]?\b(19[3-9]\d|20[0-4]\d)\b[)\]]?/.exec(String(text || ''));
    return m ? m[1] : '';
}

function slugToTitle(slug) {
    return decodeURIComponent(String(slug || '')).replace(/[_-]+/g, ' ').replace(/\s*\((film|movie|dizi|tv series)[^)]*\)/i, '').trim();
}

// Metni çöz: { imdbId } | { kind, tmdbId } | { videoId, query } | { query, year }
function parseShared({ title = '', text = '', url = '' }) {
    const all = [url, text, title].join(' ');
    const urls = findUrls(all);
    const plain = String(text || '').replace(/https?:\/\/\S+/gi, ' ').replace(/\s{2,}/g, ' ').trim();
    const imdb = /imdb\.com\/(?:[a-z-]+\/)?title\/(tt\d{6,10})/i.exec(all) || /^\s*(tt\d{6,10})\s*$/.exec(all.trim());
    if (imdb) return { imdbId: imdb[1] };
    const tmdb = /themoviedb\.org\/(?:[a-z-]+\/)?(tv|movie)\/(\d+)/i.exec(all);
    if (tmdb) return { kind: tmdb[1].toLowerCase() === 'tv' ? 'series' : 'movie', tmdbId: Number(tmdb[2]) };

    // 'Check out "Dark" on Netflix' gibi metinlerde ad tırnak içindedir
    const quoted = /["“„«]([^"”»]{2,80})["”»]/.exec(plain) || /["“„«]([^"”»]{2,80})["”»]/.exec(title);
    for (const u of urls) {
        const videoId = extractYouTubeVideoId(u);
        if (videoId) return { videoId, query: cleanVideoTitle(quoted ? quoted[1] : (title && !findUrls(title).length ? title : plain)), year: yearFrom(title || plain) };
    }
    if (quoted) return { query: cleanVideoTitle(quoted[1]), year: yearFrom(plain) };
    for (const u of urls) {
        const path = (() => { try { return new URL(u); } catch (_) { return null; } })();
        if (!path) continue;
        const slug = /letterboxd\.com\/film\/([^/?#]+)/i.exec(u) || /wikipedia\.org\/wiki\/([^?#]+)/i.exec(u)
            || /(?:justwatch\.com\/[a-z]{2}\/(?:film|dizi|movie|tv-show|tv-series)|trakt\.tv\/(?:movies|shows))\/([^/?#]+)/i.exec(u);
        if (slug) {
            const name = slugToTitle(slug[1]);
            const year = /\s(19[3-9]\d|20[0-4]\d)$/.exec(name);
            return { query: year ? name.slice(0, year.index) : name, year: year ? year[1] : '' };
        }
    }
    const fallback = plain || (findUrls(title).length ? '' : title);
    return { query: cleanVideoTitle(fallback), year: yearFrom(fallback) };
}

// Video başlığı paylaşım metninde yoksa YouTube'dan sorulur
async function fetchVideoTitle(videoId) {
    const watch = encodeURIComponent('https://www.youtube.com/watch?v=' + videoId);
    for (const endpoint of ['https://www.youtube.com/oembed?format=json&url=', 'https://noembed.com/embed?url=']) {
        try {
            const res = await fetch(endpoint + watch);
            const data = res.ok ? await res.json() : null;
            if (data && data.title) return data.title;
        } catch (_) { /* sıradaki kaynağı dene */ }
    }
    return '';
}

async function searchAny(query, year) {
    const data = await tmdbFetch('/search/multi', { query, include_adult: 'false' });
    const list = (data.results || [])
        .filter(r => r.media_type === 'tv' || r.media_type === 'movie')
        .map(r => mapTmdbResult(r.media_type === 'tv' ? 'series' : 'movie', r))
        .filter(r => r.title);
    const wanted = normalizeTitle(query);
    const score = r => (normalizeTitle(r.title) === wanted || normalizeTitle(r.originalTitle || '') === wanted ? 2 : 0) + (year && r.year === year ? 1 : 0);
    return list.map((r, i) => ({ r, i, s: score(r) })).sort((a, b) => b.s - a.s || a.i - b.i).map(x => x.r).slice(0, 12);
}

// Kimliği kesin bilinen yapım: listedeyse kartını, değilse dolu ekleme penceresini aç
function openSharedTitle(rec) {
    const item = findInMyList(rec.kind, rec);
    closeAllModals();
    if (item) {
        openCardDetail(rec.kind, item.id);
        showToast(`"${item.name}" zaten listende.`);
        return;
    }
    addRecToList(rec);
}

function setShareStatus(html) {
    const el = document.getElementById('shareStatus');
    if (el) el.innerHTML = html;
}

async function handleShared(input) {
    const seq = ++shareSeq;
    const modal = document.getElementById('shareModal');
    const list = document.getElementById('shareResults');
    if (!modal || !list) return;
    if (!modal.classList.contains('active')) openModal(modal);
    list.innerHTML = '';
    if (!hasTmdbKey()) {
        setShareStatus('Bağlantıyı tanımak için TMDB anahtarı gerekli. <button type="button" class="helper-link" data-open-settings>Ayarlar\'dan ekle</button>');
        return;
    }
    setShareStatus('<i class="fas fa-spinner fa-spin mr-1"></i>Yapım aranıyor...');
    try {
        const parsed = parseShared(input);
        if (parsed.imdbId) {
            const found = await tmdbFetch('/find/' + parsed.imdbId, { external_source: 'imdb_id' });
            if (seq !== shareSeq) return;
            const movie = (found.movie_results || [])[0];
            const tv = (found.tv_results || [])[0];
            if (!movie && !tv) { setShareStatus('Bu IMDb sayfası TMDB\'de bulunamadı. Adını yazarak ara.'); return; }
            openSharedTitle(mapTmdbResult(movie ? 'movie' : 'series', movie || tv));
            return;
        }
        if (parsed.tmdbId) {
            const d = await tmdbFetch((parsed.kind === 'series' ? '/tv/' : '/movie/') + parsed.tmdbId);
            if (seq !== shareSeq) return;
            openSharedTitle(mapTmdbResult(parsed.kind, d));
            return;
        }
        let { query, year } = parsed;
        if (parsed.videoId && !query) {
            const title = await fetchVideoTitle(parsed.videoId);
            if (seq !== shareSeq) return;
            query = cleanVideoTitle(title);
            year = yearFrom(title);
        }
        const field = document.getElementById('shareInput');
        if (field && query) field.value = query;
        if (!query) { setShareStatus('Bağlantıdan yapımın adı çıkarılamadı. Adını yukarıya yazıp ara.'); return; }
        let results = await searchAny(query, year);
        // "Dune Part Two 3" gibi kalıntılarda sondan bir kelime atıp bir kez daha dene
        if (!results.length && query.includes(' ')) results = await searchAny(query.replace(/\s+\S+$/, ''), year);
        if (seq !== shareSeq) return;
        if (!results.length) { setShareStatus(`"${esc(query)}" için sonuç yok. Adını düzeltip yeniden ara.`); return; }
        setShareStatus('Doğru olanı seç; ekleme penceresi bilgileri dolu açılır.');
        list.innerHTML = results.map(r => renderRecCard(r, null, { poster: true })).join('');
    } catch (err) {
        if (seq === shareSeq) setShareStatus(esc(err.message));
    }
}

function openShareModal() {
    const modal = document.getElementById('shareModal');
    document.getElementById('shareInput').value = '';
    document.getElementById('shareResults').innerHTML = '';
    setShareStatus('IMDb, TMDB, YouTube, Letterboxd ya da Netflix paylaşım metnini yapıştır. Yalnızca ad da yazabilirsin.');
    openModal(modal);
}

function setupShare() {
    const openBtn = document.getElementById('openShareAdd');
    if (openBtn) openBtn.addEventListener('click', openShareModal);
    const modal = document.getElementById('shareModal');
    if (!modal) return;
    document.getElementById('closeShareModal').addEventListener('click', () => closeModal(modal));
    document.getElementById('shareForm').addEventListener('submit', e => {
        e.preventDefault();
        const value = document.getElementById('shareInput').value.trim();
        if (value) handleShared({ text: value });
    });

    // Android paylaş menüsünden gelindiyse
    const params = new URLSearchParams(location.search);
    if (!SHARE_PARAMS.some(p => params.get(p))) return;
    const input = { title: params.get('share_title') || '', text: params.get('share_text') || '', url: params.get('share_url') || '' };
    // Sayfa yenilenince aynı paylaşım tekrar açılmasın
    history.replaceState(null, '', location.pathname + location.hash);
    handleShared(input);
}
