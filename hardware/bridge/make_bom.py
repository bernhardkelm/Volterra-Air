#!/usr/bin/env python3
"""Grouped BOM (CSV) + Mouser cart-upload CSV from the Volterra main-PCB schematic.
Usage: make_bom.py <schematic.kicad_sch> <out_dir>"""
import csv, os, re, sys
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from sx import *

SCH, OUT = sys.argv[1], sys.argv[2]
root = parse(open(SCH).read())
rows = {}
for sym in findall(root, 'symbol'):
    lid = find(sym, 'lib_id')
    if not lid or lid[1].startswith('power:'): continue
    get = lambda n: (prop(sym, n) or [None, None, ''])[2]
    ref = get('Reference')
    if ref.startswith('H'): continue                       # mounting holes: no part
    dnp = find(sym, 'dnp')[1] == 'yes' or 'DNP' in get('Value')
    value = re.sub(r'\s*\(?DNP\)?', '', get('Value')).strip()
    key = (get('MPN') or value, get('Footprint').split(':')[-1], dnp)
    r = rows.setdefault(key, dict(refs=[], values=[], footprint=get('Footprint').split(':')[-1],
                                  mfr=get('Manufacturer'), mpn=get('MPN'), mouser=get('Mouser'), dnp=dnp))
    r['refs'].append(ref); r['values'].append(value)
for r in rows.values():
    r['value'] = r['values'][0] if len(set(r['values'])) == 1 else (r['mpn'] or r['values'][0])

def natkey(ref):
    m = re.match(r'([A-Z]+)(\d+)', ref); return (m.group(1), int(m.group(2)))
lines = sorted(rows.values(), key=lambda r: (r['dnp'], natkey(sorted(r['refs'], key=natkey)[0])))
os.makedirs(OUT, exist_ok=True)
with open(os.path.join(OUT, 'volterra-bridge-bom.csv'), 'w', newline='') as f:
    w = csv.writer(f)
    w.writerow(['References', 'Qty', 'Value', 'Footprint', 'Manufacturer', 'MPN', 'Mouser', 'Fitted'])
    for r in lines:
        refs = sorted(r['refs'], key=natkey)
        w.writerow([' '.join(refs), len(refs), r['value'], r['footprint'], r['mfr'], r['mpn'], r['mouser'],
                    'no (DNP)' if r['dnp'] else 'yes'])
# Mouser BOM upload: fitted parts only, merged by Mouser number
cart = {}
for r in lines:
    if r['dnp'] or not r['mouser']: continue
    c = cart.setdefault(r['mouser'], [0, [], r['mpn']]); c[0] += len(r['refs']); c[1] += r['refs']
with open(os.path.join(OUT, 'volterra-bridge-mouser.csv'), 'w', newline='') as f:
    w = csv.writer(f)
    w.writerow(['Mouser Part Number', 'Manufacturer Part Number', 'Quantity', 'Customer Part Number'])
    for mouser, (qty, refs, mpn) in cart.items():
        w.writerow([mouser, mpn, qty, ' '.join(sorted(refs, key=natkey))])
print(open(os.path.join(OUT, 'volterra-bridge-bom.csv')).read())
print(open(os.path.join(OUT, 'volterra-bridge-mouser.csv')).read())
