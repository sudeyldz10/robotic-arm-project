/*
  Karton robot kol (Arduino Uno, 6x SG90) - Seri port / simülasyon ile kontrol
  Donanım ve açılar ana kodla (src/main.cpp) aynı:
    Taban   pin 3          servo = 90 + taban açısı
    Omuz    pin 5 + pin 6  (ikinci servo ters: 180 - açı)
    Dirsek  pin 9
    Kıskaç  pin 10 + pin 11 (iki çene, ters)

  KOMUTLAR (Seri Monitör, 9600 baud):
    w = yukarı    s = aşağı      (5 mm)
    a = sola      d = sağa
    r = ileri     f = geri
    o = kıskaç aç k = kıskaç kapat (5 derece)
    v = sıfırla (açılış pozu: üst kol dik, ön kol yatay)
    ? = durumu yazdır
  Birden fazla harf yazılabilir, örn. "rrrr" = 4 adım ileri.

  Simülasyondan gelen satırlar:
    J taban,omuz,dirsek,kiskac   eklem açıları (derece), örn. "J-40,62,-2,30"
    P x,y,z,kiskac               tutma noktası (mm) + kıskaç (derece), örn. "P115,0,143,0"

  Bağlantı: Servoları ayrı bir 5V (en az 2A) kaynaktan besleyin, GND'ler ortak olsun.
*/

#include <Servo.h>

// ---- Pinler (src/main.cpp ile aynı) ----
const byte PIN_TABAN = 3;
const byte PIN_OMUZ = 5, PIN_OMUZ2 = 6;
const byte PIN_DIRSEK = 9;
const byte PIN_KISKAC = 10, PIN_KISKAC2 = 11;

// ---- Kol ölçüleri (mm) - kinematik.js ve src/main.cpp ile aynı ----
const float H  = 71.0;   // masadan omuz eksenine (PIVOT_H)
const float L1 = 60.0;   // omuz -> dirsek
const float GX = 115.0;  // tutma noktası, ön kol boyunca (GRIP_X)
const float GZ = 11.5;   // tutma noktası, ön kol düzleminin üstünde (GRIP_Z)
const float Z_MIN = 3.0, R_MIN = 20.0;
const float MAKS_SICRAMA = 20.0;   // klavyede tek adımda izin verilen en büyük eklem değişimi (derece)

// ---- Eklem sınırları (derece, src/main.cpp ile aynı) ----
const float TABAN_MIN = -90, TABAN_MAX = 90;
const float OMUZ_MIN = -60, OMUZ_MAX = 80;
const float DIRSEK_MIN = -80, DIRSEK_MAX = 80;
const float KISKAC_MIN = 0, KISKAC_MAX = 60;

// ---- Adım boyları ----
const float ADIM = 5.0;          // her tuşta mm
const float KISKAC_ADIM = 5.0;   // her tuşta derece

// ---- Hareket yumuşatma (src/main.cpp ile aynı: 15 ms'de en fazla 1.5 derece) ----
const float MAKS_DERECE_ADIM = 1.5;
const unsigned long GUNCELLEME_MS = 15;

Servo sTaban, sOmuz, sOmuz2, sDirsek, sKiskac, sKiskac2;

float eklem[4] = {0, 0, 0, 0};    // hedef eklem açıları: taban, omuz, dirsek, kıskaç
float simdikiAci[4];               // servo (pin 3, 5, 9, 10) şu anki açıları
float px, py, pz;                  // tutma noktası (mm)
unsigned long sonGuncelleme = 0;

char satir[40];
byte satirUzunluk = 0;
char satirTipi = 0;                // 'P' veya 'J' satırı okunuyorsa

// Karton tabanın üst yüzeyi (kinematik.js'teki zemin ile aynı)
float zemin(float x, float y) {
  float ax = fabs(x), ay = fabs(y);
  if (ax < 50 && ay < 40) return 40;
  if (ax < 70 && ay < 55) return 28;
  if (ax < 85 && ay < 65) return 14;
  return 0;
}

