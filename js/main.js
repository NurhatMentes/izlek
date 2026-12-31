// İzlek — Uygulamayı başlatır (en son yüklenmeli).
// Dosyalar index.html içindeki sırayla, aynı global kapsamda yüklenir.

// Initialize the app
initApp();
setupImageErrorHandling();
setupCloudSync();
setupRecommendations();
setupExtras();
setupEpisodes();
setupTitles();
setupStory();
setupJournal();
setupTaste();
setupExplore();
setupConnections();
setupDifferences();
setupCategories();

// Son açık sekmeyi hatırla
try {
    const savedTab = document.getElementById(localStorage.getItem('activeTab') || '');
    if (savedTab && TABS.some(t => t.tab === savedTab)) showTab(savedTab);
} catch (_) {}

// Paylaş menüsünden gelen bağlantı (sekme açıldıktan sonra)
setupShare();

// PWA: çevrimdışı çalışma için service worker
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js').catch(() => {});
    });
}
