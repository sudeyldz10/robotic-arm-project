// robot_kol.ino'yu bilgisayarda çalıştıran test koşucusu.
// stdin satırları:
//   IK x y z          -> "IK ok taban omuz dirsek" veya "IK yok" (önceki açı: açılış pozu)
//   SERI <metin>      -> metni seri porttan gönderir (\n yazımı satır sonu olur),
//                        servolar oturana kadar loop() çalıştırır ve durumu yazar
//   DURUM             -> anlık durum
#include "Arduino.h"
unsigned long mock_millis = 0;
MockSerial Serial;
#include "../../robot_kol/robot_kol.ino"
#include <iostream>
#include <sstream>

static Servo *servolar[6] = {&sTaban, &sOmuz, &sOmuz2, &sDirsek, &sKiskac, &sKiskac2};

static void durum(const std::string &etiket) {
  printf("%s %.2f %.2f %.2f | %.3f %.3f %.3f %.1f | servo", etiket.c_str(), px, py, pz, eklem[0], eklem[1], eklem[2], eklem[3]);
  int erken = 1;
  for (Servo *s : servolar) { printf(" %d", s->aci); erken &= s->attachOncesiYazildi; }
  printf(" | pin");
  for (Servo *s : servolar) printf(" %d", s->pin);
  printf(" | erken %d\n", erken);
}

int main() {
  setup();
  durum("BASLANGIC");
  std::string satir;
  while (std::getline(std::cin, satir)) {
    std::istringstream ss(satir);
    std::string komut; ss >> komut;
    if (komut == "IK") {
      float x, y, z, j[3]; const float ev[3] = {0, 0, 0};
      ss >> x >> y >> z;
      if (tersKinematik(x, y, z, ev, false, j)) printf("IK ok %.4f %.4f %.4f\n", j[0], j[1], j[2]);
      else printf("IK yok\n");
    } else if (komut == "SERI") {
      std::string metin = satir.substr(5), gercek;
      for (size_t i = 0; i < metin.size(); i++) {
        if (metin[i] == '\\' && i + 1 < metin.size() && metin[i + 1] == 'n') { gercek += '\n'; i++; }
        else gercek += metin[i];
      }
      Serial.giris += gercek;
      Serial.cikis.clear();
      int maksAdim = 0, onceki[6];
      for (int j = 0; j < 6; j++) onceki[j] = servolar[j]->aci;
      for (int i = 0; i < 4000; i++) {     // 20 sn simüle edilmiş zaman
        mock_millis += 5;
        loop();
        for (int j = 0; j < 6; j++) {
          int d = abs(servolar[j]->aci - onceki[j]);
          if (d > maksAdim) maksAdim = d;
          onceki[j] = servolar[j]->aci;
        }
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
