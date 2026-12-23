"""Draws Robin (three expressions) as flat SVG in the yeti-family style."""
import math, sys

NAVY, NAVY2, FACE, GOLD, CHEST, INK = "#1b2a44", "#24375a", "#30496f", "#ffb703", "#e8613c", "#0b111a"

def fluff(cx, cy, rx, ry, n, r, fill):
    pts = []
    for k in range(n):
        a = 2 * math.pi * k / n
        pts.append(f'<circle cx="{cx + rx*math.cos(a):.1f}" cy="{cy + ry*math.sin(a):.1f}" r="{r}" fill="{fill}"/>')
    return f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="{fill}"/>' + "".join(pts)

def silhouette(fill, pose):
    s = []
    # crest: three swept-back feathers
    # crest: three soft feathers swept back to the right
    for dx, h, rot in ((-10, 40, 30), (2, 50, 42), (16, 40, 54)):
        s.append(f'<path d="M{150+dx} 86 c-12 -{h*0.5} 2 -{h} 10 -{h} c4 {h*0.4} 4 {h*0.7} -10 {h}z" fill="{fill}" transform="rotate({rot} {150+dx} 86)"/>')
    s.append(fluff(150, 252, 70, 58, 18, 14, fill))          # body
    s.append(fluff(150, 148, 76, 68, 22, 14, fill))          # head
    # wing-arms: short and stubby like the yetis' arms, three feather tips each
    def wing(x, y, rot):
        return (f'<g transform="translate({x} {y}) rotate({rot})">'
                f'<path d="M0 0 q-10 26 -2 46 l4 -8 l4 9 l4 -9 l4 8 q8 -20 -2 -46z" fill="{fill}"/></g>')
    s.append(wing(78, 218, 28))
    s.append(wing(222, 218, -28) if pose == "ready" else wing(214, 224, -150))
    s.append(f'<ellipse cx="122" cy="306" rx="24" ry="14" fill="{fill}"/><ellipse cx="178" cy="306" rx="24" ry="14" fill="{fill}"/>')
    return "".join(s)

def eye(cx, cy, wink=False):
    if wink:
        return f'<path d="M{cx-15} {cy+2} q15 -14 30 0" stroke="{INK}" stroke-width="5" fill="none" stroke-linecap="round"/>'
    return (f'<circle cx="{cx}" cy="{cy}" r="19" fill="#fff" stroke="{INK}" stroke-width="3"/>'
            f'<circle cx="{cx}" cy="{cy+1}" r="12" fill="{GOLD}"/><circle cx="{cx}" cy="{cy+1}" r="8" fill="{INK}"/>'
            f'<circle cx="{cx+4}" cy="{cy-4}" r="3.5" fill="#fff"/>')

def robin(pose, ox, label):
    g = [f'<g transform="translate({ox} 0)">',
         '<ellipse cx="150" cy="322" rx="78" ry="9" fill="#000" opacity=".35"/>',
         f'<g filter="url(#glow)">{silhouette(GOLD, pose)}</g>',
         f'<g transform="translate(150 190) scale(.965) translate(-150 -190)">{silhouette(NAVY, pose)}</g>',
         f'<ellipse cx="150" cy="258" rx="40" ry="34" fill="{CHEST}"/>',
         '<path d="M126 252 q6 6 12 0 q6 6 12 0 q6 6 12 0 q6 6 12 0" stroke="#c94a28" stroke-width="2.5" fill="none" stroke-linecap="round"/>',
         f'<ellipse cx="150" cy="156" rx="58" ry="46" fill="{FACE}"/>',
         '<ellipse cx="112" cy="176" rx="11" ry="6" fill="#f28b9b" opacity=".55"/><ellipse cx="188" cy="176" rx="11" ry="6" fill="#f28b9b" opacity=".55"/>',
         eye(126, 150), eye(174, 150, wink=(pose == "thumbs"))]
    if pose == "focus":
        g.append(f'<path d="M108 124 l30 8 M192 124 l-30 8" stroke="#dbe6f5" stroke-width="6" stroke-linecap="round"/>')
        g.append(f'<path d="M136 184 q14 6 28 0" stroke="{INK}" stroke-width="4" fill="#5a1a1a" stroke-linecap="round"/>')
    else:
        g.append(f'<path d="M110 126 q16 -9 30 -2 M190 126 q-16 -9 -30 -2" stroke="#dbe6f5" stroke-width="6" fill="none" stroke-linecap="round"/>')
        big = 8 if pose == "thumbs" else 0
        g.append(f'<path d="M130 178 q20 {18+big} 40 0z" fill="#5a1a1a" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>')
        g.append('<path d="M138 179 l3 7 l3 -7z M156 179 l3 7 l3 -7z" fill="#fff"/>')
    # beak-nose: tiny gold point
    g.append(f'<path d="M144 164 l6 7 l6 -7z" fill="{GOLD}" stroke="{INK}" stroke-width="1.5" stroke-linejoin="round"/>')
    # pocket radio: on the hip when ready, held up when on it, wing tip sparkle when thumbs up
    if pose == "ready":
        g.append(f'<g transform="translate(196 246)"><rect width="22" height="32" rx="5" fill="#3a4f74" stroke="{INK}" stroke-width="2.5"/><path d="M16 0 v-14" stroke="{INK}" stroke-width="3" stroke-linecap="round"/><circle cx="11" cy="9" r="4" fill="{GOLD}"/><path d="M5 18 h12 M5 23 h12" stroke="#8fa3c4" stroke-width="2"/></g>')
    elif pose == "focus":
        g.append(f'<g transform="translate(236 168) rotate(12)"><rect width="24" height="34" rx="5" fill="#3a4f74" stroke="{INK}" stroke-width="2.5"/><path d="M18 0 v-16" stroke="{INK}" stroke-width="3" stroke-linecap="round"/><circle cx="12" cy="10" r="4.5" fill="#ff4d4d"/><path d="M5 20 h14 M5 25 h14" stroke="#8fa3c4" stroke-width="2"/></g>')
    else:
        g.append(f'<path d="M262 128 l4 10 l10 4 l-10 4 l-4 10 l-4 -10 l-10 -4 l10 -4z" fill="{GOLD}"/>')
    g.append(f'<text x="150" y="356" text-anchor="middle" font-family="Geist, system-ui, sans-serif" font-size="17" font-weight="700" fill="#e9eef6">{label}</text>')
    g.append('</g>')
    return "".join(g)