void duzKinematik(const float j[3], float &x, float &y, float &z) {
  float t2 = radians(j[1]), phi = radians(j[1] + j[2]);
  float r  = L1 * sin(t2) + GX * cos(phi) + GZ * sin(phi);
  float zz = L1 * cos(t2) - GX * sin(phi) + GZ * cos(phi);
  x = r * cos(radians(j[0]));
  y = r * sin(radians(j[0]));
  z = H + zz;
}

float sar(float t) { return atan2(sin(t), cos(t)); }

// Ters kinematik: tutma noktası (x ileri, y sol, z yukarı) -> eklem açıları (derece).
// İki çözümden 'onceki' açılara yakın olanı seçilir. sicramaKontrol: çok uzaksa reddet.
bool tersKinematik(float x, float y, float z, const float onceki[3], bool sicramaKontrol, float sonuc[3]) {
  if (z < zemin(x, y) + Z_MIN) return false;
  float pr = sqrt(x * x + y * y);
  if (pr < R_MIN) return false;
  float yaw = degrees(atan2(y, x));
  if (yaw < TABAN_MIN - 1e-4 || yaw > TABAN_MAX + 1e-4) return false;
  float D = sqrt(GX * GX + GZ * GZ), delta = atan2(GZ, GX);
  float pz = z - H, d = sqrt(pr * pr + pz * pz);
  if (d > L1 + D - 0.5 || d < D - L1 + 0.5) return false;
  float cg = (d * d + L1 * L1 - D * D) / (2 * d * L1);
  float gamma = acos(constrain(cg, -1.0, 1.0));
  float beta = atan2(pr, pz);
  bool bulundu = false;
  float enIyiFark = 1e9;
  for (int i = 0; i < 2; i++) {
    float t2 = i == 0 ? beta - gamma : beta + gamma;
    float ex = L1 * sin(t2), ez = L1 * cos(t2);
    float psi = atan2(-(pz - ez), pr - ex);
    float omuz = degrees(sar(t2)), dirsek = degrees(sar(psi + delta - t2));
    if (omuz < OMUZ_MIN - 1e-4 || omuz > OMUZ_MAX + 1e-4) continue;
    if (dirsek < DIRSEK_MIN - 1e-4 || dirsek > DIRSEK_MAX + 1e-4) continue;
    float fark = max(fabs(yaw - onceki[0]), max(fabs(omuz - onceki[1]), fabs(dirsek - onceki[2])));
    if (fark < enIyiFark) {
      enIyiFark = fark; bulundu = true;
      sonuc[0] = yaw; sonuc[1] = omuz; sonuc[2] = dirsek;
    }
  }
  if (bulundu && sicramaKontrol && enIyiFark > MAKS_SICRAMA) return false;
  return bulundu;
}

void eklemleriAyarla(float taban, float omuz, float dirsek) {
  eklem[0] = constrain(taban, TABAN_MIN, TABAN_MAX);
  eklem[1] = constrain(omuz, OMUZ_MIN, OMUZ_MAX);
  eklem[2] = constrain(dirsek, DIRSEK_MIN, DIRSEK_MAX);
  duzKinematik(eklem, px, py, pz);
}

void kiskacAyarla(float derece) { eklem[3] = constrain(derece, KISKAC_MIN, KISKAC_MAX); }

// Yeni konumu dene; ulaşılabiliyorsa eklem hedeflerini ayarla
bool konumaGit(float x, float y, float z, bool sicramaKontrol) {
  float j[3];
  if (!tersKinematik(x, y, z, eklem, sicramaKontrol, j)) return false;
  eklemleriAyarla(j[0], j[1], j[2]);
  return true;
}

int servoAcisi(byte i) { return (int)round(constrain(90 + eklem[i], 0, 180)); }

void durumYaz() {
  Serial.print(F("Konum X=")); Serial.print(px, 0);
  Serial.print(F(" Y="));      Serial.print(py, 0);
  Serial.print(F(" Z="));      Serial.print(pz, 0);
  Serial.print(F(" | Eklem ")); Serial.print(eklem[0], 0);
  Serial.print(','); Serial.print(eklem[1], 0);
  Serial.print(','); Serial.print(eklem[2], 0);
  Serial.print(F(" | Kiskac ")); Serial.print(eklem[3], 0);
  Serial.print(F(" | Servo: "));
  for (byte i = 0; i < 4; i++) { Serial.print(servoAcisi(i)); Serial.print(i < 3 ? ',' : '\n'); }
}

