// İzlek — Cihazlar arası birleştirme: kayıtlar alan alan birleşir.
// Dosyalar index.html içindeki sırayla, aynı global kapsamda yüklenir.
//
// Her kayıtta "ft" (alan zamanları) tutulur: { _: taban zaman, myRating: ms, 's:12': ms ... }
// "s:<id>" bir sezondur. Bir alanın zamanı yoksa taban zamanı geçerlidir. "ft" hiç yoksa
// (eski sürümden gelen kayıt) kaydın tamamı updatedAt zamanlı sayılır.

const MERGE_META = new Set(['id', 'updatedAt', 'ft', 'seasons']);

// Kaydı karşılaştırılabilir alanlara ayır (boş alanlar yok sayılır)
function flattenRecord(record) {
    const fields = {};
    Object.keys(record || {}).forEach(key => {
        if (!MERGE_META.has(key) && record[key] != null) fields[key] = record[key];
    });
    ((record && record.seasons) || []).forEach(season => { fields['s:' + season.id] = season; });
    return fields;
}

// Anahtar sırasından bağımsız, boş alanları atlayan kararlı metin
function stableJson(value) {
    if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']';
    if (value && typeof value === 'object') {
        return '{' + Object.keys(value).filter(k => value[k] != null).sort()
            .map(k => JSON.stringify(k) + ':' + stableJson(value[k])).join(',') + '}';
    }
    return value === undefined ? 'null' : JSON.stringify(value);
}

function fieldTime(record, key) {
    if (!record.ft) return getTimestamp(record.updatedAt);
    return record.ft[key] || record.ft._ || 0;
}

// Kaydetmeden hemen önce: son kaydedilen hâle göre değişen alanlara zaman yaz
function stampChanges(list, previous) {
    const now = Date.now();
    const before = new Map((previous || []).map(item => [String(item.id), item]));
    (list || []).forEach(item => {
        const old = before.get(String(item.id));
        if (!old) {
            if (!item.ft) item.ft = { _: now };
            return;
        }
        const base = old.ft || { _: getTimestamp(old.updatedAt) };
        const a = flattenRecord(old);
        const b = flattenRecord(item);
        const ft = { ...base };
        new Set([...Object.keys(a), ...Object.keys(b)]).forEach(key => {
            if (stableJson(a[key]) === stableJson(b[key])) return;
            // Saati geri kalmış cihazda da yeni değişiklik eskisinin üstüne çıksın
            ft[key] = Math.max(now, (base[key] || base._ || 0) + 1);
        });
        item.ft = ft;
    });
}

// Aynı kaydın iki sürümünü birleştir. Sıra önemli değildir: iki cihaz da aynı sonuca varır.
function mergeRecords(a, b) {
    const newer = getTimestamp(b.updatedAt) > getTimestamp(a.updatedAt) ? b : a;
    const tie = getTimestamp(a.updatedAt) === getTimestamp(b.updatedAt);
    const fa = flattenRecord(a);
    const fb = flattenRecord(b);
    const base = Math.max(fieldTime(a, '_'), fieldTime(b, '_'));
    const result = { id: a.id, updatedAt: newer.updatedAt, ft: { _: base } };
    const seasons = [];
    const keys = new Set([...Object.keys(fa), ...Object.keys(fb), ...Object.keys(a.ft || {}), ...Object.keys(b.ft || {})]);
    keys.delete('_');
    keys.forEach(key => {
        const ta = fieldTime(a, key);
        const tb = fieldTime(b, key);
        let value = ta > tb ? fa[key] : fb[key];
        if (ta === tb) {
            if (!tie) value = newer === a ? fa[key] : fb[key];
            else value = stableJson(fa[key]) >= stableJson(fb[key]) ? fa[key] : fb[key];
        }
        const time = Math.max(ta, tb);
        if (time > base) result.ft[key] = time;
        if (value === undefined) return;
        if (key.startsWith('s:')) seasons.push(value);
        else result[key] = value;
    });
    if (a.seasons || b.seasons) result.seasons = seasons.sort((x, y) => x.season - y.season || String(x.id).localeCompare(String(y.id)));
    return result;
}

// İzleme günlüğü yalnızca eklenen bir listedir: iki taraftaki satırların birleşimi alınır
function watchLogKey(entry) {
    return entry.i || [entry.t, entry.k, entry.id, entry.n].join('|');
}

function mergeWatchLogs(a, b) {
    const map = new Map();
    [...(a || []), ...(b || [])].forEach(entry => {
        if (entry && entry.t && !map.has(watchLogKey(entry))) map.set(watchLogKey(entry), entry);
    });
    return Array.from(map.values()).sort((x, y) => String(x.t).localeCompare(String(y.t)) || watchLogKey(x).localeCompare(watchLogKey(y)));
}

// =====================================================================
// Kişisel veriler: izleme günlüğü, sinema günlüğü, kendi kategorilerin, istemediğin öneriler
// =====================================================================
function getPersonalState() {
    return { watchLog: getWatchLog(), journal: getJournal(), sets: getDiscoverSets(), dismissed: Array.from(getDismissedRecs()) };
}

function normalizePersonalState(data) {
    return {
        watchLog: mergeWatchLogs(Array.isArray(data.watchLog) ? data.watchLog : [], []),
        journal: normalizeJournal(data.journal),
        sets: normalizeDiscoverSets(data.sets),
        dismissed: (Array.isArray(data.dismissed) ? data.dismissed : []).map(String)
    };
}

// Uzaktaki kişisel veriyi yerele ekler; güncel silinmiş kayıt listelerini döndürür
function mergePersonalState(data, remoteDeleted) {
    const remote = normalizePersonalState(data);
    const local = getPersonalState();
    const journal = mergeById(local.journal, remote.journal, deletedItems.journal, remoteDeleted.journal, normalizeJournalEntry);
    const sets = mergeById(local.sets, remote.sets, deletedItems.sets, remoteDeleted.sets, normalizeDiscoverSet);
    const save = (key, before, after) => {
        const text = JSON.stringify(after);
        if (text !== JSON.stringify(before)) __origSetItem(key, text);
    };
    save(JOURNAL_KEY, local.journal, journal.items);
    save(DISCOVER_SETS_KEY, local.sets, sets.items);
    save('dismissedRecs', local.dismissed, Array.from(new Set([...local.dismissed, ...remote.dismissed])));
    const log = mergeWatchLogs(local.watchLog, remote.watchLog);
    if (log.length !== local.watchLog.length) saveWatchLog(log);
    return { deleted: { journal: journal.deleted, sets: sets.deleted } };
}