def sheet():
    defs = ('<defs><filter id="glow" x="-30%" y="-30%" width="160%" height="160%">'
            '<feGaussianBlur stdDeviation="7" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>')
    body = robin("ready", 0, "Ready") + robin("focus", 300, "On it") + robin("thumbs", 600, "Thumbs up")
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 370" width="900" height="370"><rect width="900" height="370" fill="#0b111a"/>{defs}{body}</svg>'

def site_card():
    """Public project-card art for the lab site: the Ready pose alone, wide, on the site's dark cyan style.
    The character only: no app screens, names or personal details."""
    defs = ('<defs><filter id="glow" x="-30%" y="-30%" width="160%" height="160%">'
            '<feGaussianBlur stdDeviation="7" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>'
            '<radialGradient id="halo" cx="50%" cy="55%" r="55%"><stop offset="0" stop-color="#00d8ff" stop-opacity=".22"/>'
            '<stop offset="1" stop-color="#00d8ff" stop-opacity="0"/></radialGradient></defs>')
    body = robin("ready", 0, "").replace('<text x="150" y="356"', '<text x="-999" y="-999"')
    waves = ('<g fill="none" stroke="#8cf7ff" stroke-width="3" stroke-linecap="round">'
             '<path d="M280 226 q9 12 0 24" opacity=".8"/><path d="M293 216 q16 22 0 44" opacity=".5"/>'
             '<path d="M306 206 q23 32 0 64" opacity=".28"/></g>')
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="-150 10 600 340" width="1200" height="680">'
            '<rect x="-150" y="10" width="600" height="340" fill="#06121c"/>' + defs +
            '<rect x="-150" y="10" width="600" height="340" fill="url(#halo)"/>' + body + waves + '</svg>')

if __name__ == "__main__":
    if len(sys.argv) > 2 and sys.argv[2] == "--site-card":
        open(sys.argv[1], "w").write(site_card())
    else:
        open(sys.argv[1], "w").write(sheet())


def head(fill):
    """Crest and fluffy head only, no body or arms."""
    s = []
    for dx, h, rot in ((-10, 40, 30), (2, 50, 42), (16, 40, 54)):
        s.append(f'<path d="M{150+dx} 86 c-12 -{h*0.5} 2 -{h} 10 -{h} c4 {h*0.4} 4 {h*0.7} -10 {h}z" fill="{fill}" transform="rotate({rot} {150+dx} 86)"/>')
    s.append(fluff(150, 148, 76, 68, 22, 14, fill))
    return "".join(s)

def face_parts():
    """Head-only Robin (Ready face) for the badge, helper bubble and page icon."""
    g = [f'<g transform="translate(150 148) scale(1.05) translate(-150 -148)">{head(GOLD)}</g>',
         f'<g>{head(NAVY)}</g>',
         f'<ellipse cx="150" cy="156" rx="58" ry="46" fill="{FACE}"/>',
         '<ellipse cx="112" cy="176" rx="11" ry="6" fill="#f28b9b" opacity=".55"/><ellipse cx="188" cy="176" rx="11" ry="6" fill="#f28b9b" opacity=".55"/>',
         eye(126, 150), eye(174, 150),
         '<path d="M110 126 q16 -9 30 -2 M190 126 q-16 -9 -30 -2" stroke="#dbe6f5" stroke-width="6" fill="none" stroke-linecap="round"/>',
         f'<path d="M130 178 q20 18 40 0z" fill="#5a1a1a" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>',
         '<path d="M138 179 l3 7 l3 -7z M156 179 l3 7 l3 -7z" fill="#fff"/>',
         f'<path d="M144 164 l6 7 l6 -7z" fill="{GOLD}" stroke="{INK}" stroke-width="1.5" stroke-linejoin="round"/>']
    return "".join(g)

FACE_VIEWBOX = "52 34 196 196"   # head and crest only; the body below is clipped off

def face_symbol():
    return f'<symbol id="robinFace" viewBox="{FACE_VIEWBOX}">{face_parts()}</symbol>'

def face_svg():
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{FACE_VIEWBOX}">{face_parts()}</svg>'
