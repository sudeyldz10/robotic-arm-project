/*
  4 DOF Robot Kol - Klavye ile kontrol (Seri Port)
  Eklemler: taban (dönme), omuz, dirsek, kıskaç

  KOMUTLAR (Seri Monitör, 9600 baud):
    w = yukarı    s = aşağı
    a = sola      d = sağa
    r = ileri     f = geri
    o = kıskaç aç k = kıskaç kapat
    v = sıfırla (ev konumu)
    ? = durumu yazdır
  Birden fazla harf yazılabilir, örn. "rrrr" = 4 adım ileri.

  Simülasyondan gelen komut:  P x,y,z,kiskac   (mm ve % açıklık, örn. "P150,0,110,100")

  Bağlantı: Servoları Arduino'nun 5V pininden DEĞİL, ayrı bir 5V (en az 2A) kaynaktan besleyin.
            Kaynağın GND'sini Arduino GND'sine bağlayın.
*/

#include <Servo.h>

// ---- Pinler ----
const byte PIN_TABAN  = 3;
const byte PIN_OMUZ   = 5;
const byte PIN_DIRSEK = 6;
const byte PIN_KISKAC = 9;

// ---- Kol ölçüleri (mm) - simülasyondakiyle aynı. Kendi kolunuza göre ölçüp değiştirin ----
const float H  = 70.0;   // masadan omuz eksenine
const float L1 = 120.0;  // omuz -> dirsek
const float L2 = 120.0;  // dirsek -> bilek
const float G  = 60.0;   // bilek -> kıskaç merkezi
const float Z_MIN = 8.0, Z_MAX = 260.0;

// ---- Ev (sıfır) konumu ----
const float EV_X = 150.0, EV_Y = 0.0, EV_Z = 110.0;
const int   EV_KISKAC = 100;

// ---- Adım boyları ----
const float ADIM = 5.0;        // her tuşta mm
const int   KISKAC_ADIM = 10;  // her tuşta %

// ---- Kalibrasyon: servo açısı = OFSET + YON * eklem açısı ----
// Bir eklem ters dönüyorsa YON'u -1 yapın (OFSET'i de buna göre, örn. 180).
const int TABAN_OFSET  = 90,  TABAN_YON  = 1;   // eklem: -90..+90 (0 = tam ileri)
const int OMUZ_OFSET   = 0,   OMUZ_YON   = 1;   // eklem: 0 = yatay ileri, 90 = dik
const int DIRSEK_OFSET = 0,   DIRSEK_YON = 1;   // eklem: 0 = kol düz, arttıkça bükülür
const int KISKAC_KAPALI = 30, KISKAC_ACIK = 90; // servo açıları

// ---- Hareket yumuşatma ----
const float MAKS_DERECE_ADIM = 1.5;   // her güncellemede en fazla
const unsigned long GUNCELLEME_MS = 15;

Servo sTaban, sOmuz, sDirsek, sKiskac;

float px = EV_X, py = EV_Y, pz = EV_Z;  // kıskaç hedef konumu
int   kiskac = EV_KISKAC;               // % açıklık

float hedefAci[4];   // servo hedef açıları
float simdikiAci[4]; // servo şu anki açıları
unsigned long sonGuncelleme = 0;

char satir[32];
byte satirUzunluk = 0;
bool satirModu = false;

// Ters kinematik: (x ileri, y sol, z yukarı) -> eklem açıları (derece). Ulaşılamazsa false.
bool tersKinematik(float x, float y, float z, float &yaw, float &a, float &b) {
  if (z < Z_MIN || z > Z_MAX) return false;
  float yatay = sqrt(x * x + y * y);
  if (yatay < G + 30) return false;
  float r = yatay - G;
  float zz = z - H;
  float d = sqrt(r * r + zz * zz);
  if (d > L1 + L2 - 1 || d < fabs(L1 - L2) + 20) return false;
  float cb = (d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2);
  cb = constrain(cb, -1.0, 1.0);
  float br = acos(cb);
  float ar = atan2(zz, r) + atan2(L2 * sin(br), L1 + L2 * cos(br));
  yaw = degrees(atan2(y, x));
  a = degrees(ar);
  b = degrees(br);
  if (yaw < -90 || yaw > 90 || a < 0 || a > 180 || b < 0 || b > 160) return false;
  return true;
}

