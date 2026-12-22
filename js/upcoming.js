// İzlek — Yakında çıkacaklar, takvim, .ics ve takvim aboneliği, fragmanlar sekmesi.
// Dosyalar index.html içindeki sırayla, aynı global kapsamda yüklenir.

// =====================================================================
// Takvim görünümü ve .ics dışa aktarma
// =====================================================================
let upcomingView = 'list';
let calendarMonth = null; // Date, ayın 1'i

// Listedeki tarihli her şey (geçmiş dahil): dizi sezonları, dizi ve film çıkışları
function getDatedReleases() {
    const entries = [];
    seriesData.forEach(series => {
        (series.seasons || []).forEach(season => {
            if (season.releaseDate) {
                entries.push({ date: season.releaseDate, name: series.name, type: 'series', label: `Sezon ${season.season}`, id: series.id });
            }
        });
        // Sezon kontrolünde bulunan, henüz listeye eklenmemiş yeni sezon
        const coming = getSeasonCheckState(series).upcoming;
        if (coming && coming.releaseDate) {
            entries.push({ date: coming.releaseDate, name: series.name, type: 'series', label: `Sezon ${coming.season}`, id: series.id });
        }
        // Haftalık bölümler (sezonun ilk günü zaten yukarıda)
        getEpisodeReleases(series).forEach(e => {
            if (entries.some(x => x.type === 'series' && x.id === series.id && x.date === e.date)) return;
            entries.push({ date: e.date, name: series.name, type: 'series', label: e.label, id: series.id });
        });
        // Sezon tarihi yoksa dizinin kendi çıkış tarihini kullan
        if (series.releaseDate && !(series.seasons || []).some(s => s.releaseDate === series.releaseDate)) {
            entries.push({ date: series.releaseDate, name: series.name, type: 'series', label: '', id: series.id });
        }
    });
    moviesData.forEach(movie => {
        if (movie.releaseDate) entries.push({ date: movie.releaseDate, name: movie.name, type: 'movie', label: '', id: movie.id });
    });
    return entries.filter(e => parseLocalDate(e.date)).sort((a, b) => a.date.localeCompare(b.date));
}

function monthTitle(date) {
    const months = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
    return `${months[date.getMonth()]} ${date.getFullYear()}`;
}

function renderCalendar() {
    const grid = document.getElementById('calendarGrid');
    const title = document.getElementById('calendarTitle');
    if (!grid || !title) return;
    if (!calendarMonth) {
        const now = new Date();
        calendarMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    }
    title.textContent = monthTitle(calendarMonth);

    const byDay = new Map();
    getDatedReleases().forEach(entry => {
        const d = parseLocalDate(entry.date);
        if (d.getFullYear() === calendarMonth.getFullYear() && d.getMonth() === calendarMonth.getMonth()) {
            const key = d.getDate();
            if (!byDay.has(key)) byDay.set(key, []);
            byDay.get(key).push(entry);
        }
    });

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const first = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1);
    const daysInMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 0).getDate();
    // Hafta pazartesi başlar
    const lead = (first.getDay() + 6) % 7;

    const weekDays = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
    const cells = weekDays.map(d => `<div class="calendar-weekday">${d}</div>`);
    for (let i = 0; i < lead; i++) cells.push('<div class="calendar-cell is-empty"></div>');
    for (let day = 1; day <= daysInMonth; day++) {
        const date = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), day);
        const items = byDay.get(day) || [];
        const isToday = date.getTime() === today.getTime();
        const isPast = date < today;
        cells.push(`
            <div class="calendar-cell${isToday ? ' is-today' : ''}${isPast ? ' is-past' : ''}${items.length ? ' has-items' : ''}">
                <span class="calendar-day">${day}</span>
                ${items.map(entry => `
                    <button type="button" class="calendar-chip ${entry.type}" data-calendar-open="${esc(entry.type)}:${esc(entry.id)}" title="${esc(entry.name)}${entry.label ? ' — ' + esc(entry.label) : ''}">
                        <i class="fas ${entry.type === 'series' ? 'fa-tv' : 'fa-film'}"></i>
                        <span>${esc(entry.name)}${entry.label ? ` <span class="opacity-70">${esc(entry.label)}</span>` : ''}</span>
                    </button>`).join('')}
            </div>`);
    }
    grid.innerHTML = cells.join('');
}

