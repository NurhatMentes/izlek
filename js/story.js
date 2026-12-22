// İzlek — İzleme haritası ve yıl sonu hikâyesi.
// Dosyalar index.html içindeki sırayla, aynı global kapsamda yüklenir.

const MONTHS_TR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const WEEKDAYS_TR = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];
const STORY_SLIDE_MS = 6500;

// Yılın her günü için izlenen bölüm + film sayısı.
// Günlükte olmayan eski kayıtlar, son izleme tarihlerine göre o güne 1 olarak işlenir.
function watchDayCounts(year) {
    const days = new Map();
    let estimated = 0;
    const add = (ts, n) => {
        const d = new Date(ts);
        if (d.getFullYear() !== year) return false;
        const key = isoLocalDate(d);
        days.set(key, (days.get(key) || 0) + n);
        return true;
    };
    const logged = new Set();
    getWatchLog().forEach(e => {
        logged.add(e.k + ':' + e.id);
        add(e.t, Number(e.n) || 0);
    });
    seriesData.forEach(series => {
        if (logged.has('series:' + series.id)) return;
        (series.seasons || []).forEach(s => { if (s.lastWatchedAt && add(s.lastWatchedAt, 1)) estimated++; });
    });
    moviesData.forEach(movie => {
        if (!logged.has('movie:' + movie.id) && movie.watched && movie.lastWatchedAt && add(movie.lastWatchedAt, 1)) estimated++;
    });
    // Geri alınan işaretler günü sıfırın altına indirmesin
    days.forEach((n, key) => { if (n <= 0) days.delete(key); });
    return { days, estimated };
}

function heatLevel(count) {
    if (!count) return 0;
    if (count === 1) return 1;
    if (count <= 3) return 2;
    if (count <= 6) return 3;
    return 4;
}

function buildHeatmap(year) {
    const { days, estimated } = watchDayCounts(year);
    const today = isoLocalDate(new Date());
    const cells = [];
    const weekdays = new Array(7).fill(0);
    let longest = 0;
    let run = 0;
    let runStart = '';
    let longestStart = '';
    let current = 0;
    let best = null;
    for (let d = new Date(year, 0, 1); d.getFullYear() === year; d.setDate(d.getDate() + 1)) {
        const date = isoLocalDate(d);
        const count = days.get(date) || 0;
        const weekday = (d.getDay() + 6) % 7; // pazartesi = 0
        cells.push({ date, count, weekday, month: d.getMonth(), day: d.getDate(), future: date > today });
        weekdays[weekday] += count;
        if (count) {
            if (!run) runStart = date;
            run++;
            if (run > longest) { longest = run; longestStart = runStart; }
            if (!best || count > best.count) best = { date, count };
        } else if (date !== today) {
            // Bugün henüz izlenmediyse süren seri bozulmuş sayılmaz
            run = 0;
        }
        if (date === today) current = run;
    }
    const topWeekday = weekdays.some(Boolean) ? weekdays.indexOf(Math.max(...weekdays)) : -1;
    return { year, cells, active: days.size, longest, longestStart, current, best, topWeekday, weekdays, estimated };
}

function dayText(dateString) {
    const d = parseLocalDate(dateString);
    return d ? `${d.getDate()} ${MONTHS_TR[d.getMonth()]}` : '';
}

function heatGridHtml(map) {
    const offset = map.cells[0].weekday;
    const months = [];
    map.cells.forEach((c, i) => { if (c.day === 1) months.push({ month: c.month, col: Math.floor((i + offset) / 7) + 1 }); });
    return `
        <div class="heat-months" aria-hidden="true">${months.map(m => `<span style="grid-column:${m.col}">${MONTHS_TR[m.month].slice(0, 3)}</span>`).join('')}</div>
        <div class="heat-grid" role="img" aria-label="${map.year} izleme haritası: ${map.active} aktif gün">
            ${map.cells.map((c, i) => `<i class="heat-cell${c.future ? ' is-future' : ''}" data-level="${heatLevel(c.count)}"${i === 0 ? ` style="grid-row:${offset + 1}"` : ''} title="${esc(dayText(c.date))} ${esc(WEEKDAYS_TR[c.weekday])}: ${c.count ? c.count + ' izleme' : 'izleme yok'}"></i>`).join('')}
        </div>`;
}

