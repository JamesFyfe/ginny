"""Run with the path to NASA's milkyway_2020_8k_gal.exr (see public/stars.txt). Needs numpy, Pillow and the game's node_modules."""
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

root = Path(__file__).resolve().parents[1]
# three's own loader reads the EXR: linear light, RGBA, galactic south first.
decode = """
import fs from 'fs'
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js'
const file = fs.readFileSync(process.argv[1])
const loader = new EXRLoader()
loader.setDataType(1015)
const { data } = loader.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.length))
process.stdout.write(Buffer.from(data.buffer, data.byteOffset, data.byteLength))
"""
raw = subprocess.run(['node', '--input-type=module', '-e', decode, str(Path(sys.argv[1]).resolve())],
                     cwd=root, check=True, capture_output=True).stdout
width, height = 8192, 4096
# The band alone, this many degrees either side of the galaxy's plane (milkyWay in src/config/sky.ts).
half = 30
rows = round(height * half / 180)
light = np.frombuffer(raw, np.float32).reshape(height, width, 4)[::-1, :, :3][height // 2 - rows:height // 2 + rows]



def blurred(picture):
    """A light blur, about a pixel, going round the ends."""
    for axis in (0, 1):
        picture = sum(np.roll(picture, k, axis) * w for k, w in ((-2, 0.06), (-1, 0.24), (0, 0.4), (1, 0.24), (2, 0.06)))
    return picture


# Single stars go: the game draws its own, sharp at any size (src/scene/starDust.ts). They are
# held down to a little over what is round them, since the glow is made of the fainter ones.
eight = Image.fromarray((np.clip(light, 0, 1) ** (1 / 2.2) * 255).round().astype(np.uint8))
around = (np.asarray(eight.filter(ImageFilter.MedianFilter(5)), np.float32) / 255) ** 2.2
glow = blurred(np.minimum(light, around * 2.2 + 0.004))

# The even glow of the whole sky fades out, and what is left goes to nothing by the edges.
level = glow.mean(2, keepdims=True)
b = np.abs(np.linspace(-half, half, glow.shape[0]))[:, None, None]
edge = np.clip((half - b) / 14, 0, 1)
# The far arms are lifted toward the bright middle, as the eye and a long exposure both do.
kept = glow * (level / (level + 0.05)) * (np.maximum(level, 0.01) / 0.3) ** -0.3 * edge * edge * (3 - 2 * edge)
# Colours stronger, as a long exposure has them: gold toward the middle, brown dust, blue at the rims.
grey = kept.mean(2, keepdims=True)
kept = np.clip(grey + (kept - grey) * 1.5, 0, None) * np.array([0.98, 0.99, 1.1], np.float32)
picture = Image.fromarray((np.clip(kept / 0.42, 0, 1) ** (1 / 2.2) * 255).round().astype(np.uint8))
picture = picture.resize((6144, 1024), Image.Resampling.LANCZOS)
target = root / 'src/assets/milky-way.webp'
target.parent.mkdir(exist_ok=True)
picture.save(target, quality=84, method=6)
