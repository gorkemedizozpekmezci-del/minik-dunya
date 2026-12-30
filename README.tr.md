# Minik Dünya

Tarayıcında yaşayan küçük bir doğa. **[Dünyayı aç](https://gorkemedizozpekmezci-del.github.io/minik-dunya/)** · [English](README.md) | Türkçe

Tavşanlar ve geyikler ot arar, tilkiler ve kurtlar avlanır, aileler büyür, sürüler bir arada kalır. Sen
izlersin, tek bir hayvanın bütün hayatını takip edersin ya da haritayı değiştirip ne olacağına bakarsın.

![Göl kıyısında tavşanlar ve geyikler, izlenen tavşanın kartı](docs/world-tr.png)

- **Kendi kararını veren hayvanlar.** Yerler, içerler, uyurlar, avlanırlar, kaçarlar, eş bulup yavru
  büyütürler.
- **Dört hazır dünya:** göl kıyısı, orman, adalar ve hayvanların zamanla geldiği boş bir arazi.
- **Fırçalar:** göl, orman, çalı, kumsal ve kaya çizer, hayvan bırakır veya kaldırırsın. Geri alabilirsin.
- **Yağmur, kuraklık ve yangın.** Yangın suda, kumda ve kayada durur, hayvanlar ondan kaçar, yağmur söndürür.
- **Dünya günlüğü:** doğumlar, kayıplar, yangınlar ve gelenler. Bir kayda tıklarsan harita oraya gider.
- **Nüfus grafiği:** ilk günden bugüne. Yanında altı doğa ayarı.
- **Dünyaların kaydedilir:** sen oynarken kendiliğinden. Dosyaya indirebilir, bağlantıyla paylaşabilirsin.
- **Türkçe ve İngilizce;** bilgisayarda ve telefonda, fareyle, dokunarak veya klavyeyle.

![Kuraklıkta orman yangını, çizilen gölde duruyor; yanda dünya günlüğü](docs/fire-tr.png)

| Türler nasıl değişti, doğa ayarları                                     | Telefonda                                                                                |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| ![Adalar haritasında nüfus grafiği ve doğa ayarları](docs/chart-tr.png) | <img src="docs/phone-tr.png" width="220" alt="Dar ekranda izlenen tavşan ve ne yaptığı"> |

## Kontroller

| Ne yapmak istiyorsun?            | Fare                               | Dokunmatik                        | Klavye, harita seçiliyken       |
| -------------------------------- | ---------------------------------- | --------------------------------- | ------------------------------- |
| Haritayı gezdirmek               | Sürükle                            | Sürükle                           | Ok tuşları                      |
| Yakınlaştırmak                   | Tekerlek                           | İki parmak                        | `+` ve `-`                      |
| Bir hayvanı izlemek              | Tıkla                              | Dokun                             | `N`, önceki için `Shift+N`      |
| Durdurmak                        | Düğme                              | Düğme                             | Boşluk                          |
| Fırçayla boyamak                 | Sürükle; sağ tuş haritayı kaydırır | Sürükle; iki parmak yakınlaştırır | Ok tuşları, `Enter`, `Shift`+ok |
| Fırça darbesini geri almak       | Düğme                              | Düğme                             | `Ctrl+Z`                        |
| Fırçayı bırakmak, panel kapatmak | Düğme                              | Düğme                             | `Escape`                        |

## Kayıt ve paylaşım

- **Tarayıcıda:** açık dünya on saniyede bir ve sayfadan ayrılırken kaydedilir. 40 dünyaya yer var. Yirmi
  saniye dolmadan, hiçbir şeyini değiştirmeden bıraktığın dünya saklanmaz.
- **Dosya olarak:** dünyanın o anki eksiksiz hâli, hayvanlara verdiğin adlarla. Yedeğin budur.
- **Bağlantı olarak:** yalnızca dünyanın başlangıcı: haritası, tohumu ve ayarları. Aynı bağlantı herkeste aynı
  dünyayı başlatır. Haritaya çizim yaptıysan, istersen şimdiki hâlini paylaşabilirsin.

Geri alma, dünya kapanınca biter: yeniden açtığında önceki darbeler geri alınamaz.

## Gizlilik

Hesap, sunucu ve izleme yok; uygulama başka hiçbir yerden bir şey yüklemez. Dünyaların tarayıcında kalır.
Bağlantıdaki dünya, adresin `#` işaretinden sonraki bölümündedir; tarayıcılar bu bölümü sunucuya göndermez.

## Sınırlar

- Bu, basitleştirilmiş bir modeldir. Gerçek doğayı tahmin etmez. Oyundaki bir yıl bir dakika sürer.
- Bir tür yok olabilir. Birer saatlik 80 dünyanın otomatik denetiminde bütün türler 77 dünyada yaşamayı
  sürdürdü.
- Bir dünyada en fazla 600 hayvan yaşar.
- Tarayıcının verilerini silersen dünyaların da gider. Safari gibi bazı tarayıcılar, bir sayfaya uzun süre
  girmediğinde verilerini kendisi silebilir. Sevdiğin dünyaları dosyaya indir.
- Testler Chrome, Edge, Firefox ve Safari'nin motoru olan WebKit'te çalışır. Uygulama gerçek telefonlarda,
  Safari'nin kendisinde ve gerçek ekran okuyucularla denenmedi.

## Geliştirme

Node.js 22.18 veya daha yenisi gerekir.

    npm install
    npm run dev

| Komut                                  | Ne yapar?                                                     |
| -------------------------------------- | ------------------------------------------------------------- |
| `npm test`                             | Birim ve özellik testleri                                     |
| `npm run test:balance`                 | Bütün türler yaşıyor mu? `--seeds`, `--minutes`, `--disaster` |
| `npm run test:e2e -- --project=chrome` | Yayın derlemesini tarayıcıda dener                            |
| `npm run lint` / `npm run typecheck`   | Kod denetimi; motorda `Math.random` ve tarih kullanılamaz     |

Testler `edge`, `firefox` ve `webkit` ile de çalışır. Son ikisi önce indirilmelidir:
`npx playwright install firefox webkit`.

Klasörlerin ve motorun açıklaması [İngilizce README](README.md#development) içinde.

## Lisans

[MIT](LICENSE). Yazı tipleri SIL Open Font License altındadır, bkz. `public/licenses`.
