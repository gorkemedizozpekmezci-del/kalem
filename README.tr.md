# Kalem

Serbest çalışanlar ve küçük işletmeler için teklif, maliyet ve teslimat planlayıcı. Hesap açmanız
gerekmez, sunucu yoktur: teklifleriniz kendi tarayıcınızda kalır.

**[Canlı demoyu deneyin](https://gorkemedizozpekmezci-del.github.io/kalem/)** · [English](README.md)

İlk kez mi bakıyorsunuz? **Örnek verilerle keşfet** düğmesi beş uydurma teklif ekler; tek tıkla
temizlersiniz.

![Marj gizliyken gönderilmiş bir teklif ve A4 önizlemesi](docs/hidden-margin-tr.png)

![Aynı teklifin ilk sayfası Klasik, Minimal ve Kurumsal tasarımda](docs/designs.png)

| Revizyon karşılaştırma                                                              | Özet                                                                              |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| ![Bir teklifin iki revizyonu, toplamları ve değişen kalemleri](docs/comparison.png) | ![Takip zamanı gelen teklif, proje takvimi ve teklif sayıları](docs/overview.png) |

| Pazarlık masası                                                                 | Sunum modu                                                                              |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| ![İndirim, kalan kâr ve opsiyonel yapılabilecek kalemler](docs/negotiation.png) | ![Tam ekran sunumda bir opsiyonel kalem işaretli, toplam güncel](docs/presentation.png) |

| Rehber                                                             | Müşteriye giden HTML dosyası                                                                                           |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| ![Birimler, fiyatlar ve iç maliyetlerle katalog](docs/library.png) | <img src="docs/client-file.png" width="300" alt="Telefonda HTML dosyası: bir opsiyonel kalem işaretli, toplam güncel"> |

| Paketler                                                            | Proje karnesi                                                            |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| ![Üç paket ve toplamları, önerilen paket seçili](docs/packages.png) | ![Tahmin edilen ve gerçekleşen süre, maliyet ve kâr](docs/scorecard.png) |

| Saat ücreti                                                           | Teklif koçu                                               |
| --------------------------------------------------------------------- | --------------------------------------------------------- |
| ![Taban saat maliyeti ve önerilen satış ücreti](docs/hourly-rate.png) | ![Düzenleyicide teklif koçunun iki ipucu](docs/coach.png) |

| Müşteri sayfası                                              | Komut paleti (`Ctrl+K`)                                           |
| ------------------------------------------------------------ | ----------------------------------------------------------------- |
| ![Bir müşterinin cari durumu ve teklifleri](docs/client.png) | ![Aramaya uyan müşteri ve teklifler tek kutuda](docs/palette.png) |

| Raporlar                                               | İmza veya kaşe                            |
| ------------------------------------------------------ | ----------------------------------------- |
| ![Rapor, yıl ve dosya biçimi seçimi](docs/reports.png) | ![Fareyle imza çizme](docs/signature.png) |

_Görüntülerdeki kişi ve firmalar uydurmadır. İngilizce görünen ekranların Türkçesi de vardır._

## Neler yapar?

- **Teklif:** şablonlar, bölümler ve kalemler, opsiyonel kalemler, indirim, farklı KDV oranları,
  stopaj, teslimat takvimi, ödeme planı, imza bloğu
- **Canlı A4 önizleme:** PDF, ekranda gördüğünüz sayfalarla aynıdır.
- **Müşteriye etkileşimli HTML dosyası:** müşteri tek dosyayı internetsiz açar, opsiyonel kalemleri
  işaretler, yeni toplamı görür. Gönderdiği yanıt kodunu Kalem okur, seçimi teklife siz uygularsınız.
- **Marj yalnızca size görünür:** iç maliyetler müşteri belgesine hiç aktarılmaz. "Maliyetleri gizle",
  ekran paylaşırken maliyet ve marjı ekrandan da kaldırır.
- **Türkçe ve İngilizce:** arayüzün ve her teklifin dili ayrı seçilir.
- **Rehber:** müşterileri ve sık kullanılan kalemleri kaydedip tekliflere tek tıkla ekleyin. Kopya
  eklenir; rehberdeki değişiklikler mevcut teklifleri etkilemez.
- **Kendi şablonlarınız:** herhangi bir teklifi fiyatlı veya fiyatsız şablon olarak kaydedin.
- **Üç belge tasarımı:** Klasik, Minimal ve Kurumsal. Tasarımı ve rengi önizlemenin hemen üstünden
  seçersiniz; yalnızca o teklif değişir.
- **Hızlı giriş:** kalemler kısa satırlardır. `Tab` ile başlık, miktar ve fiyat arasında geçer, son
  kalemin fiyatında `Enter` ile yeni kalem eklersiniz.
- **Bölüm haritası:** teklifin bölümlerine götürür ve göndermeden önce neyin eksik olduğunu söyler.
- **Revizyon karşılaştırma:** iki revizyon arasında neyin değiştiğini maliyet göstermeden listeler.
- **Özet:** bekleyen ve onaylanan tutarlar, kabul oranı, takip zamanı gelen teklifler.
- **Pazarlık masası:** indirimi veya müşterinin istediği tutarı girin; yeni toplamı, kârı ve marjı anında
  görün. İndirim yerine opsiyonel yapılabilecek kalemler de önerir. Maliyet eksikse sonucu kesinmiş gibi
  göstermez. Yalnızca size görünür; "Maliyetleri gizle" açıkken yer almaz.
- **Sunum modu:** teklifi toplantıda tam ekran gösterir, opsiyonları müşteriyle birlikte işaretlersiniz.
  Açılınca maliyetler gizlenir ve siz açana kadar gizli kalır. Seçim, siz uygulamadan teklife işlenmez.
- **Proje takvimi:** onaylı ve yanıt bekleyen projeleri zaman üzerinde gösterir. Bekleyen bir teklifi
  seçince onaylı projelerle çakışan haftaları görürsünüz. Yalnızca tarihleri karşılaştırır.
- **Takip:** 3 gündür yanıt bekleyen veya geçerliliğine en çok 3 gün kalan teklifler listede belirir. Üç
  tonda hazır mesajı kopyalar veya e-posta uygulamanızda açarsınız; Kalem kendisi bir şey göndermez.
- **Takvim dosyası (.ics):** takip, geçerlilik ve ödeme günlerini takviminize taşır. Tutarlar siz
  istemedikçe yazılmaz, tarihi belli olmayan ödemeler adıyla belirtilir ve eklenmez.
- **Paketler:** aynı işi tek teklifte iki veya üç kapsamla sunun. Müşteri paketini HTML dosyasında ya da
  sunumda seçer, yanıt kodu seçimi size taşır.
- **Tahsilat:** onaylanan teklifte ödenen aşamaları işaretleyin, kalanı görün. Müşteriye banka bilgilerinizi
  içeren bir ödeme özeti verebilirsiniz; fatura yerine geçmez.
- **Proje karnesi:** tahmin ettiğiniz süre, maliyet ve kârı gerçekleşenle karşılaştırır. Beş tamamlanmış
  işten sonra tahminlerinizin genelde ne kadar saptığını söyler. Yalnızca size görünür.
- **Saat ücreti hesaplayıcı:** hedef gelirinizden taban saat maliyetini ve satış ücretini bulur, tek tıkla
  kataloğa aktarır.
- **Teklif koçu:** "ödemenin tamamı iş sonunda" gibi 12 sabit kuralla kısa ipuçları verir. Yapay zekâ
  değildir, göndermenizi engellemez; tek tek veya tümüyle kapatabilirsiniz.
- **Müşteri sayfası:** bir müşterinin tüm tekliflerini, onaylanan, alınan ve kalan tutarları para birimi
  bazında gösterir. Emin olunamayan eski teklifler yalnızca önerilir; siz eklemeden hesaba katılmaz.
- **Raporlar (CSV):** teklif listesi, tahsilat defteri ve yalnızca size özel kârlılık raporu. Tutarlar para
  birimiyle ayrı sütunlardadır, farklı para birimleri toplanmaz.
- **İmza veya kaşe:** parmakla, kalemle ya da fareyle çizin veya görsel yükleyin. Hiçbir teklife
  kendiliğinden eklenmez; "İmzamı ekle" ile tek tek eklersiniz. Yalnızca A4 belgede ve PDF'te görünür.
- **Komut paleti:** `Ctrl+K` (Mac'te `Cmd+K`) veya üstteki **Ara** ile teklif, müşteri, kalem, şablon ve
  komutları tek kutudan bulun. `cinar` yazınca "Çınar" da çıkar. Maliyetler gizliyken iç ekranlar
  listelenmez.
- **Yedek hatırlatması:** bir haftalık çalışmadan sonra hiç yedek yoksa veya son yedek 30 günden eskiyse
  hatırlatır; "Şimdi değil" bir hafta erteler.
- **Revizyon, durum ve yedek:** gönderilen teklif kilitlenir, değişiklik için yeni revizyon açılır.

## Çalıştırma

Node.js 22.13 veya daha yenisi gerekir.

```sh
npm install
npm run dev
```

## Bilmeniz gerekenler

- Teklifler tek bir tarayıcı profilinde saklanır. Site verilerini silerseniz teklifler de silinir;
  düzenli olarak yedek alın.
- **1.x sürümünden geçiş:** eski teklifleriniz ve yedekleriniz değişmeden açılır. Geri dönüş yoktur:
  sürüm 1, sonraki sürümlerin verilerini ve yedeklerini açamaz. Geçmeden önce yedek alın.
- **2.x ve 3.x sürümlerinden geçiş:** teklifleriniz, yedekleriniz ve gönderdiğiniz HTML dosyalarının yanıt
  kodları çalışmaya devam eder. Geri dönüş yoktur: sürüm 3, sürüm 4'ün verilerini ve yedeklerini açamaz.
  Geçmeden önce yedek alın.
- **4.x sürümünden geçiş:** teklifleriniz, müşterileriniz, ödemeleriniz, yedekleriniz ve gönderdiğiniz
  dosyaların yanıt kodları çalışmaya devam eder; imzasız tekliflerin PDF'i aynı kalır. **Geri dönüş
  yoktur:** sürüm 4, sürüm 5'in verilerini ve yedeklerini açamaz. Geçmeden önce yedek alın.
- Eklenen imza yalnızca bir görseldir, **nitelikli elektronik imza yerine geçmez**. Yüklediğiniz fotoğrafın
  arka planı silinmez.
- Raporu indirirken programınıza uyan biçimi seçin: _Türkçe Excel_ noktalı virgül ve `1234,56`,
  _Uluslararası_ virgül ve `1234.56` kullanır. Yanlış biçimde sütunlar tek sütunda toplanabilir; bu durumda
  diğerini indirin. Formül gibi başlayan metinlerin önüne güvenlik için kesme işareti (`'`) konur.
  Uluslararası biçim gerçek Excel'de denenmedi.
- Yedek hatırlatması dosyanın tarayıcıya verildiğini bilir, kaydedip kaydetmediğinizi bilmez.
- Örnek verileri temizlemek kendi kayıtlarınıza dokunmaz. Üzerinde çalıştığınız örnekler de siz
  işaretlemedikçe silinmez.
- Kalem e-posta göndermez. Teklifi önce "Gönderildi olarak işaretle" ile kilitleyin, böylece
  sayfalardaki "TASLAK" yazısı kalkar. Sonra "Çıktı al / Paylaş" ile PDF veya HTML dosyasını alıp
  müşterinize kendiniz iletin.
- Müşteriniz HTML dosyasında kabul eder veya değişiklik ister, çıkan yanıt kodlu metni size gönderir.
  Mesajı "Yanıtı işle" ile yapıştırın: teklif gönderdiğiniz hâliyle kabul edildiyse onaylanır, değilse
  seçimlerle yeni bir revizyon taslağı açılır. Kod kimin yanıtladığını kanıtlamaz, imza yerine geçmez.
  Taslakken veya sürüm 3'ten önce indirilen dosyalarda kod yoktur.
- JSON yedekleri iç maliyetleri, ödemeleri ve banka bilgilerinizi içerir, müşteriye göndermeyin.
- IBAN yalnızca yazım hatasına karşı denetlenir; hesabın var olup olmadığı bilinmez.
- HTML dosyası bağlayıcı belge değildir, herkes değiştirebilir; yanında PDF'yi de gönderin. Bazı
  e-posta servisleri `.html` eklerini engeller.
- Kendi sunucunuzda barındırırsanız HTTPS kullanın. Düz HTTP'de tarayıcı, teklif ve HTML dosyası
  oluşturmak için gereken işlevleri kapatır.
- Chrome, Edge, Firefox ve WebKit (Safari'nin motoru) ile otomatik olarak test edilir. Safari'nin kendisi,
  gerçek telefonlar, kalemler ve ekran okuyucular denenmedi.
- PDF'yi Chrome veya Edge ile almanız önerilir; Firefox ve Safari'nin PDF'leri test edilmedi.
- PDF alırken yazdırma penceresindeki kağıt (A4), kenar boşluğu ve ölçek ayarlarını değiştirmeyin.
- Şablonlardaki miktarlar örnektir, fiyatlar 0 gelir. Örnek şartlar hukuki tavsiye değildir.
- Kalem vergi danışmanlığı vermez; oranları mali müşavirinize sorun. KDV tevkifatı ve kur çevirme
  desteklenmez.

Sürüm 5 planlanan son sürümdür.

Hesaplama kuralları, proje yapısı ve testler için [İngilizce README](README.md) dosyasına bakın.

## Lisans

[MIT](LICENSE)

Arayüzün yazı tipi [Plus Jakarta Sans](https://github.com/tokotype/PlusJakartaSans) uygulamayla
birlikte gelir; lisansı [SIL Open Font License 1.1](public/licenses/plus-jakarta-sans.txt).
