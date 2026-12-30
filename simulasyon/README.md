# 4 DOF Robot Kol — Simülasyon + Arduino

**▶ Tarayıcıda dene: https://sudeyldz10.github.io/robotic-arm-project/** (bilgisayarda Chrome önerilir)

Klavyeyle veya kamerayla (el hareketleri) yönetilen 4 eksenli (taban, omuz, dirsek, kıskaç) bir robot kol projesi:

- **3D simülasyon** (tarayıcıda): Blender'da tasarlanmış robot, masada küçük cisimler. Cisimleri alıp yeşil alana taşıyabilirsiniz.
- **Vision ile yönetme**: Bilgisayar kamerası elinizi algılar; el hareketleriyle kol yukarı/aşağı, sola/sağa, ileri/geri gider, yumrukla kıskaç cisim tutar.
- **Arduino kodu**: Gerçek kolu Seri Monitör'den klavyeyle ya da doğrudan simülasyondan USB ile yönetir.
- **Otomatik testler**: Kinematik, Arduino kodu, 3D model ve tarayıcıda uçtan uca kullanım testleri.

![Simülasyon](testler/ekran_goruntusu.png)

---

## İçindekiler
1. [Neler var](#neler-var)
2. [İndirme ve gereksinimler](#indirme-ve-gereksinimler)
3. [Simülasyonu kullanma](#simülasyonu-kullanma)
4. [Vision ile yönetme (el hareketleri)](#vision-ile-yönetme-el-hareketleri)
5. [Göster, öğrensin](#göster-öğrensin)
6. [Sesli komut](#sesli-komut)
7. [Arduino kurulumu](#arduino-kurulumu)
8. [Simülasyon ile Arduino'yu bağlama](#simülasyon-ile-arduinoyu-bağlama)
9. [Testler](#testler)
10. [Robot modelini değiştirme (Blender)](#robot-modelini-değiştirme-blender)
11. [Teknik ayrıntılar](#teknik-ayrıntılar)
12. [Sorun giderme](#sorun-giderme)
13. [Karşılaştığımız sorunlar ve çözümleri](#karşılaştığımız-sorunlar-ve-çözümleri)
14. [Proje geçmişi: ne yaptık](#proje-geçmişi-ne-yaptık)

---

## Neler var

```
simulasyon/
├── simulasyon.html          3D simülasyon (çift tıklayıp açılır)
├── kinematik.js             Ters/düz kinematik (analitik + DH matris/Jacobian)
├── sesli_komut.js           Türkçe cümleden robot komutu çıkarma
├── el_kontrol.js            Vision: el noktalarından jest tanıma (yön, parmak sayısı, yumruk)
├── robot_model.js           Blender modeli, HTML'e gömülü hali (otomatik üretilir)
├── robot_kol.glb            Blender'dan dışa aktarılan 3D model
├── robot_kol/
│   └── robot_kol.ino        Arduino kodu
├── blender/
│   ├── robot_tasarim.py     Robotu Blender'da sıfırdan modelleyen betik
│   ├── robot_kol.blend      Blender dosyası
│   └── onizleme.png         Blender render önizlemesi
├── araclar/
│   └── model_gom.mjs        robot_kol.glb -> robot_model.js dönüştürücü
└── testler/
    ├── birim.test.mjs       Kinematik, Arduino ve model testleri
    ├── tarayici_testi.mjs   Chromium'da uçtan uca test
    ├── ses_dayaniklilik.mjs "Tüm cisimleri koy" komutunu zorlayan test
    ├── sahte_el.mjs         Testler için sentetik el noktaları
    ├── el_ornekleri.json    Gerçek el fotoğraflarından ölçülen el noktaları
    ├── arduino_mock/        Arduino kodunu bilgisayarda çalıştırmak için sahte kütüphaneler
    └── package.json
```

**Özellikler**
- Kıskaç ucu kartezyen eksenlerde hareket eder (yukarı/aşağı, sol/sağ, ileri/geri). Eklem açılarını ters kinematik hesaplar.
- Kıskaç her zaman yatay kalır (MeArm tipi kollardaki gibi).
- Hareket ivmeli ve yumuşaktır, ani sıçrama yapmaz.
- 7 küçük cisim (küp, silindir, top) tutulabilir, taşınabilir, bırakılınca düşer ve üst üste konabilir.
- Masada yön okları vardır. Cisim tutarken panel yeşil alana nasıl gidileceğini tarif eder.
- Simülasyon, Chrome/Edge üzerinden USB ile Arduino'ya bağlanır ve hareketleri gerçek kola gönderir.

---

## İndirme ve gereksinimler

### Projeyi edinme
Simülasyon tek bir klasörden oluşur. Başka bir bilgisayara taşımak için `simulasyon` klasörünü olduğu gibi kopyalayın ya da zip'leyin. `testler/node_modules` klasörünü kopyalamanıza gerek yok; test kurulumunda yeniden indirilir.

### Gerekenler

| Ne için | Gereken | İndirme |
|---|---|---|
| Simülasyon | **Google Chrome** veya **Microsoft Edge** + internet bağlantısı (3D kütüphanesi internetten yüklenir) | https://www.google.com/chrome |
| Arduino | **Arduino IDE** (2.x) | https://www.arduino.cc/en/software |
| Arduino klon kartı (CH340 çipli) | CH340 sürücüsü (macOS'un yeni sürümlerinde genelde gerekmez) | Kart satıcısının sayfası |
| Testler (isteğe bağlı) | **Node.js** 20 veya üstü, macOS'ta `clang++` (Xcode komut satırı araçları) | https://nodejs.org |
| Modeli değiştirmek (isteğe bağlı) | **Blender** 4.1 veya üstü | https://www.blender.org/download |

> Safari, simülasyonun Arduino'ya bağlanmasını (Web Serial) desteklemez. Simülasyonu Safari'de açabilirsiniz ama Arduino bağlantısı için Chrome veya Edge gerekir.

---

## Simülasyonu kullanma

`simulasyon.html` dosyasına çift tıklayın (veya Chrome'a sürükleyin). Kurulum gerekmez.

### Tuşlar

| Tuş | Görev |
|---|---|
| `W` / `S` | Yukarı / Aşağı |
| `A` / `D` (veya `←` / `→`) | Sola / Sağa |
| `R` / `F` (veya `↑` / `↓`) | İleri / Geri |
| `O` / `K` | Kıskaç aç / kapat (basılı tutun) |
| `Boşluk` | Kıskacı tamamen aç/kapat |
| `V` | Sıfırla (ev konumu) |
| `N` | Cisimleri yeniden diz |
| Fare | Sol tık sürükle: kamerayı döndür, tekerlek: yakınlaştır, sağ tık: kaydır |

Aynı komutlar paneldeki **ekran tuşlarıyla** da verilebilir.

> **Yönler robota göredir, ekrana göre değil.** Kamerayı döndürdüğünüzde masadaki "İleri (R)", "Sol (A)" gibi yazılı oklara bakın.

### Bir cismi yeşil alana taşıma
1. Kıskacı açık tutarak (`O` veya `Boşluk`) cismin üstüne gidin. Kırmızı nişan noktası kıskacın masadaki izdüşümünü gösterir.
2. `S` ile cismin ortasına kadar inin, `Boşluk` ile kapatın. Panelde "cisim tutuluyor" yazar.
3. `W` ile kaldırın. Paneldeki **yol tarifini** izleyin, örneğin "Yeşil alana: F ile geri 117 mm, A ile sola 72 mm".
4. "Alanın üstündesin" yazınca ve alan parlayınca `S` ile indirip `Boşluk` ile bırakın.

> Robotun gövdesine çok yakın (kıskaç ucu 90 mm'den yakın) bir bölgeye kol uzanamaz. Bir yandan öbür yana taşırken düz çekmek yerine önce biraz ileri gidin.

---

## Vision ile yönetme (el hareketleri)

Üst paneldeki **"Vision ile Yönet"** düğmesine basın. Chrome kamera izni ister; izin verince sağ üstte kamera görüntüsü açılır ve eliniz iskelet çizgileriyle gösterilir. El algılama Google **MediaPipe Hand Landmarker** ile tarayıcıda, gerçek zamanlı yapılır (görüntü hiçbir yere gönderilmez; ilk açılışta model internetten indirilir).

Aşağıdaki jestlerle kolu yönetin; kalibrasyon gerekmez. Yönler sizin bakış açınıza göredir (kamera görüntüsü ayna gibi). Sahneyi fareyle çevirirseniz el yönleri ekrana göre kalır; klavye tuşları masadaki okları izler.

| El hareketi | Robot |
|---|---|
| Açık el, parmaklar **yukarı** | Yukarı |
| Açık el, parmaklar **aşağı** | Aşağı |
| Açık el, parmaklar **sola** / **sağa** (yan tutulmuş el) | Sola / Sağa |
| **2 parmak** yukarı göster (işaret + orta) | İleri; tutulan cisim bırakılmaz |
| **1 parmak** yukarı göster (işaret) | Geri; tutulan cisim bırakılmaz |
| **Yumruk** yap | Cisim 4 cm'den yakınsa kol kendini üstüne hizalar, kıskaç kapanır ve cisim tutulur |
| Yumruk yapılıyken eli **kaydır** (yukarı/aşağı/sola/sağa) | Tutulan cismi o yöne taşır |
| Yeşil alanın üstünde yumruk yapıp eli **aç** | Kıskaç açılır, cisim bırakılır |
| Cisim tutulurken başka yerde açık el | Cisim düşmez; el yönü kolu yönlendirir |
| Eli çapraz tut veya kadrajdan çıkar | Dur |

- Masaya yakınken (5 cm'nin altında, elinde cisim yokken) kol el hareketleriyle daha yavaş gider; hizalamak kolaylaşır. Klavye hızı değişmez.
- Bir jestin geçerli olması için art arda 3 karede görülmesi gerekir; tek karelik titremeler yok sayılır.
- Arduino bağlıysa vision ile yapılan her hareket, klavyedeki gibi `P x,y,z,kıskaç` komutuyla gerçek kola gider.
- Klavye ve ekran tuşları vision açıkken de çalışır; ikisi birlikte kullanılabilir.
- Yumruğu kameraya **açık el gösterdikten sonra** yapın: model yumruğu tek başına bulmakta zorlanır, açık elden geçişi ise takip eder.
- En iyi sonuç için eliniz kadrajın içinde, tamamı görünür ve iyi aydınlatılmış olsun. Eşik değerleri `el_kontrol.js` başındadır (`YON_ACI`, `YATAY_ACI`, `YUMRUK_KAYMA` …).

**Örnek: cisim taşıma.** Açık elle cismin üstüne gidip aşağı indirin, yumruk yapın (cisim tutulur), yumruğu yukarı kaydırıp kaldırın, sonra yumruğu kaydırarak ya da açık elle yön göstererek yeşil alana götürün. Alanın üstünde yumruk yapıp elinizi açınca cisim bırakılır. Cismi yeşil alanın dışında bırakmak için `Boşluk` tuşunu veya "Aç" düğmesini kullanın.

**Canlı kamerayla gerçek kullanım** (5 kat hızlı; [tam hızda video](../gorseller/el_kontrol.mp4)):

![Kol el hareketleriyle cisimleri yeşil alana taşıyor](../gorseller/el_kontrol.gif)

**El fotoğraflarıyla test görüntüleri.** Fotoğraflar kamera görüntüsü yerine verildi; mor çizgiler MediaPipe'ın bulduğu noktalardır ve bütün hareketler bu algılamayla yapıldı. Görüntüler eski sürümdendir: ileri/geri o zaman eli yaklaştırıp uzaklaştırarak yapılıyordu, artık 2 ve 1 parmakla yapılır. Kol, cismin ve yeşil alanın üstüne klavyeyle götürüldü.

![El hareketleri ve robotun tepkisi](../gorseller/vision_el_hareketleri.png)

Vision açıkken kamera paneli (sahte test kamerasıyla):

![Vision kamera paneli](testler/vision_ekran_goruntusu.png)

---

## Göster, öğrensin

Kola bir işi bir kez yaptırırsınız, o da kaydedip kendi başına tekrarlar.

![Göster, öğrensin: öğretme ve tekrar](../gorseller/ogret.gif)

Tam hızda video: [ogret.mp4](../gorseller/ogret.mp4)

1. Üst panelde harekete bir ad yazıp **Kaydet**'e basın. Kol ev konumuna gider.
2. İşi el hareketleriyle, klavyeyle veya ekran tuşlarıyla yapın, sonra **Bitir**'e basın.
3. Listeden hareketi seçip **Tekrarla**'ya basın. Simülasyonda cisimler kaydın başındaki yerlerine döner ve kol işi tekrarlar. Arduino bağlıysa gerçek kol da aynı hareketi yapar.

- Tekrar sırasında **herhangi bir yön tuşu** hareketi hemen durdurur; kıskaçtaki cisim düşmez.
- Kayıtlar tarayıcıda saklanır, sayfa kapansa da silinmez. Bir kayıt en fazla 3 dakika sürer.
- Gerçek kolda cismi siz başlangıç yerine koymalısınız: kol cismi görmez, yalnızca öğrendiği yolu izler. İlk denemede kolun çevresini boş tutun.

![Öğretme adımları](../gorseller/ogret_adimlar.png)

Videoda kamera yerine el fotoğrafları verildi ve el gerçek MediaPipe algılamasıyla tanındı. Cismin ve yeşil alanın üstüne son yaklaşma klavyeyle yapıldı.

---

## Sesli komut

Klavyede **T** tuşunu (veya paneldeki 🎤 düğmesini) **basılı tutun**, "Şimdi söyleyin" yazınca komutu söyleyin, bitince bırakın. Kol cismi kendisi bulur, yolunu planlar ve taşır.

"Tüm cisimleri yeşil alana koy" komutu, gerçek mikrofonla (5 kat hızlı; [tam hızda video](../gorseller/ses_komut.mp4)):

![Sesli komutla bütün cisimler taşınıyor](../gorseller/ses_komut.gif)

| Söyleyin | Kol ne yapar |
|---|---|
| "Kırmızı küpü yeşil alana koy" | Cismi alıp yeşil alanın boş bir yerine koyar |
| "Mavi silindiri al" | Cismi tutup kaldırır |
| "Yeşil alana koy" | Elindeki cismi yeşil alana koyar |
| "Tüm cisimleri yeşil alana koy" | Bütün cisimleri sırayla taşır; uzanamadığı olursa söyler |
| "Beş santim yukarı", "sola git" | O yöne gider (söylenmezse 4 cm) |
| "Bırak", "kapat", "başa dön" | Kıskacı açar, kapatır, ev konumuna döner |
| Öğrettiğiniz hareketin adı | O hareketi tekrarlar |
| **"Dur"** | Tuşu bırakmanızı beklemeden durur, cismi düşürmez |

Renkler: kırmızı, mavi, yeşil, sarı, mor, turkuaz, pembe. Cisimler: küp, silindir, top. Anlamadığı cümlede kol hareket etmez.

- Chrome ve internet gerekir; Chrome sesi yazıya çevirmek için **Google'a gönderir**. Yalnız tuş basılıyken dinler.
- Acil durumda herhangi bir yön tuşu da kolu hemen durdurur.
- **Tanıyıcı seçimi:** Gerçek mikrofonla 18 komutta Chrome ile bilgisayarda çalışan Vosk karşılaştırıldı; ikisi de 15 bildi. Vosk yaklaşık 37 MB indirme gerektirdiği için Chrome seçildi.
- Taşıma planını zorlayan test: `testler` klasöründe `node ses_dayaniklilik.mjs 60`

---

## Arduino kurulumu

### Bağlantılar (Arduino Uno / Nano)

![Arduino ve breadboard bağlantısı](../gorseller/arduino_breadboard_baglanti.jpg)

Fotoğrafta turuncu sinyal kabloları D3, D5, D6 ve D9'dan breadboard'a gider; Arduino GND (mavi) (−) hattına, 5V (kırmızı) (+) hattına bağlı. Servolar takıldığında aşağıdaki gibi harici 5V kaynak önerilir.

| Arduino | Bağlantı |
|---|---|
| **D3** | Taban servosu sinyal (turuncu/sarı) |
| **D5** | Omuz servosu sinyal |
| **D6** | Dirsek servosu sinyal |
| **D9** | Kıskaç servosu sinyal |
| **GND** | Breadboard (−) hattı, harici güç kaynağının (−) ucuyla **ortak** |

Servoların kırmızı (+) uçları **harici 5V kaynağa** (en az 2A), kahverengi/siyah uçları (−) hatta bağlanır.

```
 Harici 5V (+) ──────── breadboard (+) ──── servo kırmızı uçları
 Harici 5V (−) ──┬───── breadboard (−) ──── servo kahverengi uçları
 Arduino GND ────┘
 Arduino D3 / D5 / D6 / D9 ──── taban / omuz / dirsek / kıskaç sinyali
 Arduino USB ──── bilgisayar
```

- **Servoları Arduino'nun 5V pininden beslemeyin.** Arduino reset atar veya zarar görebilir.
- Harici kaynağın +5V'unu Arduino'nun 5V pinine bağlamayın; aradaki tek ortak bağlantı GND olmalı.
- İsteğe bağlı: (+) ve (−) hatları arasına 470–1000 µF elektrolitik kondansatör takın (uzun bacak +). Servolar titrerse veya Arduino reset atarsa yardımcı olur.
- Kod SG90 / MG90S boyutunda küçük servolar için ayarlıdır.
- **Servolar takılı olmadan da** kod çalışır ve Seri Monitör'den test edilebilir.

### Kodu yükleme
1. Arduino IDE'de `robot_kol/robot_kol.ino` dosyasını açın.
2. **Araçlar → Kart** menüsünden kartınızı (örneğin Arduino Uno / Nano), **Araçlar → Port** menüsünden portu seçin. CH340 klon kartlarda port `wchusbserial…` veya `usbserial…` diye görünür.
3. **Yükle** (→) düğmesine basın ve "Done uploading" yazısını bekleyin.

### Seri Monitör'den klavyeyle yönetme
Seri Monitör'ü açın. Hız **9600 baud**, satır sonu **Yeni satır** olsun. Harfi yazıp Enter'a basın:

| Komut | Görev |
|---|---|
| `w` / `s` | Yukarı / aşağı 5 mm |
| `a` / `d` | Sola / sağa 5 mm |
| `r` / `f` | İleri / geri 5 mm |
| `o` / `k` | Kıskaç %10 aç / kapat |
| `v` | Sıfırla (ev konumu) |
| `?` | Durumu yazdır |

Birden fazla harf yazılabilir: `rrrr` ile kol 4 adım ileri gider. Örnek çıktı:
```
4 DOF Robot Kol hazir.
w/s yukari-asagi, a/d sol-sag, r/f ileri-geri, o/k kiskac, v sifirla, ? durum
Konum X=150 Y=0 Z=110 | Kiskac %100 | Servo: 90,90,132,90
```

### Kalibrasyon (servolar takılınca)
1. Kolu monte etmeden servoları takın ve `v` ile ev konumuna getirin (servo açıları 90°, 90°, 132°, 90°).
2. Servo kollarını ve kol parçalarını bu açılarda takın.
3. Bir eklem ters dönüyorsa `robot_kol.ino` başındaki `..._YON` değerini `-1` yapın (gerekirse `..._OFSET` değerini de ayarlayın) ve kodu yeniden yükleyin.
4. Kıskaç tam açılıp kapanmıyorsa `KISKAC_KAPALI` / `KISKAC_ACIK` açılarını değiştirin.
5. Kolunuzun ölçüleri farklıysa (`H`, `L1`, `L2`, `G`) hem `robot_kol.ino` hem `kinematik.js` içinde aynı şekilde değiştirin.

---

## Simülasyon ile Arduino'yu bağlama

1. Arduino IDE'yi **tamamen kapatın** (⌘Q). Seri Monitör açıkken port başka bir programa verilmez.
2. `simulasyon.html` dosyasını **Chrome** ile açın.
3. **"Arduino'ya bağlan (USB)"** düğmesine basın ve listeden Arduino'nun portunu seçin.
4. Düğme yeşile döner. Simülasyondaki her hareket Arduino'ya `P x,y,z,kıskaç` biçiminde gönderilir (örneğin `P150,0,110,100`). Arduino'nun RX ışığı yanıp söner.

Veri tek yönlüdür: **simülasyon → Arduino → servolar**. Seri Monitör'den yazılan komutlar simülasyonda görünmez.

---

## Testler

Proje klasöründe ilk kez çalıştırırken:
```bash
cd testler
npm install
npx playwright install chromium     # testler için başsız Chromium (~100 MB)
npm test
```

**Birim testleri (35 adet):**
- Ters kinematik → düz kinematik aynı noktayı veriyor (0.01 mm).
- Masadaki tüm cisimlere ve yeşil alana uzanılabiliyor; ulaşılamaz noktalar reddediliyor.
- DH matris yöntemi analitik çözümle tüm çalışma alanında aynı sonucu veriyor; önceki çözümden başlayınca en fazla 3 iterasyonda sonuca ulaşıyor.
- Arduino kodu bilgisayarda uyarısız derleniyor ve simülasyonla aynı açıları hesaplıyor. Tüm tuş komutları, sıfırlama, sınır uyarısı ve `P` komutu doğru çalışıyor; bozuk komutlar yok sayılıyor.
- Blender modelinin eklem hiyerarşisi ve ölçüleri kinematikle uyumlu.
- Vision jest tanıma: yukarı/aşağı/sol/sağ el yönleri, 2 parmakla ileri, 1 parmakla geri, yumrukla tutma ve taşıma, titreşim süzme. Yönler gerçek el fotoğraflarından ölçülen noktalarla da sınanır.

**Tarayıcı testleri (19 adet)** gerçek Chromium'da çalışır:
- Sayfa hatasız açılıyor ve Blender modeli yükleniyor.
- 3D modeldeki kıskaç, hesaplanan noktayla örtüşüyor.
- Her tuş doğru eksende hareket ettiriyor ve hareket yumuşak.
- Robot klavyeyle sürülüp bir cisim yeşil alana taşınıyor. Bu sırada sadece paneldeki yol tarifi takip ediliyor.
- Ekran tuşları çalışıyor.
- Sentetik el hareketleriyle kol doğru eksende gidiyor, cisim yumrukla tutulup taşınıyor ve bırakılıyor; vision açıkken klavye de çalışıyor.
- Sesli komut: söylenen cisim taşınıyor, "dur" durduruyor, yedi cismin hepsi yeşil alana konuyor.
- Göster, öğrensin: öğretilen taşıma 5 mm'den az sapmayla tekrarlanıyor, yön tuşu tekrarı durduruyor, kayıt sayfa yenilenince duruyor.
- "Vision ile Yönet" düğmesi (sahte kamerayla) kamerayı açıyor ve el algılama modeli yükleniyor.
- Test sonunda `testler/ekran_goruntusu.png` kaydediliyor.

Sadece birim testleri için: `node --test testler/birim.test.mjs`

---

## Robot modelini değiştirme (Blender)

Robot, `blender/robot_tasarim.py` betiğiyle Python'dan modellenir. Parça boyutlarını, renkleri ve detayları bu dosyada değiştirebilirsiniz. Sonra proje klasöründe şunları çalıştırın:

```bash
# 1) Modeli oluştur: robot_kol.glb, blender/robot_kol.blend ve blender/onizleme.png
/Applications/Blender.app/Contents/MacOS/Blender -b -P blender/robot_tasarim.py -- .

# 2) Modeli simülasyona göm (robot_model.js)
node araclar/model_gom.mjs
```

Modelin eklem nesneleri belirli isimlerle olmalıdır: `Govde`, `Omuz`, `Dirsek`, `Bilek`, `ParmakSol`, `ParmakSag`. Her nesnenin orijini kendi dönme ekseninde, model dinlenme pozunda (kol düz ve yatay) olmalıdır. Model yüklenemezse simülasyon otomatik olarak basit bir yedek robot gösterir.

---

## Teknik ayrıntılar

### Ölçüler (mm)
| | Değer | Açıklama |
|---|---|---|
| `H` | 70 | Masadan omuz eksenine |
| `L1` | 120 | Omuz → dirsek |
| `L2` | 120 | Dirsek → bilek |
| `G` | 60 | Bilek → kıskaç merkezi |
| Ev konumu | X 150, Y 0, Z 110 | |

Koordinatlar robota göredir: **X ileri, Y sol, Z yukarı**.

### Ters kinematik
- **Arduino:** analitik çözüm (kosinüs teoremi). Hızlıdır, Uno'da sorunsuz çalışır.
- **Simülasyon:** DH tablosu + Jacobian (sönümlü en küçük kareler). Her karede bir önceki çözümden başladığı için yaklaşık 2 iterasyonda sonuca ulaşır. Testler iki yöntemin aynı sonucu verdiğini doğrular.

| Eklem | θ | d | a | α |
|---|---|---|---|---|
| 1 Taban | yaw | H | 0 | 90° |
| 2 Omuz | a | 0 | L1 | 0 |
| 3 Dirsek | −b | 0 | L2 | 0 |
| 4 Bilek | −(θ2+θ3) | 0 | G | 0 |

Kıskacın her zaman yatay kalmasını θ4 = −(θ2+θ3) kısıtı sağlar.

### Servo açıları
`servo = OFSET + YON × eklem açısı`. Varsayılanlar: taban = 90 + yaw, omuz = a, dirsek = b, kıskaç = 30° (kapalı) … 90° (açık). Arduino servoları her 15 ms'de en fazla 1.5° hareket ettirir; böylece hareket yumuşak olur ve ani akım çekişi azalır.

### Seri protokol (9600 baud)
- Tek harf komutlar: `w s a d r f o k v ?`
- Simülasyondan gelen satır: `P<x>,<y>,<z>,<kıskaç%>\n` (tam sayı, mm ve %). Ulaşılamaz veya bozuk satırlar yok sayılır.

---

## Sorun giderme

| Belirti | Çözüm |
|---|---|
| Seri Monitör'de `⸮⸮⸮` gibi anlamsız karakterler | Hızı **9600 baud** yapın, ekranı temizleyin (çöp kutusu), RESET'e basın. |
| Yazı yarıda kesiliyor | Seri Monitör'ü kapatıp açın veya RESET'e basın. Arduino yeniden başlarken monitör yazıyı yarıda yakalayabiliyor. |
| Simülasyon "Bağlanamadı" diyor / port listede yok | Arduino IDE'yi tamamen kapatın (Seri Monitör portu tutar). USB kablosunun veri kablosu olduğundan emin olun. |
| "Bu tarayıcı Web Serial desteklemiyor" | Chrome veya Edge kullanın. |
| Kol bir yönde ilerlemiyor | Çalışma alanının sınırına gelmişsiniz (Seri Monitör'de "Ulasilamaz konum" yazar). Gövdeye çok yakın veya çok uzak bölgeler erişilemez. |
| Servolar titriyor / Arduino reset atıyor | Harici güç kaynağı en az 2A olsun, GND'ler ortak olsun. Kondansatör ekleyin. |
| Bir eklem ters dönüyor | `robot_kol.ino` içinde o eklemin `_YON` değerini `-1` yapın. |
| Simülasyonda robot basit kutulardan oluşuyor | Blender modeli yüklenememiş. `robot_model.js` dosyasının `simulasyon.html` ile aynı klasörde olduğundan emin olun. |
| "Kamera izni verilmedi" | Adres çubuğundaki kamera simgesinden izin verin. macOS'ta Sistem Ayarları → Gizlilik ve Güvenlik → Kamera'dan Chrome'a izin verin. |
| Vision el algılamıyor / yanlış yön | Elinizin tamamı kadrajda ve iyi aydınlatılmış olsun. |
| Simülasyon boş/siyah | İnternet bağlantısını kontrol edin (3D kütüphanesi CDN'den yüklenir). |

---

## Karşılaştığımız sorunlar ve çözümleri

Önce/sonra görsellerinde aynı el fotoğrafları eski ve yeni sürüme verildi.

**Hatalı ve doğru hali yan yana** (solda hatalı, sağda doğru):

![Hatalı ve doğru, yan yana video](../gorseller/hatali_dogru.gif)

Video: [hatali_dogru.mp4](../gorseller/hatali_dogru.mp4) · Ekran görüntüleri: [hatali_dogru.png](../gorseller/hatali_dogru.png). Hatalı taraf, sorunlu kod yeniden çalıştırılarak çekildi.

**1. "Sağa" hareketi "Yukarı" sanılıyordu.** Yön bilekten avuca doğru hesaplanıyordu; bilek bükülünce avuç hâlâ yukarı bakıyordu.
*Çözüm:* Yön artık parmaklardan alınıyor ve bileğin büküldüğü taraf hesaba katılıyor.

![Sağa hareketi: önce ve sonra](../gorseller/sorun_saga.png)

**2. Yumruk algılanmıyordu.** MediaPipe, üstten görünen yumruğu tek başına bulamıyor.
*Çözüm:* Önce açık el gösteriliyor, sonra yumruk yapılıyor. Model eli bir kez bulunca yumruğa geçişi takip ediyor.

![Yumruk: tek başına ve açık elden sonra](../gorseller/sorun_yumruk.png)

**3. Cisim kıskaçta takılı kalıyordu.** Yumrukken el bir an kadrajdan çıkarsa, el açılsa bile kıskaç açılmıyordu.
*Çözüm:* Program cismi tuttuğunu aklında tutuyor; el yeniden açık görününce kıskaç açılıyor.

![Kıskaç: önce ve sonra](../gorseller/sorun_kiskac.png)

**4. Sol panel ekranı daraltıyordu.**
*Çözüm:* Panel üste yatay yerleştirildi, kamera onun altına alındı. Panel robotu örtmesin diye sahne 50 piksel aşağı kaydırıldı.

![Panel: önce ve sonra](../gorseller/sorun_panel.png)

**5. Testler bazen kalıyordu.** El algılama dosyaları (~17 MB) yavaş internette 60 saniyede inmiyordu; kolun durması da sabit süreyle bekleniyordu.
*Çözüm:* İndirme süresi 180 saniyeye çıkarıldı, test artık kol gerçekten durana kadar bekliyor.

**6. "Göster, öğrensin" eklenince tuşlar üst üste bindi.** Yeni bölüm sığsın diye sütunlar daraltılınca tuş simgeleri düğmelerin üstüne taştı; bunu testler değil, çekilen video gösterdi.
*Çözüm:* Tuş sütunu genişletildi, yeni bölüm daha az yer kaplayacak şekilde düzenlendi. Panelde taşma olursa artık test hata veriyor.

![Panel tuşları: önce ve sonra](../gorseller/sorun_tuslar.png)

**7. Testler yavaş bilgisayarda kalıyordu.** Bilgisayar pilde ve güç tasarrufundayken simülasyon gerçek zamanın gerisinde kaldı, sabit süre bekleyen testler hata verdi.
*Çözüm:* Testler artık simülasyonun kendi saatine göre bekliyor.

**8. İleri/geri zordu.** Eli kameraya yaklaştırıp uzaklaştırmak zor ayarlanıyordu.
*Çözüm:* 2 parmak ileri, 1 parmak geri oldu, kalibrasyon kalktı.

**9. Cisim yeşil alana götürülürken düşüyordu.** Yumruk bir an açık görününce ya da açık elle yön gösterilince kıskaç açılıyordu.
*Çözüm:* Tutulan cisim el hareketiyle yalnız yeşil alanın üstünde bırakılıyor.

**10. İleri/geri giderken kol yana kayıyor gibi görünüyordu.** Kamera kola çapraz baktığı için düz ileri hareket ekranda sağa kayıyordu.
*Çözüm:* Kamera kolun tam arkasına alındı. İleri/geri sırasında üçüncü parmağın bir an görünmesi de artık kolu yana götürmüyor.

**11. El aşağı bakarken kol ileri/geri gidiyordu.** Aşağı sarkan elin bazı parmakları kameraya kısa göründüğü için 1-2 parmak sanılıyordu. Sahne fareyle çevrilince yönler de ekrana uymuyordu.
*Çözüm:* İleri/geri yalnız parmaklar yukarı bakarken geçerli. El yönleri artık ekrana göre.

**12. Cisme hizalanmak zordu.** Kol cismin yanından geçip gidiyor, kıskaç boş kapanıyordu.
*Çözüm:* El ile masaya yakınken kol yavaşlıyor. Yumruk yapınca yakındaki cisme kendisi hizalanıyor.

**Henüz denenmeyenler:** Bu sürümle gerçek kol. Parmaklar kadrajdan taşarsa el bazen yine bulunamıyor.

---

## Proje geçmişi: ne yaptık

1. **İlk sürüm:** Three.js ile 4 DOF kol simülasyonu, küçük cisimler, tutma/bırakma, yeşil bırakma alanı. Analitik ters kinematik içeren Arduino kodu. Seri Monitör ve Web Serial ile klavye kontrolü.
2. **Blender tasarımı:** Robot Blender 5.2'de Python betiğiyle modellendi: yuvarlatılmış kenarlar, yumuşak gölgelendirme, servo kutuları, lastik pedli parmaklar. GLB olarak dışa aktarıldı ve simülasyona gömüldü. Simülasyona ortam yansımaları, ton eşleme ve ivmeli hareket eklendi.
3. **Testler:** Arduino kodu sahte `Arduino.h` / `Servo.h` ile bilgisayarda derlenip test edildi; Playwright ile tarayıcı testleri yazıldı. Testler açılışta servoların 1° seğirmesine yol açan bir yuvarlama hatasını buldu, düzeltildi.
4. **Matris tabanlı ters kinematik (DH + Jacobian)** eklendi. İlk haliyle 8287 noktada çözüm bulamıyordu ve 77 noktada kolu geriye yatırıyordu. Adım sınırlama, açı sarma ve doğru başlangıç değeriyle düzeltildi; artık analitik çözümle tüm çalışma alanında eşleşiyor.
5. **Tuşlar yeniden düzenlendi:** W/S yukarı-aşağı, A/D sol-sağ, R/F ileri-geri, V sıfırla.
6. **Gerçek kart:** CH340 klon kartta 115200 baud'da yazılar bozulduğu için hız 9600'e düşürüldü. Kart üzerinde tüm komutlar doğrulandı.
7. **Kullanım kolaylığı:** Masaya yön okları, cisim tutarken yeşil alana yol tarifi ve alan üstündeyken parlama eklendi.
8. **Vision ile yönetme:** Kamera ve MediaPipe el algılama ile jest tanıma eklendi. Referans el fotoğraflarındaki hareketler (yukarı, aşağı, sola, sağa bakan açık el, kameraya yaklaşan el, yumruk) robot komutlarına çevrildi; yumrukla tutup taşıma ve el açınca bırakma eklendi. Klavye kontrolü aynen çalışıyor.
9. **El algılama iyileştirildi:** Yön hesabı ve kıskaç bırakma düzeltildi, gerçek el fotoğraflarıyla test eklendi, panel üste alındı. Ayrıntılar: [Karşılaştığımız sorunlar ve çözümleri](#karşılaştığımız-sorunlar-ve-çözümleri).
10. **Göster, öğrensin:** Kola bir iş bir kez gösteriliyor, kol kaydedip kendi başına tekrarlıyor.
11. **Sesli komut:** T'ye basılı tutup Türkçe söylenen cismi kol kendisi bulup taşıyor.
