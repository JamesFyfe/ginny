"""
Turn raw piano recordings into the small files the game loads (public/piano).

Source: Versilian Community Sample Library, "Grand Piano, Steinway B", Sus, softest
layer (vl2), CC0: https://github.com/sgossner/VCSL. Save the notes below as
<folder>/C5.wav, Fs4.wav and so on, then on a Mac (afconvert makes the .m4a files):

    python3 scripts/prepare-piano.py <folder>

Each note is trimmed to its attack, levelled against the others and faded out.
"""
import os
import subprocess
import sys
import tempfile
import wave

import numpy as np

NOTES = ["E4", "Fs4", "Gs4", "As4", "C5", "D5", "E5", "Fs5", "Gs5", "As5"]
SECONDS = 7
FADE = 2.5
LEVEL = 0.05  # RMS of the first second and a half


def read(path):
    with wave.open(path) as f:
        assert f.getsampwidth() == 3
        rate, channels = f.getframerate(), f.getnchannels()
        raw = np.frombuffer(f.readframes(f.getnframes()), np.uint8).reshape(-1, 3).astype(np.int32)
    x = raw[:, 0] | raw[:, 1] << 8 | raw[:, 2] << 16
    return rate, (np.where(x >= 1 << 23, x - (1 << 24), x) / (1 << 23)).reshape(-1, channels)


def main(source):
    out = os.path.join(os.path.dirname(__file__), "..", "public", "piano")
    os.makedirs(out, exist_ok=True)
    for note in NOTES:
        rate, x = read(os.path.join(source, note + ".wav"))
        loud = np.abs(x).max(axis=1)
        # Back up a little from where the note is clearly sounding, so the hammer stays whole.
        start = max(0, int(np.argmax(loud > loud.max() * 0.05)) - int(rate * 0.008))
        x = x[start : start + int(rate * SECONDS)].copy()
        rise, fall = int(rate * 0.003), int(rate * FADE)
        x[:rise] *= np.linspace(0, 1, rise)[:, None]
        x[-fall:] *= (np.cos(np.linspace(0, np.pi, fall))[:, None] + 1) / 2
        x *= LEVEL / np.sqrt((x[: int(rate * 1.5)] ** 2).mean())
        print(f"{note} start {start / rate:.3f}s peak {np.abs(x).max():.2f} noise {20 * np.log10(loud[: max(1, start - 500)].std() + 1e-9):.0f} dB")
        with tempfile.NamedTemporaryFile(suffix=".wav") as tmp:
            with wave.open(tmp.name, "wb") as f:
                f.setnchannels(x.shape[1])
                f.setsampwidth(2)
                f.setframerate(rate)
                f.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes())
            subprocess.run(["afconvert", "-f", "m4af", "-d", "aac", "-b", "96000", tmp.name, os.path.join(out, note + ".m4a")], check=True)


main(sys.argv[1])
