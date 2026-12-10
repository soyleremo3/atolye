# Ofis v4 — Köpek v2: model, animasyon, ses (2026-12-10)

Sahip: "Köpeğin tasarımı çok kötü. Sıfırdan profesyonel, gerçekçi ve tatlı bir köpek; animasyonları da
yeniden; sesleri olsun, ayarlardan açıp kapatıp ayarlayabileyim." `ofis-v4-plan.md` ve
`ofis-v4-oda-ve-sistem.md` geçerli kalır; bu dosya köpek için onların üstüne yazar.

## 1. Görsel hedef

- **Tarz:** stilize-gerçekçi. Doğru köpek anatomisi (kafatası, burun, göğüs, dirsek ve diz açıları,
  kuyruk bağlantısı), yavru köpeğe yakın tatlı oranlar (kafa gövdeye göre biraz büyük, iri ve parlak gözler),
  yumuşak gölgelendirme. Fotogerçekçi değil, oyuncak blok da değil: sahnedeki pastel maketle uyumlu.
- **Detay:** belirgin burun ve ağız çizgisi, göz akı + iris + parlama noktası, göz kapağı (kırpma için),
  hareketli kulaklar, kaşlar (ifade için), pati yastıkları, tasma + künye (Claude turuncu, Google mavi).
  Tüy hissi: vertex renk geçişleri (sırt koyu, karın açık), yumuşak normaller, ince rim ışığı; tüy
  partikülü ya da ağır shader yok.
- **Kimlik:** tek temel model + parametrik varyantlar (kulak tipi dik/yarı/sarkık, kuyruk kıvrık/düz,
  tüy rengi + desen: düz, maske, benek, sırt lekesi). Her ana ajanın kendine ait sabit bir köpeği olur
  (aynı ajan her açılışta aynı köpek); yan ekip köpekleri ortak 3-4 varyanttan, departman renginde tasma.
- **Özgünlük:** her şey kodla ya da kendin üreterek sıfırdan yapılır. Başka oyunlardan/projelerden model,
  doku, animasyon veya ses kopyalanmaz; tanınmış bir karaktere benzetilmez.

## 2. Teknik yapı (yeni npm paketi yok)

- Model kodla kurulur: yumuşak, birleştirilmiş tek gövde geometrisi (`SkinnedMesh`) + iskelet (omurga 3,
  boyun, kafa, çene, 2 kulak, kuyruk 3-4 kemik, 4 bacak x 3 kemik, göz kapakları). Gözler ve tasma ayrı
  küçük mesh'ler. Varyantlar morph target ve vertex renkle.
- Animasyon: `THREE.AnimationMixer` + kodla üretilmiş `AnimationClip`'ler; durumlar arası `crossFadeTo`
  (0.2–0.4 sn). Kafa/göz takibi (bakış) ayrı bir katman (additive ya da kemik üstüne son düzeltme).
- İsteğe bağlı: model bir betikle `.glb` olarak üretilip `public/` altına konabilir (`GLTFLoader`
  three içinde mevcut). Dışarıdan indirilmiş model yok.
- LOD: "Hepsi" yakınlığında yan salon ve dinlenme köşesindeki köpekler basit poz güncellemesi
  (yarı kare hızında mixer), yakın planda tam detay. Gizli/ekran dışı köpeğin mixer'ı durur.
- `src/lib/office/actor/` altında: `dogModel.ts` (geometri + iskelet + varyant), `dogClips.ts`
  (klip üretimi), `dogBrain.ts` (mevcut durum makinesi yeni kliplere bağlanır), `dogLook.ts` (bakış),
  `dogAudio.ts` (ses). Eski `dogOffice.ts` (v3) hiç değişmez.

## 3. Animasyon seti

| Klip | İçerik |
|---|---|
| sleep | kıvrılmış, nefes, ara sıra rüya seğirmesi (pati/kulak), kuyruk burnun üstünde |
| wake | gözler açılır, esneme (ağız açık), öne gerinme (play-bow), silkinme |
| walk | 4 ayak doğru yürüyüş düzeni (çapraz çiftler), kafa ve kalça salınımı, kuyruk sallanır; hız yola göre |
| sit / stand | oturma ve kalkma geçişleri |
| work | sandalyede, ön patiler masada sırayla yazar, kafa ekrana eğik, ara sıra kafa yana eğme ("düşünme") |
| done | ayağa kalkar, hızlı kuyruk, bir tur dönüp zıplama, kısa havlama |
| blocked | oturur, kafa yana eğik, kaşlar kalkık, kısa sızlanma; "!" balonu |
| failed | yatar, kulaklar geride, çene patilerin üstünde |
| idle-varyasyon | etrafa bakma, kulak kaşıma, koklama, esneme, pozisyon değiştirme (rastgele, tekrar sınırlı) |
| hover | imleç köpeğin üstündeyken kameraya bakar, kulak dikilir, kuyruk sallar |
| click | kısa "selam": kafa eğme + kuyruk; tıklama zaten odayı odaklıyor |

