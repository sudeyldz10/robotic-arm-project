/*
  4 DOF Robot Arm - Keyboard control (serial port)
  Joints: base (rotation), shoulder, elbow, gripper

  COMMANDS (Serial Monitor, 9600 baud):
    w = up            s = down
    a = left          d = right
    r = forward       f = back
    o = open gripper  k = close gripper
    v = reset (home position)
    ? = print status
  Several letters can be typed at once, e.g. "rrrr" = 4 steps forward.

  Command sent by the simulation:  P x,y,z,gripper   (mm and % open, e.g. "P150,0,110,100")

  Wiring: do NOT power the servos from the Arduino's 5V pin; use a separate 5V (at least 2A) supply.
          Connect the supply's GND to the Arduino GND.
*/

#include <Servo.h>

// ---- Pins ----
const byte PIN_BASE  = 3;
const byte PIN_SHOULDER   = 5;
const byte PIN_ELBOW = 6;
const byte PIN_GRIPPER = 9;

// ---- Arm dimensions (mm), same as in the simulation. Measure your own arm and change them ----
const float H  = 70.0;   // table to shoulder axis
const float L1 = 120.0;  // shoulder -> elbow
const float L2 = 120.0;  // elbow -> wrist
const float G  = 60.0;   // wrist -> gripper center
const float Z_MIN = 8.0, Z_MAX = 260.0;

// ---- Home (reset) position ----
const float HOME_X = 150.0, HOME_Y = 0.0, HOME_Z = 110.0;
const int   HOME_GRIPPER = 100;

// ---- Step sizes ----
const float STEP = 5.0;        // mm per key press
const int   GRIPPER_STEP = 10;  // % per key press

// ---- Calibration: servo angle = OFFSET + DIR * joint angle ----
// If a joint turns the wrong way, set its DIR to -1 (and adjust OFFSET accordingly, e.g. 180).
const int BASE_OFFSET  = 90,  BASE_DIR  = 1;   // joint: -90..+90 (0 = straight ahead)
const int SHOULDER_OFFSET   = 0,   SHOULDER_DIR   = 1;   // joint: 0 = horizontal forward, 90 = vertical
const int ELBOW_OFFSET = 0,   ELBOW_DIR = 1;   // joint: 0 = arm straight, bends as it grows
const int GRIPPER_CLOSED = 30, GRIPPER_OPEN = 90; // servo angles

// ---- Motion smoothing ----
const float MAX_DEGREE_STEP = 1.5;   // maximum per update
const unsigned long UPDATE_MS = 15;

Servo sBase, sShoulder, sElbow, sGripper;

float px = HOME_X, py = HOME_Y, pz = HOME_Z;  // gripper target position
int   gripper = HOME_GRIPPER;               // % open

float targetAngle[4];   // servo target angles
float currentAngle[4]; // servo current angles
unsigned long lastUpdate = 0;

char line[32];
byte lineLength = 0;
bool lineMode = false;

// Inverse kinematics: (x forward, y left, z up) -> joint angles (degrees). Returns false if unreachable.
bool inverseKinematics(float x, float y, float z, float &yaw, float &a, float &b) {
  if (z < Z_MIN || z > Z_MAX) return false;
  float horizontal = sqrt(x * x + y * y);
  if (horizontal < G + 30) return false;
  float r = horizontal - G;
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

// Try a new position; if valid, set the servo targets
bool goTo(float x, float y, float z) {
  float yaw, a, b;
  if (!inverseKinematics(x, y, z, yaw, a, b)) return false;
  px = x; py = y; pz = z;
  targetAngle[0] = constrain(BASE_OFFSET  + BASE_DIR  * yaw, 0, 180);
  targetAngle[1] = constrain(SHOULDER_OFFSET   + SHOULDER_DIR   * a,   0, 180);
  targetAngle[2] = constrain(ELBOW_OFFSET + ELBOW_DIR * b,   0, 180);
  return true;
}

void setGripper(int percent) {
  gripper = constrain(percent, 0, 100);
  targetAngle[3] = map(gripper, 0, 100, GRIPPER_CLOSED, GRIPPER_OPEN);
}

void printState() {
  Serial.print(F("Position X=")); Serial.print(px, 0);
  Serial.print(F(" Y="));      Serial.print(py, 0);
  Serial.print(F(" Z="));      Serial.print(pz, 0);
  Serial.print(F(" | Gripper %")); Serial.print(gripper);
  Serial.print(F(" | Servo: "));
  for (byte i = 0; i < 4; i++) { Serial.print((int)round(targetAngle[i])); Serial.print(i < 3 ? ',' : '\n'); }
}

void reset() {
  goTo(HOME_X, HOME_Y, HOME_Z);
  setGripper(HOME_GRIPPER);
  Serial.println(F("Reset (home position)."));
}

void keyCommand(char c) {
  float x = px, y = py, z = pz;
  switch (c) {
    case 'w': case 'W': z += STEP; break;
    case 's': case 'S': z -= STEP; break;
    case 'a': case 'A': y += STEP; break;
    case 'd': case 'D': y -= STEP; break;
    case 'r': case 'R': x += STEP; break;
    case 'f': case 'F': x -= STEP; break;
    case 'o': case 'O': setGripper(gripper + GRIPPER_STEP); printState(); return;
    case 'k': case 'K': setGripper(gripper - GRIPPER_STEP); printState(); return;
    case 'v': case 'V': reset(); return;
    case '?': printState(); return;
    default: return;  // ignore \r, \n, spaces etc.
  }
  if (goTo(x, y, z)) printState();
  else Serial.println(F("Unreachable position - limit reached."));
}

// Process a "P x,y,z,g" line (sent by the simulation)
void processLine() {
  line[lineLength] = '\0';
  int x, y, z, g;
  if (sscanf(line, "%d,%d,%d,%d", &x, &y, &z, &g) == 4) {
    goTo(x, y, z);
    setGripper(g);
  }
}

void writeServos() {
  sBase.write((int)round(currentAngle[0]));
  sShoulder.write((int)round(currentAngle[1]));
  sElbow.write((int)round(currentAngle[2]));
  sGripper.write((int)round(currentAngle[3]));
}

void updateServos() {
  if (millis() - lastUpdate < UPDATE_MS) return;
  lastUpdate = millis();
  for (byte i = 0; i < 4; i++)
    currentAngle[i] += constrain(targetAngle[i] - currentAngle[i], -MAX_DEGREE_STEP, MAX_DEGREE_STEP);
  writeServos();
}

void setup() {
  Serial.begin(9600);  // 9600: reliable on CH340 clone boards too; the IDE default
  goTo(HOME_X, HOME_Y, HOME_Z);
  setGripper(HOME_GRIPPER);
  for (byte i = 0; i < 4; i++) currentAngle[i] = targetAngle[i];

  // angles are written before attach so the servos do not jump at power-up
  writeServos();
  sBase.attach(PIN_BASE); sShoulder.attach(PIN_SHOULDER); sElbow.attach(PIN_ELBOW); sGripper.attach(PIN_GRIPPER);

  Serial.println(F("4 DOF Robot Arm ready."));
  Serial.println(F("w/s up-down, a/d left-right, r/f forward-back, o/k gripper, v reset, ? status"));
  printState();
}

void loop() {
  while (Serial.available()) {
    char c = Serial.read();
    if (lineMode) {
      if (c == '\n' || c == '\r') { processLine(); lineMode = false; }
      else if (lineLength < sizeof(line) - 1) line[lineLength++] = c;
      continue;
    }
    if (c == 'P') { lineMode = true; lineLength = 0; continue; }
    keyCommand(c);
  }
  updateServos();
}