function renderHeatmap(year) {
    const body = document.getElementById('heatmapBody');
    if (!body) return;
    const map = buildHeatmap(year);
    const thisYear = year === new Date().getFullYear();
    const stats = [
        { value: map.active, label: 'gün bir şey izledin' },
        { value: map.longest ? map.longest + ' gün' : '-', label: map.longest ? `en uzun seri (${dayText(map.longestStart)} başladı)` : 'en uzun seri' },
        ...(thisYear ? [{ value: map.current ? map.current + ' gün' : '-', label: 'süren seri' }] : []),
        { value: map.topWeekday >= 0 ? WEEKDAYS_TR[map.topWeekday] : '-', label: 'en çok izlediğin gün' },
        { value: map.best ? map.best.count : '-', label: map.best ? `bir günde rekor (${dayText(map.best.date)})` : 'bir günde rekor' }
    ];
    body.innerHTML = `
        <div class="heat-scroll" tabindex="0" aria-label="İzleme haritası, yatay kaydırılabilir">
            <div class="heat-days" aria-hidden="true"><span>Pzt</span><span></span><span>Çar</span><span></span><span>Cum</span><span></span><span>Paz</span></div>
            <div class="heat-main">${heatGridHtml(map)}</div>
        </div>
        <div class="heat-legend">Az ${[0, 1, 2, 3, 4].map(l => `<i class="heat-cell" data-level="${l}"></i>`).join('')} Çok <span>Her kare bir gün; renk o gün izlediğin bölüm ve film sayısı (1, 2-3, 4-6, 7+).</span></div>
        <dl class="heat-stats">${stats.map(s => `<div><dt>${esc(s.label)}</dt><dd>${esc(s.value)}</dd></div>`).join('')}</dl>
        ${map.estimated ? `<p class="year-note"><i class="fas fa-circle-info mr-1"></i>İzleme günlüğü tutulmadan önceki kayıtlar yalnızca son izleme tarihleriyle görünür; o dönemdeki günler eksik olabilir.</p>` : ''}`;
    // Dar ekranda bugüne kaydır
    const scroller = body.querySelector('.heat-scroll');
    const lastPast = map.cells.filter(c => !c.future).length;
    scroller.scrollLeft = Math.max(0, (lastPast / map.cells.length) * scroller.scrollWidth - scroller.clientWidth + 40);
}

// =====================================================================
// Yıl sonu hikâyesi
// =====================================================================
let story = null; // { slides, index, startedAt, elapsed, paused, raf, year }

