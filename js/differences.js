// İzlek — "Farkı ne?" kartları: bir yapımın evreninde sık karıştırılan ikililer, tek cümlelik farkla.
// Metin kullanıcının kendi Cloudflare Worker'ı üzerinden yapay zekâyla üretilir. Yapay zekâ anahtarı
// tarayıcıya hiç gelmez; burada yalnızca Worker adresi ve kişisel erişim kodu tutulur (cihazda, senkronsuz).
// Dosyalar index.html içindeki sırayla, aynı global kapsamda yüklenir.

const DIFF_PREFIX = 'differences:';
const DIFF_CACHE_MAX = 150;
const DIFF_TTL = 90 * 24 * 60 * 60 * 1000;
const DIFF_TIMEOUT_MS = 60000;
const DIFF_URL_KEY = 'farkiNeUrl';
const DIFF_TOKEN_KEY = 'farkiNeToken';
const DIFF_TYPE_LABELS = { karakter: 'Karakter', 'araç': 'Araç', grup: 'Grup', yer: 'Yer', nesne: 'Nesne', kavram: 'Kavram' };
const DIFF_TYPE_ICONS = { karakter: 'fa-user', 'araç': 'fa-shuttle-space', grup: 'fa-people-group', yer: 'fa-location-dot', nesne: 'fa-cube', kavram: 'fa-lightbulb' };

const diffState = new Map();      // "series:12" -> { status: 'loading' | 'ready' | 'error', data?, message? }
const diffRevealed = new Set();   // bu oturumda açılan spoiler kartları: "series:12:3"

// --- Ayarlar ---
// Worker adresi yalnızca https ve workers.dev olabilir (sayfanın güvenlik kuralı başka adrese izin vermez); sondaki / atılır
function normalizeWorkerUrl(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    try {
        const url = new URL(raw);
        if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return '';
        if (!url.hostname.endsWith('.workers.dev')) return '';
        return (url.origin + url.pathname).replace(/\/+$/, '');
    } catch (_) {
        return '';
    }
}

function getDiffConfig() {
    const url = normalizeWorkerUrl(getApiKey(DIFF_URL_KEY));
    const token = getApiKey(DIFF_TOKEN_KEY);
    return url && token ? { url, token } : null;
}

function hasDiffConfig() {
    return !!getDiffConfig();
}

// Sunucunun hata kodlarını açıklayıcı Türkçe metne çevir
function diffErrorMessage(code, fallback) {
    const messages = {
        unauthorized: 'Erişim kodu hatalı. Ayarlar\'daki "Farkı ne?" bölümünden kontrol et.',
        forbidden_origin: 'Worker bu siteden gelen isteği kabul etmiyor (izinli siteler listesine bu adres eklenmeli).',
        not_configured: 'Worker kurulmuş ama anahtarları henüz girilmemiş.',
        rate_limited: 'Çok sık istek gönderildi, bir dakika sonra tekrar dene.',
        daily_limit: 'Bugünkü üretim sınırı doldu. Daha önce açılmış kartlar görünmeye devam eder; yarın tekrar dene.',
        out_of_credit: 'Yapay zekâ hesabının kredisi bitti.',
        bad_output: 'Bu yapım için güvenilir karşılaştırma üretilemedi.',
        not_found: 'Bu yapım TMDB\'de bulunamadı.'
    };
    return messages[code] || fallback || 'Worker\'a ulaşılamadı.';
}

async function diffRequest(path, options = {}) {
    const config = getDiffConfig();
    if (!config) throw new Error(diffErrorMessage('', 'Önce Ayarlar\'dan "Farkı ne?" Worker adresini ve erişim kodunu gir.'));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DIFF_TIMEOUT_MS);
    let res;
    try {
        res = await fetch(config.url + path, {
            ...options,
            headers: { ...(options.headers || {}), Authorization: 'Bearer ' + config.token },
            credentials: 'omit',
            referrerPolicy: 'strict-origin',
            signal: controller.signal
        });
    } catch (err) {
        throw new Error(err && err.name === 'AbortError' ? 'Worker zamanında yanıt vermedi.' : 'Worker\'a ulaşılamadı (adres veya internet bağlantısı).');
    } finally {
        clearTimeout(timer);
    }
    let body = null;
    try { body = await res.json(); } catch (_) { /* gövde yok */ }
    if (!res.ok) throw new Error(diffErrorMessage(body && body.error, 'Worker hata verdi (' + res.status + ').'));
    return body;
}

