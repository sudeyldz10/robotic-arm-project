// robot_kol.ino'yu bilgisayarda çalıştıran test koşucusu.
// stdin satırları:
//   IK x y z          -> "IK ok yaw a b" veya "IK yok"
//   SERI <metin>      -> metni seri porttan gönderir (\n yazımı satır sonu olur),
//                        servolar oturana kadar loop() çalıştırır ve durumu yazar
//   DURUM             -> anlık durum
#include "Arduino.h"
unsigned long mock_millis = 0;
MockSerial Serial;
#include "../../robot_kol/robot_kol.ino"
#include <iostream>
#include <sstream>

static void durum(const std::string &etiket) {
  printf("%s %.2f %.2f %.2f %d | %d %d %d %d | pin %d %d %d %d | erken %d\n", etiket.c_str(), px, py, pz, kiskac,
         sTaban.aci, sOmuz.aci, sDirsek.aci, sKiskac.aci,
         sTaban.pin, sOmuz.pin, sDirsek.pin, sKiskac.pin,
         sTaban.attachOncesiYazildi && sOmuz.attachOncesiYazildi && sDirsek.attachOncesiYazildi && sKiskac.attachOncesiYazildi);
}

int main() {
  setup();
  durum("BASLANGIC");
  std::string satir;
  while (std::getline(std::cin, satir)) {
    std::istringstream ss(satir);
    std::string komut; ss >> komut;
    if (komut == "IK") {
      float x, y, z, yaw, a, b; ss >> x >> y >> z;
      if (tersKinematik(x, y, z, yaw, a, b)) printf("IK ok %.4f %.4f %.4f\n", yaw, a, b);
      else printf("IK yok\n");
    } else if (komut == "SERI") {
      std::string metin = satir.substr(5), gercek;
      for (size_t i = 0; i < metin.size(); i++) {
        if (metin[i] == '\\' && i + 1 < metin.size() && metin[i + 1] == 'n') { gercek += '\n'; i++; }
        else gercek += metin[i];
      }
      Serial.giris += gercek;
      Serial.cikis.clear();
      int maksAdim = 0, onceki[4] = {sTaban.aci, sOmuz.aci, sDirsek.aci, sKiskac.aci};
      for (int i = 0; i < 4000; i++) {     // 60 sn simüle edilmiş zaman
        mock_millis += 5;
        loop();
        int simdi[4] = {sTaban.aci, sOmuz.aci, sDirsek.aci, sKiskac.aci};
        for (int j = 0; j < 4; j++) { int d = abs(simdi[j] - onceki[j]); if (d > maksAdim) maksAdim = d; onceki[j] = simdi[j]; }
      }
      durum("SERI");
      printf("MAKSADIM %d\n", maksAdim);
      printf("CIKTI %zu %s<<SON\n", Serial.cikis.size(), Serial.cikis.c_str());
    } else if (komut == "DURUM") {
      durum("DURUM");
    }
    fflush(stdout);
  }
}
