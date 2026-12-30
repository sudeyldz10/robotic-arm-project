# 4 DOF Robot Kol Simülasyonu

**▶ Tarayıcıda dene: https://sudeyldz10.github.io/robotic-arm-project/** (bilgisayarda Chrome önerilir)

`simulasyon/simulasyon.html` dosyasını Chrome'da açın: Blender'da modellenmiş 4 eksenli (taban, omuz, dirsek, kıskaç) robot kolun 3D simülasyonu. Kıskaç ucu klavyeyle kartezyen eksenlerde sürülür (W/S yukarı-aşağı, A/D sol-sağ, R/F ileri-geri, O/K kıskaç, V sıfırla); masadaki küçük cisimler alınıp yeşil alana taşınır. Üst paneldeki **Vision ile Yönet** düğmesiyle kol, bilgisayar kamerasından algılanan el hareketleriyle de yönetilir (açık elin yönü: yukarı/aşağı/sola/sağa, 2 parmak: ileri, 1 parmak: geri, yumruk: tut, yeşil alanın üstünde eli aç: bırak). Simülasyon USB (Web Serial) ile Arduino'ya bağlanıp hareketleri `simulasyon/robot_kol/robot_kol.ino` yüklü gerçek kola gönderir. Ayrıntılar: [simulasyon/README.md](simulasyon/README.md).

![Simülasyon](simulasyon/testler/ekran_goruntusu.png)

**El hareketleriyle yönetme** (canlı kamerayla gerçek kullanım, 5 kat hızlı; [tam hızda video](gorseller/el_kontrol.mp4)):

![Kol el hareketleriyle cisimleri yeşil alana taşıyor](gorseller/el_kontrol.gif)

Adım adım:

![Yaklaş, tut, taşı, bırak: sarı küp elle yeşil alana konuyor](gorseller/el_adimlar.png)

**Göster, öğrensin:** Kola bir işi bir kez gösterirsiniz, kol kaydedip kendi başına tekrarlar ([ayrıntılar](simulasyon/README.md#göster-öğrensin)).

**Sesli komut:** T tuşunu basılı tutup "Kırmızı küpü yeşil alana koy" deyince kol cismi bulup taşır ([ayrıntılar](simulasyon/README.md#sesli-komut)). Aşağıda "tüm cisimleri yeşil alana koy" denmiş hali (5 kat hızlı; [tam hızda video](gorseller/ses_komut.mp4)):

![Sesli komutla bütün cisimler taşınıyor](gorseller/ses_komut.gif)

Yaşadığımız sorunlar ve nasıl çözdüğümüz, önce/sonra görselleri ve [yan yana videosuyla](gorseller/hatali_dogru.mp4): [Karşılaştığımız sorunlar](simulasyon/README.md#karşılaştığımız-sorunlar-ve-çözümleri)

## Klasörler
- `simulasyon/` – 3D simülasyon, Blender modeli, simülasyonun USB ile bağlanabildiği Arduino kodu (`robot_kol/robot_kol.ino`) ve otomatik testler
- `gorseller/` – README görselleri ve videoları
- `index.html` – site adresini simülasyona yönlendirir
