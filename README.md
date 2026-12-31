<p align="center"><img src="docs/banner.png" alt="İzlek: dizi ve filmlerinin izini sür" width="100%"></p>

# İzlek

**Dizi ve filmlerinin izini sür.** İzlek, izlediğin dizileri ve filmleri tek yerde takip ettiğin, kurulum gerektirmeyen bir web uygulaması. Yapımın adını yazman yeter: poster, Türkçe açıklama, puan, fragman, sezonlar ve bölüm sayıları internetten kendiliğinden gelir. Hangi bölümde kaldığını, yeni sezonun ne zaman çıkacağını ve sırada ne izleyeceğini uygulama hatırlar.

Adı, "izlemek" fiilinden ve "iz, yol" anlamındaki *izlek* kelimesinden geliyor: logodaki noktalar izlediklerinin izi, üçgen ise sıradaki bölüm.

Verilerin tarayıcında kalır; istersen kendi GitHub hesabın üzerinden cihazların arasında eşitlenir.

**Canlı sürüm:** https://nurhatmentes.github.io/izlek/

![Diziler sekmesi: sabitlenenler şeridi ve küçük kartlar](docs/screenshots/01-diziler.jpg)

> Ekran görüntülerindeki yapımlar ve afişler hayalîdir; uygulamanın görünümünü göstermek için üretilmiş demo verisidir.

## İçindekiler