function setUpcomingView(view) {
    upcomingView = view === 'calendar' ? 'calendar' : 'list';
    try { localStorage.setItem('upcomingView', upcomingView); } catch (_) {}
    const calendar = document.getElementById('upcomingCalendar');
    const isCalendar = upcomingView === 'calendar';
    if (calendar) calendar.classList.toggle('hidden', !isCalendar);
    document.querySelectorAll('[data-upcoming-view]').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-upcoming-view') === upcomingView);
    });
    // Liste ve boş durum yalnızca liste görünümünde
    ['upcomingList', 'upcomingEmpty'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.toggle('view-hidden', isCalendar);
    });
    if (isCalendar) renderCalendar(); else renderUpcomingReleases();
}

// --- .ics dışa aktarma ---
function icsEscape(text) {
    return String(text || '').replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

function icsDate(date) {
    const pad = n => String(n).padStart(2, '0');
    return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
}

function buildIcs(entries) {
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const lines = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Izleme Takip//TR',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        'X-WR-CALNAME:İzlek'
    ];
    entries.forEach((entry, index) => {
        const start = parseLocalDate(entry.date);
        if (!start) return;
        const end = new Date(start);
        end.setDate(end.getDate() + 1); // tüm gün etkinliği: bitiş ertesi gün
        const summary = `${entry.name}${entry.label ? ' — ' + entry.label : ''}`;
        lines.push(
            'BEGIN:VEVENT',
            `UID:izleme-takip-${entry.type}-${entry.id}-${icsDate(start)}-${index}@nurhatmentes.github.io`,
            `DTSTAMP:${stamp}`,
            `DTSTART;VALUE=DATE:${icsDate(start)}`,
            `DTEND;VALUE=DATE:${icsDate(end)}`,
            `SUMMARY:${icsEscape(summary)}`,
            `DESCRIPTION:${icsEscape(entry.type === 'series' ? 'Dizi' : 'Film')} · İzlek`,
            'BEGIN:VALARM',
            'TRIGGER:-P1D',
            'ACTION:DISPLAY',
            `DESCRIPTION:${icsEscape(summary + ' yarın çıkıyor')}`,
            'END:VALARM',
            'END:VEVENT'
        );
    });
    lines.push('END:VCALENDAR');
    // RFC 5545: satırlar CRLF ile ayrılır
    return lines.join('\r\n') + '\r\n';
}

function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportUpcomingIcs() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const entries = getDatedReleases().filter(e => {
        const d = parseLocalDate(e.date);
        return d && d >= today;
    });
    if (!entries.length) {
        showToast('Takvime aktarılacak, tarihi gelecekte olan bir kayıt yok.');
        return;
    }
    downloadBlob(new Blob([buildIcs(entries)], { type: 'text/calendar;charset=utf-8' }), 'izlek-cikislar.ics');
    showToast(`${entries.length} çıkış tarihi .ics dosyasına aktarıldı.`);
}

// =====================================================================
// Takvim aboneliği: .ics dosyasını senkron Gist'ine yazıp sabit adres verir
// =====================================================================
const GIST_ICS_FILE = 'izleme-takip-takvim.ics';

// İçerik değişti mi diye bakmak için ucuz bir özet (djb2)
function cheapHash(text) {
    let hash = 5381;
    for (let i = 0; i < text.length; i++) hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
    return String(hash);
}

function upcomingIcsContent() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const entries = getDatedReleases().filter(e => {
        const d = parseLocalDate(e.date);
        return d && d >= today;
    });
    return { ics: buildIcs(entries), count: entries.length };
}

function savedIcsUrl() {
    try { return localStorage.getItem('calendarIcsUrl') || ''; } catch (_) { return ''; }
}

// Gist'in raw adresi iki biçimde olur; sürüm kimliği içermeyeni her zaman son hâli verir
function stableRawUrl(owner, gistId) {
    return `https://gist.githubusercontent.com/${owner}/${gistId}/raw/${GIST_ICS_FILE}`;
}

async function publishCalendarToGist(options = {}) {
    if (!isCloudSyncConfigured()) throw new Error('Önce Senkronizasyon penceresinden GitHub anahtarını kaydet.');
    const { ics, count } = upcomingIcsContent();
    if (!count && !options.allowEmpty) throw new Error('Tarihi gelecekte olan kayıt yok, yayınlanacak bir şey bulunamadı.');

    const gistId = getApiKey('gistId') || await findOrCreateGist();
    const gist = await githubFetch('/gists/' + gistId, {
        method: 'PATCH',
        body: JSON.stringify({ files: { [GIST_ICS_FILE]: { content: ics } } })
    });
    const owner = (gist && gist.owner && gist.owner.login) || '';
    if (!owner) throw new Error('Gist sahibi okunamadı, abonelik adresi oluşturulamadı.');

    const url = stableRawUrl(owner, gistId);
    try {
        __origSetItem('calendarIcsUrl', url);
        __origSetItem('calendarIcsHash', cheapHash(ics));
    } catch (_) {}
    return { url, count };
}

