"""Icône du site : le « b » de Bricolage Grotesque sur fond vert sapin, avec le point signature."""
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen

font = TTFont('src/fonts/BricolageGrotesque-latin.woff2')
inst = instantiateVariableFont(font, {'opsz': 96, 'wght': 800, 'wdth': 100})
gs = inst.getGlyphSet()
bp = BoundsPen(gs); gs['b'].draw(bp)
xmin, ymin, xmax, ymax = bp.bounds
size = 64
scale = 40 / (ymax - ymin)
w = (xmax - xmin) * scale
dot_r = 5.2
total_w = w + dot_r * 2 + 3
dx = (size - total_w) / 2 - xmin * scale
dy = (size + (ymax - ymin) * scale) / 2 + 1
pen = SVGPathPen(gs, ntos=lambda v: ('%.2f' % v).rstrip('0').rstrip('.'))
gs['b'].draw(TransformPen(pen, (scale, 0, 0, -scale, dx, dy)))
cx = dx + xmax * scale + 3 + dot_r
cy = dy - (ymax - ymin) * scale + dot_r + 1
svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}">'
       f'<rect width="{size}" height="{size}" rx="14" fill="#1E4D3A"/>'
       f'<path d="{pen.getCommands()}" fill="#F5F0E6"/>'
       f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{dot_r}" fill="#F5F0E6"/></svg>')
open('src/app/icon.svg', 'w').write(svg)
print('ok', len(svg))
