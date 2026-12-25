# Atölye

Yazılımcılar için yerel, sade ve hızlı bir çalışma alanı (Windows). Obsidian tarzı notların üstüne geliştiriciye özel beş bölüm ve bir Ajanlar ekranı:

| Bölüm | Ne işe yarar | Kısayol |
|---|---|---|
| 📝 Notlar | Markdown, `[[bağlantılar]]`, geri bağlantılar, grafik, Mermaid şemaları, Excalidraw çizimleri, KaTeX | `Ctrl+N` |
| 🧩 Kod parçaları | Gerçek kaynak dosyaları; ara, dile göre filtrele, etiketle, tek tıkla kopyala | `Ctrl+Alt+S` |
| 📋 Görev panosu | Sürükle-bırak Kanban; sütun ve satır (`### Satır`) eklenebilir, düz Markdown'a kaydedilir (`atolye: board`). Yeni pano: `Ctrl+Alt+N` | `Ctrl+Alt+B` |
| 🌐 HTTP istekleri | REST Client uyumlu `.http` dosyaları, değişkenler, JSON yanıt, cURL'e kopyala | `Ctrl+Alt+H` |
| 🔧 Araçlar | JSON, metin karşılaştırma, Regex, JWT, Base64, URL, zaman damgası, UUID, hash, sayı tabanı, renk, metin dönüştürme | `Ctrl+Alt+A` |

**Yan yana bölmeler (VS Code gibi):** notları, kodları, çizimleri, panoyu ve araçları en fazla 6 bölmede yan yana aç.

| Nasıl | Ne olur |
|---|---|
| Sekme çubuğundaki bölme düğmesi / sekmeye sağ tık → *Sağa böl* | Dosya sağda yeni bölmede de açılır (aynı notun iki kopyası eşzamanlı güncellenir) |
| Sekmeyi başka bölmenin sekme çubuğuna sürükle | Sekme o bölmeye taşınır |
| Sekmeyi ya da kenar çubuğundaki dosyayı bir bölmenin sol/sağ kenarına sürükle | O tarafta yeni bölme açılır |
| Kenar çubuğunda `Alt`+tık · Hızlı açta `Alt+Enter` | Dosyayı yanda açar |
| `Ctrl+1` … `Ctrl+6` | O bölmeye geç (bir sonraki bölme yoksa etkin dosyayı oraya böler) |
| `Ctrl+Alt+←` / `Ctrl+Alt+→` | Etkin sekmeyi soldaki / sağdaki bölmeye taşır |
| Bölmeler arasındaki çizgiyi sürükle · çift tıkla | Genişliği değiştir · eşitle |

Bölmeler ve genişlikleri kapatıp açınca geri gelir. Çizimler tek bölmede açık olabilir (iki kopya birbirinin kaydını ezmesin diye bölme yerine taşınır).

Ayrıca: komut paleti (`Ctrl+P`), hızlı aç (`Ctrl+O`), tam metin arama, şablonlar (ADR, hata raporu, API dokümanı, kod incelemesi…), günlük not, PDF/HTML dışa aktarma, açık/koyu tema.

![Pano](docs/pano.png)

## Yeni 3B Köpek Karakteri ve Ofis Sesleri (v1.15.0)

