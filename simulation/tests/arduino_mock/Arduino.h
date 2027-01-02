// Fake Arduino core for testing on a computer (only what robot_arm.ino uses)
#pragma once
#include <cstdint>
#include <cstdio>
#include <cmath>
#include <string>

typedef uint8_t byte;
#define F(x) (x)
#define constrain(amt, low, high) ((amt) < (low) ? (low) : ((amt) > (high) ? (high) : (amt)))
#define degrees(rad) ((rad) * 57.295779513082320876798154814105)
using std::sqrt; using std::atan2; using std::acos; using std::sin; using std::cos; using std::fabs; using std::round;

inline long map(long x, long in_min, long in_max, long out_min, long out_max) {
  return (x - in_min) * (out_max - out_min) / (in_max - in_min) + out_min;
}

extern unsigned long mock_millis;
inline unsigned long millis() { return mock_millis; }

struct MockSerial {
  std::string input, output;
  size_t readCount = 0;
  void begin(long) {}
  int available() { return (int)(input.size() - readCount); }
  int read() { return readCount < input.size() ? (unsigned char)input[readCount++] : -1; }
  void print(const char *s) { output += s; }
  void print(char c) { output += c; }
  void print(int v) { output += std::to_string(v); }
  void print(long v) { output += std::to_string(v); }
  void print(double v, int digits = 2) { char b[32]; snprintf(b, sizeof b, "%.*f", digits, v); output += b; }
  void println(const char *s) { output += s; output += '\n'; }
};
extern MockSerial Serial;