- [Öne çıkanlar](#öne-çıkanlar)
- [Ekran görüntüleri](#ekran-görüntüleri)
- [Özellikler](#özellikler)
- [Başlarken](#başlarken)
- [Veri güvenliği](#veri-güvenliği)
- [Geliştirme](#geliştirme)
- [Sürüm notları](#sürüm-notları)

## Öne çıkanlar

- **Otomatik doldurma:** adı yaz, listeden seç; poster, açıklama, fragman, sezonlar ve platform TMDB'den gelir.
- **Yeni sezon takibi:** tek tıkla ya da haftada bir kendiliğinden tüm dizilerini tarar; çıkmış sezonu ekler, tarihi belli olanı kartta geri sayımla gösterir.
- **Sırada ne var?:** bir yapımın temalarına (zaman yolculuğu, paralel evren…) göre isabetli dizi ve film önerileri.
- **Bağlantı haritası:** bir yapımdan ya da konudan başla; aynı yaratıcı, ortak tema ve ortak oyuncu bağları nedenleriyle dallanır, dallandıkça "Dark → 1899" gibi zincirler çıkar.
- **Farkı ne?:** bir evrende sık karıştırılan ikililer (Mandalorian ile ödül avcısı, Jedi ile Sith…) tek cümlelik farkla; izlemediğin sezonun bilgisi bulanık gelir.
- **Sinema günlüğü:** her izleyişin tarihi, puanı, notu ve kiminle izlediğin; tekrar izlesen de eskisi kaybolmaz.
- **Zevk haritası:** hangi türleri, temaları ve kişileri sevdiğin, yalnızca izlediklerinden ve puanlarından çıkar.
- **Özel kategoriler:** "Kore tarihi dönem", "yılbaşı özel", "beyin yakan" gibi hazır listeler; istersen kendininkini kur.
- **Sonra izle kuyruğu:** beğendiğin önerileri sıraya koy, "Ne izlesem?" oradan da seçsin.
- **Detay penceresi:** posterine tıkla; sezonlar, sıradaki bölüm, "nerede kaldım" notu ve tüm ayrıntılar orada. Oklarla bir sonrakine geç.
- **Cihazlar arası senkron:** kendi GitHub hesabındaki gizli bir gist üzerinden, hesap açmadan.
- **Çevrimdışı çalışır**, telefona uygulama gibi kurulur.

## Ekran görüntüleri

| | |
|---|---|
| ![Detay penceresi](docs/screenshots/02-detay.jpg) | ![Tema gezgini](docs/screenshots/03-tema-gezgini.jpg) |
| **Detay penceresi:** sıradaki bölüm, "nerede kaldım" notu, önceki/sonraki | **Sırada ne var?:** ortak temaya göre puanlanan öneriler |
| ![Filmler](docs/screenshots/04-filmler.jpg) | ![Takvim](docs/screenshots/05-takvim.jpg) |
| **Filmler:** çıkışa kalan süre, izlenenler yeşil kartta | **Yakında Çıkacaklar:** takvim görünümü |
| ![Sonra izle](docs/screenshots/06-sonra-izle.jpg) | ![Yeni sezonlar](docs/screenshots/07-yeni-sezonlar.jpg) |
| **Sonra izle kuyruğu** (açık tema) | **Yeni sezonlar:** toplu ve haftalık kontrol |
| ![Yıllık özet](docs/screenshots/08-yillik-ozet.jpg) | ![Telefonda](docs/screenshots/10-telefon.jpg) |
| **Yıllık özet** | **Telefonda** küçük kartlar |
| ![Sinema günlüğü](docs/screenshots/11-gunluk.jpg) | ![Zevk haritası](docs/screenshots/12-zevk-haritasi.jpg) |
| **Sinema günlüğü** | **Zevk haritası** (açık tema) |
| ![Özel kategoriler](docs/screenshots/13-ozel-kategoriler.jpg) | ![Kategori sonucu](docs/screenshots/14-kategori.jpg) |
| **Özel kategoriler:** zamanı gelen en başta | **Kategori sonucu:** zevkine yakın olanlar önce |

<p align="center"><img src="docs/screenshots/09-ozet-gorseli.jpg" width="360" alt="İndirilebilir yıllık özet görseli"><br><em>Yıllık özet tek tıkla paylaşılabilir bir görsel olarak iner.</em></p>

## Özellikler

### ✨ Otomatik doldurma
- Dizi ya da film adını yazmaya başla, posterli sonuç listesinden doğru olanı seç.
- **Poster, Türkçe açıklama, puan, çıkış tarihi, süre ve YouTube fragmanı** kendiliğinden dolar.
- **Kategoriler otomatik:** TMDB tür, tema ve ülke bilgisinden belirlenir (ör. Suç, Gizem, Anime, Yerli); eksik kategori kendiliğinden oluşur. Dizilerdeki "Bilim Kurgu & Fantazi" gibi birleşik türler temalarına bakılarak ayrılır.
- **Tümünü yeniden düzenle** (Kategoriler sekmesi): eskiden elle girilen kategorileri aynı düzene geçirir. Önce ne değişeceğini gösterir, onaydan sonra uygular ve geri alınabilir.
- Dizilerde **platform** (Türkiye yayın bilgisine göre) ve **tüm sezonlar ile bölüm sayıları** gelir.
- **Eksikleri Tamamla** (Ayarlar): mevcut kayıtlardaki boş poster, fragman, açıklama, puan, tarih ve "nerede izlenir" bilgilerini toplu doldurur; dolu alanlara dokunmaz.
- TMDB anahtarı yoksa diziler için sınırlı bir yedek kaynak (TVmaze, İngilizce) kullanılır. Gerçek IMDb puanı için isteğe bağlı OMDb anahtarı girilebilir.

### 📺 Dizi kartları ve detay penceresi
- Ana kartta yalnızca özet var: poster, ad, eylem düğmeleri, durum, puan, açıklama düğmesi ve toplam ilerleme çubuğu.
- **Posterine tıklayınca detay penceresi** açılır: sıradaki bölüm (**İzledim / geri al / Sezonu bitir**), sezon listesi, nerede izlenir, kategori ve etiketler, "Baştan izle".
- Detay penceresinde **‹ › düğmeleri ve klavye okları** ile listedeki bir sonraki diziye geçilir; sıra, listede gördüğün sıralamayı ve süzgeci izler.
- **3'ten fazla sezonu olan diziler** gruplara ayrılır (Sezon 1-5, 6-10…); grup başlığında toplu ilerleme ve her sezon için küçük bir doluluk çubuğu var. Sıradaki bölümün grubu açık gelir.
- **Nerede kaldım?** notu: detayda yazdığın kısa not ("S4B7, fenerdeki sahne") ana kartta görünür.
- Durumlar: Planlanıyor, İzleniyor, Tamamlandı ve elle seçilen **Duraklatıldı / Bırakıldı**.
- **Biten diziler** yeşil kartta ve "Bitti" rozetiyle görünür.
- **Açıklama** kartta kapalı gelir, düğmeyle aşağı doğru açılır.
- Kart üstündeki küçük düğmeler: fragman, sabitle, yeni sezon kontrolü, öneriler, düzenle, sil.

### 📡 Yeni sezon takibi
- Kartın üstündeki **çanak anten** o dizinin güncel sezon bilgisini getirir.
- Diziler sekmesindeki **Yeni sezonlar** düğmesi bıraktıkların dışındaki **tüm dizileri tek seferde** tarar ve bulduklarını "Ekle" düğmeleriyle listeler.
- **Haftalık otomatik kontrol** (varsayılan açık, aynı pencereden kapatılır): site açıldığında son taramanın üzerinden 7 gün geçmişse arka planda çalışır, bir şey bulursa bildirim gösterir.
- Çıkmış sezon kendiliğinden eklenmez; "Ekle"ye basınca eklenir ve dizi **Yeni sezon** rozeti alır (o sezonu bitirene kadar durur). Elle eklenen sezonlar da rozet alır.
- Tarihi açıklanmış sezon kartta ve takvimde görünür; tarih gelince "çıktı · Ekle"ye döner. Mevcut sezonlarda artan bölüm sayıları da güncellenir.

### 📋 Bölüm listesi ve haftalık bölümler
- Detayda sezonu açınca **bölümlerin adı, konusu, tarihi ve süresi** gelir (TMDB; Türkçesi eksikse İngilizcesi).
- Bir bölüme basınca **o bölüme kadar** izlendi sayılır, işaretli bölüme basınca oradan itibaren geri alınır.
- İzlemediğin bölümlerin konusu **spoiler olmasın diye bulanık** gelir; "Konuyu göster" ile açılır.
- Yayını süren dizilerde **bir sonraki bölümün günü** posterde, detayda, Yakında Çıkacaklar'da ve takvimde görünür. Tarihi geçen dizilerin yeni bölümü site açılınca arka planda yenilenir.

### ⏳ Çıkışa kalan süre
- Çıkmamış film ve dizilerin posterinde **"12 gün kaldı", "3 ay kaldı"** gibi bir rozet çıkar; dizilerde yeni sezonun tarihi de sayılır ("S3 · 40 gün kaldı").
- 30 gün kalınca turuncu, son 7 günde kırmızıya döner.

### 🎬 Film kartları
- Dizi kartlarıyla aynı düzen: posterine tıklayınca detay penceresi açılır.
- **Poster üstünde fragman önizlemesi:** imleci 2 saniye posterin üstünde tutunca fragman sessizce oynar (dokunmatik ekranlarda kapalı).
- İzlenen filmler yeşil kartta ve "İzlendi" rozetiyle; detayda **"Tekrar izledim"**.

### 🎞️ Film serileri
- Film detayında, ait olduğu serinin tamamı **çıkış sırasıyla** görünür: izlenen, listende olan ve eksik filmler. "Eksik 2 filmi ekle" hepsini bilgileri dolu olarak ekler.
- Filmler sekmesindeki **Seriler** düğmesi listendeki bütün serileri, yarım kalanlar üstte olacak şekilde gösterir.

### 🎭 Oyuncular ve yönetmenler
- Detayın altında kadro var; bir isme basınca o kişinin **listendeki yapımları** ve **listende olmayan işleri** açılır.

### 🆚 Farkı ne?
- Detay penceresinde, o yapımın evreninde sık karıştırılan **karakter, araç, grup, yer, nesne ve kavram** ikilileri yan yana, aralarındaki fark **tek cümleyle** yazar.
- Metni yapay zekâ (OpenRouter üzerinden ucuz bir model) bir kez üretir; sonra cihazda ve sunucuda saklanır, tekrar açmak ücretsizdir. Her adın yanındaki **Wiki** bağlantısı o evrenin Fandom wiki sayfasını açar; sayfa kesin bulunamadıysa wiki içinde arar.
- **Spoiler kalkanı:** bir ikili, henüz başlamadığın bir sezonun olaylarını ya da bitirmediğin yapımın önemli bir sürprizini açık ediyorsa bulanık gelir; dokununca açılır.
- Yapay zekâ anahtarı sitede durmaz: kendi Cloudflare Worker'ında gizli kalır, site yalnızca Worker adresini ve kişisel erişim kodunu bilir. Kurulum: [`workers/farki-ne/KURULUM.md`](workers/farki-ne/KURULUM.md).

### 🔗 Bağlantıdan ekleme
- **Bağlantıdan ekle:** IMDb, TMDB, YouTube, Letterboxd bağlantısı ya da Netflix'in paylaşım metnini yapıştır, yapım bulunup ekleme penceresi dolu açılsın.
- **Android paylaş menüsü:** İzlek telefona uygulama olarak kuruluysa başka bir uygulamada "Paylaş → İzlek" aynı işi yapar (iPhone bu özelliği desteklemez).

### 📖 Sinema günlüğü
- Film izlediğinde ve bir sezonu bitirdiğinde kayıt kendiliğinden açılır; puan, tek cümle not ve kiminle izlediğini kalemle eklersin.
- Tekrar izleyişler ayrı kayıttır ("2. izleyiş"). Spoiler işaretli notlar gizli başlar.
- **Geçmişte bugün:** önceki yıllarda aynı gün izlediklerin. Bölüm bölüm izlediklerin de gün altında özetlenir.
- Bir yapımın bütün izleyişleri detay penceresinde, "Günlüğün" bölümünde.
- Günlükten önce izlediğin filmler son izleme tarihleriyle görünür.

### 🧭 Özel kategoriler
- **Öneriler** sekmesinde altı grupta hazır kategoriler: ruh hâli, dönem ve tarih, özel günler, ülke sinemaları, konular ve seninkiler. Zamanı gelen özel gün (ör. aralıkta "Yılbaşı özel") en başa geçer.
- Aklından geçeni yaz: "kore tarihi dönem filmleri", "zaman yolculuğu"… Dizi ve film arama kutuları da uyan kategoriyi önerir.
- **Kendi kategorini kur:** ülke, tür, yıl aralığı, tema ve en düşük puanı birleştir; kategorin cihazların arasında eşitlenir.
- Sonuçlar TMDB'den gelir; kategorinin isabeti yapımlara TMDB'de girilmiş temalara bağlıdır.

### 🕸️ Bağlantı haritası
- Bir yapımın çevresini harita olarak gösterir: **aynı yaratıcı** (dizinin yaratıcısı, filmin yönetmeni), **ortak oyuncu** (kadronun ilk 5 oyuncusu), **ortak tema** (TMDB temalarından en az ikisi) ve **sevenler bunu da izledi**. Her bağ türünün iplik rengi ayrıdır.
- Daire ne kadar büyükse ve üstündeki sayı ne kadar yüksekse o yapımla o kadar çok ortak bağ var. Halka rengi listendeki durumu gösterir: yeşil izledin, mavi listende, kesikli gri yeni.
- Bir daireye dokununca nedenleri yazar ("Baran bo Odar ve Jantje Friese imzası var", "2/6 ortak tema: Zaman döngüsü · Küçük kasaba"); oradan listene ekler, sonra izle kuyruğuna koyar ya da **Buradan dallan** ile o yapımı merkeze alırsın. Dallandıkça zincir üstte birikir, eski adıma dokunup geri dönebilirsin.
- **Konudan başla:** "zaman yolculuğu + Almanya + gizem" gibi yaz; temalar ve ülke ayrı ayrı tanınır, hepsine uyanlar büyük görünür.
- Öneriler sekmesindeki **Bağlantı haritası** kutusundan, detay penceresinden ve 💡 penceresinden açılır. TMDB anahtarı gerekir.

### 💡 Öneriler ve "Sırada ne var?"
- Karttaki 💡 düğmesi o yapımın **temalarını** (TMDB anahtar kelimeleri, Türkçeleştirilmiş) çip olarak gösterir.
- **Nokta atışı:** her temanın yapımlarını toplayıp kaynak yapımla en çok ortak teması olanları başa koyar; nadir temalar daha belirleyici sayılır. Kartlarda "4/6 ortak tema" göstergesi var.
- Temaları birlikte seçebilirsin (ör. Zaman yolculuğu + Paralel evren): yalnızca hepsini taşıyanlar kalır. Dizi/Film süzgeci ve "Daha fazla göster".
- **Benzerleri:** "bunu sevenler bunları da izledi".
- **Öneriler sekmesi:** puan verdiğin, bitirdiğin ve son izlediğin yapımlara göre kişisel öneriler. 6'nın altında puan verdiklerin hesaba katılmaz, zevk haritana yakın türler öne geçer.
- "Listeme Ekle" ekleme penceresini bilgileri dolu açar; tema üzerinden eklerken tema adı etiket olarak önerilir.

### 🔖 Sonra izle kuyruğu
- Öneri kartlarındaki yer imi düğmesiyle beğendiklerini **Öneriler sekmesinin üstündeki kuyruğa** at, oklarla sırala.
- Listene eklediğin yapım kuyruktan kendiliğinden düşer.
- **Ne izlesem?** penceresinde "Sonra izle kuyruğundan" seçilebilir.
- Kuyruk Gist senkronuyla diğer cihazlara geçer.

### 🎲 Ne izlesem?
- Bitirmediğin dizi ve filmler (ya da kuyruğun) arasından bir tane seçer.
- Tür, kategori, platform, süre ve "sadece başladıklarım" süzgeçleri; puanı yüksek ve yarıda kalan yapımlar biraz daha sık çıkar.

### 📅 Yakında Çıkacaklar ve takvim
- Yaklaşan çıkışlar ve yeni sezonlar **Bu hafta / Bu ay / Sonrası** gruplarıyla; **aylık takvim görünümü**.
- **Takvime aktar:** çıkış tarihlerini telefon ya da bilgisayar takvimine .ics dosyası olarak aktarır (1 gün önce hatırlatmalı).
- **Takvim aboneliği:** .ics dosyası senkron Gist'ine yazılır, takvim uygulaman kendiliğinden güncellenen sabit bir adrese abone olur. Bağlantıyı bilen yapım adlarını ve tarihleri görebilir; puan, not ve izleme durumu bu dosyaya yazılmaz.
- **Yeni Çıkanlar:** listende olmasa bile önümüzdeki 30 gün içinde çıkacak popüler yapımlar (TMDB).

### 🔍 Arama, süzgeç ve sıralama
- Ada, açıklamaya, platforma, etikete ve kategoriye göre **Türkçe harf duyarlı** arama.
- **Arama kutusunda süzgeç:** `y:2008`, `y:2000-2010`, `platform:netflix`, `kategori:dram`, `etiket:"bilim kurgu"`, `puan:>8`, `benim:>7`, `durum:izleniyor`, `tekrar:>0`; serbest metinle birlikte kullanılabilir.
- Durum düğmelerinde sayılar ("İzleniyor 12"), kategori ve platform süzgeçleri.
- Sıralama: Son İzlenen, **Bitmeye En Yakın**, En Yeni/En Eski Eklenen, A-Z, Z-A, IMDb puanı, Benim Puanım, Çıkış Tarihi. Seçim hatırlanır; sıralama kartlarda **satır satır, soldan sağa** okunur.

### ⭐ Kişisel bilgiler
- **Benim puanım** (0-10), **notum** ve **tekrar izleme** sayısı.
- **Sabitleme:** raptiye düğmesiyle istediğin yapımı listenin üstündeki kompakt şeride tuttur; şeritten tek tıkla bölüm işaretlenir.
- **Nerede izlenir:** TMDB'nin Türkiye verisine göre abonelik, kiralık ve satın alma seçenekleri (detayda).

### 📊 İstatistikler ve yıllık özet
- İzlenen bölüm, tamamlanan dizi, kategori ve platform dağılımı, en sevdiklerin, son izlenenler.
- **Zevk haritası:** tür, tema, kişi, ülke ve dönemlere ilgin. Hem ne kadar izlediğine hem de kendi ortalamana göre kaç verdiğine bakar; listende bekleyenler sayılmaz. Temaya basınca aynı temalı yapımlar açılır.
- **Yıllık özet:** seçtiğin yılda izlediğin bölüm ve film sayısı, toplam süre, türler, platformlar ve yılın favorileri.
- **İzleme haritası:** yılın her günü bir kare; en uzun seri, en çok izlediğin gün ve günlük rekor.
- **Hikâyeyi izle:** yılın özeti tam ekran, kendiliğinden ilerleyen ekranlar hâlinde; sonunda görsel telefonun paylaş menüsüyle gönderilebilir.
- **Görsel indir:** yıllık özeti, aylara göre grafik ve en çok izlediklerinle birlikte paylaşılabilir bir PNG olarak indirir.

### 🛠️ Kullanım kolaylıkları
- **Görünüm:** 1, 2, 3 sütun ya da **küçük kartlar** (geniş ekranda en fazla 5 yan yana, telefonda 2); Grid veya Masonry yerleşim; poster oranı (Orijinal, 2:3, 16:9, Kare). Seçimler hatırlanır.
- **Renk temaları:** açık/koyu tema ve 6 renk (Mor, Okyanus, Gün Batımı, Orman, Gece Yarısı, Kiraz).
- Büyük listelerde kartlar **kaydırdıkça** yüklenir.
- **Toplu düzenleme:** seçili kayıtlara kategori veya etiket ekleme/kaldırma.
- **Veri bakımı:** yinelenen kayıtları birleştirir, eksik bilgileri ve kullanılmayan etiketleri bulur.
- **Sürüm geçmişi:** toplu ya da geri alınamayan işlemlerden önce verinin kopyası alınır; son 5 kopya geri yüklenebilir.
- **Yedek hatırlatması** (30 günde bir), **silmeyi geri al** bildirimi.
- **Klavye kısayolları:** `/` aramaya odaklanır, `n` yeni kayıt ekler, `Esc` pencereyi kapatır, detayda `←` `→` önceki/sonraki.
- **PWA:** telefona uygulama gibi kurulur, çevrimdışı açılır; posterler cihazda önbelleğe alınır.

## Başlarken

Kurulum gerekmez; [canlı sürümü](https://nurhatmentes.github.io/izlek/) tarayıcıda açman yeterli. Telefonda tarayıcı menüsündeki **"Ana ekrana ekle"** ile uygulama gibi kurabilirsin.

### 1. Otomatik doldurma için TMDB anahtarı (ücretsiz)
1. [themoviedb.org](https://www.themoviedb.org/signup) üzerinde hesap aç.
2. [Ayarlar → API](https://www.themoviedb.org/settings/api) sayfasından kişisel kullanım için anahtar iste.
3. **Detaylar** sekmesindeki **API Anahtarı**'nı kopyala.
4. Uygulamada sağ üstteki **⚙** simgesine tıkla, anahtarı yapıştır ve **Kaydet ve Test Et**'e bas.

Otomatik doldurma, öneriler, tema gezgini, yeni sezon kontrolü ve "nerede izlenir" bu anahtarla çalışır.

### 2. Cihazlar arası senkron (isteğe bağlı)
**Otomatik senkron (önerilen):** Verilerin kendi GitHub hesabındaki gizli bir gist'te tutulur.
1. Üstteki **Senkronizasyon** düğmesine tıkla.
2. Penceredeki bağlantıdan **yalnızca "gist" izinli** bir GitHub anahtarı oluştur.
3. Anahtarı yapıştırıp **Bağlan**'a bas; diğer cihazlarda da aynı anahtarı gir.

Her değişiklik birkaç saniye içinde buluta yazılır; uygulama açılınca, sekmeye dönünce ve açık kaldığı sürece 2 dakikada bir güncel hâli alınır. İki cihazda yapılan farklı değişiklikler birleştirilir, silinenler her yerden silinir. Sonra izle kuyruğunda ise en son değiştirilen cihazın kuyruğu geçerli olur.

**Doğrudan eşleştirme (QR):** İki cihaz aynı anda açıkken hesapsız, tek seferlik aktarım. Bir cihazda **Kod Üret**, diğerinde **QR Tara**; cevap kodunu ilk cihaza verip **Bağlan**.

## Veri güvenliği

### Nerede saklanır?
- Tüm veriler **tarayıcının yerel depolamasında** (localStorage) tutulur; bir sunucuya gönderilmez.
- Otomatik senkronu açarsan bir kopyası **kendi GitHub hesabındaki gizli gist**'te durur (günlük notların dahil).
- İki cihazda aynı kaydın farklı alanlarını değiştirirsen ikisi de korunur; aynı alanı değiştirirsen son değişiklik geçerlidir.
- Uygulama internetsiz de açılır; otomatik doldurma, öneriler ve senkron için internet gerekir.

### API anahtarları
- TMDB, OMDb ve GitHub anahtarları **yalnızca o cihazın tarayıcısında** tutulur; repoya, yedek dosyasına, gist'e ya da diğer cihazlara gönderilmez.
- Şifrelenmiş değildir: aynı tarayıcı profiline erişen biri görebilir. `nurhatmentes.github.io` altındaki diğer GitHub Pages siteleri de aynı depoyu paylaşır.
- Proje eskiden **İzleme Takip** adıyla `nurhatmentes.github.io/Series-Film-Checklist` adresindeydi. Adres aynı alan adında kaldığı için o tarayıcıdaki verilerin yeni adreste de durur; telefona kurduğun uygulamayı ve yer imlerini yeni adresle yeniden eklemen yeterli.
- **"Farkı ne?" için yapay zekâ anahtarı tarayıcıya hiç gelmez**: Cloudflare Worker'ında gizli değişken olarak durur. Tarayıcıda yalnızca Worker adresi ve erişim kodu tutulur (senkrona girmez). Kod sızarsa yalnızca Worker'daki kodu değiştirmen yeter.
- GitHub anahtarı yalnızca "gist" iznine sahip olmalı; repolarına erişemez. Şüphe hâlinde anahtarı sağlayıcının sitesinden iptal edip yenisini oluştur.

### Sayfa koruması
- Sayfadaki güvenlik kuralı (CSP) yalnızca sitenin kendi koduna, YouTube oynatıcısına ve iki QR kitaplığına izin verir; sayfa verisi yalnızca kullanılan servislerin adreslerine gönderilebilir. Bu, olası bir açığın anahtarlarını çalmasını zorlaştırır ama kötü niyetli bir tarayıcı eklentisine karşı korumaz.

### Yedekleme
- **Yedek Al:** tüm verilerini (günlük, kendi kategorilerin ve sonra izle kuyruğu dahil) tarihli bir JSON dosyası olarak indirir; "Posterleri ekle" açıksa küçültülmüş posterler de dosyaya gömülür.
- **Geri Yükle:** yüklemeden önce onay ister; mevcut veriler tarayıcıda ayrıca saklanır. Eski sürümlerin yedekleri de okunur.

| Risk | Çözüm |
|------|-------|
| Tarayıcı verileri silinirse | Otomatik senkron ya da düzenli yedek |
| Başka cihazda açılırsa | Otomatik senkron, QR eşleştirme ya da yedek dosyası |
| İnternet kesilirse | Etkilenmez; değişiklikler bağlantı gelince eşitlenir |

## Geliştirme

### Proje yapısı
```
index.html               Sayfa yapısı
css/styles.css           Stiller (tema değişkenleri dahil)
css/connections.css      Bağlantı haritasının stilleri
css/tailwind.css         Önceden derlenmiş Tailwind (npm run build:css)
css/differences.css      "Farkı ne?" kartlarının stilleri
js/                      Uygulama kodu; index.html'deki sırayla, aynı global kapsamda yüklenir
  core.js                Ortak yardımcılar, veri modeli, görünüm, pencereler
  merge.js               Cihazlar arası alan alan birleştirme
  upcoming.js            Yakında çıkacaklar, takvim, .ics ve abonelik, fragmanlar
  cards.js               Dizi/film kartları, detay penceresi, poster önizlemesi
  forms.js               Arama, ekleme/düzenleme formları, sekmeler, yedek
  autofill.js            Otomatik doldurma (TMDB, OMDb, TVmaze)
  tracking.js            İzleme günlüğü, sezon işlemleri, Ne izlesem, yıllık özet, bakım
  sync.js                Senkron: P2P ve GitHub Gist
  recommendations.js     Öneriler, tema gezgini, yeni çıkanlar
  sorting.js             Sıralama
  extras.js              Sonra izle kuyruğu, yeni sezon taraması, kaydırdıkça yükleme…
  episodes.js            Bölüm listesi, haftalık yeni bölüm takibi
  titles.js              Film serileri, oyuncular ve yönetmenler
  story.js               İzleme haritası, yıl sonu hikâyesi
  share.js               Bağlantıdan / paylaş menüsünden ekleme
  journal.js             Sinema günlüğü
  taste.js               Zevk haritası
  explore.js             Özel kategoriler (yeni kategori: EXPLORE_SETS)
  connections.js         Bağlantı haritası (yaratıcı, tema ve oyuncu bağları, konudan başlatma)
  categories.js          Otomatik kategoriler (kurallar: TV_THEME_RULES)
  differences.js         "Farkı ne?" kartları (fetchDifferences ve renderDifferenceCards başka ekranlarda da kullanılabilir)
  main.js                Uygulamayı başlatır (en son yüklenir)
sw.js                    Service worker (çevrimdışı çalışma)
manifest.webmanifest     PWA bilgileri
icon.svg, icon-*.png     Uygulama simgesi (logo)
tests/app.test.mjs       jsdom ile uygulama testleri
tests/farki-ne-worker.test.mjs  "Farkı ne?" Worker'ının güvenlik testleri
workers/farki-ne/        "Farkı ne?" için Cloudflare Worker (OpenRouter vekili); sitede yayınlanmaz
docs/                    Logo (logo.svg, logo-dark.svg), README bandı ve ekran görüntüleri
```

Uygulama kodu için derleme adımı yoktur; Font Awesome ve QR kütüphaneleri CDN'den yüklenir. `index.html` ya da `js/` dosyalarında yeni bir Tailwind sınıfı kullanırsan `npm run build:css` çalıştırıp çıkan `css/tailwind.css`'i de commit'le (CI bunu denetler).

### Yerelde çalıştırma
Service worker ve kamera `file://` altında çalışmadığı için basit bir sunucu kullan:
```bash
python -m http.server 8000
```
Ardından `http://localhost:8000` adresini aç.

### Testler
```bash
npm install
npm test
```
Testler `js/` dosyalarını index.html'deki sırayla jsdom içinde çalıştırır; veri dönüşümü, Türkçe arama, XSS koruması, senkron birleştirme, sezon işlemleri, yeni sezon kontrolü, tema gezgini, sonra izle kuyruğu ve kart davranışlarını kapsar. CI her push'ta tüm JS dosyalarının sözdizimini, testleri, `htmlhint`'i ve Tailwind çıktısının güncelliğini denetler.

### Yayınlama
`main` dalına her push'ta GitHub Actions siteyi GitHub Pages'e yayınlar. CSS ya da JS değiştiğinde, tarayıcıların eski dosyada takılı kalmaması için `index.html` içindeki tüm `?v=` etiketlerini ve `sw.js` içindeki önbellek adını **aynı yeni değere** güncelle. `index.html` içindeki satır içi betiği değiştirirsen CSP'deki sha256 değerini de yenile (test doğru değeri denetler); yeni bir servise istek atacaksan adresini `connect-src`'ye ekle.

## Sürüm notları

### v2.9.0
- Bağlantı haritası: yapımdan ya da konudan dallanan, her bağın nedenini yazan harita ve zincir
- "Farkı ne?" kartları: bir evrende sık karıştırılan ikililer tek cümlelik farkla, Fandom bağlantısı ve spoiler kalkanıyla
- Yapay zekâ anahtarını koruyan Cloudflare Worker (erişim kodu, köken listesi, hız ve günlük harcama sınırı)

### v2.8.0
- Kategoriler otomatik belirlenir; mevcut arşiv önizlemeli olarak yeniden düzenlenebilir
- Süzgeçte yalnızca içinde yapım olan kategoriler görünür

### v2.7.1
- Posteri açılmayan dizi ve filmler düzenlenip kaydedilemiyordu, düzeltildi
- Açılmayan posterlerin kartı artık rozetleriyle ve normal boyutunda kalır

### v2.7.0
- Sinema günlüğü, zevk haritası, özel kategoriler ve kendi kategorini kurma
- Günlük, reddedilen öneriler ve kendi kategorilerin cihazlar arasında eşitlenir; izleme günlüğündeki 3000 satır sınırı kalktı
- Senkron kayıtları alan alan birleştirir: iki cihazdaki farklı değişiklikler birbirini ezmez
- Düşük puan verilen yapımlar artık öneri üretmez
- Aynı adlı farklı filmler (eski ve yeni çevrim) yinelenen sayılmaz
- Firefox'ta değişiklikten hemen sonra senkron başlamıyordu, düzeltildi
- Sayfaya güvenlik kuralı (CSP) eklendi

### v2.6.0
- Bölüm listesi ve haftalık yeni bölüm takibi
- Film serileri, oyuncu ve yönetmen pencereleri
- İzleme haritası ve yıl sonu hikâyesi
- Bağlantıdan ekleme ve Android paylaş menüsü
- Tarayıcı depolaması dolarsa önce önbellek silinir, kayıtların korunur

### v2.5.0
- **Yeni ad ve logo: İzlek.** Site adresi `nurhatmentes.github.io/izlek` oldu
- **Kart yeniden tasarımı:** simge satırı, posterden açılan detay penceresi, biten dizi/izlenen film için yeşil kart ve rozet, açılır açıklama, küçük kart görünümü (en fazla 5 sütun), satır satır sıralama
- **Yeni sezon takibi:** kart başına, toplu ve haftalık otomatik kontrol; "Yeni sezon" rozeti; posterde çıkışa kalan süre
- **Sırada ne var?:** tema gezgini, nokta atışı puanlama, çoklu tema seçimi
- **Sonra izle kuyruğu** (Gist senkronlu), **nerede kaldım** notu, detayda önceki/sonraki
- Durum sayıları, "Bitmeye En Yakın" sıralaması, yıllık özet görseli, kaydırdıkça yükleme
- Uygulama kodu tek dosyadan sıralı modüllere bölündü

### v2.4.0
- Sezon grupları, kaydırılabilir açıklamalar, 6 renk teması

### v2.3.0
- Tekrar izleme sayacı, arama içinde süzgeçler, sabitleme, nerede izlenir, takvim aboneliği

### v2.2.0
- Ne izlesem?, takvim görünümü ve .ics, platform süzgeci, yıllık özet ve izleme günlüğü, veri bakımı, sürüm geçmişi, yedek hatırlatması

### v2.1.0
- Yeni Çıkanlar, derlenmiş Tailwind, poster önbelleği ve yedeğe poster gömme

### v2.0.0
- Otomatik doldurma, öneriler, otomatik bulut senkronu, sezonlu yeni veri modeli, PWA, İstatistikler sekmesi ve çok sayıda düzeltme

### v1.x
- Son izlenenlerin üste taşınması, çıkış tarihi rozetleri, IMDb puanı, açıklama ve poster alanları
