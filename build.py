#!/usr/bin/env python3
"""Bundle the Farewell prototype into one self-contained dist/index.html."""
import json, re, unicodedata, pathlib
ROOT = pathlib.Path(__file__).parent
ART = pathlib.Path('/mnt/project-files/app/design/art')

def norm(name):
    name = unicodedata.normalize('NFKD', name.replace('₂', '2').replace('\\u2082', '2')).lower()
    return re.sub(r'[^a-z0-9]+', '', name)

def svg(rel):
    t = (ART / rel).read_text()
    t = re.sub(r'<\?xml[^>]*\?>', '', t)
    t = re.sub(r'\s+xmlns:c2pa="[^"]*"', '', t)
    t = re.sub(r'<metadata.*?</metadata>', '', t, flags=re.S)
    return t.strip()

def build_art():
    # Event -> scene map is kept in src/event-art.json (Vassal event numbering, checked against our transcription).
    # Upgrade / role / specialty art is found by file name, so art-map.json format changes don't break the build.
    data = (ROOT / 'src/data.js').read_text()
    def ids(var):
        block = re.search(r'FW\.' + var + r'\s*=\s*(\[.*?\]);', data, re.S).group(1)
        return re.findall(r'id:\s*[\'"](\w+)[\'"][^}]*?name:\s*[\'"]([^\'"]+)[\'"]', block)
    by_event = json.loads((ROOT / 'src/event-art.json').read_text())
    scenes = sorted(set(by_event.values()))
    art = {'scenes': {s: svg(s + '.svg') for s in scenes},
           'byEvent': {int(k): v for k, v in by_event.items()},
           'upgrades': {}, 'roles': {}, 'chars': {}}
    for kind, var, folder in (('upgrades', 'UPGRADES', 'upgrades'), ('roles', 'ROLES', 'roles'), ('chars', 'CHARACTERS', 'specialties')):
        files = {norm(f.stem): f.relative_to(ART) for f in (ART / folder).glob('*.svg')}
        for i, name in ids(var):
            key = 'eccentric' if (kind == 'roles' and i == 'academic') else norm(name)
            if key in files: art[kind][i] = svg(files[key])
            else: print('no art for', kind, i, name)
    art['roles']['alien'] = svg('roles/alien.svg')
    return 'globalThis.FW = globalThis.FW || {}; FW.ART = ' + json.dumps(art, ensure_ascii=False) + ';'