- Geçişler asla anlık değil; yürüme yol noktaları `layout.ts`'den. Ayak kayması (foot sliding)
  görünmemeli: yürüme hızı adım uzunluğuna bağlı.
- `prefers-reduced-motion`: yürüme, dönme, zıplama yok; kısa poz geçişi (fade) + ifade değişimi.

## 4. Sesler

- **Üretim:** önce WebAudio ile koddan sentez (kısa havlama, mutlu "wuf", sızlanma, esneme, tasma
  zili, ayak sesi yok). Sonuç tatlı değilse sahibe 3-5 CC0 lisanslı aday öner (kaynak + lisans adı ile);
  sahip onaylamadan dış ses dosyası eklenmez. Eklenirse yalnız `.ogg/.mp3`, toplam ≤ 300 KB,
  `public/sounds/` içinde yerel; lisanslar `docs/sesler-lisans.md`'de.
- **Ne zaman:** iş başladı (kısa "wuf"), iş bitti (mutlu havlama), takıldı/hata (sızlanma), hover/tıklama
  (çok hafif tasma zili), uyanma esnemesi. Uyku ve yürümede ses yok.
- **Sınırlar:** yalnız ofis görünür VE pencere odaktayken çalar; aynı köpek için ≥ 10 sn, tüm ofis için
  ≥ 3 sn aralık; aynı anda en çok 1 ses; ilk açılışta 5 sn sessiz (toplu durum yüklenmesi ses yapmasın).
- **Ayarlar (Ayarlar → Ofis):** "Köpek sesleri" aç/kapat (varsayılan açık, ses %30), ses düzeyi kaydırıcı
  (0–100), olay başına aç/kapat (başladı, bitti, takıldı/hata, hover/tıklama), sessiz saatler
  (varsayılan 23:00–08:00, açılıp kapatılabilir), "Sesi dene" düğmesi. Ofis üst çubuğunda hızlı sessize alma
  düğmesi (hoparlör ikonu). Değişiklik yeniden başlatmadan uygulanır.
- **Güvenlik:** settings IPC'de yeni alanlar tür doğrulamalı (boolean; ses 0–1 arası sayıya kırpılır;
  saatler `^([01]\d|2[0-3]):[0-5]\d$`). Ses yalnız yerel/sentez; ağ yok; CSP'ye yalnız gerekiyorsa
  `media-src 'self' blob:` eklenir. AudioContext görünüm gizlenince askıya alınır, `dispose`'da kapanır.

## 5. Performans bütçesi (yeniden ölçülür)

- 21 köpek animasyonlu, 5'i çalışırken: ortalama kare ≤ 6 ms, ≤ 30 fps; pencere odakta değilken ≤ 15 fps.
- Draw call ≤ 300 (köpekler için +90'a kadar izin), üçgen ≤ 400k, doku ≤ 64 MB.
- Hiçbir köpek hareket etmiyorsa (hepsi uyuyor ve nefes animasyonu "durağan kip"te) çizim durmaya devam
  eder: uyku nefesi düşük hızda (≤ 10 fps) güncellenebilir ya da görünür hareket yoksa durur, karar ver ve
  ölç.
- Sızıntı testi: 10x tema + 10x gizle/aç + 30 durum değişimi sonrası geometri/doku/AudioContext sayıları
  başlangıca döner.

## 6. Aşamalar (her aşama sonunda dur, sahibin onayını bekle)

1. **Köpek stüdyosu:** yalnız geliştirici modunda açılan bir önizleme ekranı (ör. Ayarlar → Geliştirici →
   "Köpek stüdyosu"): döner tabla, ışık, tüm varyantlar yan yana. Çıktı: ön / yan / 3-4 açı / yakın yüz
   görüntüleri, gündüz ve gece. Animasyon yok.
2. **Animasyonlar:** stüdyoda tüm klipler + geçişler. Çıktı: her klip için kısa kayıt (GIF/WebM veya kare
   dizisi) ve yürüyüşte ayak kayması kontrolü.
3. **Ofise entegrasyon + sesler + ayarlar:** eski köpek kaldırılır (v4 içinde), yeni köpek durum
   makinesine bağlanır; ses sistemi ve ayarlar. Çıktı: ofis görüntüleri, ayarlar ekranı, ses olay testi.
4. **Cila ve sürüm:** performans ölçümleri, sızıntı testi, reduced-motion, sürüm 1.15.0 + Türkçe sürüm notu,
   `npm run dist` (yayınlama/kurulum yok).

## 7. Bitti testleri

- typecheck, build, `test:office` yeşil; yeni testler: varyant seçimi deterministik (aynı id = aynı köpek),
  her durum için doğru klip, crossfade sırasında NaN yok, flip-flop'ta klip üst üste binmiyor, ses
  sınırlayıcı (aralıklar, sessiz saatler, odak/görünürlük, ilk 5 sn), ayar doğrulama.
- Duman testi gerçek ajan reposunda; dokunulan `durum.json` birebir geri yüklenir.
- Gerçek sayılar raporlanır; `npm audit --omit=dev` temiz.