// Yeni konumu dene; geçerliyse servo hedeflerini ayarla
bool konumaGit(float x, float y, float z) {
  float yaw, a, b;
  if (!tersKinematik(x, y, z, yaw, a, b)) return false;
  px = x; py = y; pz = z;
  hedefAci[0] = constrain(TABAN_OFSET  + TABAN_YON  * yaw, 0, 180);
  hedefAci[1] = constrain(OMUZ_OFSET   + OMUZ_YON   * a,   0, 180);
  hedefAci[2] = constrain(DIRSEK_OFSET + DIRSEK_YON * b,   0, 180);
  return true;
}

void kiskacAyarla(int yuzde) {
  kiskac = constrain(yuzde, 0, 100);
  hedefAci[3] = map(kiskac, 0, 100, KISKAC_KAPALI, KISKAC_ACIK);
}

void durumYaz() {
  Serial.print(F("Konum X=")); Serial.print(px, 0);
  Serial.print(F(" Y="));      Serial.print(py, 0);
  Serial.print(F(" Z="));      Serial.print(pz, 0);
  Serial.print(F(" | Kiskac %")); Serial.print(kiskac);
  Serial.print(F(" | Servo: "));
  for (byte i = 0; i < 4; i++) { Serial.print((int)round(hedefAci[i])); Serial.print(i < 3 ? ',' : '\n'); }
}

void sifirla() {
  konumaGit(EV_X, EV_Y, EV_Z);
  kiskacAyarla(EV_KISKAC);
  Serial.println(F("Sifirlandi (ev konumu)."));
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
    case 'o': case 'O': kiskacAyarla(kiskac + KISKAC_ADIM); durumYaz(); return;
    case 'k': case 'K': kiskacAyarla(kiskac - KISKAC_ADIM); durumYaz(); return;
    case 'v': case 'V': sifirla(); return;
    case '?': durumYaz(); return;
    default: return;  // \r, \n, boşluk vb. yok say
  }
  if (konumaGit(x, y, z)) durumYaz();
  else Serial.println(F("Ulasilamaz konum - sinira gelindi."));
}

// "P x,y,z,g" satırını işle (simülasyondan gelir)
void satirIsle() {
  satir[satirUzunluk] = '\0';
  int x, y, z, g;
  if (sscanf(satir, "%d,%d,%d,%d", &x, &y, &z, &g) == 4) {
    konumaGit(x, y, z);
    kiskacAyarla(g);
  }
}

void servolariGuncelle() {
  if (millis() - sonGuncelleme < GUNCELLEME_MS) return;
  sonGuncelleme = millis();
  for (byte i = 0; i < 4; i++) {
    float fark = hedefAci[i] - simdikiAci[i];
    if (fark > MAKS_DERECE_ADIM) fark = MAKS_DERECE_ADIM;
    if (fark < -MAKS_DERECE_ADIM) fark = -MAKS_DERECE_ADIM;
    simdikiAci[i] += fark;
  }
  sTaban.write((int)round(simdikiAci[0]));
  sOmuz.write((int)round(simdikiAci[1]));
  sDirsek.write((int)round(simdikiAci[2]));
  sKiskac.write((int)round(simdikiAci[3]));
}

void setup() {
  Serial.begin(9600);  // 9600: CH340 klon kartlarda da hatasız; IDE varsayılanı
  konumaGit(EV_X, EV_Y, EV_Z);
  kiskacAyarla(EV_KISKAC);
  for (byte i = 0; i < 4; i++) simdikiAci[i] = hedefAci[i];

  // attach'tan önce açı yazılır ki servolar açılışta ani sıçramasın
  sTaban.write((int)round(simdikiAci[0]));   sTaban.attach(PIN_TABAN);
  sOmuz.write((int)round(simdikiAci[1]));    sOmuz.attach(PIN_OMUZ);
  sDirsek.write((int)round(simdikiAci[2]));  sDirsek.attach(PIN_DIRSEK);
  sKiskac.write((int)round(simdikiAci[3]));  sKiskac.attach(PIN_KISKAC);

  Serial.println(F("4 DOF Robot Kol hazir."));
  Serial.println(F("w/s yukari-asagi, a/d sol-sag, r/f ileri-geri, o/k kiskac, v sifirla, ? durum"));
  durumYaz();
}

void loop() {
  while (Serial.available()) {
    char c = Serial.read();
    if (satirModu) {
      if (c == '\n' || c == '\r') { satirIsle(); satirModu = false; }
      else if (satirUzunluk < sizeof(satir) - 1) satir[satirUzunluk++] = c;
      continue;
    }
    if (c == 'P') { satirModu = true; satirUzunluk = 0; continue; }
    tusKomutu(c);
  }
  servolariGuncelle();
}
