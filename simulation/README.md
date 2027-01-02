# 4 DOF Robot Arm: Simulation + Arduino

**▶ Try it in your browser: https://sudeyldz10.github.io/robotic-arm-project/** (Chrome on a computer recommended)

A 4-axis (base, shoulder, elbow, gripper) robot arm project controlled by keyboard, camera (hand gestures) or voice:

- **3D simulation** (in the browser): a robot designed in Blender and small objects on a table. You can pick up the objects and move them to the green zone.
- **Control with Vision**: the computer's camera detects your hand; gestures move the arm up/down, left/right and forward/back, and a fist makes the gripper grab an object.
- **Arduino code**: controls the real arm with the keyboard from the Serial Monitor, or directly from the simulation over USB.
- **Automated tests**: kinematics, Arduino code, 3D model and end-to-end use in the browser.

![Simulation](tests/screenshot.png)

> Most images and videos in this document were recorded before the interface was translated, so their on-screen text is in Turkish.

---

## Contents
1. [What's inside](#whats-inside)
2. [Download and requirements](#download-and-requirements)
3. [Using the simulation](#using-the-simulation)
4. [Control with Vision (hand gestures)](#control-with-vision-hand-gestures)
5. [Teach by showing](#teach-by-showing)
6. [Voice command](#voice-command)
7. [Arduino setup](#arduino-setup)
8. [Connecting the simulation to the Arduino](#connecting-the-simulation-to-the-arduino)
9. [Tests](#tests)
10. [Changing the robot model (Blender)](#changing-the-robot-model-blender)
11. [Technical details](#technical-details)
12. [Troubleshooting](#troubleshooting)
13. [Problems and solutions](#problems-and-solutions)
14. [Project history: what we did](#project-history-what-we-did)

---

## What's inside

```
simulation/
├── simulation.html          3D simulation (double-click to open)
├── kinematics.js            Inverse/forward kinematics (analytical + DH matrix/Jacobian)
├── voice_command.js         Turns English phrases into robot commands
├── hand_control.js          Vision: gesture recognition from hand points (direction, finger count, fist)
├── robot_model.js           The Blender model embedded for the HTML page (generated automatically)
├── robot_arm.glb            3D model exported from Blender
├── robot_arm/
│   └── robot_arm.ino        Arduino code
├── blender/
│   ├── robot_design.py      Script that models the robot from scratch in Blender
│   ├── robot_arm.blend      Blender file
│   └── preview.png          Blender render preview
├── tools/
│   └── embed_model.mjs      Converts robot_arm.glb -> robot_model.js
└── tests/
    ├── unit.test.mjs        Kinematics, Arduino and model tests
    ├── browser_test.mjs     End-to-end test in Chromium
    ├── voice_stress.mjs     Stress test for the "put all objects" command
    ├── fake_hand.mjs        Synthetic hand points for the tests
    ├── hand_samples.json    Hand points measured from real hand photos
    ├── arduino_mock/        Fake libraries for running the Arduino code on a computer
    └── package.json
```

**Features**
- The gripper tip moves along Cartesian axes (up/down, left/right, forward/back). Inverse kinematics computes the joint angles.
- The gripper always stays horizontal (as in MeArm-style arms).
- Motion is accelerated and smooth, without sudden jumps.
- 7 small objects (cubes, cylinders, balls) can be grabbed and carried; they fall when released and can be stacked.
- There are direction arrows on the table. While an object is held, the panel tells you how to get to the green zone.
- The simulation connects to an Arduino over USB through Chrome/Edge and sends its movements to the real arm.

---

## Download and requirements

### Getting the project
The simulation is a single folder. To move it to another computer, copy or zip the `simulation` folder as it is. You don't need to copy `tests/node_modules`; it is downloaded again during test setup.

### Requirements

| For | You need | Download |
|---|---|---|
| Simulation | **Google Chrome** or **Microsoft Edge** + internet connection (the 3D library is loaded from the internet) | https://www.google.com/chrome |
| Arduino | **Arduino IDE** (2.x) | https://www.arduino.cc/en/software |
| Arduino clone board (with CH340 chip) | CH340 driver (usually not needed on recent macOS versions) | The board seller's page |
| Tests (optional) | **Node.js** 20 or later, `clang++` on macOS (Xcode command line tools) | https://nodejs.org |
| Changing the model (optional) | **Blender** 4.1 or later | https://www.blender.org/download |

> Safari does not support connecting the simulation to an Arduino (Web Serial). You can open the simulation in Safari, but the Arduino connection needs Chrome or Edge.

---

## Using the simulation

Double-click `simulation.html` (or drag it into Chrome). No installation needed.

### Keys

| Key | Action |
|---|---|
| `W` / `S` | Up / Down |
| `A` / `D` (or `←` / `→`) | Left / Right |
| `R` / `F` (or `↑` / `↓`) | Forward / Back |
| `O` / `K` | Open / close the gripper (hold) |
| `Space` | Fully open/close the gripper |
| `V` | Reset (home position) |
| `N` | Shuffle the objects |
| Mouse | Left drag: rotate the camera, wheel: zoom, right drag: pan |

The same commands are available as **on-screen buttons** in the panel.

> **Directions are relative to the robot, not the screen.** When you rotate the camera, look at the labeled arrows on the table such as "Forward (R)" and "Left (A)".

### Moving an object to the green zone
1. With the gripper open (`O` or `Space`), go above the object. The red dot shows where the gripper projects onto the table.
2. Go down with `S` to the middle of the object and close with `Space`. The panel shows "holding object".
3. Lift with `W`. Follow the **directions** in the panel, for example "To the green zone: F: back 117 mm, A: left 72 mm".
4. When "You are above the zone" appears and the zone lights up, lower with `S` and release with `Space`.

> The arm cannot reach the area very close to its body (gripper tip closer than 90 mm). When carrying from one side to the other, move forward a little first instead of going straight across.

---

## Control with Vision (hand gestures)

Press **"Control with Vision"** in the top panel. Chrome asks for camera permission; once allowed, the camera image opens at the top right and your hand is shown with skeleton lines. Hand detection runs in real time in the browser with Google's **MediaPipe Hand Landmarker** (the image is not sent anywhere; the model is downloaded from the internet on first use).

Control the arm with the gestures below; no calibration needed. Directions are from your point of view (the camera image is mirrored). If you rotate the scene with the mouse, hand directions stay relative to the screen; the keyboard keys follow the arrows on the table.

| Gesture | Robot |
|---|---|
| Open hand, fingers **up** | Up |
| Open hand, fingers **down** | Down |
| Open hand, fingers **left** / **right** (hand held sideways) | Left / Right |
| Show **2 fingers** up (index + middle) | Forward; a held object is not released |
| Show **1 finger** up (index) | Back; a held object is not released |
| Make a **fist** | If an object is within 4 cm the arm lines itself up, the gripper closes and the object is grabbed |
| **Move** your hand while in a fist (up/down/left/right) | Moves the held object in that direction |
| Make a fist above the green zone and **open** your hand | The gripper opens and the object is released |
| Open hand elsewhere while holding an object | The object does not drop; the hand direction steers the arm |
| Hold the hand diagonally or take it out of the frame | Stop |

- Near the table (below 5 cm, with nothing held) the arm moves more slowly with gestures, which makes lining up easier. Keyboard speed does not change.
- A gesture must be seen in 3 consecutive frames to count; single-frame flicker is ignored.
- If an Arduino is connected, every movement made with Vision goes to the real arm as a `P x,y,z,gripper` command, just like with the keyboard.
- The keyboard and on-screen buttons also work while Vision is on; they can be used together.
- Make the fist **after showing an open hand** to the camera: the model has trouble finding a fist on its own but follows the change from an open hand.
- For best results keep your whole hand in the frame and well lit. The thresholds are at the top of `hand_control.js` (`VERTICAL_ANGLE`, `HORIZONTAL_ANGLE`, `FIST_SHIFT` …).

**Example: moving an object.** Go above the object with an open hand and lower the arm, make a fist (the object is grabbed), move the fist up to lift it, then move the fist or point with an open hand to take it to the green zone. Make a fist above the zone and open your hand to release the object. To release an object outside the green zone, use the `Space` key or the "Open" button.

**Real use with a live camera** (5x speed; [full-speed video](../images/hand_control.mp4)):

![The arm moves objects to the green zone with hand gestures](../images/hand_control.gif)

**Test images with hand photos.** Photos were used instead of the camera image; the purple lines are the points MediaPipe found, and all movements were made with that detection. The images are from an older version: back then forward/back was done by moving the hand closer or farther, now it is done with 2 and 1 fingers. The arm was brought above the object and the green zone with the keyboard.

![Hand gestures and the robot's response](../images/vision_gestures.png)

The camera panel while Vision is on (with a fake test camera):

![Vision camera panel](tests/vision_screenshot.png)

---

## Teach by showing

You make the arm do a task once; it records it and repeats it on its own.

![Teach by showing: teaching and repeating](../images/teach.gif)

Full-speed video: [teach.mp4](../images/teach.mp4)

1. Type a name for the motion in the top panel and press **Record**. The arm goes to the home position.
2. Do the task with hand gestures, the keyboard or the on-screen buttons, then press **Finish**.
3. Select the motion from the list and press **Repeat**. In the simulation the objects return to where they were when the recording started and the arm repeats the task. If an Arduino is connected, the real arm makes the same movement.

- **Any direction key** stops the playback at once; the object in the gripper does not drop.
- Recordings are stored in the browser and are kept when the page closes. A recording can be up to 3 minutes long.
- With a real arm you have to put the object at its starting place: the arm does not see the object, it only follows the path it learned. Keep the area around the arm clear on the first try.

![Teaching steps](../images/teach_steps.png)

In the video, hand photos were used instead of the camera and the hand was recognized with real MediaPipe detection. The final approach to the object and the green zone was done with the keyboard.

---

## Voice command

**Hold** the **T** key (or the 🎤 button in the panel), say the command when "Speak now" appears, and release when done. The arm finds the object, plans its route and moves it.

"Put all objects in the green zone" with a real microphone (5x speed; [full-speed video](../images/voice_command.mp4)). This was recorded with the earlier Turkish commands; the simulation now listens for English:

![All objects are moved by voice command](../images/voice_command.gif)

| Say | What the arm does |
|---|---|
| "Put the red cube in the green zone" | Picks up the object and puts it in a free spot of the green zone |
| "Pick up the blue cylinder" | Grabs and lifts the object |
| "Put it in the green zone" | Puts the held object in the green zone |
| "Put all objects in the green zone" | Moves all objects one by one; tells you if it cannot reach one |
| "Move up five centimeters", "go left" | Moves that way (4 cm if no distance is given) |
| "Release", "close", "go home" | Opens the gripper, closes it, returns to the home position |
| The name of a motion you taught | Repeats that motion |
| **"Stop"** | Stops without waiting for you to release the key, does not drop the object |

Colors: red, blue, green, yellow, purple, turquoise, pink. Objects: cube, cylinder, ball. The arm does not move if it does not understand the phrase.

- Needs Chrome and an internet connection; Chrome **sends the audio to Google** to turn it into text. It listens only while the key is held.
- In an emergency any direction key also stops the arm at once.
- **Choice of recognizer:** Chrome was compared with Vosk, which runs on the computer, on 18 Turkish commands with a real microphone; both got 15 right. Chrome was chosen because Vosk needs a download of about 37 MB.
- Stress test for the move planner: `node voice_stress.mjs 60` in the `tests` folder

---

## Arduino setup

### Wiring (Arduino Uno / Nano)

![Arduino and breadboard wiring](../images/arduino_breadboard_wiring.jpg)

In the photo the orange signal wires go from D3, D5, D6 and D9 to the breadboard; Arduino GND (blue) is connected to the (−) rail and 5V (red) to the (+) rail. Once servos are attached, an external 5V supply is recommended, as below.

| Arduino | Connection |
|---|---|
| **D3** | Base servo signal (orange/yellow) |
| **D5** | Shoulder servo signal |
| **D6** | Elbow servo signal |
| **D9** | Gripper servo signal |
| **GND** | Breadboard (−) rail, **shared** with the (−) of the external supply |

The red (+) wires of the servos go to an **external 5V supply** (at least 2A), the brown/black wires to the (−) rail.

```
 External 5V (+) ──────── breadboard (+) ──── red servo wires
 External 5V (−) ──┬───── breadboard (−) ──── brown servo wires
 Arduino GND ──────┘
 Arduino D3 / D5 / D6 / D9 ──── base / shoulder / elbow / gripper signal
 Arduino USB ──── computer
```

- **Do not power the servos from the Arduino's 5V pin.** The Arduino may reset or be damaged.
- Do not connect the external supply's +5V to the Arduino's 5V pin; GND must be the only shared connection.
- Optional: put a 470–1000 µF electrolytic capacitor between the (+) and (−) rails (long leg to +). It helps if the servos jitter or the Arduino resets.
- The code is set up for small servos of SG90 / MG90S size.
- The code also runs **without servos attached** and can be tested from the Serial Monitor.

### Uploading the code
1. Open `robot_arm/robot_arm.ino` in the Arduino IDE.
2. Select your board (for example Arduino Uno / Nano) from **Tools → Board** and the port from **Tools → Port**. On CH340 clone boards the port appears as `wchusbserial…` or `usbserial…`.
3. Press **Upload** (→) and wait for "Done uploading".

### Keyboard control from the Serial Monitor
Open the Serial Monitor. Set the speed to **9600 baud** and the line ending to **New Line**. Type a letter and press Enter:

| Command | Action |
|---|---|
| `w` / `s` | Up / down 5 mm |
| `a` / `d` | Left / right 5 mm |
| `r` / `f` | Forward / back 5 mm |
| `o` / `k` | Open / close the gripper by 10% |
| `v` | Reset (home position) |
| `?` | Print the status |

Several letters can be typed at once: `rrrr` moves the arm 4 steps forward. Example output:
```
4 DOF Robot Arm ready.
w/s up-down, a/d left-right, r/f forward-back, o/k gripper, v reset, ? status
Position X=150 Y=0 Z=110 | Gripper %100 | Servo: 90,90,132,90
```

### Calibration (once servos are attached)
1. Connect the servos before assembling the arm and bring them to the home position with `v` (servo angles 90°, 90°, 132°, 90°).
2. Attach the servo horns and arm parts at these angles.
3. If a joint turns the wrong way, set its `..._DIR` value at the top of `robot_arm.ino` to `-1` (adjust `..._OFFSET` if needed) and upload the code again.
4. If the gripper does not fully open or close, change the `GRIPPER_CLOSED` / `GRIPPER_OPEN` angles.
5. If your arm has different dimensions (`H`, `L1`, `L2`, `G`), change them the same way in both `robot_arm.ino` and `kinematics.js`.

---

## Connecting the simulation to the Arduino

1. **Quit** the Arduino IDE completely (⌘Q). While the Serial Monitor is open, no other program can use the port.
2. Open `simulation.html` in **Chrome**.
3. Press **"Connect to Arduino (USB)"** and select the Arduino's port from the list.
4. The button turns green. Every movement in the simulation is sent to the Arduino as `P x,y,z,gripper` (for example `P150,0,110,100`). The Arduino's RX light blinks.

Data flows one way: **simulation → Arduino → servos**. Commands typed in the Serial Monitor do not show up in the simulation.

---

## Tests

When running for the first time, in the project folder:
```bash
cd tests
npm install
npx playwright install chromium     # headless Chromium for the tests (~100 MB)
npm test
```

**Unit tests (35):**
- Inverse kinematics → forward kinematics gives the same point (0.01 mm).
- All objects on the table and the green zone are reachable; unreachable points are rejected.
- The DH matrix method gives the same result as the analytical solution in the whole workspace; starting from the previous solution it converges in at most 3 iterations.
- The Arduino code compiles on a computer without warnings and computes the same angles as the simulation. All key commands, reset, the limit warning and the `P` command work; malformed commands are ignored.
- The Blender model's joint hierarchy and dimensions match the kinematics.
- Vision gesture recognition: up/down/left/right hand directions, 2 fingers forward, 1 finger back, grabbing and moving with a fist, flicker filtering. Directions are also tested with points measured from real hand photos.
- Voice: English phrases become the right command.

**Browser tests (19)** run in real Chromium:
- The page opens without errors and the Blender model loads.
- The gripper in the 3D model matches the computed point.
- Every key moves the right axis, and the motion is smooth.
- The robot is driven with the keyboard and an object is moved to the green zone, following only the directions in the panel.
- The on-screen buttons work.
- Synthetic hand gestures move the arm on the right axis; an object is grabbed with a fist, moved and released; the keyboard also works while Vision is on.
- Voice command: the named object is moved, "stop" stops the arm, all seven objects are put in the green zone.
- Teach by showing: the taught move is repeated with less than 5 mm deviation, a direction key stops the playback, the recording survives a page reload.
- The "Control with Vision" button opens the camera (a fake one) and the hand detection model loads.
- `tests/screenshot.png` is saved during the run.

Unit tests only: `node --test tests/unit.test.mjs`

---

## Changing the robot model (Blender)

The robot is modeled in Python by the `blender/robot_design.py` script. You can change part sizes, colors and details in that file. Then run the following in the project folder:

```bash
# 1) Build the model: robot_arm.glb, blender/robot_arm.blend and blender/preview.png
/Applications/Blender.app/Contents/MacOS/Blender -b -P blender/robot_design.py -- .

# 2) Embed the model in the simulation (robot_model.js)
node tools/embed_model.mjs
```

The model's joint objects must have these names: `Body`, `Shoulder`, `Elbow`, `Wrist`, `FingerLeft`, `FingerRight`. Each object's origin must lie on its own rotation axis, with the model in rest pose (arm straight and horizontal). If the model cannot be loaded, the simulation automatically shows a simple fallback robot.

---

## Technical details

### Dimensions (mm)
| | Value | Description |
|---|---|---|
| `H` | 70 | Table to shoulder axis |
| `L1` | 120 | Shoulder → elbow |
| `L2` | 120 | Elbow → wrist |
| `G` | 60 | Wrist → gripper center |
| Home position | X 150, Y 0, Z 110 | |

Coordinates are relative to the robot: **X forward, Y left, Z up**.

### Inverse kinematics
- **Arduino:** analytical solution (law of cosines). Fast, runs easily on an Uno.
- **Simulation:** DH table + Jacobian (damped least squares). Each frame starts from the previous solution, so it converges in about 2 iterations. The tests verify that both methods give the same result.

| Joint | θ | d | a | α |
|---|---|---|---|---|
| 1 Base | yaw | H | 0 | 90° |
| 2 Shoulder | a | 0 | L1 | 0 |
| 3 Elbow | −b | 0 | L2 | 0 |
| 4 Wrist | −(θ2+θ3) | 0 | G | 0 |

The constraint θ4 = −(θ2+θ3) keeps the gripper horizontal at all times.

### Servo angles
`servo = OFFSET + DIR × joint angle`. Defaults: base = 90 + yaw, shoulder = a, elbow = b, gripper = 30° (closed) … 90° (open). The Arduino moves the servos at most 1.5° every 15 ms; this keeps the motion smooth and reduces sudden current draw.

### Serial protocol (9600 baud)
- Single-letter commands: `w s a d r f o k v ?`
- Line sent by the simulation: `P<x>,<y>,<z>,<gripper%>\n` (integers, mm and %). Unreachable or malformed lines are ignored.

---

## Troubleshooting

| Symptom | Solution |
|---|---|
| Meaningless characters like `⸮⸮⸮` in the Serial Monitor | Set the speed to **9600 baud**, clear the screen (trash icon), press RESET. |
| Text is cut off halfway | Close and reopen the Serial Monitor or press RESET. The monitor can catch the text midway while the Arduino restarts. |
| The simulation says "Could not connect" / the port is not listed | Quit the Arduino IDE completely (the Serial Monitor holds the port). Make sure the USB cable is a data cable. |
| "This browser does not support Web Serial" | Use Chrome or Edge. |
| The arm does not move in one direction | You have reached the edge of the workspace (the Serial Monitor prints "Unreachable position"). Areas very close to the body or too far away cannot be reached. |
| Servos jitter / the Arduino resets | Use an external supply of at least 2A with a shared GND. Add a capacitor. |
| A joint turns the wrong way | Set that joint's `_DIR` value to `-1` in `robot_arm.ino`. |
| The robot in the simulation is made of simple boxes | The Blender model could not be loaded. Make sure `robot_model.js` is in the same folder as `simulation.html`. |
| "Camera permission was denied" | Allow it from the camera icon in the address bar. On macOS, allow Chrome under System Settings → Privacy & Security → Camera. |
| Vision does not detect the hand / wrong direction | Keep your whole hand in the frame and well lit. |
| The simulation is empty/black | Check the internet connection (the 3D library is loaded from a CDN). |

---

## Problems and solutions

In the before/after images the same hand photos were given to the old and the new version.

**Wrong and right, side by side** (wrong on the left, right on the right):

![Wrong and right, side-by-side video](../images/before_after.gif)

Video: [before_after.mp4](../images/before_after.mp4) · Screenshots: [before_after.png](../images/before_after.png). The wrong side was recorded by running the faulty code again.

**1. The "right" gesture was taken for "up".** The direction was computed from the wrist to the palm; when the wrist bent, the palm still pointed up.
*Solution:* The direction now comes from the fingers, and the side the wrist bends to is taken into account.

![Right gesture: before and after](../images/issue_right.png)

**2. The fist was not detected.** MediaPipe cannot find a fist seen from above on its own.
*Solution:* Show an open hand first, then make a fist. Once the model has found the hand, it follows the change to a fist.

![Fist: on its own and after an open hand](../images/issue_fist.png)

**3. The object got stuck in the gripper.** If the hand left the frame for a moment while in a fist, the gripper did not open even when the hand opened.
*Solution:* The program remembers that it is holding an object; the gripper opens when the hand is seen open again.

![Gripper: before and after](../images/issue_gripper.png)

**4. The left panel made the screen narrow.**
*Solution:* The panel was placed horizontally at the top with the camera below it. The scene was shifted down 50 pixels so the panel does not cover the robot.

![Panel: before and after](../images/issue_panel.png)

**5. Tests sometimes failed.** The hand detection files (~17 MB) did not download within 60 seconds on slow internet, and the tests waited a fixed time for the arm to stop.
*Solution:* The download limit was raised to 180 seconds, and the test now waits until the arm has actually stopped.

**6. Buttons overlapped after "Teach by showing" was added.** When columns were narrowed to fit the new section, the key icons spilled over the buttons; the tests did not show this, a recorded video did.
*Solution:* The key column was widened and the new section takes less space. An overflow in the panel now fails a test.

![Panel buttons: before and after](../images/issue_buttons.png)

**7. Tests failed on a slow computer.** On battery and in power saving mode the simulation fell behind real time, and tests that waited a fixed time failed.
*Solution:* The tests now wait on the simulation's own clock.

**8. Forward/back was hard.** Moving the hand closer to and farther from the camera was hard to control.
*Solution:* 2 fingers mean forward, 1 finger means back, and calibration is gone.

**9. The object dropped on the way to the green zone.** The gripper opened when a fist looked open for a moment or when an open hand pointed in a direction.
*Solution:* With hand gestures, a held object is released only above the green zone.

**10. The arm seemed to drift sideways when moving forward/back.** The camera looked at the arm at an angle, so straight motion drifted to the right on screen.
*Solution:* The camera was moved right behind the arm. A third finger showing for a moment during forward/back no longer moves the arm sideways either.

**11. The arm moved forward/back while the hand pointed down.** Some fingers of a hand hanging down looked short to the camera, so it was taken for 1-2 fingers. Directions also did not match the screen when the scene was rotated with the mouse.
*Solution:* Forward/back only counts while the fingers point up. Hand directions are now relative to the screen.

**12. Lining up with an object was hard.** The arm went past the object and the gripper closed on nothing.
*Solution:* The arm slows down near the table when controlled by hand. When a fist is made, it lines itself up with the nearby object.

**Not tried yet:** A real arm with this version. The English voice commands with a real microphone. If fingers leave the frame, the hand is sometimes still not found.

---

## Project history: what we did

1. **First version:** 4 DOF arm simulation with Three.js, small objects, grabbing/releasing, a green drop zone. Arduino code with analytical inverse kinematics. Keyboard control through the Serial Monitor and Web Serial.
2. **Blender design:** The robot was modeled in Blender 5.2 with a Python script: rounded edges, smooth shading, servo boxes, fingers with rubber pads. It was exported as GLB and embedded in the simulation. Environment reflections, tone mapping and accelerated motion were added to the simulation.
3. **Tests:** The Arduino code was compiled and tested on a computer with fake `Arduino.h` / `Servo.h` files; browser tests were written with Playwright. The tests found a rounding error that made the servos twitch by 1° at power-up, and it was fixed.
4. **Matrix-based inverse kinematics (DH + Jacobian)** was added. At first it found no solution at 8287 points and bent the arm backwards at 77 points. This was fixed with step limiting, angle wrapping and the right starting value; it now matches the analytical solution in the whole workspace.
5. **Keys were rearranged:** W/S up-down, A/D left-right, R/F forward-back, V reset.
6. **Real board:** Text was garbled at 115200 baud on a CH340 clone board, so the speed was lowered to 9600. All commands were verified on the board.
7. **Ease of use:** Direction arrows on the table, directions to the green zone while holding an object, and a glow when above the zone were added.
8. **Control with Vision:** Gesture recognition was added using the camera and MediaPipe hand detection. The gestures in the reference hand photos (open hand pointing up, down, left, right, hand moving closer to the camera, fist) were turned into robot commands; grabbing and moving with a fist and releasing by opening the hand were added. Keyboard control works as before.
9. **Hand detection was improved:** The direction calculation and gripper release were fixed, tests with real hand photos were added, and the panel was moved to the top. Details: [Problems and solutions](#problems-and-solutions).
10. **Teach by showing:** The arm is shown a task once, records it and repeats it on its own.
11. **Voice command:** Hold T and name an object; the arm finds it and moves it on its own. The first version understood Turkish.
12. **English translation:** The interface, voice commands, code, tests and documentation were translated from Turkish to English.