// --- Veri ---
// Bağlantı haritası gibi başka ekranlar da bunu kullanabilir: aynı kimlik için tek üretim, sonra önbellek.
function fetchDifferences(kind, tmdbId, meta = {}) {
    return cachedApi(DIFF_PREFIX + recKey(kind, tmdbId), DIFF_PREFIX, DIFF_CACHE_MAX, DIFF_TTL, () => diffRequest('/v1/differences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            kind,
            tmdbId: Number(tmdbId),
            title: meta.title || '',
            originalTitle: meta.originalTitle || '',
            year: meta.year || ''
        })
    }));
}

function readCachedDifferences(kind, tmdbId) {
    const cached = tmdbId ? readApiCache(DIFF_PREFIX + recKey(kind, tmdbId)) : null;
    return cached && Date.now() - cached.at < DIFF_TTL ? cached.data : null;
}

// Kullanıcının ulaştığı son sezon (en az bir bölümü izlenmiş en büyük sezon); bitmişse sınırsız
function reachedSeason(series) {
    const totals = getSeriesTotals(series);
    if (totals.status === 'completed') return Infinity;
    return (series.seasons || []).reduce((max, s) => (s.watchedEpisodes > 0 ? Math.max(max, Number(s.season) || 0) : max), 0);
}

// Spoiler kalkanı için bağlam: kart kimin izleme durumuna göre bulanıklaşacak
function spoilerContextFor(kind, item) {
    if (!item) return { reached: Infinity, finished: true };
    if (kind === 'series') {
        const reached = reachedSeason(item);
        return { reached, finished: reached === Infinity };
    }
    return { reached: Infinity, finished: !!item.watched };
}

function isPairHidden(pair, context) {
    if (pair.season && pair.season > context.reached) return true;
    return !!pair.spoiler && !context.finished;
}

function spoilerReason(pair, context) {
    if (pair.season && pair.season > context.reached) return `${pair.season}. sezonun olaylarını açık ediyor; sen henüz ${context.reached ? context.reached + '. sezondasın' : 'izlemeye başlamadın'}.`;
    return 'Önemli bir sürprizi açık ediyor; yapımı henüz bitirmedin.';
}

