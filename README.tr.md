# Kalem

Serbest çalışanlar ve küçük işletmeler için teklif, maliyet ve teslimat planlayıcı. Hesap açmanız
gerekmez, sunucu yoktur: teklifleriniz kendi tarayıcınızda kalır.

**[Canlı demoyu deneyin](https://gorkemedizozpekmezci-del.github.io/kalem/)** · [English](README.md)

İlk kez mi bakıyorsunuz? **Örnek verilerle keşfet** düğmesi dört uydurma teklif ekler; tek tıkla
temizlersiniz.

![Marj gizliyken gönderilmiş bir teklif ve A4 önizlemesi](docs/hidden-margin-tr.png)

![Aynı teklifin ilk sayfası Klasik, Minimal ve Kurumsal tasarımda](docs/designs.png)

| Revizyon karşılaştırma                                                              | Özet                                                                                             |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| ![Bir teklifin iki revizyonu, toplamları ve değişen kalemleri](docs/comparison.png) | ![Teklif sayıları, para birimine göre tutarlar ve onaylanan tekliflerin kârı](docs/overview.png) |

| Rehber                                                             | Müşteriye giden HTML dosyası                                                                                           |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| ![Birimler, fiyatlar ve iç maliyetlerle katalog](docs/library.png) | <img src="docs/client-file.png" width="300" alt="Telefonda HTML dosyası: bir opsiyonel kalem işaretli, toplam güncel"> |

_Görüntülerdeki kişi ve firmalar uydurmadır. İngilizce görünen ekranların Türkçesi de vardır._

## Neler yapar?

- **Teklif:** şablonlar, bölümler ve kalemler, opsiyonel kalemler, indirim, farklı KDV oranları,
  stopaj, teslimat takvimi, ödeme planı, imza bloğu
- **Canlı A4 önizleme:** PDF, ekranda gördüğünüz sayfalarla aynıdır.
- **Müşteriye etkileşimli HTML dosyası:** müşteri tek dosyayı internetsiz açar, opsiyonel kalemleri
  işaretler, yeni toplamı görür. Seçimi size kopyaladığı özetle ulaşır.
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
- **Özet:** bekleyen ve onaylanan tutarlar, kabul oranı, süresi yakında dolacak teklifler.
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
  sürüm 1, sürüm 2'nin verilerini ve yedeklerini açamaz. Geçmeden önce yedek alın.
- Örnek verileri temizlemek kendi kayıtlarınıza dokunmaz. Üzerinde çalıştığınız örnekler de siz
  işaretlemedikçe silinmez.
- Kalem e-posta göndermez. Teklifi önce "Gönderildi olarak işaretle" ile kilitleyin, böylece
  sayfalardaki "TASLAK" yazısı kalkar. Sonra "Çıktı al / Paylaş" ile PDF veya HTML dosyasını alıp
  müşterinize kendiniz iletin.
- JSON yedekleri iç maliyetleri içerir, müşteriye göndermeyin.
- HTML dosyası bağlayıcı belge değildir, herkes değiştirebilir; yanında PDF'yi de gönderin. Bazı
  e-posta servisleri `.html` eklerini engeller.
- Kendi sunucunuzda barındırırsanız HTTPS kullanın. Düz HTTP'de tarayıcı, teklif ve HTML dosyası
  oluşturmak için gereken işlevleri kapatır.
- PDF alırken yazdırma penceresindeki kağıt (A4), kenar boşluğu ve ölçek ayarlarını değiştirmeyin.
- Şablonlardaki miktarlar örnektir, fiyatlar 0 gelir. Örnek şartlar hukuki tavsiye değildir.
- Kalem vergi danışmanlığı vermez; oranları mali müşavirinize sorun. KDV tevkifatı ve kur çevirme
  desteklenmez.

Hesaplama kuralları, proje yapısı ve testler için [İngilizce README](README.md) dosyasına bakın.

## Lisans

[MIT](LICENSE)

Arayüzün yazı tipi [Plus Jakarta Sans](https://github.com/tokotype/PlusJakartaSans) uygulamayla
birlikte gelir; lisansı [SIL Open Font License 1.1](public/licenses/plus-jakarta-sans.txt).
