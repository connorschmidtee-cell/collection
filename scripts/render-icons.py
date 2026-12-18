#!/usr/bin/env python3
"""Render the Collection icons. Uses only the Python standard library."""

import struct
import zlib
from pathlib import Path

BG = (28, 24, 21)
CREAM = (247, 242, 234)
COPPER = (184, 106, 68)
INK = (42, 36, 31)
ROOT = Path(__file__).resolve().parents[1] / "icons"


def write_png(path, size, rgba):
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    raw = bytearray()
    stride = size * 4
    for y in range(size):
        raw.append(0)
        raw.extend(rgba[y * stride : (y + 1) * stride])
    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b"")
    path.write_bytes(png)


def render(size, maskable, scale):
    width = size * scale
    buf = bytearray(width * width * 4)

    def fill(x0, y0, x1, y1, radius, color):
        red, green, blue = color
        left = max(0, int(x0))
        top = max(0, int(y0))
        right = min(width, int(x1) + 1)
        bottom = min(width, int(y1) + 1)
        rad = min(float(radius), max(0.0, (x1 - x0) / 2), max(0.0, (y1 - y0) / 2))
        for y in range(top, bottom):
            py = y + 0.5
            for x in range(left, right):
                px = x + 0.5
                if px < x0 or px >= x1 or py < y0 or py >= y1:
                    continue
                if rad:
                    dx = 0.0
                    dy = 0.0
                    if px < x0 + rad:
                        dx = x0 + rad - px
                    elif px > x1 - rad:
                        dx = px - (x1 - rad)
                    if py < y0 + rad:
                        dy = y0 + rad - py
                    elif py > y1 - rad:
                        dy = py - (y1 - rad)
                    if dx * dx + dy * dy > rad * rad:
                        continue
                index = (y * width + x) * 4
                buf[index : index + 4] = bytes((red, green, blue, 255))

    fill(0, 0, width, width, 0, BG)
    margin = width * (0.26 if maskable else 0.16)
    radius = width * 0.08
    fill(margin, margin, width - margin, width - margin, radius, COPPER)
    inset = (width - 2 * margin) * 0.11
    fill(margin + inset, margin + width * 0.012, width - margin - width * 0.012, width - margin - width * 0.012, radius * 0.86, CREAM)

    inner_left = margin + inset + width * 0.055
    inner_right = width - margin - width * 0.09
    line_h = max(scale, width * 0.02)
    gap = line_h * 0.85
    block = line_h * 3 + gap * 2
    top = (width - block) / 2
    for index, fraction in enumerate((0.92, 0.68, 0.46)):
        y = top + index * (line_h + gap)
        fill(inner_left, y, inner_left + (inner_right - inner_left) * fraction, y + line_h, line_h / 2, INK)

    seal = width * 0.038
    cx = width - margin - width * 0.09
    cy = margin + width * 0.09
    fill(cx - seal, cy - seal, cx + seal, cy + seal, seal, COPPER)

    if scale == 1:
        return buf
    out = bytearray(size * size * 4)
    for y in range(size):
        for x in range(size):
            red = green = blue = alpha = 0
            count = scale * scale
            for yy in range(scale):
                row = ((y * scale + yy) * width + x * scale) * 4
                for xx in range(scale):
                    pixel = row + xx * 4
                    red += buf[pixel]
                    green += buf[pixel + 1]
                    blue += buf[pixel + 2]
                    alpha += buf[pixel + 3]
            dest = (y * size + x) * 4
            out[dest] = red // count
            out[dest + 1] = green // count
            out[dest + 2] = blue // count
            out[dest + 3] = alpha // count
    return out


def main():
    ROOT.mkdir(parents=True, exist_ok=True)
    targets = {
        "icon-512.png": (512, False, 2),
        "icon-192.png": (192, False, 2),
        "apple-touch-icon.png": (180, False, 2),
        "favicon-32.png": (32, False, 4),
        "icon-maskable-512.png": (512, True, 2),
    }
    for name, (size, maskable, scale) in targets.items():
        write_png(ROOT / name, size, render(size, maskable, scale))
        print(name)


if __name__ == "__main__":
    main()