function reducedMotion() {
    return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function storyPosters(names) {
    return names.map(name => [...seriesData, ...moviesData].find(x => x.name === name)).filter(Boolean)
        .map(x => safeUrl(x.imageUrl)).filter(Boolean);
}

function timeComparison(minutes) {
    const hours = minutes / 60;
    if (hours >= 48) return `Aralıksız izleseydin ${Math.floor(hours / 24)} gün ${Math.round(hours % 24)} saat sürerdi.`;
    return `Ortalama uzunlukta ${Math.max(1, Math.round(minutes / DEFAULT_MOVIE_MINUTES))} film eder.`;
}

function buildStorySlides(year) {
    const summary = buildYearSummary(year);
    if (!summary.titles && !summary.episodes && !summary.movies) return [];
    const map = buildHeatmap(year);
    const top = yearTopTitles(year);
    const months = yearMonthCounts(year);
    const slides = [];
    const posters = storyPosters([...top.map(t => t.name), ...summary.topRated.map(t => t.item.name)]);

    slides.push({ tone: 0, html: `
        <p class="story-kicker">İzlek ile</p>
        <h2 class="story-year">${year}</h2>
        <p class="story-lead">Bu yıl ${summary.titles} yapımın izini sürdün. Bakalım yol nereden geçmiş.</p>
        ${posters.length ? `<div class="story-fan">${posters.slice(0, 3).map(src => `<img src="${esc(src)}" alt="" onerror="this.remove()">`).join('')}</div>` : ''}` });

    slides.push({ tone: 1, html: `
        <p class="story-kicker">Ekran başında</p>
        <h2 class="story-big">${Math.round(summary.minutes / 60)}<small>saat</small></h2>
        <p class="story-lead">${esc(timeComparison(summary.minutes))}</p>
        <div class="story-pair">
            <div><b>${summary.episodes}</b><span>bölüm</span></div>
            <div><b>${summary.movies}</b><span>film</span></div>
        </div>` });

    if (months.some(Boolean)) {
        const peak = Math.max(...months);
        const m = months.indexOf(peak);
        slides.push({ tone: 2, html: `
            <p class="story-kicker">En yoğun ayın</p>
            <h2 class="story-title">${MONTHS_TR[m]}</h2>
            <p class="story-lead">Tek ayda ${peak} izleme.</p>
            <div class="story-bars" aria-hidden="true">${months.map((n, i) => `<span class="${i === m ? 'is-peak' : ''}"><i style="height:${Math.max(3, Math.round(n / peak * 100))}%"></i>${MONTHS_TR[i][0]}</span>`).join('')}</div>` });
    }

    if (map.active > 1) {
        slides.push({ tone: 3, html: `
            <p class="story-kicker">Alışkanlığın</p>
            <h2 class="story-title">${map.topWeekday >= 0 ? WEEKDAYS_TR[map.topWeekday] : ''}</h2>
            <p class="story-lead">En çok bu gün izledin. ${map.longest > 1 ? `En uzun serin ${map.longest} gün sürdü, ${esc(dayText(map.longestStart))} günü başladı.` : ''}</p>
            <div class="story-heat">${heatGridHtml(map)}</div>
            <p class="story-foot">${map.active} gün bir şey izledin.${map.best ? ` Rekorun ${esc(dayText(map.best.date))}: ${map.best.count} izleme.` : ''}</p>` });
    }

    if (top.length) {
        const src = storyPosters([top[0].name])[0];
        slides.push({ tone: 4, html: `
            <p class="story-kicker">En çok izlediğin</p>
            ${src ? `<img class="story-poster" src="${esc(src)}" alt="" onerror="this.remove()">` : ''}
            <h2 class="story-title">${esc(top[0].name)}</h2>
            <p class="story-lead">${top[0].count} izleme${top.length > 1 ? `. Ardından ${esc(top.slice(1).map(t => t.name).join(' ve '))}` : ''}.</p>` });
    }

    const genre = summary.categories[0];
    if (genre || summary.topRated.length) {
        slides.push({ tone: 5, html: `
            <p class="story-kicker">Zevkin</p>
            ${genre ? `<h2 class="story-title">${esc(genre.name)}</h2><p class="story-lead">Bu türden ${genre.count} yapım izledin.</p>` : ''}
            ${summary.topRated.length ? `<ol class="story-list">${summary.topRated.slice(0, 5).map(({ item }) => `<li><span>${esc(item.name)}</span><b><i class="fas fa-heart"></i> ${esc(item.myRating)}</b></li>`).join('')}</ol><p class="story-foot">Yıl içinde en yüksek puan verdiklerin</p>` : ''}` });
    }

    slides.push({ tone: 0, last: true, html: `
        <p class="story-kicker">${year} böyle geçti</p>
        <h2 class="story-title">Sıradaki bölüm senin.</h2>
        <div class="story-sum">
            <div><b>${Math.round(summary.minutes / 60)}</b><span>saat</span></div>
            <div><b>${summary.episodes}</b><span>bölüm</span></div>
            <div><b>${summary.movies}</b><span>film</span></div>
            <div><b>${map.active}</b><span>gün</span></div>
        </div>
        <div class="story-actions">
            <button type="button" class="story-btn is-main" data-story-share><i class="fas fa-share-nodes mr-2"></i>Görseli paylaş</button>
            <button type="button" class="story-btn" data-story-replay><i class="fas fa-rotate-left mr-2"></i>Baştan izle</button>
        </div>` });
    return slides;
}

function openStory(year) {
    const modal = document.getElementById('storyModal');
    if (!modal) return;
    const slides = buildStorySlides(year);
    if (!slides.length) { showToast(`${year} yılında işaretlenmiş izleme yok.`); return; }
    story = { year, slides, index: 0, elapsed: 0, last: 0, paused: false };
    document.getElementById('storyBars').innerHTML = slides.map(() => '<span><i></i></span>').join('');
    openModal(modal);
    showStorySlide(0);
    modal.querySelector('.story').focus();
    if (!reducedMotion()) requestAnimationFrame(storyTick);
}

function showStorySlide(index) {
    if (!story) return;
    if (index >= story.slides.length) { closeModal(document.getElementById('storyModal')); return; }
    story.index = Math.max(0, index);
    story.elapsed = 0;
    const slide = story.slides[story.index];
    const stage = document.getElementById('storyStage');
    stage.innerHTML = `<div class="story-slide">${slide.html}</div>`;
    document.querySelector('#storyModal .story').setAttribute('data-tone', String(slide.tone));
    document.querySelectorAll('#storyBars i').forEach((bar, i) => { bar.style.transform = `scaleX(${i < story.index || (i === story.index && (reducedMotion() || slide.last)) ? 1 : 0})`; });
}

function storyTick(now) {
    const modal = document.getElementById('storyModal');
    if (!story || !modal || !modal.classList.contains('active')) { story = null; return; }
    const delta = story.last ? Math.min(100, now - story.last) : 0;
    story.last = now;
    // Son ekranda düğmeler olduğu için kendiliğinden kapanmaz
    if (!story.paused && !document.hidden && !story.slides[story.index].last) {
        story.elapsed += delta;
        const bar = document.querySelectorAll('#storyBars i')[story.index];
        if (bar) bar.style.transform = `scaleX(${Math.min(1, story.elapsed / STORY_SLIDE_MS)})`;
        if (story.elapsed >= STORY_SLIDE_MS) showStorySlide(story.index + 1);
    }
    requestAnimationFrame(storyTick);
}

// Telefonda paylaş menüsü, yoksa indirme
async function shareYearImage(year) {
    const blob = await yearSummaryBlob(year);
    if (!blob) { showToast('Bu tarayıcı görsel oluşturmayı desteklemiyor.'); return; }
    const name = `izlek-ozet-${year}.png`;
    const file = typeof File === 'function' ? new File([blob], name, { type: 'image/png' }) : null;
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
            await navigator.share({ files: [file], title: `${year} izleme özetim` });
            return;
        } catch (err) {
            if (err && err.name === 'AbortError') return; // kullanıcı vazgeçti
        }
    }
    downloadBlob(blob, name);
    showToast('Görsel indirildi.');
}