- **Sıfırdan yeni 3B köpek tasarımı:** 29 kemikli iskelet ve yumuşak organik gövdeyle 9 ana ajanın her biri kendine özgü tüy, kulak, kuyruk ve sağlayıcı tasmalı (Claude turuncu, Google mavi) köpeğe kavuştu; yan ekip için 4 ayrı önayar eklendi. Genel bakışta okunaklı ölçek, yumuşak temas gölgesi ve duvar üstünden süzülen zarif iş paketleri.
- **Gerçekçi animasyon seti:** Yatakta kıvrılarak uyuma, uyanma/esneme/oyun eğilmesi, ayak kaydırmayan 4 ayaklı yürüyüş, gerçek oda mobilya yüksekliğine uyumlu sandalyede oturup masada yazma, iş bitiminde sevinç zıplaması, takılma baş eğmesi, hata sfenks yatışı, boşta ufak hareketler ve fareyle üzerine gelince kameraya bakış (`prefers-reduced-motion` uyumlu).
- **WebAudio köpek sesleri ve ses ayarları:** Dış dosya veya ağ kullanmadan sentezlenen 5 yumuşak ses (*Başladı*, *Uyanma*, *Bitti*, *Takıldı / hata*, *Hover / tıklama*). **Ayarlar → Ofis** altında aç/kapa, ses düzeyi (%0–100), olay bazlı anahtarlar, gece sessiz saatleri (`23:00–08:00`), *Sesi dene* düğmesi ve ofis araç çubuğunda tek tık sessize alma.

## Ajan Ofisi v4 (v1.14.0)

- **Ana ekip / Yan ekip düzeni:** 9 ana ajan kendi temalı odalarında (Yönetici ortada duvarsız atriyumda; `bridge` sunucu dolabı, `info` kitaplık olarak), 13 yan ekip rolü alt kademedeki Yan Ekip Salonu ve 3 sıralı dinlenme köşesinde yer alır.
- **Canlı köpek animasyonları ve iş paketleri:** Köpekler boştayken yatağında nefes alıp göz kırpar; iş gelince gerinip masasına yürür, yazarken `"…"` balonu ve Yönetici masasından parlayan Bezier iş paketleri akar, iş bitince zıplayıp yeşil tik gösterir.
- **Temiz canlı akış ve özet:** Sol üstte günün saatine göre ana/yan ekip tamamlanan iş ve bekleyen onay özeti; sağda `chore(sync)` gürültüsünden arındırılmış, tekrarları birleştiren Türkçe canlı akış (`sahip onayladı`, `onay istiyor`…) ve tıklayınca odaya odaklanma (`Esc` ile geri dönüş).
- **Performans, erişilebilirlik ve geçiş anahtarı:** Hareket yokken çizim durur, 30 sn gizli kalınca GPU belleği bırakılıp dönüşte aynı kamera açısı korunur, `< 1200 px` dar pencerede sağ panel kendiliğinden gizlenir. Eski v3 ofis Ayarlar → *Ofis v4 (deneysel)* anahtarının arkasında yeniden başlatmasız geçiş için tutulur.

## Gerçek kayıtlarla güncel Merkez (v1.12)

