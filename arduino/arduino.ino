#include <Servo.h>

Servo taban;
Servo omuz;
Servo dirsek;
Servo pence;

const int PIN_TABAN  = 3;
const int PIN_OMUZ   = 5;
const int PIN_DIRSEK = 6;
const int PIN_PENCE  = 9;

const int PIN_POT_TABAN  = A0;
const int PIN_POT_OMUZ   = A1;
const int PIN_POT_DIRSEK = A2;
const int PIN_POT_PENCE  = A3;


const int TABAN_MIN  = 0;
const int TABAN_MAX  = 360;
const int OMUZ_MIN   = 0;
const int OMUZ_MAX   = 90;
const int DIRSEK_MIN = 0;
const int DIRSEK_MAX = 180;
const int PENCE_MIN  = 0;
const int PENCE_MAX  = 150;

// Dik (upright) baslangic pozu. Kol tam dik durmuyorsa bu degerleri kendi koluna gore ayarla.
const int DIK_TABAN  = 180;  // orta (servo 90)
const int DIK_OMUZ   = 90;   // omuz yukari, dik
const int DIK_DIRSEK = 90;   // dirsek duz, kol ile ayni hizada
const int DIK_PENCE  = 0;

// Potansiyometre bu kadar oynatilana kadar kol dik pozda bekler (0-1023 arasi).
const int POT_ESIK = 60;

int potBaslangic[4];
bool potAktif = false;

void servolariAyarla(int t, int o, int d, int p) {
  t = constrain(t, TABAN_MIN, TABAN_MAX);
  o = constrain(o, OMUZ_MIN, OMUZ_MAX);
  d = constrain(d, DIRSEK_MIN, DIRSEK_MAX);
  p = constrain(p, PENCE_MIN, PENCE_MAX);


  taban.write(map(t, 0, 360, 0, 180));
  omuz.write(o);
  dirsek.write(d);

  pence.write(p);
}

void setup() {
  // Once aciyi yaz, sonra attach et: servolar acilista baska bir yere sicramadan dogrudan dik poza gider.
  servolariAyarla(DIK_TABAN, DIK_OMUZ, DIK_DIRSEK, DIK_PENCE);
  taban.attach(PIN_TABAN);
  omuz.attach(PIN_OMUZ);
  dirsek.attach(PIN_DIRSEK);
  pence.attach(PIN_PENCE);
  servolariAyarla(DIK_TABAN, DIK_OMUZ, DIK_DIRSEK, DIK_PENCE);

  potBaslangic[0] = analogRead(PIN_POT_TABAN);
  potBaslangic[1] = analogRead(PIN_POT_OMUZ);
  potBaslangic[2] = analogRead(PIN_POT_DIRSEK);
  potBaslangic[3] = analogRead(PIN_POT_PENCE);
}

void loop() {
  int ham[4] = {
    analogRead(PIN_POT_TABAN),
    analogRead(PIN_POT_OMUZ),
    analogRead(PIN_POT_DIRSEK),
    analogRead(PIN_POT_PENCE)
  };

  // Acilista potlarin konumu ne olursa olsun kol dik kalir; bir pot belirgin sekilde cevrilince kontrol potlara gecer.
  if (!potAktif) {
    for (int i = 0; i < 4; i++)
      if (abs(ham[i] - potBaslangic[i]) > POT_ESIK) potAktif = true;
    if (!potAktif) { delay(20); return; }
  }

  int t = map(ham[0], 0, 1023, TABAN_MIN,  TABAN_MAX);
  int o = map(ham[1], 0, 1023, OMUZ_MIN,   OMUZ_MAX);
  int d = map(ham[2], 0, 1023, DIRSEK_MIN, DIRSEK_MAX);
  int p = map(ham[3], 0, 1023, PENCE_MIN,  PENCE_MAX);

  servolariAyarla(t, o, d, p);
  delay(20);
}
