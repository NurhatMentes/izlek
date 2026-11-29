// İzleme Takip — Sıralama.
// Dosyalar index.html içindeki sırayla, aynı global kapsamda yüklenir.

// Sorting functions
function getSortComparator(sortType, getLastWatched) {
    const byName = (a, b) => (a.name || '').localeCompare(b.name || '', 'tr');
    switch (sortType) {
        case 'recent':
            return (a, b) => (getLastWatched(b) - getLastWatched(a))
                || (getTimestamp(b.updatedAt) - getTimestamp(a.updatedAt))
                || byName(a, b);
        case 'newest':
            return (a, b) => (getTimestamp(b.createdAt) - getTimestamp(a.createdAt)) || byName(a, b);
        case 'oldest':
            return (a, b) => (getTimestamp(a.createdAt) - getTimestamp(b.createdAt)) || byName(a, b);
        case 'alphabetical':
            return byName;
        case 'alphabetical-desc':
            return (a, b) => byName(b, a);
        case 'rating-desc':
            return (a, b) => ((b.imdbRating || 0) - (a.imdbRating || 0)) || byName(a, b);
        case 'rating-asc':
            return (a, b) => ((a.imdbRating || 0) - (b.imdbRating || 0)) || byName(a, b);
        case 'my-rating-desc':
            return (a, b) => ((b.myRating || 0) - (a.myRating || 0)) || ((b.imdbRating || 0) - (a.imdbRating || 0)) || byName(a, b);
        case 'release-desc':
            return (a, b) => (getTimestamp(b.releaseDate) - getTimestamp(a.releaseDate)) || byName(a, b);
        default:
            return null;
    }
}

// Sabitlenenler seçilen sıralamadan bağımsız olarak hep üstte kalır
function pinnedFirst(comparator) {
    return (a, b) => (!!b.pinned - !!a.pinned) || (comparator ? comparator(a, b) : 0);
}

function sortSeries(sortType) {
    const comparator = sortType === 'near-end' ? nearEndComparator : getSortComparator(sortType, getSeriesLastWatchedTimestamp);
    filteredSeriesData.sort(pinnedFirst(comparator));
    renderSeriesList();
}

function sortMovies(sortType) {
    filteredMoviesData.sort(pinnedFirst(getSortComparator(sortType, getLastWatchedTimestamp)));
    renderMoviesList();
}

// Sıralama seçimini hatırla
const seriesSortSelectEl = document.getElementById('seriesSortSelect');
const moviesSortSelectEl = document.getElementById('moviesSortSelect');
seriesSortSelectEl.value = localStorage.getItem('seriesSort') || 'recent';
moviesSortSelectEl.value = localStorage.getItem('moviesSort') || 'recent';
if (!seriesSortSelectEl.value) seriesSortSelectEl.value = 'recent';
if (!moviesSortSelectEl.value) moviesSortSelectEl.value = 'recent';

seriesSortSelectEl.addEventListener('change', function() {
    localStorage.setItem('seriesSort', this.value);
    sortSeries(this.value);
});

moviesSortSelectEl.addEventListener('change', function() {
    localStorage.setItem('moviesSort', this.value);
    sortMovies(this.value);
});