function setupStory() {
    const modal = document.getElementById('storyModal');
    if (!modal) return;
    const openBtn = document.getElementById('openStory');
    if (openBtn) openBtn.addEventListener('click', () => {
        const select = document.getElementById('yearSummarySelect');
        openStory(Number(select && select.value) || new Date().getFullYear());
    });
    document.getElementById('closeStory').addEventListener('click', () => closeModal(modal));

    // Basılı tutunca durur; kısa dokunuş sola geri, sağa ileri
    const stage = document.getElementById('storyStage');
    let downAt = 0;
    let downX = 0;
    stage.addEventListener('pointerdown', e => { downAt = Date.now(); downX = e.clientX; if (story) story.paused = true; });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(type => stage.addEventListener(type, () => { if (story) story.paused = false; }));
    stage.addEventListener('click', e => {
        if (!story || !(e.target instanceof Element)) return;
        if (e.target.closest('[data-story-share]')) { shareYearImage(story.year); return; }
        if (e.target.closest('[data-story-replay]')) { showStorySlide(0); return; }
        const swipe = downAt ? e.clientX - downX : 0;
        if (Math.abs(swipe) > 40) { showStorySlide(story.index + (swipe < 0 ? 1 : -1)); return; }
        if (downAt && Date.now() - downAt > 350) return; // basılı tutma: yalnızca duraklatma
        const rect = stage.getBoundingClientRect();
        const back = e.clientX - rect.left < rect.width / 3;
        if (!back && story.slides[story.index].last) return;
        showStorySlide(story.index + (back ? -1 : 1));
    });
    document.addEventListener('keydown', e => {
        if (!story || !modal.classList.contains('active')) return;
        if (e.key === 'ArrowRight' && !story.slides[story.index].last) { e.preventDefault(); showStorySlide(story.index + 1); }
        if (e.key === 'ArrowLeft') { e.preventDefault(); showStorySlide(story.index - 1); }
        if (e.key === ' ' && !(e.target instanceof Element && e.target.closest('button'))) { e.preventDefault(); story.paused = !story.paused; }
    });
}
