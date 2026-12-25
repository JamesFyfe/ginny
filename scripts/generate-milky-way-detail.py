"""The fine detail the Milky Way shows when the onboard camera zooms in.

Run with the path to NASA's milkyway_2020_16k_gal.exr (see public/stars.txt). Needs numpy,
Pillow, the game's node_modules and about 6 GB of memory.
"""
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

root = Path(__file__).resolve().parents[1]
width, height = 16384, 8192
# Degrees either side of the galaxy's plane (milkyWayDetail in src/config/sky.ts).
half = 20
rows = round(height * half / 180)
# three's own loader reads the EXR: linear light, RGBA, galactic south first. Only the band is kept.
decode = """
import fs from 'fs'
import { HalfFloatType } from 'three'
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js'
const [, from, to, start, end] = process.argv
const file = fs.readFileSync(from)
const loader = new EXRLoader()
loader.setDataType(HalfFloatType)
const { data } = loader.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.length))
const band = data.subarray(+start, +end)
fs.writeFileSync(to, Buffer.from(band.buffer, band.byteOffset, band.byteLength))
"""
with tempfile.TemporaryDirectory() as folder:
    band = Path(folder) / 'band'
    ends = [str((height // 2 + side * rows) * width * 4) for side in (-1, 1)]
    subprocess.run(['node', '--max-old-space-size=12000', '--input-type=module', '-e', decode, str(Path(sys.argv[1]).resolve()), str(band), *ends],
                   cwd=root, check=True)
    light = np.fromfile(band, np.float16).reshape(rows * 2, width, 4)[::-1, :, :3].mean(2, dtype=np.float32)

# Single stars are held down, as in the picture of the whole band (generate-milky-way.py).
eight = Image.fromarray((np.clip(light, 0, 1) ** (1 / 2.2) * 255).round().astype(np.uint8))
around = (np.asarray(eight.filter(ImageFilter.MedianFilter(5)), np.float32) / 255) ** 2.2
fine = np.minimum(light, around * 3 + 0.003)
for axis in (0, 1):
    fine = np.roll(fine, -1, axis) * 0.2 + fine * 0.6 + np.roll(fine, 1, axis) * 0.2

# What that picture already shows, at its own sharpness: the detail is what this one adds to it, as a share.
picture = Image.fromarray(fine)
coarse = picture.resize((6144, round(1024 * half / 30)), Image.Resampling.LANCZOS).resize(picture.size, Image.Resampling.BICUBIC)
share = (fine + 0.004) / (np.maximum(np.asarray(coarse), 0) + 0.004)
# It ends before the edges do.
b = np.abs(np.linspace(-half, half, rows * 2))[:, None]
edge = np.clip((half - b) / 5, 0, 1)
share = 1 + (share - 1) * edge
levels = np.round(np.sqrt(np.clip(share / 2.5, 0, 1)) * 255).astype(np.uint8)

# No screen takes a picture this wide: two halves, one over the other, each with a few pixels of
# the other at its ends so there is no seam.
spare = 8
halves = []
for start in (0, width // 2):
    columns = np.arange(start - spare, start + width // 2 + spare) % width
    halves.append(Image.fromarray(levels[:, columns]).resize((8192, rows * 2), Image.Resampling.LANCZOS))
both = Image.new('L', (8192, rows * 4))
both.paste(halves[0], (0, 0))
both.paste(halves[1], (0, rows * 2))
both.convert('RGB').save(root / 'src/assets/milky-way-detail.webp', quality=72, method=4)
