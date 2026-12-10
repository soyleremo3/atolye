# Ofis v4 — Oda kimlikleri ve sistem kuralları (2026-12-10)

`docs/ofis-v4-plan.md`'nin eki; ikisi birlikte bağlayıcıdır. Sahip: "Her çalışanın odası kendine has ve
profesyonel dursun; ama çalışma sistemi, optimizasyon ve güvenlik görünüşten de önemli."

## A. Profesyonel oda kuralları (hepsi için)

1. **Renk disiplini:** her oda = 1 ana renk (duvar) + 1 açık ton (ikinci duvar/halı) + ortak nötrler
   (krem zemin, açık ahşap, beyaz-gri eşya). Odada en çok 3 renk; parlak saf renk yok.
2. **Ölçek:** tüm eşyalar aynı birimle (masa yüksekliği 0.75, sandalye 0.45, kapı 2.0 ölçekli). Oyuncak gibi
   büyük ya da kaybolacak kadar küçük eşya yok.
3. **Yoğunluk:** oda başına 1 "kahraman" eşya + 2–3 yardımcı eşya + 1 duvar süsü. Boş zemin, odanın en az
   %40'ı (köpeğin yürüyeceği yol açık kalır).
4. **Ekran içeriği:** her odanın masa ekranında, o işi anlatan soyut, canvas ile çizilmiş içerik var
   (gerçek logo, marka, kişi yüzü ya da metin kopyası yok). Ajan çalışırken ekran canlanır, boştayken söner.
5. **Durum ışığı:** her odanın kapı/duvar köşesinde küçük bir durum lambası (kart rengiyle aynı):
   gri boşta, turuncu nabız çalışıyor, yeşil bitti, amber takıldı, kırmızı hata.
6. **Okunurluk:** "Hepsi" görünümünde her odanın kim olduğu 1 saniyede anlaşılmalı: kahraman eşya +
   renk + zemindeki ad yeter, kart okumaya gerek kalmamalı.

## B. Oda kimlik kartları (ana ekip)

| Oda | Renk | Kahraman eşya | Yardımcılar | Duvar | Ekran (canlıyken) |
|---|---|---|---|---|---|
| Yönetici (atriyum) | mercan + krem | geniş ada masa + büyük duvar ekranı | kanban panosu, 2 misafir koltuğu, köprü dolabı, bilgi kitaplığı | saat | iş akışı kartları kayar |
| Denetçi | gül kurusu | dosya dolabı + büyüteçli okuma lambası | kontrol listesi panosu, damga | çerçeveli çizelge | onay işaretleri tek tek dolar |
| Shoot geliştirici | lacivert-mavi | mini basket potası + top sepeti | çift monitör, kamera tripodu | saha çizimi | şut haritası noktaları belirir |
| Coach | gök mavisi | taktik tahtası (X/O çizimleri) | ıslık askısı, koni seti | antrenman takvimi | oynatılan video karesi + ilerleme çubuğu |
| Kalite kontrol | camgöbeği | test tezgâhı + büyüteç | kalkan rozeti, sunucu kutusu | yeşil/kırmızı test ızgarası | test satırları yeşile döner |
| Sosyal medya | hardal sarı | halka ışık + telefon tripodu | küçük ışık kutusu, içerik takvimi | gönderi kareleri ızgarası | telefon akışı kayar |
| Sponsorluk ve mail | şeftali-turuncu | zarf rafı + mektup kutusu | el sıkışma çerçevesi, kartvizitlik | sponsor adayları panosu | gelen kutusu satırları |
| Yayın, telif, mağaza | turkuaz | mağaza vitrini + rozet duvarı | kalkan/kilit simgesi, telefon maketi | kural listesi | mağaza sayfası kartı + onay işareti |
| Yeni teknoloji | lavanta-mor | teleskop + kitaplık | dünya küresi, devre kartı | radar çizimi | radar taraması |

