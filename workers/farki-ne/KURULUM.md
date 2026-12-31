# "Farkı ne?" Worker'ı — kurulum

İzlek statik bir site (GitHub Pages). Statik sitede gizli bilgi saklanamaz: sayfaya konan her anahtarı ziyaretçi görebilir.
Bu yüzden OpenRouter anahtarı **sitede değil**, senin Cloudflare hesabındaki bu küçük Worker'da gizli değişken olarak durur.
Site Worker'a yalnızca "şu dizi, şu TMDB kimliği" der; Worker sabit istemle yapay zekâya sorar, cevabı saklar ve geri verir.

## Anahtarı ne koruyor?

| Katman | Ne yapar | Neye karşı |
|---|---|---|
| Worker gizlisi (`wrangler secret`) | Anahtar ne depoda ne tarayıcıda görünür | Kaynak koddan / sayfadan anahtar çalınması |
| Erişim kodu (`ACCESS_TOKEN`) | Kodu bilmeyen her istek 401 alır; sabit sürede karşılaştırılır | Worker adresini bulan yabancının senin kredini harcaması |
| Köken listesi (`ALLOWED_ORIGINS`) | Yalnızca İzlek'in adresinden gelen tarayıcı istekleri | Başka sitelerin Worker'ını gömmesi |
| Hız sınırı (`ratelimits`) | IP başına dakikada 10, toplam dakikada 30 istek | Kod sızsa bile hızlı boşaltma |
| Günlük tavan | Günde en çok 30 yeni üretim ve 0,10 $ (değiştirilebilir) | Uzun süreli kötüye kullanım |
| Sabit model + sabit istem | İstemci istem gönderemez; model `deepseek/deepseek-v4.1-flash-1214` | Worker'ın genel amaçlı sohbet botu olarak kullanılması |
| Önbellek (KV, 180 gün) | Bir yapım bir kez üretilir, sonra ücretsiz | Gereksiz harcama |
| OpenRouter kredi sınırı (aşağıda 1. adım) | Anahtarın toplam harcaması tavanla sınırlı | **Kesin son sınır**: her şey aşılsa bile |

Not: Günlük tavan KV ile sayılır ve KV anlık eşzamanlı yazımlarda atomik değildir; aynı saniyede gelen birkaç istek tavanı bir-iki üretim aşabilir.
Bu yüzden kesin üst sınır OpenRouter'daki kredi sınırıdır.

Maliyet fikri (30 Aralık 2026'da OpenRouter'da görülen fiyat): bu model girdi için milyon jeton başına 0,015 $, çıktı için 0,06 $.
Bir kart seti yaklaşık 1.500 jeton, yani bir yapım ~0,0001 $ civarı.

## Kurulum (bir kez)

Gerekenler: Node.js 20+, Cloudflare hesabı, OpenRouter hesabı. Komutlar bu klasörde (`workers/farki-ne`) çalıştırılır.

1. **OpenRouter'da bu işe özel anahtar aç.** openrouter.ai → Settings → Keys → Create Key. Adı `izlek-farki-ne`, **Credit limit** alanına küçük bir tutar yaz (ör. 1 $).
   Başka projelerde kullandığın anahtarı kullanma: sızarsa yalnızca bu anahtarı silersin.
2. **Cloudflare'e giriş yap:** `npx wrangler login`
3. **Önbellek alanını aç:** `npx wrangler kv namespace create DIFF_KV`
   Çıktıdaki `id` değerini `wrangler.jsonc` içindeki `KV_NAMESPACE_ID_BURAYA` yerine yaz (bu id gizli değildir).
4. **Yayınla:** `npx wrangler deploy`
   Çıktıdaki adresi not al (ör. `https://izlek-farki-ne.<hesap>.workers.dev`). Gizliler girilene kadar Worker her isteğe "kurulmamış" der; açık kalmaz.
5. **Erişim kodunu üret:** `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`
   Çıkan kodu bir parola yöneticisine kaydet; 7. adımda İzlek'e de gireceksin.
6. **Gizlileri gir** (her komut değeri sorar; değer ekrana ve geçmişe yazılmaz):
   - `npx wrangler secret put OPENROUTER_API_KEY` → 1. adımdaki anahtar
   - `npx wrangler secret put ACCESS_TOKEN` → 5. adımdaki kod
   - `npx wrangler secret put TMDB_READ_TOKEN` → TMDB "API Okuma Erişim Jetonu" (isteğe bağlı ama önerilir: yapım adını Worker TMDB'den kendisi alır, istemcinin yazdığı ada güvenmez)
7. **İzlek'e bağla:** İzlek → Ayarlar (dişli) → "Farkı ne?" kartları → Worker adresi ve erişim kodu → **Kaydet ve Test Et**.
   "Worker çalışıyor" ve bugünkü kullanım görünmeli.

## Sonra

- **Erişim kodu sızarsa:** 5. ve 6. adımı yalnızca `ACCESS_TOKEN` için tekrarla, İzlek'e yeni kodu gir. OpenRouter anahtarına dokunmana gerek yok.
- **OpenRouter anahtarı sızarsa:** OpenRouter'da anahtarı sil, yenisini aç, `npx wrangler secret put OPENROUTER_API_KEY`.
- **Sınırları değiştirmek:** `wrangler.jsonc` → `vars` → `DAILY_GENERATION_LIMIT`, `DAILY_BUDGET_USD`, sonra `npx wrangler deploy`.
- **Site adresi değişirse:** `ALLOWED_ORIGINS`'e yeni adresi ekle (virgülle, sonunda `/` olmadan), sonra `npx wrangler deploy`.
- **Günlükler:** Cloudflare panosu → Workers → izlek-farki-ne → Logs. Anahtar ve istem içeriği günlüğe yazılmaz.
- `ratelimits` bloğu hesabında desteklenmiyor diye `deploy` hata verirse o bloğu silip tekrar yayınla; erişim kodu ve günlük tavan korumaya devam eder.

## API (İzlek dışından kullanmak gerekirse)

- `GET /v1/ping` → bağlantı testi ve bugünkü kullanım. Üretim yapmaz, para harcamaz.
- `POST /v1/differences` gövde `{ "kind": "series" | "movie", "tmdbId": 1399, "title": "...", "originalTitle": "...", "year": "2011" }`
  → `{ wiki, pairs: [{ a: {name, url, verified}, b: {...}, type, difference, season, spoiler }], cached, model, generatedAt }`

Her iki uç da `Authorization: Bearer <erişim kodu>` ve izinli bir `Origin` ister.
