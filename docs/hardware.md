# Hardware

> [!WARNING]
> The main board and the case have not been built and tested yet. The wiring below works without them, on a breadboard.

## Main board

One board carries the four encoders, their capacitors and three sockets for the LED matrices. The Raspberry Pi and the HiFiBerry DAC+ ADC sit next to each other on its bottom side, all 40 GPIO pins are passed through.

| | |
|---|---|
| Size | 200 × 54 mm, 2 layers, 1.6 mm, six M3 holes |
| KiCad 10 project | `hardware/bridge/kicad/` |
| Production files | `hardware/bridge/fab/`: Gerber, drill files and a 3D model |
| Parts | `hardware/bridge/bom/`: list of parts and an upload file for Mouser |

The design rules follow AISLER, which takes the `.kicad_pcb` file directly. After a change, fill all zones and save before exporting: GND is only connected through the two fills.

| Connector | Goes to |
|---|---|
| J1 | Raspberry Pi, pin 1 has the square pad |
| J2 | HiFiBerry DAC+ ADC |
| J3, J4, J5 | Matrix of zone 1, 2 and 3, JST-SH with Qwiic pin order: GND, 3.3 V, SDA, SCL |

Two scripts help with changes, run them in `hardware/bridge/`:

```bash
python3 make_bom.py kicad/volterra-bridge.kicad_sch bom    # writes the parts lists
python3 check_netlist.py <netlist>                         # compares an exported netlist with the pins below
```

## Case

`hardware/case/Volterra-Air.3mf` is a Bambu Studio project with top shell, base, main knob and three zone knobs. The matrices are screwed into the case.

## LED matrices

Three Adafruit 1080 (8×8 with HT16K33 backpack) share the I2C bus. Older backpacks only have solder pads (VCC, GND, SDA, SCL), and the matrix itself has to be soldered to the backpack too.

The solder bridges A0 and A1 on the back set the address:

| Zone | A0 | A1 | Address |
|---|---|---|---|
| Zone 1 | open | open | `0x70` |
| Zone 2 | open | bridged | `0x72` |
| Zone 3 | bridged | open | `0x71` |

Without the main board, wire all three in parallel to the same pins of the Pi:

| Pi pin | Signal | Wire |
|---|---|---|
| 1 | 3.3 V → VCC | Red |
| 6 | GND | Black |
| 3 | SDA (GPIO 2) | Yellow |
| 5 | SCL (GPIO 3) | White |

Ready-made Qwiic cables use other colours, there blue is SDA and yellow is SCL.

Check the bus, the matrices answer at 70, 71 and 72:

```bash
i2cdetect -y 1
```

## Knobs

| Knob | CLK | DT | SW |
|---|---|---|---|
| Main | GPIO 5 (pin 29) | GPIO 7 (pin 26) | GPIO 8 (pin 24) |
| Zone 1 | GPIO 12 (pin 32) | GPIO 13 (pin 33) | GPIO 26 (pin 37) |
| Zone 2 | GPIO 23 (pin 16) | GPIO 24 (pin 18) | GPIO 25 (pin 22) |
| Zone 3 | GPIO 17 (pin 11) | GPIO 27 (pin 13) | GPIO 22 (pin 15) |

Bare encoders have no labels:

- **Side with 3 pins:** the middle one is GND, the outer two are CLK and DT. If the knob turns the wrong way, swap them.
- **Side with 2 pins:** the push button, one pin is GND and the other SW. They are connected while the knob is pressed.

Modules with a VCC pin get 3.3 V there. Put a 10 nF ceramic capacitor between CLK and GND and another one between DT and GND, the main board has a third one on SW. The server switches the pull-ups on by itself.

Wire colours used here: red VCC, black GND, green CLK, blue DT, purple SW.

`pinctrl get 17` shows the state of a pin without disturbing the running server. It takes one pin at a time.

## Changing pins or addresses

Pins and addresses are in `firmware/config/hardware.json`, the addresses as decimal numbers (0x70 = 112, 0x71 = 113, 0x72 = 114). Restart the server after a change.

## Hardware tests

The scripts in `firmware/hardware-tests/` check the wiring without the server and use the same `hardware.json`. Stop the service first (`make stop`), so that the pins and the bus are free.

```bash
cd firmware/hardware-tests && npm install   # once
node test-all-encoders.mjs                  # all four knobs
node test-encoder.mjs 2                     # one knob, 0 is the main knob, 1 to 3 are the zones
node test-matrices.mjs                      # all three matrices
```

## Notes for driver code

- **Matrix columns are rotated.** The hardware shifts every column byte left by one, so the server rotates it right before sending: `((b >> 1) | (b << 7)) & 0xff`. Rows are not affected.
- **Brightness** is the single byte `0xe0 | level` with a level from 0 to 15.
- **GPIO goes through the `gpiod` command line tools.** No npm library works reliably on kernel 6 with a current Node: `onoff` needs the removed sysfs interface, `pigpio` is broken since Bookworm, and native bindings do not compile with Python 3.13. The server starts one `gpiomon` process for all pins. The syntax is that of libgpiod 2, version 1 has no `--chip`:

  ```bash
  gpiomon --chip gpiochip0 --bias pull-up --format '%o %e' 17 27 22
  ```

  Each line is the pin and the event, 1 for rising and 2 for falling.
