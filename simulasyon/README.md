# Karton Robot Kol — 3D Simülasyon + Arduino

Repodaki karton / dondurma çubuğu robot kolun ([ana README](../README.md), `src/main.cpp`) tarayıcıda çalışan 3D simülasyonu:

- **3D simülasyon**: Blender'da modellenmiş kol (karton taban, çift çubuk üst kol, 6 adet SG90), masada 3 küp (kırmızı, yeşil, mavi) ve hedefleri (A, B, C). Ölçüler, eklem sınırları ve servo açıları `src/main.cpp` ile aynı.
- **Kontrol**: Kıskaç ucunu klavyeyle kartezyen eksenlerde sürme (ters kinematik), breadboard'daki butonlarla aynı işi yapan eklem butonları ve `main.cpp`'deki otomatik görevin aynısı.
- **Arduino kodu** (`robot_kol/robot_kol.ino`): Gerçek kolu Seri Monitör'den klavyeyle ya da doğrudan simülasyondan USB ile yönetir. Pinler `main.cpp` ile aynı.
- **Otomatik testler**: Kinematik, Arduino kodu, 3D model ve tarayıcıda uçtan uca kullanım testleri.

![Simülasyon](testler/ekran_goruntusu.png)

---

## İçindekiler
1. [Neler var](#neler-var)
2. [Gerekenler](#gerekenler)
3. [Simülasyonu kullanma](#simülasyonu-kullanma)
4. [Arduino kurulumu](#arduino-kurulumu)
5. [Simülasyon ile Arduino'yu bağlama](#simülasyon-ile-arduinoyu-bağlama)
6. [Testler](#testler)
7. [Robot modelini değiştirme (Blender)](#robot-modelini-değiştirme-blender)
8. [Teknik ayrıntılar](#teknik-ayrıntılar)
9. [Sorun giderme](#sorun-giderme)

---

## Neler var

```
simulasyon/
├── simulasyon.html          3D simülasyon (çift tıklayıp açılır)
├── kinematik.js             Düz/ters kinematik (main.cpp ile aynı formüller + dönme matrisleri)
├── robot_model.js           Blender modeli, HTML'e gömülü hali (otomatik üretilir)
├── robot_kol.glb            Blender'dan dışa aktarılan 3D model
├── robot_kol/
│   └── robot_kol.ino        Simülasyonla / Seri Monitör'le çalışan Arduino kodu
├── blender/
│   ├── robot_tasarim.py     Kolu Blender'da sıfırdan modelleyen betik
│   ├── robot_kol.blend      Blender dosyası
│   └── onizleme.png         Blender render önizlemesi
├── araclar/
│   └── model_gom.mjs        robot_kol.glb -> robot_model.js dönüştürücü
└── testler/
    ├── birim.test.mjs       Kinematik, Arduino ve model testleri
    ├── tarayici_testi.mjs   Chromium'da uçtan uca test
    ├── arduino_mock/        Arduino kodunu bilgisayarda çalıştırmak için sahte kütüphaneler
    └── package.json
```

**Özellikler**
- Kıskaç ucu kartezyen eksenlerde hareket eder (yukarı/aşağı, sol/sağ, ileri/geri). Eklem açılarını ters kinematik hesaplar.
- Eklem butonları breadboard'daki 8 butonla aynı işi yapar: basılı tutulan eklem `main.cpp`'deki hızla döner.
- **Otomatik görev** `main.cpp`'deki adımların aynısıdır: üç küpü sırayla alıp kendi hedeflerine (A, B, C) taşır, sonra açılış pozuna döner.
- Servolar Arduino'daki gibi en fazla 100°/s döner; hareket yumuşaktır, ani sıçrama yapmaz.
- Küpler tutulabilir, taşınabilir, bırakılınca düşer ve üst üste konabilir. Doğru hedefe konan küpün hedefinde ✓ işareti çıkar.
- Küp tutarken panel hedefe nasıl gidileceğini tarif eder (önce tabanı döndür, sonra ince ayar).
- Simülasyon Chrome/Edge üzerinden USB ile Arduino'ya bağlanır ve eklem açılarını gerçek kola gönderir.

---

## Gerekenler

| Ne için | Gereken | İndirme |
|---|---|---|
| Simülasyon | **Google Chrome** veya **Microsoft Edge** + internet bağlantısı (3D kütüphanesi internetten yüklenir) | https://www.google.com/chrome |
| Arduino | **Arduino IDE** (2.x) | https://www.arduino.cc/en/software |
| Testler (isteğe bağlı) | **Node.js** 20 veya üstü, macOS'ta `clang++` (Xcode komut satırı araçları) | https://nodejs.org |
| Modeli değiştirmek (isteğe bağlı) | **Blender** 4.1 veya üstü | https://www.blender.org/download |

> Safari, simülasyonun Arduino'ya bağlanmasını (Web Serial) desteklemez. Simülasyonu Safari'de açabilirsiniz ama Arduino bağlantısı için Chrome veya Edge gerekir.

---

## Simülasyonu kullanma

`simulasyon.html` dosyasına çift tıklayın (veya Chrome'a sürükleyin). Kurulum gerekmez.

### Kıskaç ucunu sürme (kartezyen)

| Tuş | Görev |
|---|---|
| `W` / `S` | Yukarı / Aşağı |
| `A` / `D` (veya `←` / `→`) | Sola / Sağa |
| `R` / `F` (veya `↑` / `↓`) | İleri / Geri |
| `O` / `K` | Kıskaç aç / kapat (basılı tutun) |
| `Boşluk` | Kıskacı aç (30°) / kapat |
| `T` | Otomatik görevi başlat / durdur |
| `V` | Sıfırla (açılış pozu: üst kol dik, ön kol yatay, kıskaç kapalı) |
| `N` | Küpleri başlangıç yerlerine diz |
| Fare | Sol tık sürükle: kamerayı döndür, tekerlek: yakınlaştır, sağ tık: kaydır |

### Eklem butonları (breadboard'daki gibi)

| Tuş | Ekran butonu | Gerçek koldaki buton |
|---|---|---|
| `1` / `2` | Taban sol / sağ | pin 2 / pin 4 |
| `3` / `4` | Omuz ileri / geri | pin 7 / pin 8 |
| `5` / `6` | Dirsek aşağı / yukarı | pin 12 / pin 13 |
| `7` / `8` | Gripper aç / kapat | A0 / A1 |
| `T` | Otomatik görev | A2 |

Herhangi bir hareket tuşuna basmak otomatik görevi durdurur (`main.cpp`'deki gibi).

> **Yönler robota göredir, ekrana göre değil.** Kamerayı döndürdüğünüzde masadaki "İleri (R)", "Sol (A)" gibi yazılı oklara bakın.

### Bir küpü hedefine taşıma
1. Kıskacı açıp (`Boşluk`) küpün üstüne gidin. Kırmızı nişan noktası kıskacın masadaki izdüşümünü gösterir.
2. `S` ile küpün ortasına kadar inin, `Boşluk` ile kapatın. Panelde "küp tutuluyor" yazar.
3. `W` ile kaldırın. Paneldeki **yol tarifini** izleyin, örneğin "Hedef A: 1 ile tabanı sola 125° döndür". Tabanı döndürmek kıskacın yüksekliğini ve uzaklığını değiştirmez, bu yüzden en güvenli yol budur.
4. "A hedefinin üstündesin" yazınca `S` ile indirip `Boşluk` ile bırakın. Hedefte ✓ çıkar.

> Kol kısa olduğu için (tutma noktası en fazla ~175 mm uzağa gider) karton tabanın üstüne ve gövdenin hemen yanına uzanamaz. Bir yandan öbür yana taşırken düz çekmek yerine tabanı döndürün.

---

## Arduino kurulumu

### Bağlantılar (Arduino Uno) — `src/main.cpp` ile aynı

| Arduino | Bağlantı |
|---|---|
| **D3** | Taban servosu sinyal |
| **D5**, **D6** | Omuz servoları sinyal (ikinci servo ters döner) |
| **D9** | Dirsek servosu sinyal |
| **D10**, **D11** | Kıskaç servoları sinyal (iki çene, ters) |
| **GND** | Breadboard (−) hattı, harici güç kaynağının (−) ucuyla **ortak** |

Butonlar bu kodda kullanılmaz; takılı kalabilirler. Güç bağlantısı için ana README'deki "Güç rayları" bölümüne bakın. 6 servo birlikte çok akım çektiği için harici 5V (en az 2A) kaynak önerilir.

### Kodu yükleme
1. Arduino IDE'de `simulasyon/robot_kol/robot_kol.ino` dosyasını açın.
2. **Araçlar → Kart** menüsünden kartınızı, **Araçlar → Port** menüsünden portu seçin.
3. **Yükle** (→) düğmesine basın.

> Butonlu ve otomatik görevli ana kod `src/main.cpp`'dir. Simülasyondan kontrol için bu dosyayı, butonlarla kullanmak için ana kodu yükleyin.

### Seri Monitör'den klavyeyle yönetme
Seri Monitör'ü açın. Hız **9600 baud**, satır sonu **Yeni satır** olsun. Harfi yazıp Enter'a basın:

| Komut | Görev |
|---|---|
| `w` / `s` | Yukarı / aşağı 5 mm |
| `a` / `d` | Sola / sağa 5 mm |
| `r` / `f` | İleri / geri 5 mm |
| `o` / `k` | Kıskaç 5° aç / kapat |
| `v` | Sıfırla (açılış pozu) |
| `?` | Durumu yazdır |

Birden fazla harf yazılabilir: `rrrr` ile kol 4 adım ileri gider. Örnek çıktı:
```
Karton robot kol hazir.
w/s yukari-asagi, a/d sol-sag, r/f ileri-geri, o/k kiskac, v sifirla, ? durum
Konum X=115 Y=0 Z=143 | Eklem 0,0,0 | Kiskac 0 | Servo: 90,90,90,90
```

---

## Simülasyon ile Arduino'yu bağlama

1. Arduino IDE'yi **tamamen kapatın** (⌘Q). Seri Monitör açıkken port başka bir programa verilmez.
2. `simulasyon.html` dosyasını **Chrome** ile açın.
3. **"Arduino'ya bağlan (USB)"** düğmesine basın ve listeden Arduino'nun portunu seçin.
4. Düğme yeşile döner. Simülasyondaki her hareket (klavye, eklem butonları, otomatik görev) Arduino'ya `J taban,omuz,dirsek,kıskaç` biçiminde gönderilir (örneğin `J-40,62,-2,30`).

Veri tek yönlüdür: **simülasyon → Arduino → servolar**.

---

## Testler

`simulasyon` klasöründe ilk kez çalıştırırken:
```bash
cd testler
npm install
npx playwright install chromium     # testler için başsız Chromium (~100 MB)
npm test
```

**Birim testleri (20 adet):**
- Ölçüler, eklem sınırları ve pinler `src/main.cpp` dosyasından okunup karşılaştırılıyor.
- Düz kinematik `main.cpp`'deki formülle ve dönme matrisleriyle (Rz·Ry·Ry) aynı sonucu veriyor.
- Ters kinematik → düz kinematik aynı noktayı veriyor (0.01 mm); açılar hep sınırlar içinde.
- Görevdeki tüm küplere ve hedeflere uzanılabiliyor; ulaşılamaz noktalar (masa, karton taban, robotun arkası) reddediliyor.
- 2 mm adımlarla gezerken eklemler sıçramıyor.
- Arduino kodu bilgisayarda uyarısız derleniyor ve simülasyonla aynı açıları hesaplıyor. Pinler, açılış pozu, tuş komutları, kıskaç, sıfırlama, sınır uyarısı, `J` ve `P` komutları doğru çalışıyor; bozuk komutlar yok sayılıyor.
- Blender modelinin eklem hiyerarşisi ve ölçüleri kinematikle uyumlu.

**Tarayıcı testleri (13 adet)** gerçek Chromium'da çalışır:
- Sayfa hatasız açılıyor ve Blender modeli yükleniyor.
- 3D modeldeki kıskaç, hesaplanan noktayla örtüşüyor.
- Her tuş doğru eksende hareket ettiriyor, hareket yumuşak.
- Eklem tuşları ve ekran butonları çalışıyor.
- Kırmızı küp klavyeyle alınıp sadece paneldeki yol tarifi izlenerek A hedefine bırakılıyor.
- Otomatik görev üç küpü de hedefine taşıyor; elle müdahale görevi durduruyor.
- Test sonunda `testler/ekran_goruntusu.png` kaydediliyor.

Sadece birim testleri için: `node --test testler/birim.test.mjs`

---

## Robot modelini değiştirme (Blender)

Kol `blender/robot_tasarim.py` betiğiyle Python'dan modellenir. Parça boyutlarını ve renkleri bu dosyada değiştirebilirsiniz. Sonra `simulasyon` klasöründe:

```bash
# 1) Modeli oluştur: robot_kol.glb, blender/robot_kol.blend ve blender/onizleme.png
/Applications/Blender.app/Contents/MacOS/Blender -b -P blender/robot_tasarim.py -- .

# 2) Modeli simülasyona göm (robot_model.js)
node araclar/model_gom.mjs
```

Eklem nesneleri şu isimlerde olmalıdır: `Govde`, `Omuz`, `Dirsek`, `ParmakSol`, `ParmakSag`. Her nesnenin orijini kendi dönme ekseninde, model açılış pozunda (üst kol dik, ön kol yatay, kıskaç kapalı) olmalıdır. Model yüklenemezse simülasyon basit bir yedek kol gösterir.

---

## Teknik ayrıntılar

### Ölçüler (mm) — `src/main.cpp` ile aynı
| | Değer | Açıklama |
|---|---|---|
| `H` | 71 | Masadan omuz eksenine (`PIVOT_H`) |
| `L1` | 60 | Omuz → dirsek (üst kol) |
| `GX` | 115 | Tutma noktası, ön kol boyunca (`GRIP_X`) |
| `GZ` | 11.5 | Tutma noktası, ön kol düzleminin üstünde (`GRIP_Z`) |
| Açılış pozu | X 115, Y 0, Z 142.5 | Tüm eklemler 0°, servolar 90° |
| Küpler | 10 mm, r = 120 | Kırmızı −70° → A 55°, yeşil −40° → B 85°, mavi −10° → C 25° |

Koordinatlar robota göredir: **X ileri, Y sol, Z yukarı**.

### Eklemler
| Eklem | Eksen | Sınır | 0° | + yön | Servo |
|---|---|---|---|---|---|
| Taban | Rz | −90 … 90 | ileri | sola | pin 3 |
| Omuz | Ry | −60 … 80 | üst kol dik | öne | pin 5 + 6 (ters) |
| Dirsek | Ry | −80 … 80 | ön kol yatay | aşağı | pin 9 |
| Kıskaç | Rz | 0 … 60 | kapalı | açık | pin 10 + 11 (ters) |

Servo açısı = 90 + eklem açısı; ikiz servo = 180 − servo açısı (`main.cpp`'deki gibi).

### Kinematik
Düz kinematik (`main.cpp` `gripPlanar`):
```
r = L1·sin(omuz) + GX·cos(omuz+dirsek) + GZ·sin(omuz+dirsek)
z = H + L1·cos(omuz) − GX·sin(omuz+dirsek) + GZ·cos(omuz+dirsek)
x = r·cos(taban),  y = r·sin(taban)
```
Aynı sonuç dönme matrisleriyle: `T = Rz(taban) · Öteleme(0,0,H) · Ry(omuz) · Öteleme(0,0,L1) · Ry(dirsek)`, tutma noktası `T · (GX, 0, GZ)`.

Ters kinematik analitiktir: tutma noktası dirsekten `√(GX² + GZ²)` uzakta olduğu için kol iki parçalı düzlemsel kol gibi çözülür (kosinüs teoremi). İki çözüm (dirsek yukarı / aşağı) varsa önceki açılara yakın olanı seçilir; böylece kol bir çözümden ötekine sıçramaz. `main.cpp` aynı hedefleri ızgara aramasıyla bulur; testler iki yöntemin aynı noktaya gittiğini doğrular.

### Seri protokol (9600 baud)
- Tek harf komutlar: `w s a d r f o k v ?`
- Simülasyondan gelen satır: `J<taban>,<omuz>,<dirsek>,<kıskaç>\n` (tam sayı, derece). Sınır dışı veya bozuk satırlar yok sayılır.
- Kartezyen satır da kabul edilir: `P<x>,<y>,<z>,<kıskaç>\n` (mm ve derece).

---

## Sorun giderme

| Belirti | Çözüm |
|---|---|
| Seri Monitör'de `⸮⸮⸮` gibi anlamsız karakterler | Hızı **9600 baud** yapın, RESET'e basın. |
| Simülasyon "Bağlanamadı" diyor / port listede yok | Arduino IDE'yi tamamen kapatın (Seri Monitör portu tutar). USB kablosunun veri kablosu olduğundan emin olun. |
| "Bu tarayıcı Web Serial desteklemiyor" | Chrome veya Edge kullanın. |
| Kol bir yönde ilerlemiyor | Çalışma alanının sınırına gelmişsiniz (Seri Monitör'de "Ulasilamaz konum" yazar). Gövdeye çok yakın, tabanın üstü veya çok uzak bölgeler erişilemez. |
| Servolar titriyor / Arduino reset atıyor | Harici güç kaynağı en az 2A olsun, GND'ler ortak olsun. |
| Bir eklem ters dönüyor | Servo kolunu söküp açılış pozunda (servo 90°) yeniden takın; gerekirse `robot_kol.ino` ve `main.cpp`'de o eklemin yönünü değiştirin. |
| Simülasyonda kol basit kutulardan oluşuyor | Blender modeli yüklenememiş. `robot_model.js` dosyasının `simulasyon.html` ile aynı klasörde olduğundan emin olun. |
| Simülasyon boş/siyah | İnternet bağlantısını kontrol edin (3D kütüphanesi CDN'den yüklenir). |