async function unpublishCalendar() {
    const gistId = getApiKey('gistId');
    if (gistId && isCloudSyncConfigured()) {
        // Gist'te dosyayı null yapmak onu siler; diğer dosyalara dokunulmaz
        await githubFetch('/gists/' + gistId, {
            method: 'PATCH',
            body: JSON.stringify({ files: { [GIST_ICS_FILE]: null } })
        });
    }
    ['calendarIcsUrl', 'calendarIcsHash', 'calendarAutoPublish'].forEach(k => {
        try { localStorage.removeItem(k); } catch (_) {}
    });
}

// Senkron sonrası: yayındaysa ve içerik değiştiyse sessizce tazele
async function refreshPublishedCalendar() {
    if (!savedIcsUrl()) return;
    let auto = false;
    try { auto = localStorage.getItem('calendarAutoPublish') === '1'; } catch (_) {}
    if (!auto) return;
    const { ics, count } = upcomingIcsContent();
    let lastHash = '';
    try { lastHash = localStorage.getItem('calendarIcsHash') || ''; } catch (_) {}
    if (cheapHash(ics) === lastHash) return;
    try { await publishCalendarToGist({ allowEmpty: count === 0 }); } catch (_) { /* senkronu bölmemek için sessiz */ }
}

function renderCalendarSub() {
    const statusEl = document.getElementById('calendarSubStatus');
    const linkBox = document.getElementById('calendarSubLink');
    const urlInput = document.getElementById('calendarIcsUrl');
    const webcal = document.getElementById('calendarWebcalLink');
    const unpublishBtn = document.getElementById('unpublishIcsBtn');
    const autoBox = document.getElementById('calendarAutoPublish');
    if (!statusEl) return;

    const url = savedIcsUrl();
    if (autoBox) {
        try { autoBox.checked = localStorage.getItem('calendarAutoPublish') === '1'; } catch (_) {}
    }

    if (!isCloudSyncConfigured()) {
        statusEl.innerHTML = '<i class="fas fa-info-circle mr-1"></i>Bu özellik senkronizasyon için kullandığın GitHub anahtarını kullanır. Henüz bir anahtar kaydetmemişsin.';
    } else if (url) {
        const { count } = upcomingIcsContent();
        statusEl.innerHTML = `<i class="fas fa-circle-check text-emerald-500 mr-1"></i>Yayında. Şu an ${esc(count)} çıkış tarihi gönderiliyor.`;
    } else {
        statusEl.innerHTML = '<i class="fas fa-circle-info mr-1"></i>Henüz yayınlanmadı. "Yayınla" dediğinde Gist\'ine bir takvim dosyası eklenir.';
    }

    if (linkBox) linkBox.classList.toggle('hidden', !url);
    if (unpublishBtn) unpublishBtn.classList.toggle('hidden', !url);
    if (url && urlInput) urlInput.value = url;
    if (url && webcal) webcal.href = url.replace(/^https:/, 'webcal:');
}

