# 4 DOF Robot Arm Simulation

**▶ Try it in your browser: https://sudeyldz10.github.io/robotic-arm-project/** (Chrome on a computer recommended)

Open `simulation/simulation.html` in Chrome: a 3D simulation of a 4-axis robot arm (base, shoulder, elbow, gripper) modeled in Blender. The gripper tip is driven along Cartesian axes with the keyboard (W/S up-down, A/D left-right, R/F forward-back, O/K gripper, V reset); small objects on the table are picked up and moved to the green zone. With the **Control with Vision** button in the top panel, the arm is also controlled by hand gestures seen by the computer's camera (direction of the open hand: up/down/left/right, 2 fingers: forward, 1 finger: back, fist: grab, open the hand above the green zone: release). The simulation connects to an Arduino over USB (Web Serial) and sends its movements to a real arm running `simulation/robot_arm/robot_arm.ino`. Details: [simulation/README.md](simulation/README.md).

![Simulation](simulation/tests/screenshot.png)

> The recordings below were made before the interface was translated, so their on-screen text is in Turkish.

**Control with hand gestures** (real use with a live camera, 5x speed; [full-speed video](images/hand_control.mp4)):

![The arm moves objects to the green zone with hand gestures](images/hand_control.gif)

Step by step (approach, grab, carry, release):

![Approach, grab, carry, release: the yellow cube is placed in the green zone by hand](images/hand_steps.png)

**Teach by showing:** Show the arm a task once; it records it and repeats it on its own ([details](simulation/README.md#teach-by-showing)).

**Voice command:** Hold the T key and say "Put the red cube in the green zone"; the arm finds the object and moves it ([details](simulation/README.md#voice-command)). Below, the arm is told to put all objects in the green zone (5x speed; [full-speed video](images/voice_command.mp4)). The video uses the earlier Turkish commands; the simulation now listens for English:

![All objects are moved by voice command](images/voice_command.gif)

The problems we ran into and how we solved them, with before/after images and a [side-by-side video](images/before_after.mp4): [Problems and solutions](simulation/README.md#problems-and-solutions)

## Folders
- `simulation/` – 3D simulation, Blender model, the Arduino code the simulation can connect to over USB (`robot_arm/robot_arm.ino`) and automated tests
- `images/` – README images and videos
- `index.html` – redirects the site address to the simulation
