"""Run with the paths to d3-celestial's constellations.lines.json and constellations.json (see public/stars.txt)."""
import json
import sys
from math import cos, radians, sin
from pathlib import Path

# Where Mars' north pole points (marsBody.pole in src/config/skyBodies.ts), and Jezero's latitude.
pole_ra, pole_dec = radians(317.681), radians(52.887)
latitude = radians(18.4)
# d3-celestial ranks constellations 1 (best known) to 3 (faint and small).
last_rank = 2


def rises(ra, dec):
    """Whether a point of the sky, in degrees, ever clears the horizon at Jezero."""
    ra, dec = radians(ra), radians(dec)
    return sin(pole_dec) * sin(dec) + cos(pole_dec) * cos(dec) * cos(ra - pole_ra) > -cos(latitude)


def features(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))['features']


def place(point):
    return [round(point[0] % 360, 2), round(point[1], 2)]


names = {item['id']: item for item in features(sys.argv[2])}
out = []
for item in features(sys.argv[1]):
    named = names.get(item['id'])
    if not named or int(named['properties']['rank']) > last_rank:
        continue
    lines = [[place(point) for point in line] for line in item['geometry']['coordinates']]
    if not any(rises(*point) for line in lines for point in line):
        continue
    out.append({'name': named['properties']['name'], 'at': place(named['geometry']['coordinates']), 'lines': lines})

target = Path(__file__).resolve().parents[1] / 'src/content/constellations.json'
target.write_text('[\n' + ',\n'.join(json.dumps(c, separators=(',', ':'), ensure_ascii=False) for c in out) + '\n]\n', encoding='utf-8')