function setupCalendarSubscription() {
    const modal = document.getElementById('calendarSubModal');
    const openBtn = document.getElementById('openCalendarSubBtn');
    if (!modal || !openBtn) return;

    openBtn.addEventListener('click', () => {
        renderCalendarSub();
        openModal(modal);
    });
    const closeBtn = document.getElementById('closeCalendarSubModal');
    if (closeBtn) closeBtn.addEventListener('click', () => closeModal(modal));

    const publishBtn = document.getElementById('publishIcsBtn');
    if (publishBtn) publishBtn.addEventListener('click', async () => {
        publishBtn.disabled = true;
        const statusEl = document.getElementById('calendarSubStatus');
        if (statusEl) statusEl.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i>Gist\'e yazılıyor...';
        try {
            const { count } = await publishCalendarToGist();
            renderCalendarSub();
            showToast(`${count} çıkış tarihi yayınlandı.`);
        } catch (err) {
            if (statusEl) statusEl.innerHTML = '<i class="fas fa-triangle-exclamation text-amber-500 mr-1"></i>' + esc(err.message);
        } finally {
            publishBtn.disabled = false;
        }
    });

    const unpublishBtn = document.getElementById('unpublishIcsBtn');
    if (unpublishBtn) unpublishBtn.addEventListener('click', async () => {
        if (!confirm('Takvim dosyası Gist\'ten silinecek ve abonelik adresi çalışmayı bırakacak. Devam edilsin mi?')) return;
        unpublishBtn.disabled = true;
        try {
            await unpublishCalendar();
            renderCalendarSub();
            showToast('Takvim yayından kaldırıldı.');
        } catch (err) {
            showToast('Kaldırılamadı: ' + err.message);
        } finally {
            unpublishBtn.disabled = false;
        }
    });

    const copyBtn = document.getElementById('copyIcsUrlBtn');
    if (copyBtn) copyBtn.addEventListener('click', async () => {
        const input = document.getElementById('calendarIcsUrl');
        if (!input || !input.value) return;
        try {
            await navigator.clipboard.writeText(input.value);
            showToast('Adres kopyalandı.');
        } catch (_) {
            input.select();
            showToast('Kopyalanamadı, adres seçildi: elle kopyalayabilirsin.');
        }
    });

    const autoBox = document.getElementById('calendarAutoPublish');
    if (autoBox) autoBox.addEventListener('change', () => {
        try { localStorage.setItem('calendarAutoPublish', autoBox.checked ? '1' : '0'); } catch (_) {}
        if (autoBox.checked && savedIcsUrl()) refreshPublishedCalendar();
    });
}

function setupUpcomingCalendar() {
    const shiftMonth = delta => {
        if (!calendarMonth) calendarMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
        calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + delta, 1);
        renderCalendar();
    };
    const prev = document.getElementById('calendarPrev');
    const next = document.getElementById('calendarNext');
    const todayBtn = document.getElementById('calendarToday');
    if (prev) prev.addEventListener('click', () => shiftMonth(-1));
    if (next) next.addEventListener('click', () => shiftMonth(1));
    if (todayBtn) todayBtn.addEventListener('click', () => {
        const now = new Date();
        calendarMonth = new Date(now.getFullYear(), now.getMonth(), 1);
        renderCalendar();
    });
    document.querySelectorAll('[data-upcoming-view]').forEach(btn => {
        btn.addEventListener('click', () => setUpcomingView(btn.getAttribute('data-upcoming-view')));
    });
    const icsBtn = document.getElementById('exportIcsBtn');
    if (icsBtn) icsBtn.addEventListener('click', exportUpcomingIcs);

    const grid = document.getElementById('calendarGrid');
    if (grid) grid.addEventListener('click', e => {
        const chip = e.target.closest('[data-calendar-open]');
        if (!chip) return;
        const [type, id] = chip.getAttribute('data-calendar-open').split(':');
        if (type === 'series') editSeries(id); else editMovie(id);
    });

    try {
        const saved = localStorage.getItem('upcomingView');
        if (saved === 'calendar') setUpcomingView('calendar');
    } catch (_) {}
}

function getAllTrailerItems() {
    const items = [];
    const add = (type, item) => {
        const videoId = extractYouTubeVideoId(item.trailerUrl);
        if (!videoId) return;
        items.push({
            type,
            name: item.name,
            platform: type === 'series' ? item.platform : null,
            imageUrl: item.imageUrl,
            trailerUrl: item.trailerUrl,
            videoId
        });
    };
    (seriesData || []).forEach(series => add('series', series));
    (moviesData || []).forEach(movie => add('movie', movie));
    return items;
}

