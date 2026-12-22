"""Run with the path to AstroNexus HYG v4.1 hygdata_v41.csv (see public/stars.txt)."""
import csv
import json
import sys
from pathlib import Path

stars = []
with open(sys.argv[1], newline='', encoding='utf-8') as source:
    for row in csv.DictReader(source):
        if row['proper'] == 'Sol' or float(row['mag']) > 6 or float(row['dec']) < -45:
            continue
        # Right ascension in degrees, declination, apparent magnitude, B-V colour index.
        stars.append([round(float(row['ra']) * 15, 3), round(float(row['dec']), 3),
                      float(row['mag']), round(float(row['ci'] or 0.4), 2)])

target = Path(__file__).resolve().parents[1] / 'src/content/stars.json'
target.write_text('[\n' + ',\n'.join(json.dumps(s, separators=(',', ':')) for s in stars) + '\n]\n')
