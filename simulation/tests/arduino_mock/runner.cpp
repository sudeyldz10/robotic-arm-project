// Test runner that runs robot_arm.ino on a computer.
// stdin lines:
//   IK x y z          -> "IK ok yaw a b" or "IK none"
//   SERIAL <text>     -> sends the text over the serial port (a written \n becomes a line ending),
//                        runs loop() until the servos settle, then prints the state
//   STATE             -> current state
#include "Arduino.h"
unsigned long mock_millis = 0;
MockSerial Serial;
#include "../../robot_arm/robot_arm.ino"
#include <iostream>
#include <sstream>

static void report(const std::string &label) {
  printf("%s %.2f %.2f %.2f %d | %d %d %d %d | pin %d %d %d %d | early %d\n", label.c_str(), px, py, pz, gripper,
         sBase.angle, sShoulder.angle, sElbow.angle, sGripper.angle,
         sBase.pin, sShoulder.pin, sElbow.pin, sGripper.pin,
         sBase.writtenBeforeAttach && sShoulder.writtenBeforeAttach && sElbow.writtenBeforeAttach && sGripper.writtenBeforeAttach);
}

int main() {
  setup();
  report("START");
  std::string line;
  while (std::getline(std::cin, line)) {
    std::istringstream ss(line);
    std::string command; ss >> command;
    if (command == "IK") {
      float x, y, z, yaw, a, b; ss >> x >> y >> z;
      if (inverseKinematics(x, y, z, yaw, a, b)) printf("IK ok %.4f %.4f %.4f\n", yaw, a, b);
      else printf("IK none\n");
    } else if (command == "SERIAL") {
      std::string text = line.substr(5), decoded;
      for (size_t i = 0; i < text.size(); i++) {
        if (text[i] == '\\' && i + 1 < text.size() && text[i + 1] == 'n') { decoded += '\n'; i++; }
        else decoded += text[i];
      }
      Serial.input += decoded;
      Serial.output.clear();
      int maxStep = 0, previous[4] = {sBase.angle, sShoulder.angle, sElbow.angle, sGripper.angle};
      for (int i = 0; i < 4000; i++) {     // 60 s of simulated time
        mock_millis += 5;
        loop();
        int current[4] = {sBase.angle, sShoulder.angle, sElbow.angle, sGripper.angle};
        for (int j = 0; j < 4; j++) { int d = abs(current[j] - previous[j]); if (d > maxStep) maxStep = d; previous[j] = current[j]; }
      }
      report("SERIAL");
      printf("MAXSTEP %d\n", maxStep);
      printf("OUTPUT %zu %s<<END\n", Serial.output.size(), Serial.output.c_str());
    } else if (command == "STATE") {
      report("STATE");
    }
    fflush(stdout);
  }
}