void sifirla() {
  eklemleriAyarla(0, 0, 0);
  kiskacAyarla(0);
  Serial.println(F("Sifirlandi (acilis pozu)."));
}

void tusKomutu(char c) {
  float x = px, y = py, z = pz;
  switch (c) {
    case 'w': case 'W': z += ADIM; break;
    case 's': case 'S': z -= ADIM; break;
    case 'a': case 'A': y += ADIM; break;
    case 'd': case 'D': y -= ADIM; break;
    case 'r': case 'R': x += ADIM; break;
    case 'f': case 'F': x -= ADIM; break;
    case 'o': case 'O': kiskacAyarla(eklem[3] + KISKAC_ADIM); durumYaz(); return;
    case 'k': case 'K': kiskacAyarla(eklem[3] - KISKAC_ADIM); durumYaz(); return;
    case 'v': case 'V': sifirla(); return;
    case '?': durumYaz(); return;
    default: return;  // \r, \n, boşluk vb. yok say
  }
  if (konumaGit(x, y, z, true)) durumYaz();
  else Serial.println(F("Ulasilamaz konum - sinira gelindi."));
}

// "J a,b,c,d" veya "P x,y,z,g" satırını işle (simülasyondan gelir)
void satirIsle() {
  satir[satirUzunluk] = '\0';
  int a, b, c, g;
  if (sscanf(satir, "%d,%d,%d,%d", &a, &b, &c, &g) != 4) return;
  if (satirTipi == 'J') {
    if (a < TABAN_MIN || a > TABAN_MAX || b < OMUZ_MIN || b > OMUZ_MAX || c < DIRSEK_MIN || c > DIRSEK_MAX) return;
    eklemleriAyarla(a, b, c);
  } else if (!konumaGit(a, b, c, false)) return;
  kiskacAyarla(g);
}

void servolariYaz() {
  int a[4];
  for (byte i = 0; i < 4; i++) a[i] = (int)round(simdikiAci[i]);
  sTaban.write(a[0]);
  sOmuz.write(a[1]);   sOmuz2.write(180 - a[1]);
  sDirsek.write(a[2]);
  sKiskac.write(a[3]); sKiskac2.write(180 - a[3]);
}

void servolariGuncelle() {
  if (millis() - sonGuncelleme < GUNCELLEME_MS) return;
  sonGuncelleme = millis();
  for (byte i = 0; i < 4; i++) {
    float fark = constrain(90 + eklem[i], 0, 180) - simdikiAci[i];
    simdikiAci[i] += constrain(fark, -MAKS_DERECE_ADIM, MAKS_DERECE_ADIM);
  }
  servolariYaz();
}

void setup() {
  Serial.begin(9600);  // 9600: CH340 klon kartlarda da hatasız; IDE varsayılanı
  eklemleriAyarla(0, 0, 0);
  kiskacAyarla(0);
  for (byte i = 0; i < 4; i++) simdikiAci[i] = 90 + eklem[i];

  // attach'tan önce açı yazılır ki servolar açılışta ani sıçramasın
  servolariYaz();
  sTaban.attach(PIN_TABAN);
  sOmuz.attach(PIN_OMUZ);     sOmuz2.attach(PIN_OMUZ2);
  sDirsek.attach(PIN_DIRSEK);
  sKiskac.attach(PIN_KISKAC); sKiskac2.attach(PIN_KISKAC2);
  servolariYaz();

  Serial.println(F("Karton robot kol hazir."));
  Serial.println(F("w/s yukari-asagi, a/d sol-sag, r/f ileri-geri, o/k kiskac, v sifirla, ? durum"));
  durumYaz();
}

void loop() {
  while (Serial.available()) {
    char c = Serial.read();
    if (satirTipi) {
      if (c == '\n' || c == '\r') { satirIsle(); satirTipi = 0; }
      else if (satirUzunluk < sizeof(satir) - 1) satir[satirUzunluk++] = c;
      continue;
    }
    if (c == 'P' || c == 'J') { satirTipi = c; satirUzunluk = 0; continue; }
    tusKomutu(c);
  }
  servolariGuncelle();
}
