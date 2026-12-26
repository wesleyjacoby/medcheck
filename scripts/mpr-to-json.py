#!/usr/bin/env python3
"""Usage: python3 scripts/mpr-to-json.py private/mpr-YYYY-MM-DD.xlsx
Writes private/mpr.json: registration number -> ingredients, dosage form codes. Standard library only."""
import json, re, sys, zipfile
import xml.etree.ElementTree as ET

NS = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
z = zipfile.ZipFile(sys.argv[1])
strings = []
if 'xl/sharedStrings.xml' in z.namelist():
    strings = [''.join(t.text or '' for t in si.iter(NS + 't'))
               for si in ET.fromstring(z.read('xl/sharedStrings.xml'))]

def rows(sheet):
    for row in ET.fromstring(z.read(sheet)).iter(NS + 'row'):
        cells = {}
        for c in row.iter(NS + 'c'):
            col = re.match('[A-Z]+', c.get('r')).group()
            v = c.find(NS + 'v')
            if c.get('t') == 's' and v is not None:
                cells[col] = strings[int(v.text)]
            elif c.get('t') == 'inlineStr':
                cells[col] = ''.join(t.text or '' for t in c.iter(NS + 't'))
            elif v is not None:
                cells[col] = v.text
        yield {k: (val or '').strip() for k, val in cells.items()}

def key(number):
    parts = re.sub(r'\s', '', number).upper().split('/')
    return '/'.join(re.sub(r'^0+(?=\d)', '', p) for p in parts) if len(parts) == 3 else None

products = {}
for sheet in sorted(n for n in z.namelist() if re.match(r'xl/worksheets/sheet\d+\.xml', n)):
    current = None
    for i, r in enumerate(rows(sheet)):
        if i == 0:
            continue  # header
        if r.get('C'):
            current = key(r['C'])
            if current:
                p = products.setdefault(current, {'ingredients': {}, 'forms': []})
                if r.get('K') and r['K'].upper() not in p['forms']:
                    p['forms'].append(r['K'].upper())
        elif r.get('G'):
            current = None
        # Later rows with no registration number carry the other ingredients of a combination.
        if current and r.get('H'):
            amount = ' '.join(x for x in (r.get('I'), r.get('J')) if x)
            products[current]['ingredients'].setdefault(r['H'].lower(), [r['H'], amount])

out = {k: {'ingredients': list(p['ingredients'].values()), 'forms': p['forms']} for k, p in products.items()}
with open('private/mpr.json', 'w') as f:
    json.dump(out, f)
print(f'{len(out)} products written to private/mpr.json')
