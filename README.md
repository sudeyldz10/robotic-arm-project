# 4-DOF Karton Robot Kol (Arduino Uno, 6× SG90)

Dönme matrislerinden (Rx/Ry/Rz → atan2) servo açısı hesaplayan, butonlu ve otomatik görevli robot kol.

![Robot kol](gorseller/robot_kol.jpg)

- **Servolar:** taban (pin 3), omuz 2 adet ters (5, 6), dirsek (9), gripper 2 çene ters (10, 11)
- **Butonlar:** taban 2/4, omuz 7/8, dirsek 12/13, gripper A0/A1, otomatik görev A2 (`INPUT_PULLUP`, diğer bacak GND'ye)
- **Görev:** 3 küpü (kırmızı, yeşil, mavi) alıp kendi hedeflerine (A, B, C) taşır.
- **Seri monitör (9600):** `j <base|shoulder|elbow|grip> <derece>` · `fk` · `home` · `task` · `stop` · `setstart` (mevcut pozu açılış pozu olarak kaydeder) · `resetstart`

## 3D simülasyon

**▶ Tarayıcıda dene: https://sudeyldz10.github.io/robotic-arm-project/** (bilgisayarda Chrome önerilir)

`simulasyon/simulasyon.html` dosyasını Chrome'da açın: Blender'da modellenmiş 4 eksenli (taban, omuz, dirsek, kıskaç) robot kolun 3D simülasyonu. Kıskaç ucu klavyeyle kartezyen eksenlerde sürülür (W/S yukarı-aşağı, A/D sol-sağ, R/F ileri-geri, O/K kıskaç, V sıfırla); masadaki küçük cisimler alınıp yeşil alana taşınır. Üst paneldeki **Vision ile Yönet** düğmesiyle kol, bilgisayar kamerasından algılanan el hareketleriyle de yönetilir (açık elin yönü: yukarı/aşağı/sola/sağa, eli yaklaştır/uzaklaştır: ileri/geri, yumruk: tut, eli aç: bırak). Simülasyon USB (Web Serial) ile Arduino'ya bağlanıp hareketleri `simulasyon/robot_kol/robot_kol.ino` yüklü gerçek kola gönderir. Ayrıntılar: [simulasyon/README.md](simulasyon/README.md).

![Simülasyon](simulasyon/testler/ekran_goruntusu.png)

El hareketleriyle yönetme (gerçek el fotoğraflarıyla test):

![El hareketleri ve robotun tepkisi](gorseller/vision_el_hareketleri.png)

**Göster, öğrensin:** Kola bir işi bir kez gösterirsiniz, kol kaydedip kendi başına tekrarlar ([ayrıntılar](simulasyon/README.md#göster-öğrensin)).

![Göster, öğrensin](gorseller/ogret.gif)

**Sesli komut:** "Kırmızı küpü yeşil alana koy" deyince kol cismi bulup taşır ([ayrıntılar](simulasyon/README.md#sesli-komut)).

![Sesli komut](gorseller/ses.gif)

Yaşadığımız sorunlar ve nasıl çözdüğümüz, önce/sonra görselleri ve [yan yana videosuyla](gorseller/hatali_dogru.mp4): [Karşılaştığımız sorunlar](simulasyon/README.md#karşılaştığımız-sorunlar-ve-çözümleri)

## Arduino ve breadboard bağlantısı (simülasyon / potansiyometre kodu)

Simülasyonla çalışan kod (`simulasyon/robot_kol/robot_kol.ino`) ve potansiyometre denemesi (`arduino/arduino.ino`) 4 servo kullanır: **taban D3, omuz D5, dirsek D6, kıskaç D9**. Turuncu sinyal kabloları breadboard'a, Arduino **5V** (kırmızı) (+) hattına, **GND** (mavi) (−) hattına gider.

![Arduino ve breadboard bağlantısı](gorseller/arduino_breadboard_baglanti.jpg)

> `src/main.cpp` farklı pin düzeni kullanır (6 servo + 9 buton, yukarıda). Hangi kodu yüklediğinize göre kabloları takın.

## Klasörler
- `src/main.cpp` – Arduino/PlatformIO kodu
- `diagram.json`, `wokwi.toml` – Wokwi devresi (PlatformIO derlemesi sonrası çalışır)
- `simulasyon/` – 3D simülasyon, Blender modeli, simülasyonla çalışan Arduino kodu (`robot_kol/robot_kol.ino`, pin 3/5/6/9) ve otomatik testler
- `arduino/arduino.ino` – potansiyometreyle kontrol denemesi: 4 servo (pin 3, 5, 6, 9), 4 pot (A0–A3); açılışta kol dik pozda bekler, bir pot çevrilince kontrol potlara geçer
- `karton_sablonlar.pdf` – 1:1 karton kesim şablonları
- `gorseller/` – README fotoğrafları (`arduino_breadboard_baglanti.jpg`: 4 servoluk güncel bağlantı)
- `arduino-denemeler/` – ilk basit denemeler (LED yakma gibi) ve ekran kayıtları

> Konum sabitleri (omuz yüksekliği, tutma noktası, küp/hedef açıları) kendi kolunun ölçüsüne göre kalibre edilmelidir.