**Yan salon:** tek ortak dil — açık ahşap masalar, departman renginde ince masa şeridi ve sandalye,
alçak buzlu cam bölmeler, masa başına tek ekran. Yan ajanın kimliği masa şeridi rengi + kısa ad.

## C. Çalışma sistemi (veri ve güncelleme)

1. **Tek veri yolu:** ofis yalnız mevcut snapshot'tan beslenir (`roster.json`, `roller/*/durum.json`,
   koşu olayları, Antigravity koşuları, onaylar). Ofis kendi dosya okumaz, ağ isteği atmaz, IPC kanalı eklemez.
2. **Değişiklik bazlı güncelleme:** yeni snapshot gelince yalnız durumu değişen ajan güncellenir. Tam yeniden
   kurulum yalnız yerleşim anahtarı (rol listesi, tier, departman, planned) ya da tema değişince.
3. **Sağlamlık:** bozuk/eksik `durum.json`, bilinmeyen `state`, bilinmeyen rol id, boş roster, çok uzun metin
   (500+ karakter) ofisi çökertmez: güvenli varsayılan ("—", boşta, yan salonda yeni slot).
   Bunlar için `test:office`'e testler eklenir.
4. **Süre aşımı:** 3 saatten eski "working" zaten backend'de "yarıda kaldı" olur; ofis buna güvenir, kendi
   saatini tutmaz.

## D. Performans bütçesi (ölçülür, tahmin edilmez)

- Boşta (etkileşim yok, ofis görünür): ≤ 30 fps, ana iş parçacığında kare başına ortalama ≤ 4 ms.
- Pencere odakta değilken: ≤ 15 fps. Gizliyken: 0 çizim; 30 sn sonra sahne bırakılır (mevcut).
- Sahne tamamen durağansa (ne animasyon ne kamera hareketi), çizim durur; bir şey değişince tek kare çizilir.
  (Faz 3'te karakterler nefes aldığı için 30 fps sınırı geçerli.)
- Draw call ≤ 250, üçgen ≤ 250k, doku belleği ≤ 64 MB; aynı geometri/malzeme paylaşılır, yan masalar ve
  tekrar eden eşyalar InstancedMesh.
- Kart DOM işi her karede yapılmaz: görünürlük/çakışma hesabı yalnız kamera ya da veri değişince.
- 10 kez tema değiştir + 10 kez görünüm gizle/aç sonrası WebGL bellek (renderer.info) başlangıçtaki
  değerine döner (sızıntı yok). Duman testine eklenir.
- Ölçümler (`renderer.info`, kare süresi) geliştirici modunda konsola yazılır, sahip sürümünde kapalı.

## E. Güvenlik

- Mevcut Electron tabanı korunur: `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, CSP.
  Ofis bu ayarlara dokunmaz, `eval`/`new Function`/uzak script/uzak doku yok.
- `durum.json` metinleri dışarıdan gelir sayılır: DOM'a yalnız `textContent` ya da kaçışlı HTML ile girer
  (`escHtml` tek tırnağı da kaçırmalı). Canvas'a yazılan metin de kırpılır.
- Ayarlar IPC'si: `officeV4` yalnız boolean kabul eder; başka türde değer yok sayılır. Yeni ayar alanları
  da tür doğrulamasından geçer.
- Ofis hiçbir dosyaya yazmaz, komut çalıştırmaz; "Hemen çalıştır" gibi eylemler mevcut onaylı yollardan gider.
- Yeni bağımlılık yok; `npm audit --omit=dev` yüksek/kritik bulgu göstermemeli (varsa rapor et, kendin
  yükseltme yapma).

## F. Bitti testine eklenenler

1. `test:office`: sağlamlık testleri (C.3) + oda kimlik tablosundaki 9 odanın her birinin kahraman eşyası var.
2. Duman testi: bellek sızıntı testi (D), boşta kare süresi ölçümü raporda.
3. Ekran görüntüsü: her ana odanın yakın çekimi (9 görüntü) + Hepsi/Ana/Yan, gündüz ve gece.