function diffWikiUrl(side, wiki) {
    const url = safeUrl(side.url);
    if (url && /^https:\/\/[a-z0-9-]+\.fandom\.com\//.test(url)) return url;
    const query = encodeURIComponent(side.wikiTitle || side.name);
    return wiki ? `https://${wiki}.fandom.com/wiki/Special:Search?query=${query}` : `https://www.fandom.com/?s=${query}`;
}

function renderDiffSide(side, wiki) {
    return `
        <div class="diff-side">
            <strong>${esc(side.name)}</strong>
            <a href="${esc(diffWikiUrl(side, wiki))}" target="_blank" rel="noopener noreferrer" class="diff-wiki"
               title="${side.verified ? 'Fandom wiki\'deki sayfasını aç' : 'Sayfa kesin bulunamadı: Fandom wiki\'de ara'}">
                <i class="fas ${side.verified ? 'fa-book' : 'fa-magnifying-glass'}"></i>${side.verified ? 'Wiki' : 'Wiki\'de ara'}
            </a>
        </div>`;
}

// Başka ekranlarda da kullanılabilen saf kart şablonu.
// options.revealKey: spoiler açma düğmesinin kimliği için önek (ör. "series:12")
function renderDifferenceCards(data, context = { reached: Infinity, finished: true }, options = {}) {
    const pairs = (data && data.pairs) || [];
    if (!pairs.length) return '<p class="episode-note">Bu yapım için karşılaştırma yok.</p>';
    const prefix = options.revealKey || '';
    return `<ul class="diff-list">${pairs.map((pair, i) => {
        const revealId = prefix + ':' + i;
        const hidden = isPairHidden(pair, context) && !diffRevealed.has(revealId);
        const type = DIFF_TYPE_LABELS[pair.type] ? pair.type : 'kavram';
        return `
            <li class="diff-card${hidden ? ' is-hidden' : ''}">
                <div class="diff-card-inner" ${hidden ? 'aria-hidden="true"' : ''}>
                    <span class="diff-type"><i class="fas ${DIFF_TYPE_ICONS[type]}"></i>${esc(DIFF_TYPE_LABELS[type])}</span>
                    <div class="diff-pair">
                        ${renderDiffSide(pair.a, data.wiki)}
                        <span class="diff-vs" aria-label="ile">vs</span>
                        ${renderDiffSide(pair.b, data.wiki)}
                    </div>
                    <p class="diff-sentence">${esc(pair.difference)}</p>
                </div>
                ${hidden ? `<button type="button" class="diff-reveal" data-diff-reveal="${esc(revealId)}">
                    <i class="fas fa-eye-slash"></i>
                    <span><strong>Spoiler olabilir</strong>${esc(spoilerReason(pair, context))} Görmek için dokun.</span>
                </button>` : ''}
            </li>`;
    }).join('')}</ul>`;
}

// --- Detay penceresi ---
function diffSectionBody(kind, item) {
    const key = recKey(kind, item.id);
    if (!hasDiffConfig()) {
        return `<p class="diff-help">Bu evrende sık karıştırılan karakter, araç, grup ve yerlerin farkını tek cümleyle gösterir.
            Kullanmak için kendi "Farkı ne?" Worker'ını bağlaman gerekir.</p>
            <button type="button" class="btn btn-secondary btn-sm" data-diff-settings><i class="fas fa-gear mr-1"></i>Nasıl bağlanır?</button>`;
    }
    const state = diffState.get(key);
    if (state && state.status === 'loading') return '<p class="episode-note"><i class="fas fa-spinner fa-spin mr-1"></i>Kartlar hazırlanıyor (ilk seferde birkaç saniye sürer)...</p>';
    if (state && state.status === 'ready') {
        const d = state.data;
        return `${renderDifferenceCards(d, spoilerContextFor(kind, item), { revealKey: key })}
            <p class="diff-footnote"><i class="fas fa-robot mr-1"></i>Metni yapay zekâ yazdı; yanlış olabilir. "Wiki" bağlantısıyla kaynağından doğrulayabilirsin.
            Bulanık kartlar, izlemediğin bölümlerin bilgisini içerdiği için gizlendi.</p>`;
    }
    const error = state && state.status === 'error'
        ? `<p class="diff-error"><i class="fas fa-circle-exclamation mr-1"></i>${esc(state.message)}</p>` : '';
    return `${error}<p class="diff-help">Bu evrende sık karıştırılan ikilileri (ör. iki benzer karakter ya da araç) ve aralarındaki farkı tek cümleyle getirir.
        İlk seferde yapay zekâ hazırlar, sonra bu cihazda saklanır ve tekrar ücret oluşmaz.</p>
        <button type="button" class="btn btn-primary btn-sm" data-diff-load="${esc(kind)}:${esc(item.id)}"><i class="fas fa-code-compare mr-1"></i>${state ? 'Tekrar dene' : 'Farkları getir'}</button>`;
}

function paintDetailDifferences() {
    const section = document.querySelector('#cardDetailBody .differences');
    if (!section || !cardDetail) return;
    const item = findCardItem(cardDetail.kind, cardDetail.id);
    if (!item) return;
    section.querySelector('.differences-body').innerHTML = diffSectionBody(cardDetail.kind, item);
}

function renderDetailDifferences() {
    const body = document.getElementById('cardDetailBody');
    if (!cardDetail || !body) return;
    const { kind, id } = cardDetail;
    const item = findCardItem(kind, id);
    if (!item) return;
    // Önbellekte varsa (ücretsiz) hemen göster
    const key = recKey(kind, id);
    if (!diffState.has(key)) {
        const cached = readCachedDifferences(kind, item.tmdbId);
        if (cached) diffState.set(key, { status: 'ready', data: cached });
    }
    let section = body.querySelector('.differences');
    if (!section) {
        section = document.createElement('section');
        section.className = 'differences';
        section.innerHTML = `
            <div class="differences-head">
                <h4><i class="fas fa-code-compare mr-1"></i>Farkı ne?</h4>
                <span class="diff-badge" title="Metinler yapay zekâyla üretilir">Yapay zekâ</span>
            </div>
            <div class="differences-body"></div>`;
        const extras = body.querySelector('.title-extras');
        if (extras) extras.after(section); else body.appendChild(section);
    }
    paintDetailDifferences();
}

async function loadDifferences(kind, id) {
    const item = findCardItem(kind, id);
    if (!item) return;
    const key = recKey(kind, id);
    if ((diffState.get(key) || {}).status === 'loading') return;
    diffState.set(key, { status: 'loading' });
    paintDetailDifferences();
    try {
        const tmdbId = item.tmdbId || (hasTmdbKey() ? await resolveTmdbId(kind, item) : null);
        if (!tmdbId) throw new Error('Bu yapım TMDB ile eşleşmedi. Ayarlar\'a TMDB anahtarı ekleyip yapımı otomatik doldurmayla eşleştir.');
        const data = await fetchDifferences(kind, tmdbId, {
            title: item.name,
            originalTitle: item.originalName,
            year: String(item.releaseDate || '').slice(0, 4)
        });
        diffState.set(key, { status: 'ready', data });
    } catch (err) {
        diffState.set(key, { status: 'error', message: err.message });
    }
    paintDetailDifferences();
}

// --- Ayarlar bölümü ---
function fillDiffSettings() {
    const urlEl = document.getElementById('farkiNeUrlInput');
    const tokenEl = document.getElementById('farkiNeTokenInput');
    if (!urlEl || !tokenEl) return;
    urlEl.value = getApiKey(DIFF_URL_KEY);
    tokenEl.value = getApiKey(DIFF_TOKEN_KEY);
    const status = document.getElementById('farkiNeStatus');
    if (status) status.innerHTML = hasDiffConfig()
        ? '<span class="text-green-600"><i class="fas fa-check-circle mr-1"></i>Worker bağlı.</span>'
        : '<span class="opacity-80">Henüz bağlanmadı.</span>';
}

async function saveDiffSettings() {
    const status = document.getElementById('farkiNeStatus');
    const rawUrl = document.getElementById('farkiNeUrlInput').value.trim();
    const token = document.getElementById('farkiNeTokenInput').value.trim();
    const url = normalizeWorkerUrl(rawUrl);
    if (rawUrl && !url) {
        status.innerHTML = '<span class="text-red-500"><i class="fas fa-times-circle mr-1"></i>Adres https:// ile başlayan bir workers.dev adresi olmalı (ör. https://izlek-farki-ne.hesabin.workers.dev).</span>';
        return;
    }
    // Senkrona girmesin diye __origSetItem: erişim kodu yalnızca bu cihazda kalır
    if (url) __origSetItem(DIFF_URL_KEY, url); else localStorage.removeItem(DIFF_URL_KEY);
    if (token) __origSetItem(DIFF_TOKEN_KEY, token); else localStorage.removeItem(DIFF_TOKEN_KEY);
    if (!url || !token) {
        status.innerHTML = '<span class="opacity-80">Bağlantı kaldırıldı. Kartlar için adres ve erişim kodu ikisi de gerekir.</span>';
        return;
    }
    status.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i>Test ediliyor...';
    try {
        const ping = await diffRequest('/v1/ping');
        const t = ping.today || {};
        status.innerHTML = `<span class="text-green-600"><i class="fas fa-check-circle mr-1"></i>Worker çalışıyor.</span>
            <span class="opacity-80">Bugün ${esc(t.generations)}/${esc(t.generationLimit)} yeni üretim, ${esc(t.usd)}/${esc(t.usdLimit)} dolar harcandı.</span>`;
    } catch (err) {
        status.innerHTML = '<span class="text-red-500"><i class="fas fa-times-circle mr-1"></i>' + esc(err.message) + '</span>';
    }
    paintDetailDifferences();
}

function setupDifferences() {
    document.addEventListener('click', e => {
        const load = e.target.closest('[data-diff-load]');
        if (load) {
            const [kind, id] = load.getAttribute('data-diff-load').split(':');
            loadDifferences(kind, id);
            return;
        }
        const reveal = e.target.closest('[data-diff-reveal]');
        if (reveal) {
            diffRevealed.add(reveal.getAttribute('data-diff-reveal'));
            paintDetailDifferences();
            return;
        }
        if (e.target.closest('[data-diff-settings]')) {
            openSettingsModal();
            fillDiffSettings();
            const section = document.getElementById('farkiNeSettings');
            if (section) section.scrollIntoView({ block: 'start', behavior: 'smooth' });
        }
    });
    const saveBtn = document.getElementById('saveFarkiNeBtn');
    if (saveBtn) saveBtn.addEventListener('click', saveDiffSettings);
    const toggle = document.getElementById('toggleFarkiNeToken');
    if (toggle) toggle.addEventListener('click', () => {
        const input = document.getElementById('farkiNeTokenInput');
        input.type = input.type === 'password' ? 'text' : 'password';
    });
    const openBtn = document.getElementById('openSettings');
    if (openBtn) openBtn.addEventListener('click', fillDiffSettings);
}