- **Kontrol** şeridi GitHub CI yerine uygulamanın yerel kontrolünü gösterir (`node scripts/ci-local.mjs`, CI'daki her adım; sonucu `.git/ci-local.json`). GitHub ücretsiz planda kaldığı için Actions kapalı.
- **Sosyal medya** iki robot: *hazırlık* (Pzt/Çar/Cum 05:30) ve *paylaşım* (her gün 10:00). Son çalışma `Basketball-APP-Posts` kayıtlarından okunur (`Queue …`, `Publish 20…`; `schedule.json` → `last.posts`).
- **Ofis**: işini başka yere yazan roller `durum.json` yazmasa da son işiyle görünür: sosyal medya (gönderi kayıtları), raporcu ve haberler (`raporlar/haftalik`).
- Denetim testi: `ATOLYE_SMOKE_PHASE=audit` gerçek verilerle her ajan sekmesinin ekran görüntüsünü ve verisini salt okunur döker.

## Gün özeti (v1.11)

Merkez → **Gün özeti**: seçilen günde ne yapıldı, tek kartta (‹ önceki gün · Bugün · sonraki gün ›). Ajanların rapor yazmasına bağlı değil; gerçek kayıtlardan toplanır: yöneticinin `raporlar/gunluk/<gün>.md` satırları, uygulama reposuna o gün giren commit'ler (Yeni / Düzeltme / Sürüm…), `durum.json`'u o gün güncellenen ajanlar, o gün yazılan sonuçlar (`board/results`, `raporlar/haftalik|aylik`; tıklayınca açılır), o gün açılan ya da karar verilen onaylar, `Basketball-APP-Posts` sosyal medya kayıtları (`gh`, 5 dk önbellek). Yönetici artık iş seçer seçmez günlük rapora "başladı" satırı yazar (playbooks/manager.md), yarıda kalan çalışma da görünür.

## Yönetici tuşu (v1.9, `Ctrl+Alt+G`)

- Merkez → **Yöneticiyi çalıştır**: yönetici **bu bilgisayarda** başlar (`claude -p`, Opus, ajan reposunda, uygulama reposu `--add-dir`). Panoya, raporlara ve yapılacaklara bakıp **en fazla 5 işi** ajanlara dağıtır; Claude işçileri (auto-worker-opus / auto-worker / auto-scout) aynı çalışmada bu PC'de sırayla çalışır, Google araştırmaları Antigravity'ye bilet olur. Önce onay kutusu; *Canlı izle* ve *Durdur*. Çalışırken otomatik git eşitlemesi bekler.
- Yasaklı: build, `npm ci/install` (sahibin çalışma kopyası), zorla gönderme, `git reset --hard/clean`. İzin ve yasak kurallarının `rtk ` önekli biçimleri de verilir (bu PC'deki rtk kancası komutları yeniden yazar: `npx eslint` → `rtk lint`, `npx jest` → `rtk jest`, `npx tsc` → `rtk tsc`; hepsi denendi).
- Atölye `agy`'yi çalıştırmaz: Antigravity SSS'sine göre bireysel planlarda agy'yi başka bir uygulamanın içinden çalıştırmak desteklenmiyor.

## Antigravity'yi buradan başlatma (v1.10, hesap için güvenli yol)

- Atölye yalnız ajan reposuna istek dosyası bırakır (`.atolye/agy-now.json`, git'e girmez). İşi **Antigravity'nin kendisi** başlatır: belgelenmiş bir `schedule` otomasyonu (**Atölye: şimdi çalıştır**) dakikada bir küçük bir node betiği çalıştırır; istek yoksa hiçbir şey yapmaz ve model kullanmaz, istek varsa seçilen otomasyonu (görev alıcı, eleştirmen, medya, haberler) o otomasyonun **kendi istemi ve modeliyle** `agentapi new-conversation` ile başlatır. İstek dosyası istem taşıyamaz; 10 dakikadan eski istek çalışmaz.
- Merkez → Robotlar: *Köprüyü kur* (Antigravity'de Paused olarak görünür; açmak sahibin işi) → açıkken çalışmayan Antigravity işlerinin yanında **Şimdi** (onay sorar). Yedek yol: Antigravity → Automations → **Run Now**.
- Antigravity'de "Run Now" ya da köprüyle başlayan işler zamanlayıcı kaydına düşmez; Atölye onları sohbetin ilk mesajından (otomasyonun istemi) tanır.
- **Shoot geliştirici (rol 4, Gemini 4 Neon):** köprü onu saatsiz, kendiliğinden başlatır: panoda `for: shoot` bileti, Shoot'a verilmiş bir onay cevabı (`approvals/decided`, `from: shoot`) ya da süren bir iş varsa. Çalışırken, sahibin cevabını beklerken, 15 dakikadan sık ve günde 6 kezden fazla başlatmaz (`.atolye/shoot-auto.json`). Otomasyonu (`shoot`) Antigravity'de Paused kalır.
- **Mağaza ajanı (rol 7):** Atölye her eşitlemede yapay zekâsız akışı (`scripts/store/akis.mjs ilerlet`, arkada `ag`) çalıştırır; sıradaki iş `roller/store/is.json`'a yazılır. Köprü işi saati gelince (Pazartesi 18:40, yönetici bileti hemen) `store` (Gemini 4 Neon High) ya da `store-check` (Sonnet 5.5 Medium) ile başlatır: iş başına en çok 3 deneme, 90 dakika arayla, günde 8 (`.atolye/store-auto.json`). Biten bölüm `raporlar/magaza/` altında; kartta **Bölümler** düğmesi. Otomasyonlar ajan reposunda `npm run store:kur` ile yazılır, sonra *Köprüyü kur*; ikisi de Paused kalır.
- **Kalite ajanı ve mektup kutusu (rol 12+13+14, v1.18.0):** Kalite haftada bir bulutta çalışır (Çarşamba 18:40, Opus 5.5 medium). Ajanlar `board/mesaj/` üzerinden konuşur; yalnız yönetici onaylar. `board/zil/ayar.json` `pc` ya da `ikisi` ise Atölye her eşitlemede `board/zil/pc/` altındaki yeni zili görür ve yöneticiyi bu PC'de **yalnız posta** kipinde başlatır (görülen ziller `userData/zil-seen.json`; bulutta yönetici çalışıyorsa bekler). *Hemen çalıştır* roster'daki `effort`'u `--effort` olarak geçer. Raporlar'da **Kalite raporu** ve **ACİL alarm** görünür.
- **Denetçi (rol 17+21+22, v1.19.0):** Denetçi bu PC'de çalışır: Salı 18:30 ve Cumartesi 15:00 (Opus 5.5, roster `effort` medium); PC kapalıyken kaçan denetim açılınca bir kez (sonrakine 24 saatten az kaldıysa atlanır), yöneticinin `for: auditor` bileti birkaç dakikada. Her arka plan eşitlemesinde ajan reposundaki 0 tokenli ön kontrol (`scripts/auditor/onkontrol.mjs`) karar verir; iş ya da değişiklik yoksa model açılmaz. Yerel repolar `--add-dir` ile eklenir; build, kurulum, zorla gönderme ve silme yasak. Gerçek başlangıç `--started` ile sayılır; iş bitince (durum `done`/`blocked`, işten yeni) sonraki ön kontrol yuvayı kapatır, başlayamayan çalışma yeniden denenir. Öbür repolarda kod ve ayar dosyalarına yazma Claude izin kurallarıyla kapalı (yalnız `.md`). Merkez → Yönetici kartında **Yerel Yönetici gerekli (N)** uyarısı: yalnız bu PC'deki repolara ait denetçi mesajları; *Yöneticiyi çalıştır* önce onları işler. Raporlar'da **Denetim raporu**; Robotlar'da Denetçi (Salı, Cumartesi).
- **Video ekibi (rol 30 Animatör, 31 Senarist, 32 Film denetçisi, 33 Film gözü; v1.27.0, gözler v1.28.0, hızlı onay ve aksama bilgisi v1.29.0):** 3 boyutlu basketbol hikâyeleri. Kararı yapay zekâsız şef program verir (ajan reposu `scripts/video/akis.mjs`); Atölye ona her eşitlemede sorar, dediği modeli kendi adımlarıyla sınırlı izinlerle (`electron/video.ts`) ya da film programını (`scripts/video/program.mjs`, ayrı süreç, Atölye kapansa da sürer) başlatır. Pencere cuma 17:00 - pazar 08:00, haftada 3 film; ofisteki **Çalıştır** pencereyi 12 saat açar. Sahip iki kez onaylar (senaryo, bitmiş film: **Onayla / Düzelt / Reddet**, **Filmi aç**); film Telegram'a da gider. Stüdyo: `Basketball APP/video-studio` (gizli `soyleremo3/basketball-video-studio`). Film bitince önce **Film gözü** (Gemini, Antigravity otomasyonu `film-eye`) oynarken izler ve dinler: işi `roller/video-goz/is.json`, köprü başlatır; cevap gelmezse film yine de ilerler. Animatör ve denetçi yakın bakış ve `dinle` adımlarını kullanabilir. **AGY video ekibi (v1.30.0, rol 34-36):** aynı stüdyoda Gemini'nin yaptığı filmler, pazar 08:00 - cuma 17:00; işi şef program `roller/<rol>/is.json`e yazar, köprü bir kez başlatır. Test: `scripts/test-video.cjs`.
- **Shoot onayları (v1.26.2):** Shoot'un PC'de yazdığı `approvals/pending/*-shoot-*` dosyaları otomatik kaydedilir (eskiden eşitlemeyi bekletiyordu).
- **Ana repo takibi (v1.26.1):** aktif uygulama reposu `durum/canli.json` `primaryApp`'i izler (version6 yerine version7 eşitlenir); sahibin elle seçimi ana repo değişene kadar korunur.
- **Gece denetimi (v1.26.0):** Yönetici kartında bugünün 11:30 / 19:10 / 21:30 turları rozetle (çalışıyor, tamam, kısmen, atlandı, kayıt yok); ajan kartlarında görünür durum rozeti; eşitleme rozeti yabancı dosya ve gecikmede turuncu; köprü kartında Telegram köprüsü PC durumu; robot saatleri her PC'de İstanbul saatiyle; onay kararı commit'lenmemiş pending dosyasında da kaydedilir; eski yabancı dosya eşitlemeyi dondurmaz; Shoot eski bilet yüzünden 15 dakikada bir yeniden başlamaz; görev alıcı yalnız `for: agy` bileti varken açılır ("iş gelince"); başarısız ack'te yönetici iki kez başlamaz; gece kapanan PC'de sabah eski slot işi başlamaz.
- **Yönetici kilidi ve köprü başlangıcı (v1.25.5):** yerel yönetici çalışması kapanış yazmadan biterse `roller/manager/durum.json`'daki "working" işareti Atölye tarafından "idle"a çekilir ve otomatik kaydedilir (eskiden 3 saat "yönetici çalışıyor" sanılıyor, Telegram/slot işleri bekliyor, 19:10 atlanıyordu). Köprüye başlatılan işler bildirilir (yanlış "başlamadı" uyarısı biter). Gemini işi yerelde başka ajan çalışırken beklemez, yalnız yöneticiyi bekler.
- **Takılan ajanı Yönetici düzeltir (v1.25.4):** bir ajan teknik bir nedenle takılırsa (durum "blocked" ve sahibi beklemiyor, ya da 6 saattir "çalışıyor") Atölye Yönetici'yi "takılma" kipinde başlatır: nedeni bulur, ajanı düzelterek yeniden çalıştırır; gücünün dışındaysa sahibe Telegram'dan tek adımı yazar. Aynı takılma bir kez, günde en çok 3 çalışma. İşçilerin izin listesine salt okunur komutlar ve `npm --prefix <repo> run …` kapısı eklendi.
- **Yan ekip sistem istemleri (v1.25.3):** Yönetici istemi Raporcu, Tasarım, Build ve GitHub işini kendi işçilerine verir (`yan-raporcu`, `yan-tasarim`, `yan-build`, `yan-github`); her biri ajan reposundaki `roller/<id>/sistem-istemi.md` ile çalışır.
- **Köprü ofiste canlı (v1.24.0):** Köprü (rol 10, ajan değil) masası Atölye → Antigravity köprüsünün durumunu gösterir: kurulu ve açık mı, en son neyi başlattı; kurulu değilse, kapalıysa ya da bir işi başlatamadıysa uyarı verir. Raporlar listesinde Büyüme ve Haberler raporları da var.
- **Haberler ajanı (v1.23.0):** köprü Büyüme ve Haberler'i aynı yolla başlatır (`jobAuto`): Haberler pazartesi 19:00 bülten, salı-cuma 19:30 acil kontrol ya da `for: news` bileti, otomasyon klasörü `news-and-learning`. İşi, kaynak sayfalarını ve tekrar kontrolünü ajan reposunun `scripts/news/akis.mjs` programı yapar. Kurulumdan sonra Merkez → **Köprüyü kur**.
- **Büyüme ajanı (v1.22.0):** Pazarlama, Reklam, Kitle ve Bütçe tek `growth` ajanında birleşti (sahip 2026-12-12). Köprü onu salı ve cuma 19:00 ya da `for: growth` bileti gelince `roller/growth/is.json`'dan başlatır (deneme başına en çok 2, günde 6); işi ve kaynak sayfalarını ajan reposunun `scripts/growth/akis.mjs` programı yazar. Kurulumdan sonra Merkez → **Köprüyü kur**.
- **Tasarım önerileri (v1.21.0):** `approvals/pending/<tarih>-design-*.md`, yönetici `yonetici: onay` yazmadan Atölye'de görünmez ve onaylanamaz (sahip 2026-12-12: önce yönetici, sonra sahip). Önce/sonra resimleri (`tasarim/<ad>/once.png`, `sonra.png`) otomatik kaydedilir; Telegram'a ajan reposunun gönderici iş akışı yollar.
- **Drive, Veri ve Colab ajanları kaldırıldı (v1.20.1–v1.20.3):** sahip 2026-12-12; ofiste yan salonda 10 masa; etiketleme işi Shoot'ta. Colab ortak araç: yerel yönetici ve alt ajanları Colab MCP'yi (`mcp__colab-mcp`) yalnız yönetici izin verince kullanır.
- **Yerel yönetici kendiliğinden (v1.20.0):** `yerel: evet` mesajları (Denetçi, GitHub eşitleme bekçisi `scripts/github/esitle.mjs`) yalnız bu bilgisayarda çözülebilir; zil kipinden bağımsız olarak yeni biri gelince yönetici posta kipinde kendiliğinden başlar (görülenler `userData/yerel-seen.json`). Yerel yönetici uyuyanlar dahil yerel repoları görür.
- **Build kapısı ve mesajlar (v1.19.1):** git kullanamayan ajanlar (Shoot) da Yöneticiye yazabilsin diye ajan mesajları (`board/mesaj/<tarih>-*.md`) ve bulut zili (`board/zil/bulut/*.json`) otomatik kaydedilir; biçimi ajan reposunun kontrolü denetler. Build isteği bu yoldan Build kararcısına (rol 6) gider; Expo build sayısını okuma ve "sen al" build'lerini ajan reposunun senkronu arka planda başlatır (`scripts/build/al.mjs`).
- Test: `npm run test:bridge` (sahte Antigravity evi + sahte agentapi, 20 kontrol); `scripts/make-agy-fixture.cjs` Merkez testinin sahte kayıtlarını üretir.
- **Bulutta çalıştır** (ikinci seçenek): buluttaki yönetici rutini resmi `routines/{id}/fire` ucuyla başlar. Anahtar bir kez: claude.ai → Rutinler → manager → Edit → Trigger + → API → Generate token; Windows şifreli deposunda (safeStorage) durur, arayüze dönmez. Gövdede yalnız mod işareti (`atolye-owner-run`).
- Aynı anda tek yönetici (yerel ya da bulut). Ücret yok: Claude Pro kullanımından düşer.
- Test: `ATOLYE_SMOKE_PHASE=manager` (sahte claude + yerel sahte sunucu; gerçek kotaya dokunmaz).

## Kontrol merkezi (v1.7, `Ctrl+Alt+J`)

- **Merkez** sekmesi: robotlar (bulut / bu PC, sıradaki ve son çalışma), eşitleme durumu, bekleyen onaylar, tüm raporlar (bulut + bu PC), GitHub (açık issue'lar, son sürüm, CI ve CI neden durdu), tek tıkla Claude Code / Codex / Antigravity.
- **Otomatik eşitleme** (3 dk'da bir, ana süreçte): Antigravity'nin yazdığı sonuçları (yalnız board/, roller/*/durum.json|defter.md, raporlar/) kaydedip gönderir, bulutu ajan reposuna indirir; uygulama reposunu yalnız ileri sarar (kaydedilmemiş ya da gönderilmemiş iş varsa dokunmaz).
- Bilgisayar açılınca Atölye simge durumunda başlar (Merkez'den kapatılabilir).
- **Antigravity canlı (v1.7.1):** Antigravity otomasyonu bu PC'de çalışırken Merkez'de "Şu an çalışıyor", ofiste ilgili rol "çalışıyor" görünür; hata verirse nedeni yazar (ör. internet yok). Kaynak: Antigravity'nin kendi kayıtları (`~/.gemini`), yalnız okunur.
- Ajanlar artık "hazır" görünür (uyanık oturur); yalnız planlı rol uyur.

## Performans (v1.6)

- Açılış dosyası 2,4 MB → 0,75 MB: 3B ofis, terminal, grafik, araçlar, pano ve dışa aktarma ilk açıldıklarında yüklenir (düğmenin üstüne gelince önceden indirilir). KaTeX ve kod renklendirme açılıştan sonra boş anda yüklenir.
- 3B ofis: gizliyken tamamen durur, boştayken 30 kare/sn (sürüklerken tam hız); 30 sn gizli kalırsa sahne kapanır, ~300 MB bellek geri gelir.
- Tam metin arama dizini boş anlarda parça parça kurulur (2000 notta açılıştaki 1 sn'lik donma kalktı); arama yapılınca eksik kısım hemen tamamlanır.
- Paket yalnız Türkçe ve İngilizce Chromium dil dosyalarını içerir (−48 MB).
- Ölçüm: `ATOLYE_SMOKE_PHASE=perf` → `perf.json` (açılış, bellek, boşta CPU, uzun görevler, yazma); `ATOLYE_PERF_PROFILE=start` açılışın CPU profilini kaydeder.

## Terminal ve Not Asistanı (v1.5)

- **Terminal** (`Ctrl+J` ya da şeritteki terminal simgesi): VS Code gibi alt panel, sekmeler. *+* yeni PowerShell; *▾* Claude Code, Antigravity (agy), Codex, Git Bash, Komut İstemi. Terminal varsayılan olarak uygulama projesinde (version6) açılır. Klasör düğmesi hızlı proje menüsü açar: Projelerim, Masaüstündeki git repoları (otomatik bulunur), kasa; arama kutusu, her satırda *burada PowerShell* ve *burada Claude Code* düğmeleri, *Klasör ekle…*. Panel gizlenince terminaller çalışmaya devam eder. Ctrl+C seçiliyse kopyalar, Ctrl+V yapıştırır.
- **Not Asistanı** (`Ctrl+Alt+K`): hızlı not (bugünün `Notlarım/YYYY-AA-GG.md` dosyasına saatle eklenir), notlar listesi ve notlarına soru: Claude Haiku/Sonnet/Opus notları **yalnız okur** (Read/Glob/Grep), Türkçe yanıtlar ve kaynak notları yazar. *Özetle*, *Görevleri çıkar*, *Ajanlara gönder*.

## Görünüm ve oturum (v1.4)

- **Renk teması:** Ayarlar → *Renk teması*: Kum (varsayılan, sıcak krem), Okyanus, Orman, Lavanta, Klasik; her biri açık ve koyu. *Vurgu rengi* ayrıca seçilebilir.
- **Oturum hatırlanır:** açık sekmeler ve bölmeler, açık klasörler, sol/sağ panelin açık olup olmadığı ve hangi bölümünün seçili olduğu, Ajanlar ekranındaki son sekme.

## Obsidian'dan gelenler (v1.2)

| Özellik | Nasıl |
|---|---|
| Yer imleri | Dosyaya sağ tık → *Yer imlerine ekle* ya da `Ctrl+Alt+M`; dosya ağacının üstünde görünür |
| Bağlantı önizlemesi | Okuma modunda `[[bağlantı]]`ın üstünde bekle: notun başı açılır |
| Bağlantısız anmalar | Sağ panel → Bağlantılar: adı geçen ama bağlantı verilmemiş notlar |
| Özellikler | Sağ panel → Özellikler: notun başındaki `---` bloğu tablo olarak |
| Dosya geçmişi | `Ctrl+Alt+Y` ya da sağ tık → *Dosya geçmişi*: son 30 sürüm (en çok 5 dakikada bir), önizle ve geri yükle |

## 🤖 Ajanlar (`Ctrl+Alt+J`)

Basketball APP ajan sistemini (gizli `soyleremo3/basketball-agents` reposu) tek ekranda gösterir. **3B ofis:** her ekip bir oda, her ajan masasında oturan bir köpek (uyuyor / çalışıyor / bitti / takıldı / hata); köpeğe tıkla → ayrıntı.

| Sekme | Ne yapar |
|---|---|
| Ofis | Her rol bir kart: model, takvim, son iş, sıradaki iş, takıldığı yer; görev tanımı ve defteri tek tıkla; Yeni teknoloji ajanında ayrıca **Liste** (denenen, elenen, kullanılan teknolojiler) |
| Onaylar | Ajanların önemli işler için sorduğu onaylar: **Onayla / Reddet** (+ not); şeritte rozet. Telegram'dan da karar verilebilir: GitHub'a ilk ulaşan karar geçerlidir, ikincisine "zaten karar verilmiş" denir |
| Pano | İş panosu (bekleyen / yapılıyor / bitti / sonuçlar) ve **yeni görev** ekleme |
| Raporlar | Günlük, haftalık, aylık raporlar |
| Notlar | Ajanlara bilgi ver; hangi rollerin bilmesi gerektiğini seç |
| Çalıştır | Acil işte bir rolü bu PC'de `claude -p` ile **hemen çalıştır** (Claude Pro kotası); aynı anda tek ajan |

Klasörler kendiliğinden bulunur (`Masaüstü/Basketball APP/basketball-agents` ve `version6`); değilse sağ üstteki klasör düğmesinden seçilir. Görünüm açıkken 20 sn'de bir yenilenir, 5 dakikada bir `git pull` yapar; yazılan her karar/görev/not commit edilip gönderilir (internet yoksa sonraki eşitlemede).
Git testi: `npm run test:agents` (geçici repolar; aynı anda iki karar, internet yok, eşitlenen dosyalar).
Duman testi: `ATOLYE_AGENTS=<geçici ajan reposu> ATOLYE_SMOKE_PHASE=agents`.

## Güvenlik
- Electron güvenlik önerileri: `contextIsolation`, `sandbox`, sıkı CSP, uygulama sadece kendi `atolye://` protokolünden yüklenir.
- Dosya erişimi seçtiğin kasa klasörüyle sınırlı; silinen dosyalar Geri Dönüşüm Kutusu'na gider; kayıtlar atomik.
- İnternete sadece HTTP istemcisinde **sen "Gönder"e bastığında** çıkar (http/https, zaman aşımı, 5 MB yanıt sınırı); ayrıca Merkez'in git/`gh` eşitlemesi ve **Yöneticiyi çalıştır** tuşu (yalnız `api.anthropic.com`, rutin anahtarıyla).

## Geliştirme
```bash
npm install
npm run dev
npm run typecheck
npm run dist     # release/win-unpacked/Atolye.exe
```
Uçtan uca test: `ATOLYE_USER_DATA`, `ATOLYE_VAULT`, `ATOLYE_SMOKE` ortam değişkenleriyle `npx electron .`

## Lisans
Atölye açık kaynak **değildir**, tüm hakları saklıdır (© 2026 soyleremo3). Kod yalnızca okunabilir ve kişisel, ticari olmayan amaçla kendi bilgisayarında denenebilir. Ticari kullanım, yayınlama, dağıtma ve değiştirilmiş sürümleri paylaşma — **ücretsiz olsa bile** — yazılı izin olmadan yasaktır. Ayrıntılar: [LICENSE](LICENSE).
