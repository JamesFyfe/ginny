"""Run with the path to AstroNexus HYG v4.1 hygdata_v41.csv (see public/stars.txt)."""
import csv
import json
import sys
from math import cos, radians, sin
from pathlib import Path

# Where Mars' north pole points (marsBody.pole in src/config/skyBodies.ts), and Jezero's latitude.
pole_ra, pole_dec = radians(317.681), radians(52.887)
latitude = radians(18.4)


def rises(ra, dec):
    """Whether a star, in degrees, ever clears the horizon at Jezero."""
    ra, dec = radians(ra), radians(dec)
    sin_mars_dec = sin(pole_dec) * sin(dec) + cos(pole_dec) * cos(dec) * cos(ra - pole_ra)
    return sin_mars_dec > -cos(latitude)


stars = []
with open(sys.argv[1], newline='', encoding='utf-8') as source:
    for row in csv.DictReader(source):
        if row['proper'] == 'Sol' or float(row['mag']) > 6:
            continue
        if not rises(float(row['ra']) * 15, float(row['dec'])):
            continue
        # Right ascension in degrees, declination, apparent magnitude, B-V colour index.
        stars.append([round(float(row['ra']) * 15, 3), round(float(row['dec']), 3),
                      float(row['mag']), round(float(row['ci'] or 0.4), 2)])

target = Path(__file__).resolve().parents[1] / 'src/content/stars.json'
target.write_text('[\n' + ',\n'.join(json.dumps(s, separators=(',', ':')) for s in stars) + '\n]\n')