def build_board7():
    """Chosen board look (BoardISS7): per-space room icon, symbol formula, purpose color, room interior.
    Pulled from the design generators (app/design/icons.py, rooms.py) so the app tracks the design."""
    import sys
    sys.path.insert(0, str(ART.parent))
    import icons, rooms
    spaces = {}
    for k, (name, ic, f, sl, pp) in icons.A.items():
        col, tint, label = icons.PURPOSE[pp]
        spaces[k] = {'name': name, 'icon': icons.icon(ic, 15, '#FFFFFF'), 'formula': f('#FFFFFF'),
                     'scene': rooms.walk_top(col) if k == 'walk' else rooms.scene_real(k, col),
                     'color': col, 'purpose': label}
    # Supply Ship: 3 cubes per pick (decided Dec 15) until the design generator says so too
    spaces['supply']['formula'] = spaces['supply']['formula'].replace('you 2<', 'you 3<').replace('each crew 2<', 'each crew 3<')
    spaces['supply']['name'] = 'Docking Bay'   # Shawna renamed it (Dec 15)
    for n in (1, 2, 3, 4):
        spaces['hole%d' % n] = {'formula': icons.hole_formula(n, '#FFFFFF')}
    tracks = {k: icons.tsym(t, 24) for k, t in (('food', 'Food'), ('power', 'Power'), ('o2', 'O₂'), ('h2o', 'H₂O'))}
    legend = [{'icon': icons.icon(i, 16, '#FFFFFF'), 'text': t} for i, t in icons.LEGEND]
    purposes = [{'color': v[0], 'text': v[2]} for v in icons.PURPOSE.values()]
    # Docking Bay: rocket-nose cutout on the tile's left edge; the rocket lies on its side with its nose in the notch (design iss7.py)
    DW, DH, DHALF = 210, 124, 28
    L = DHALF * icons.NOSE_RATIO; sc = DHALF / 84
    def rocket_g(st, nose, body, fin, flame):
        return (f'<path d="M130 8 C 196 60, 214 130, 214 180 L46 180 C 46 130, 64 60, 130 8 Z" {st} fill="{nose}"/>'
                f'<rect x="46" y="180" width="168" height="300" {st} fill="{body}"/>'
                f'<path d="M46 400 L6 500 L6 530 L46 490 Z" {st} fill="{fin}"/><path d="M214 400 L254 500 L254 530 L214 490 Z" {st} fill="{fin}"/>'
                f'<path d="M90 480 L170 480 L156 512 L104 512 Z" {st} fill="{flame}"/>')
    dash = 'stroke="#6B97F7" stroke-width="2" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"'
    solid = 'stroke="#0A1426" stroke-width="1.5" vector-effect="non-scaling-stroke"'
    data_dock = {'w': DW, 'h': DH, 'd': icons.dock_outline(DW, DH, 12, DHALF), 'padL': int(L) + 8, 'L': L, 'scale': sc, 'tail': L - (512 - 8) * sc,
                 'empty': rocket_g(dash, 'rgba(107,151,247,0.10)', 'rgba(107,151,247,0.10)', 'rgba(107,151,247,0.10)', 'rgba(107,151,247,0.10)'),
                 'full': rocket_g(solid, '#F4F1EA', '#E9E4D8', '#F08A3C', '#FFB45C')}
    data = {'spaces': spaces, 'tracks': tracks, 'legend': legend, 'purposes': purposes, 'dock': data_dock}
    return 'globalThis.FW = globalThis.FW || {}; FW.BOARD7 = ' + json.dumps(data, ensure_ascii=False) + ';'

def build_gc7():
    """Chosen Ground Control console (GCConsole2): tile scenes, icons, formulas, notes from app/design/gc.py."""
    import sys
    d = str(ART.parent); sys.path.insert(0, d)
    src = (ART.parent / 'gc.py').read_text()
    src = src[:src.index('def legend_line(')]          # definitions only, not the page layout/writer
    ns = {'__name__': 'gc_defs'}
    exec(compile(src, 'gc.py', 'exec'), ns)
    out = {}
    for name, ic, k, pp in ns['GC']:
        col = ns['PURPOSE'][pp][0]
        out[k] = {'name': name, 'icon': ns['icon'](ic, 17, '#FFFFFF'), 'formula': ns['F'][k], 'note': ns['NOTES'][k],
                  'color': col, 'purpose': ns['PURPOSE'][pp][2]}
    icons_ = {k: ns['icon'](k, 18, c) for k, c in (('coin', '#FFD66B'), ('inbox', '#6B97F7'), ('flask', '#B8C6DE'), ('star', '#B8C6DE'), ('rocket', '#B8C6DE'))}
    icons_['flask16'] = ns['icon']('flask', 16, '#B8C6DE'); icons_['star16'] = ns['icon']('star', 16, '#B8C6DE'); icons_['rocket16'] = ns['icon']('rocket', 16, '#B8C6DE')
    # flight-control-room floor (semicircle desk rows) exactly as drawn in GCConsole2
    full = (ART.parent / 'gc.py').read_text()
    room = full[full.index('# ======== GC-C2'):full.index('parts=[bg]')]
    exec(compile(room, 'gc.py#room', 'exec'), ns)
    cubes = {k: ns['cube'](k, 16) for k in ('O', 'H', 'C', 'Al', 'Au')}
    cubes20 = {k: ns['cube'](k, 20) for k in ('O', 'H', 'C', 'Al', 'Au')}
    W_ = ns.get('W_', '#FFFFFF'); row, arrow, num, ic = ns['row'], ns['arrow'], ns['num'], ns['icon']
    crew = ns['PURPOSE']['crew'][0]
    out['launch'] = {'name': 'Launch', 'icon': ic('rocket', 17, '#FFFFFF'), 'formula': row(arrow(W_), ic('rocket', 18, W_), num('1', W_), arrow(W_), num('2', W_)),
                     'note': 'Rocket moves from the VAB to the pad. It docks at the Docking Bay (3) at round end.', 'color': crew, 'purpose': ns['PURPOSE']['crew'][2]}
    out['load'] = {'name': 'Load', 'icon': ic('crate', 17, '#FFFFFF'), 'formula': row(ic('card', 18, W_), arrow(W_), ic('rocket', 18, W_), num('choose orders', W_)),
                   'note': 'Choose which face-up orders to load (as many as fit).', 'color': crew, 'purpose': ns['PURPOSE']['crew'][2]}
    icons_['crate'] = ic('crate', 17, '#FFFFFF'); icons_['card12'] = ic('card', 12, '#F2A0B6')
    data = {'spaces': out, 'icons': icons_, 'rocket': ns['rocket_svg'](56, 28), 'floor': ns['bg'], 'cubes': cubes, 'cubes20': cubes20, 'crew': crew}
    return 'globalThis.FW = globalThis.FW || {}; FW.GC7 = ' + json.dumps(data, ensure_ascii=False) + ';'

