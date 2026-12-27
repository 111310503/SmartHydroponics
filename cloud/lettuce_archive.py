"""Recompute the fixed December archive from the public gallery (Pillow)."""
import json
import sys
from pathlib import Path
from PIL import Image

root = Path(sys.argv[1])
forest = json.loads((root / 'forest.json').read_text())

def score(r, g, b):
    features = [r,g,b,g-r,g-b,r-b,(2*g-r-b)/(r+g+b+1)]
    total = 0
    for left, right, feature, threshold, prob in forest:
        i = 0
        while left[i] != -1:
            i = left[i] if features[feature[i]] <= threshold[i] else right[i]
        total += prob[i]
    return total / len(forest)

def measure(path):
    # Mask edges and require a dark net cup around the candidate shoot.
    im = Image.open(path).convert("RGB").resize((360,480))
    pixels = im.load()
    hits = set()
    for y in range(72,408):
        for x in range(43,317):
            r,g,b = pixels[x,y]
            if g < 48 or g-b < 24 or g < r*.92 or g < b*1.35:
                continue
            ring = [pixels[x+dx,y+dy] for dx in (-9,0,9) for dy in (-9,0,9) if dx or dy]
            if sum(max(c)<65 for c in ring)>=4 and score(r,g,b)>.55:
                hits.add((x,y))
    # Discard isolated JPEG speckles.
    return sum(any((x+dx,y+dy) in hits for dx,dy in ((1,0),(-1,0),(0,1),(0,-1))) for x,y in hits)

for day in ('09','11','12','13','14','15','16','18','21','22','23','24','25','26'):
    counts = [measure(root / f'garden-2026-12-{day}-{i}.jpg') for i in range(1,5)]
    print(f"    '2026-12-{day}':{counts},")

