# Kalem

Serbest çalışanlar ve küçük işletmeler için teklif, maliyet ve teslimat planlayıcı. Hesap açmanız
gerekmez, sunucu yoktur: teklifleriniz kendi tarayıcınızda kalır.

**[Canlı demoyu deneyin](https://gorkemedizozpekmezci-del.github.io/kalem/)** · [English](README.md)

![Marj gizliyken gönderilmiş bir teklif ve A4 önizlemesi](docs/hidden-margin-tr.png)

_Görüntülerdeki kişi ve firmalar uydurmadır._

## Neler yapar?

- **Teklif:** şablonlar, bölümler ve kalemler, opsiyonel kalemler, indirim, farklı KDV oranları,
  stopaj, teslimat takvimi, ödeme planı, imza bloğu
- **Canlı A4 önizleme:** PDF, ekranda gördüğünüz sayfalarla aynıdır.
- **Marj yalnızca size görünür:** iç maliyetler müşteri belgesine hiç aktarılmaz. "Marjı gizle",
  ekran paylaşırken maliyet ve marjı ekrandan da kaldırır.
- **Türkçe ve İngilizce:** arayüzün ve her teklifin dili ayrı seçilir.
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
- JSON yedekleri iç maliyetleri içerir, müşteriye göndermeyin.
- PDF alırken yazdırma penceresindeki kağıt (A4), kenar boşluğu ve ölçek ayarlarını değiştirmeyin.
- Şablonlardaki miktarlar örnektir, fiyatlar 0 gelir. Örnek şartlar hukuki tavsiye değildir.
- Kalem vergi danışmanlığı vermez; oranları mali müşavirinize sorun. KDV tevkifatı ve kur çevirme
  desteklenmez.

Hesaplama kuralları, proje yapısı ve testler için [İngilizce README](README.md) dosyasına bakın.

## Lisans

[MIT](LICENSE)