function renderTrailersTab() {
    if (!trailersList || !trailersEmpty) return;

    let items = getAllTrailerItems();

    if (currentTrailersFilter === 'series') {
        items = items.filter(i => i.type === 'series');
    } else if (currentTrailersFilter === 'movies') {
        items = items.filter(i => i.type === 'movie');
    }

    const q = trLower(trailersSearchQuery).trim();
    if (q) {
        items = items.filter(i => trLower(i.name).includes(q));
    }

    const byName = (a, b) => (a.name || '').localeCompare((b.name || ''), 'tr');
    if (currentTrailersSort === 'alphabetical') {
        items.sort(byName);
    } else if (currentTrailersSort === 'alphabetical-desc') {
        items.sort((a, b) => byName(b, a));
    } else if (currentTrailersSort === 'type-series-first' || currentTrailersSort === 'type-movies-first') {
        const first = currentTrailersSort === 'type-series-first' ? 'series' : 'movie';
        items.sort((a, b) => {
            const aKey = a.type === first ? 0 : 1;
            const bKey = b.type === first ? 0 : 1;
            return aKey !== bKey ? aKey - bKey : byName(a, b);
        });
    }

    if (trailersCount) trailersCount.textContent = String(items.length);

    if (trailersFilterAll && trailersFilterSeries && trailersFilterMovies) {
        trailersFilterAll.classList.toggle('active', currentTrailersFilter === 'all');
        trailersFilterSeries.classList.toggle('active', currentTrailersFilter === 'series');
        trailersFilterMovies.classList.toggle('active', currentTrailersFilter === 'movies');
    }

    if (items.length === 0) {
        trailersList.innerHTML = '';
        trailersEmpty.classList.remove('hidden');
        return;
    }

    trailersEmpty.classList.add('hidden');

    trailersList.innerHTML = items.map(item => {
        const typePill = item.type === 'series'
            ? 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200'
            : 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200';
        const typeText = item.type === 'series' ? 'Dizi' : 'Film';
        const thumbUrl = `https://i.ytimg.com/vi/${encodeURIComponent(item.videoId)}/hqdefault.jpg`;

        return `
            <div class="bg-white/10 hover:bg-white/20 transition rounded-xl p-3 flex gap-3 items-center cursor-pointer outline-none focus:ring-2 focus:ring-white/30 trailer-preview-item"
                 role="button"
                 tabindex="0"
                 data-trailer-url="${esc(item.trailerUrl)}"
                 data-title="${esc(item.name)}"
                 data-video-id="${esc(item.videoId)}">
                <div class="w-20 h-12 rounded-lg overflow-hidden bg-black/20 flex-shrink-0">
                    <img src="${thumbUrl}" alt="${esc(item.name)}" class="w-full h-full object-cover" loading="lazy" onerror="handleImageError(this)">
                </div>
                <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-2">
                        <div class="font-semibold text-gray-900 dark:text-white truncate">${esc(item.name)}</div>
                        <span class="px-2 py-0.5 text-xs font-medium rounded-full ${typePill}">${typeText}</span>
                    </div>
                    ${item.platform ? `<div class="text-xs text-gray-600 dark:text-gray-400 truncate"><i class="fas fa-tv mr-1"></i>${esc(item.platform)}</div>` : ''}
                    <div class="text-xs text-gray-600 dark:text-gray-400 mt-1"><i class="fab fa-youtube mr-1"></i>Üstüne gel: oynat • Tıkla: tam aç</div>
                </div>
            </div>
        `;
    }).join('');
}

function stopTrailersPreview(resetInfoText) {
    if (trailersPreviewStartTimer) {
        clearTimeout(trailersPreviewStartTimer);
        trailersPreviewStartTimer = null;
    }

    // Iframe'i temizle
    const container = document.getElementById('trailersPreviewPlayer');
    if (container) {
        container.innerHTML = '';
    }
    trailersPreviewPlayer = null;

    trailersPreviewVideoId = null;
    if (resetInfoText && trailersPreviewInfo) {
        trailersPreviewInfo.textContent = 'Liste üstünde imleç (cursor) ile bir fragmanın üstüne gelince önizleme (preview) oynar. Üzerine tıklayınca tam açılır.';
    }
}

function playTrailersPreview(videoId, title) {
    if (!videoId) return;
    if (trailersPreviewVideoId === videoId) return;
    trailersPreviewVideoId = videoId;

    const container = document.getElementById('trailersPreviewPlayer');
    if (!container) return;

    if (trailersPreviewInfo) {
        trailersPreviewInfo.textContent = `"${title}" önizleme (preview) yükleniyor...`;
    }

    trailersPreviewPlayer = createYouTubeEmbed(container, videoId, {
        title,
        autoplay: true,
        mute: true,
        controls: false,
        onFallback: () => {
            if (trailersPreviewInfo) trailersPreviewInfo.textContent = `"${title}" burada oynatılamıyor; tıklayınca YouTube'da açabilirsiniz.`;
        }
    });

    if (trailersPreviewInfo && trailersPreviewPlayer) {
        trailersPreviewInfo.textContent = `"${title}" önizleme (preview) oynuyor. Tam açmak için tıklayın.`;
    }
}

function scheduleTrailersPreview(videoId, title) {
    if (trailersPreviewStartTimer) {
        clearTimeout(trailersPreviewStartTimer);
        trailersPreviewStartTimer = null;
    }
    trailersPreviewStartTimer = setTimeout(() => {
        playTrailersPreview(videoId, title);
    }, 120);
}
