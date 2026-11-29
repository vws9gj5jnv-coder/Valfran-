"""Génère le mot-symbole Bingo (SVG) à partir de Bricolage Grotesque (OFL).

Instance : graisse 800, corps optique 96, chasse 100. Lettres en minuscules, approche
resserrée, et un point sur le i agrandi, vert sapin : le « i » devient un point
d'exclamation discret — le « Bingo ! » de la personne qui trouve enfin son objet.

Usage : python3 scripts/brand/wordmark.py
"""
import json
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.boundsPen import BoundsPen

font = TTFont('src/fonts/BricolageGrotesque-latin.woff2')
inst = instantiateVariableFont(font, {'opsz': 96, 'wght': 800, 'wdth': 100})
gs = inst.getGlyphSet()
hmtx = inst['hmtx']
ASC = 760   # hauteur utile au-dessus de la ligne de base (ascendantes)
DESC = 250  # profondeur sous la ligne de base (jambage du g)
TRACK = -18 # approche resserrée

def glyph_path(name, dx):
    pen = SVGPathPen(gs, ntos=lambda v: ('%.1f' % v).rstrip('0').rstrip('.'))
    from fontTools.pens.transformPen import TransformPen
    # inversion verticale : y SVG = ASC - y police
    tpen = TransformPen(pen, (1, 0, 0, -1, dx, ASC))
    gs[name].draw(tpen)
    return pen.getCommands()

def bounds(name):
    bp = BoundsPen(gs)
    gs[name].draw(bp)
    return bp.bounds

letters = ['b', 'dotlessi', 'n', 'g', 'o']
x = 0
paths = []
positions = {}
for name in letters:
    positions[name] = x
    paths.append(glyph_path(name, x))
    x += hmtx[name][0] + TRACK
width = x - TRACK

# Point du i : cercle centré sur le fût du ı, posé au-dessus de la hauteur d'x.
xmin, ymin, xmax, ymax = bounds('dotlessi')
cx = positions['dotlessi'] + (xmin + xmax) / 2
stem = xmax - xmin
r = stem * 0.64
cy_font = ymax + r + stem * 0.5
cy = ASC - cy_font

# Boîte englobante : du haut du point (ou de l'ascendante du b) jusqu'au bas du jambage du g.
b_top = ASC - bounds('b')[3]
top = min(b_top, cy - r)
g_bottom = ASC - bounds('g')[1]
letters_d = ' '.join(paths)
svg_w = round(width)
svg_h = round(g_bottom - top)
out = {
    'viewBox': f'0 {round(top)} {svg_w} {svg_h}',
    'letters': letters_d,
    'dot': {'cx': round(cx, 1), 'cy': round(cy, 1), 'r': round(r, 1)},
    'width': svg_w,
    'height': svg_h,
}
json.dump(out, open('src/components/brand/wordmark.json', 'w'))
print(out['viewBox'], out['dot'], len(letters_d))
