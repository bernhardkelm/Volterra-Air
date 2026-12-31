#!/usr/bin/env python3
"""Pin-by-pin diff of a KiCad netlist against the agreed Volterra main-PCB intent."""
import re, sys

PI = {1:'+3V3',2:'+5V',3:'GPIO2_SDA',4:'+5V',5:'GPIO3_SCL',6:'GND',7:'GPIO4',8:'GPIO14_TXD',9:'GND',10:'GPIO15_RXD',
      11:'GPIO17',12:'GPIO18_I2S_BCLK',13:'GPIO27',14:'GND',15:'GPIO22',16:'GPIO23',17:'+3V3',18:'GPIO24',19:'GPIO10_MOSI',
      20:'GND',21:'GPIO9_MISO',22:'GPIO25',23:'GPIO11_SCLK',24:'GPIO8',25:'GND',26:'GPIO7',27:'ID_SD',28:'ID_SC',29:'GPIO5',
      30:'GND',31:'GPIO6',32:'GPIO12',33:'GPIO13',34:'GND',35:'GPIO19_I2S_LRCLK',36:'GPIO16',37:'GPIO26',38:'GPIO20_I2S_DIN',
      39:'GND',40:'GPIO21_I2S_DOUT'}
intent = {}
for j in ('J1', 'J2'):                      # full 1:1 pass-through Pi <-> HiFiBerry
    for p, n in PI.items(): intent[(j, str(p))] = n
# encoders: (ref, A/CLK, B/DT, S1/SW, A-cap, B-cap, SW-cap) -- matches firmware/config/hardware.json
ENC = [('SW1', 'GPIO5', 'GPIO7', 'GPIO8', 'C1', 'C2', 'C9'),    # main   (index 0)
       ('SW2', 'GPIO12', 'GPIO13', 'GPIO26', 'C3', 'C4', 'C10'), # zone 1 (index 1)
       ('SW3', 'GPIO23', 'GPIO24', 'GPIO25', 'C5', 'C6', 'C11'), # zone 2 (index 2)
       ('SW4', 'GPIO17', 'GPIO27', 'GPIO22', 'C7', 'C8', 'C12')] # zone 3 (index 3)
for sw, a, b, s, ca, cb, cs in ENC:
    intent.update({(sw, 'A'): a, (sw, 'B'): b, (sw, 'S1'): s, (sw, 'C'): 'GND', (sw, 'S2'): 'GND'})
    for c, n in ((ca, a), (cb, b), (cs, s)):
        intent[(c, '1')] = n; intent[(c, '2')] = 'GND'
for j in ('J3', 'J4', 'J5'):                 # Qwiic / STEMMA QT order
    intent.update({(j, '1'): 'GND', (j, '2'): '+3V3', (j, '3'): 'GPIO2_SDA', (j, '4'): 'GPIO3_SCL'})
for c in ('C13', 'C14', 'C15', 'C16'):
    intent[(c, '1')] = '+3V3'; intent[(c, '2')] = 'GND'

txt = open(sys.argv[1]).read()
actual = {}
nets = txt[txt.index('(nets'):]
for block in re.split(r'\(net\s*\n', nets)[1:]:
    m = re.search(r'\(name "([^"]+)"\)', block)
    if not m: continue
    name = m.group(1).lstrip('/')
    for r, pin in re.findall(r'\(ref "([^"]+)"\)\s*\(pin "([^"]+)"\)', block):
        actual[(r, pin)] = name
errors = []
for k, v in sorted(intent.items()):
    a = actual.get(k)
    if a is None: errors.append('MISSING  %s.%s should be %s' % (k[0], k[1], v))
    elif a != v and not a.startswith('unconnected'): errors.append('WRONG    %s.%s is %s, should be %s' % (k[0], k[1], a, v))
    elif a != v: errors.append('UNCONN   %s.%s should be %s' % (k[0], k[1], v))
for k, v in sorted(actual.items()):
    if k not in intent and not v.startswith('unconnected'): errors.append('EXTRA    %s.%s on %s (not in intent)' % (k[0], k[1], v))
print('intent pins: %d | netlist pins: %d' % (len(intent), len(actual)))
print('\n'.join(errors) if errors else 'MATCH: every pin is on its intended net, no extra connections')
sys.exit(1 if errors else 0)
