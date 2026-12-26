// Önizleme için örnek veri (yalnızca bu önizleme sayfasında; depoda yok)
(function () {
    if (localStorage.getItem('previewSeeded') === '3') return;
    const cats = [['Aksiyon','#ef4444'],['Macera','#0ea5e9'],['Komedi','#f59e0b'],['Dram','#10b981'],['Romantik','#ec4899'],['Suç','#6366f1'],['Gizem','#8b5cf6'],['Gerilim','#f97316'],['Korku','#be123c'],['Bilim Kurgu','#3b82f6'],['Fantastik','#a855f7'],['Tarih','#b45309'],['Savaş','#64748b'],['Belgesel','#06b6d4'],['Animasyon','#22c55e'],['Aile','#db2777'],['Western','#a16207'],['Yerli','#14b8a6']]
        .map(([name, color], i) => ({ id: i + 1, name, color }));
    const tags = ['Gizem','Zombi','Paranormal','Perili','Kıyamet','Suç','Uzaylılar ve UFO\'lar','Orta Dünya','Kara Mizah','Romantik','Mitoloji','Kısa Film','Zaman Yolculuğu','Paralel Evren'];
    const platforms = ['Netflix','Prime Video','Disney+','Max','Mubi','BluTV','Diğer'];
    const words = ['Sessiz','Kayıp','Son','Kırmızı','Gece','Derin','Uzak','Gizli','Altın','Kuzey','Rüzgâr','Ayna','Liman','Sınır','Yıldız','Kül'];
    const nouns = ['Şehir','Yol','Deniz','Saat','Ev','Ada','Orman','Kule','Vadi','Mektup','Bahçe','Köprü'];
    let seed = 7; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
    const pick = a => a[Math.floor(rnd() * a.length)];
    const someCats = () => Array.from(new Set([pick(cats).id, pick(cats).id])).slice(0, 1 + Math.floor(rnd() * 2));
    const someTags = () => rnd() < 0.5 ? [] : Array.from(new Set([pick(tags), pick(tags)])).slice(0, 1 + Math.floor(rnd() * 2));
    const date = () => `${2005 + Math.floor(rnd() * 20)}-0${1 + Math.floor(rnd() * 9)}-1${Math.floor(rnd() * 9)}`;
    const movies = Array.from({ length: 48 }, (_, i) => ({ id: 1000 + i, name: `${pick(words)} ${pick(nouns)}`, platform: pick(platforms), watched: rnd() < 0.55, imdbRating: Math.round((5 + rnd() * 4) * 10) / 10, releaseDate: date(), categories: someCats(), tags: someTags(), description: 'Örnek açıklama.', createdAt: new Date(2024, 0, i + 1).toISOString() }));
    const series = Array.from({ length: 30 }, (_, i) => {
        const total = 8 + Math.floor(rnd() * 6); const r = rnd();
        const watched = r < 0.35 ? total : r < 0.6 ? Math.floor(total / 2) : 0;
        return { id: 2000 + i, name: `${pick(words)} ${pick(nouns)}`, platform: pick(platforms), imdbRating: Math.round((5 + rnd() * 4) * 10) / 10, releaseDate: date(), userStatus: r > 0.9 ? 'dropped' : r > 0.8 && watched < total ? 'paused' : undefined, categories: someCats(), tags: someTags(), description: 'Örnek açıklama.', seasons: [{ season: 1, totalEpisodes: total, watchedEpisodes: watched }], createdAt: new Date(2024, 0, i + 1).toISOString() };
    });
    localStorage.setItem('categoriesData', JSON.stringify(cats));
    localStorage.setItem('moviesData', JSON.stringify(movies));
    localStorage.setItem('seriesData', JSON.stringify(series));
    localStorage.setItem('theme', 'dark');
    localStorage.setItem('accent', 'okyanus');
    localStorage.setItem('moviesView', '3');
    localStorage.setItem('seriesView', '3');
    localStorage.setItem('previewSeeded', '3');
})();