def main():
    js = []
    for f in ('data.js', 'engine.js', 'render.js', 'sound.js', 'net.js', 'ui.js'):
        js.append((ROOT / 'src' / f).read_text())
    js.insert(1, build_art())
    js.insert(2, build_board7())
    js.insert(3, build_gc7())
    mp = json.loads((ART.parent / 'meeples.json').read_text())
    js.insert(4, 'globalThis.FW = globalThis.FW || {}; FW.MEEPLES = ' + json.dumps(mp) + ';')
    import datetime, subprocess
    # Firebase SDK, bundled separately (loaded only when a game goes online)
    (ROOT / 'dist').mkdir(exist_ok=True)
    subprocess.run(['npx', 'esbuild', 'net/firebase-entry.js', '--bundle', '--minify', '--format=iife', '--outfile=dist/fb.js', '--log-level=warning'], cwd=ROOT, check=True)
    cfg = ROOT / 'net' / 'firebase-config.json'
    js.insert(0, 'globalThis.FW = globalThis.FW || {}; FW.FIREBASE_CONFIG = ' + (cfg.read_text().strip() if cfg.exists() else 'null') + ';')
    js.insert(0, 'globalThis.FW = globalThis.FW || {}; FW.BUILD = %r;' % datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%d %H:%M UTC'))
    css = (ROOT / 'src/app.css').read_text()
    body = '\n;\n'.join(js).replace('</script', '<\\/script')
    html = f'''<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Farewell prototype</title>
<meta name="claude:search" content="A playable prototype of Farewell, a semi-cooperative worker-placement board game about an animal crew keeping a space station alive. Players pass one device, submit secret event cards, place tokens on an ISS-style board, ship cubes by rocket and build upgrades. Dark space-themed board with illustrated cards; includes rule switches, difficulty levels and a guided tour.">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,700&family=Inter:wght@400;600;700;800&family=Space+Grotesk:wght@500;700&display=swap" rel="stylesheet">
<style>{css}</style></head>
<body><div id="app"></div><div id="toasts" aria-live="polite"></div>
<script>{body}
FW.boot();</script></body></html>'''
    (ROOT / 'dist').mkdir(exist_ok=True)
    (ROOT / 'dist/index.html').write_text(html)
    print('dist/index.html', len(html)//1024, 'KB')
main()
