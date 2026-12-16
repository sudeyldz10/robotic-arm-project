// Sahte Servo kütüphanesi: yazılan açıyı ve bağlı olduğu pini saklar
#pragma once
struct Servo {
  int aci = -1, pin = -1, attachOncesiYazildi = 0;
  void attach(int p) { pin = p; }
  void write(int a) {
    if (pin < 0) attachOncesiYazildi = 1;
    aci = a;
  }
};
