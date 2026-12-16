// Bilgisayarda test için sahte Arduino çekirdeği (sadece robot_kol.ino'nun kullandıkları)
#pragma once
#include <cstdint>
#include <cstdio>
#include <cmath>
#include <string>

typedef uint8_t byte;
#define F(x) (x)
#define constrain(amt, low, high) ((amt) < (low) ? (low) : ((amt) > (high) ? (high) : (amt)))
#define degrees(rad) ((rad) * 57.295779513082320876798154814105)
#define radians(deg) ((deg) * 0.017453292519943295769236907684886)
#include <algorithm>
using std::max;
using std::sqrt; using std::atan2; using std::acos; using std::sin; using std::cos; using std::fabs; using std::round;

inline long map(long x, long in_min, long in_max, long out_min, long out_max) {
  return (x - in_min) * (out_max - out_min) / (in_max - in_min) + out_min;
}

extern unsigned long mock_millis;
inline unsigned long millis() { return mock_millis; }

struct MockSerial {
  std::string giris, cikis;
  size_t okunan = 0;
  void begin(long) {}
  int available() { return (int)(giris.size() - okunan); }
  int read() { return okunan < giris.size() ? (unsigned char)giris[okunan++] : -1; }
  void print(const char *s) { cikis += s; }
  void print(char c) { cikis += c; }
  void print(int v) { cikis += std::to_string(v); }
  void print(long v) { cikis += std::to_string(v); }
  void print(double v, int basamak = 2) { char b[32]; snprintf(b, sizeof b, "%.*f", basamak, v); cikis += b; }
  void println(const char *s) { cikis += s; cikis += '\n'; }
};
extern MockSerial Serial;
