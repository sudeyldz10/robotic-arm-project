// Fake Servo library: stores the written angle and the attached pin
#pragma once
struct Servo {
  int angle = -1, pin = -1, writtenBeforeAttach = 0;
  void attach(int p) { pin = p; }
  void write(int a) {
    if (pin < 0) writtenBeforeAttach = 1;
    angle = a;
  }
};
