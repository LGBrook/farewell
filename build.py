#!/usr/bin/env python3
"""Bundle the Farewell prototype into one self-contained dist/index.html."""
import json, re, unicodedata, pathlib
ROOT = pathlib.Path(__file__).parent
ART = pathlib.Path('/mnt/project-files/app/design/art')


def candy_rocket(K, rk):
    """Shawna's pick Dec 17 (changed from Candy 66): rocket A, 52 mm body, lower nose, Candy colours
    (design rocket-mid-52.svg + rocket-mid-52.json, viewBox in mm, tip at 38,2). Strokes are in mm already."""
    import re, json as _j, icons as IC
    G = _j.loads((ART.parent / 'rocket-mid-52.json').read_text())
    svg = (ART.parent / 'rocket-mid-52.svg').read_text()
    svg = re.sub(r'<metadata>.*?</metadata>', '', svg, flags=re.S).replace(' xmlns:c2pa="http://c2pa.org/manifest"', '')
    svg = re.sub(r'<svg([^>]*?) width="[\d.]+" height="[\d.]+"', lambda m: f'<svg{m.group(1)} width="{G["W"]*K:.1f}" height="{G["H"]*K:.1f}"', svg, count=1)
    svg = svg.replace('id="r52b"', 'id="r52b-%d"' % round(K*10)).replace('url(#r52b)', 'url(#r52b-%d)' % round(K*10))
    sg, fd = G['slot_grid'], G['food']
    finbot = max(y for x, y in IC.CANDY_OUTLINE if abs(x - 49) > 20) - 2
    rk.update({'W': G['W'] * K, 'H': G['H'] * K, 'slot': sg['pitch'] * K, 'cube': sg['cube'] * K, 'cargoTop': sg['y'] * K,
               'foodTop': fd['y'] * K, 'food': fd['h'] * K, 'art': svg, 'tip': G['tip'][1] * K,
               'd': IC.rocket_d(K, G['W'] * K / 2, G['tip'][1] * K), 'half': IC.ROCKET['half'] * K, 'nose': IC.NOSE_DEPTH * K,
               'finbot': finbot * K, 'x0': sg['x'] * K})
    # Improved Rocket upgrade (Shawna, Dec 19): a second physical rocket, same footprint, 5 x 5 = 25 cargo squares
    G25 = _j.loads((ART.parent / 'rocket-mid-52-25.json').read_text())
    s25 = (ART.parent / 'rocket-mid-52-25.svg').read_text()
    s25 = re.sub(r'<metadata>.*?</metadata>', '', s25, flags=re.S).replace(' xmlns:c2pa="http://c2pa.org/manifest"', '')
    s25 = re.sub(r'<svg([^>]*?) width="[\d.]+" height="[\d.]+"', lambda m: f'<svg{m.group(1)} width="{G25["W"]*K:.1f}" height="{G25["H"]*K:.1f}"', s25, count=1)
    s25 = s25.replace('id="r52x"', 'id="r52x-%d"' % round(K*10)).replace('url(#r52x)', 'url(#r52x-%d)' % round(K*10))
    g5 = G25['slot_grid']
    rk['big'] = {'art': s25, 'slot': g5['pitch'] * K, 'cube': g5['cube'] * K, 'cargoTop': g5['y'] * K, 'x0': g5['x'] * K, 'cols': g5['cols'], 'rows': g5['rows']}
    rk['cols'], rk['rows'] = 4, 5
    return rk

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
    # Docking Bay: nose cutout sized for the real rocket piece (design iss7.py dock_tile); rocket spots share its outline
    R = icons.ROCKET; K = icons.BOARD_PX_MM
    DW, DH, DHALF = 225, 124, R['half'] * K
    L = DHALF * icons.NOSE_RATIO
    data_dock = {'w': DW, 'h': DH, 'd': icons.dock_outline(DW, DH, 12, DHALF), 'padL': int(L) + 8, 'L': L,
                 'slot': icons.rocket_slot_svg(K, '3', sub='DOCKED', rot=90)}
    # The movable rocket (icons.ROCKET, mm; K px per mm): outline nose up, 4x5 cargo slots, food well
    W_, H_ = R['width'] * K, R['height'] * K
    rk = {'k': K, 'W': W_, 'H': H_, 'd': icons.rocket_d(K, W_ / 2, 0), 'half': R['half'] * K, 'nose': R['nose'] * K,
          'slot': R['slot'] * K, 'cube': R['cube'] * K, 'cols': R['cols'], 'rows': R['rows'],
          'cargoTop': R['cargo_top'] * K, 'foodTop': R['food_top'] * K, 'food': R['food_h'] * K,
          'slot1': icons.rocket_slot_svg(K, '1', sub='LOAD'), 'slot2': icons.rocket_slot_svg(K, '2', sub='LAUNCH PAD'),
          # Ground Control load tile with the nose cutout in its bottom edge (design gc.py rocket lane)
          'load': {'x': 380, 'y': 490, 'w': 480, 'h': 150, 'at': 400, 'd': icons.notch_outline(480, 150, R['half'] * K, 'bottom', 400)}}
    # Full-color piece art from the design (rocket3.rocket_piece_svg), loaded without running the page generator
    import ast
    src3 = (ART.parent / 'rocket3.py').read_text()
    fn = next(n for n in ast.parse(src3).body if isinstance(n, ast.FunctionDef) and n.name == 'rocket_piece_svg')
    ns3 = {'R': icons.ROCKET, 'rocket_d': icons.rocket_d, 'U_MM': icons.U_MM, 'tsym': icons.tsym}
    exec(compile(ast.Module(body=[fn], type_ignores=[]), 'rocket3', 'exec'), ns3)
    rk['art'] = ns3['rocket_piece_svg'](K, True, True)
    candy_rocket(K, rk)
    up_icon = icons.icon('gear', 12, '#C9BCF5'); up_icon_built = icons.icon('gear', 12, '#1B1500')
    data = {'spaces': spaces, 'tracks': tracks, 'legend': legend, 'purposes': purposes, 'dock': data_dock, 'rocket': rk, 'up': up_icon, 'upBuilt': up_icon_built, 'up18': icons.icon('gear', 18, '#FFFFFF'), 'sym': {k: icons.tsym(t, 16) for k, t in (('H₂O', 'H₂O'), ('O₂', 'O₂'), ('Power', 'Power'), ('Food', 'Food'))}}
    return 'globalThis.FW = globalThis.FW || {}; FW.BOARD7 = ' + json.dumps(data, ensure_ascii=False) + ';'

def build_board8():
    """Chosen station board (Shawna, Dec 16): BoardISS8 from app/design/iss8.py via board8-layout.json.
    Every room is one landscape card (178x127 at 2 px/mm) coloured by what it gives; ongoing events lie in lanes."""
    import sys, json as _j
    sys.path.insert(0, str(ART.parent))
    import icons, rooms
    L = _j.loads((ART.parent / 'board8-layout.json').read_text())
    KEY = {'cabin1': 'cabin2', 'cabin2': 'cabin4'}          # iss8 slot names -> engine / icons.A keys
    rooms_ = {KEY.get(k, k): v for k, v in L['rooms'].items()}
    gof = L['group_of']; groups = L['groups']
    sp = {}
    for k in list(rooms_) + ['capsule']:
        c = groups[gof[k]]['color']
        sp[k] = {'color': c, 'scene': rooms.walk_top(c) if k == 'walk' else rooms.scene_real(k, c), 'group': gof[k]}
        sp[k]['sceneUp'] = rooms.walk_top('#7B61C9') if k == 'walk' else rooms.scene_real(k, '#7B61C9')   # built action upgrade card covering the room
    # upgraded actions (the violet card over the room reprints the action as upgraded): Advanced Nuclear Reactor pays 2 cubes, not 3
    # upgraded actions (Shawna, Dec 16): the violet card over a room reprints its action AS UPGRADED.
    # 'set' = replaces the room's formula; 'add' = a bonus line printed under the (unchanged) action.
    Wh = '#FFFFFF'; Gn = '#9BF0B0'
    n_ = lambda t: f'<span style="font-size:10px;font-weight:800;color:{Gn};font-family:Inter,sans-serif;white-space:nowrap">{t}</span>'
    upf = {
        'reactor':  {'set': icons.row(icons.cube('?'), icons.cube('?'), icons.arrow(Wh), icons.cube('?'), icons.num('repeat', Wh))},
        'lab':      {'set': icons.row(icons.arrow(Wh), icons.icon('flask', 18, Wh), icons.num('+1', Wh), n_('· one more space'))},
        'plants':   {'set': icons.row(icons.arrow(Wh), icons.track('Food', '+3', Wh), n_('· ↻ +1 each round'))},
        'airlock':  {'add': icons.row(n_('enter during spacewalks too'))},
        'staffing': {'add': icons.row(n_('+1 token for everyone'))},
        'rocket':   {'add': icons.row(icons.icon('rocket', 12, Gn), n_('holds 25'))},
        'efficiency': {'add': '<span style="font-size:8.5px;font-weight:800;color:'+Gn+';font-family:Inter,sans-serif;white-space:normal;line-height:1.15">Rocket stays on the pad: load it there, no Launch needed</span>'},
    }
    PX = L['px_per_mm']; W, H = L['W'], L['H']
    # static background: stars, planet limb, spine, one beam per row, connector, main truss, 8 slim panels
    st = ''.join(f'<circle cx="{(i*137)%W}" cy="{(i*311)%H}" r="{0.8+(i%3)*0.4}" fill="#6F86AD"/>' for i in range(1, 90))
    def lat(x1, y1, x2, y2, w=24):
        if y1 == y2:
            n = int(abs(x2-x1)//w); x = min(x1, x2)
            z = ''.join(f'<line x1="{x+i*w}" y1="{y1-w/2}" x2="{x+i*w+w}" y2="{y1+w/2}" stroke="#4E5F7E" stroke-width="1.5"/>' for i in range(n))
            return f'<rect x="{x}" y="{y1-w/2}" width="{abs(x2-x1)}" height="{w}" rx="4" fill="#33435F"/>{z}'
        n = int(abs(y2-y1)//w); y = min(y1, y2)
        z = ''.join(f'<line x1="{x1-w/2}" y1="{y+i*w}" x2="{x1+w/2}" y2="{y+i*w+w}" stroke="#4E5F7E" stroke-width="1.5"/>' for i in range(n))
        return f'<rect x="{x1-w/2}" y="{y}" width="{w}" height="{abs(y2-y1)}" rx="4" fill="#33435F"/>{z}'
    def wing(x, y, w, h):
        l = ''.join(f'<line x1="{x}" y1="{y+i*h/8:.1f}" x2="{x+w}" y2="{y+i*h/8:.1f}" stroke="#3E5F94" stroke-width="1"/>' for i in range(1, 8))
        return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="3" fill="#1D3A66"/>{l}<line x1="{x+w/2}" y1="{y}" x2="{x+w/2}" y2="{y+h}" stroke="#3E5F94" stroke-width="1"/>'
    T = L['truss']; S = L['spine']; C = L['connector']
    bg = (f'<svg class="bg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" aria-hidden="true">{st}'
          f'<circle cx="{W/2}" cy="{H+1420}" r="1520" fill="#0F2A4A"/><circle cx="{W/2}" cy="{H+1420}" r="1520" fill="none" stroke="#2E6DB0" stroke-width="3" opacity="0.7"/>'
          f'<rect x="{S["x"]}" y="{S["y"]}" width="{S["w"]}" height="{S["h"]}" rx="24" fill="#26385A"/>'
          + ''.join(lat(b['x1'], b['y'], b['x2'], b['y'], b['w']) for b in L['beams'])
          + lat(C['x'], C['y1'], C['x'], C['y2'], C['w'])
          + f'<rect x="{T["x"]}" y="{T["y"]}" width="{T["w"]}" height="{T["h"]}" rx="5" fill="#3A4A66"/>'
          + ''.join(f'<line x1="{T["x"]+i*26}" y1="{T["y"]}" x2="{T["x"]+26+i*26}" y2="{T["y"]+T["h"]}" stroke="#4E5F7E" stroke-width="1.5"/>' for i in range(int(T['w']//26)))
          + ''.join(wing(p['x'], p['y'], p['w'], p['h']) for p in L['panels']) + '</svg>')
    R = icons.ROCKET; half = R['half'] * PX
    sup = rooms_['supply']
    dock = {'d': icons.notch_outline(sup['w'], sup['h'], half, 'left'), 'L': sup['nose_len'], 'padL': sup['card_x'] - sup['x'],
            'slot': icons.rocket_slot_svg(PX, '3', sub='DOCKED', rot=90)}
    W_, H_ = R['width'] * PX, R['height'] * PX
    import ast
    src3 = (ART.parent / 'rocket3.py').read_text()
    fn = next(n for n in ast.parse(src3).body if isinstance(n, ast.FunctionDef) and n.name == 'rocket_piece_svg')
    ns3 = {'R': R, 'rocket_d': icons.rocket_d, 'U_MM': icons.U_MM, 'tsym': icons.tsym}
    exec(compile(ast.Module(body=[fn], type_ignores=[]), 'rocket3', 'exec'), ns3)
    rk = {'k': PX, 'W': W_, 'H': H_, 'slot': R['slot'] * PX, 'cube': R['cube'] * PX, 'cols': R['cols'], 'rows': R['rows'],
          'cargoTop': R['cargo_top'] * PX, 'foodTop': R['food_top'] * PX, 'food': R['food_h'] * PX, 'art': ns3['rocket_piece_svg'](PX, True, True)}
    candy_rocket(PX, rk)
    gl = [{'color': g['color'], 'icon': icons.icon(g['icon'], 13, '#FFFFFF'), 'text': g['label']} for g in groups.values()]
    data = {'W': W, 'H': H, 'card': L['card'], 'rooms': rooms_, 'lanes': L['lanes'], 'eva': L['eva_frame'], 'hatches': L['hatches'],
            'tracks': L['tracks'], 'spaces': sp, 'upf': upf, 'bg': bg, 'dock': dock, 'rocket': rk, 'groups': gl,
            'arrow': '<svg width="22" height="18" viewBox="0 0 22 18" aria-hidden="true"><path d="M2 9 H14 M10 3 L17 9 L10 15" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>'}
    return 'globalThis.FW = globalThis.FW || {}; FW.BOARD8 = ' + json.dumps(data, ensure_ascii=False) + ';'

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
    for f in ('data.js', 'engine.js', 'render.js', 'sound.js', 'net.js', 'rulebook.js', 'ui.js'):
        js.append((ROOT / 'src' / f).read_text())
    js.insert(1, build_art())
    js.insert(2, build_board7())
    js.insert(3, build_gc7())
    js.insert(4, build_board8())
    mp = json.loads((ART.parent / 'meeples.json').read_text())
    js.insert(4, 'globalThis.FW = globalThis.FW || {}; FW.MEEPLES = ' + json.dumps(mp) + ';')
    import datetime, subprocess
    # Firebase SDK, bundled separately (loaded only when a game goes online)
    (ROOT / 'dist').mkdir(exist_ok=True)
    subprocess.run(['npx', 'esbuild', 'net/firebase-entry.js', '--bundle', '--minify', '--format=iife', '--outfile=dist/fb.js', '--log-level=warning'], cwd=ROOT, check=True)
    cfg = ROOT / 'net' / 'firebase-config.json'
    js.insert(0, 'globalThis.FW = globalThis.FW || {}; FW.FIREBASE_CONFIG = ' + (cfg.read_text().strip() if cfg.exists() else 'null') + ';')
    pcfg = ROOT / 'net' / 'push-config.json'   # turn alerts: {"worker": "https://...workers.dev", "vapid": "<public key>"}
    js.insert(0, 'globalThis.FW = globalThis.FW || {}; FW.PUSH = ' + (pcfg.read_text().strip() if pcfg.exists() else 'null') + ';')
    import shutil
    for f in ('sw.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'):
        if (ROOT / 'pwa' / f).exists(): shutil.copy(ROOT / 'pwa' / f, ROOT / 'dist' / f)
    js.insert(0, 'globalThis.FW = globalThis.FW || {}; FW.BUILD = %r;' % datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%d %H:%M UTC'))
    css = (ROOT / 'src/app.css').read_text()
    body = '\n;\n'.join(js).replace('</script', '<\\/script')
    html = f'''<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="manifest" href="manifest.webmanifest"><link rel="apple-touch-icon" href="apple-touch-icon.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Farewell"><meta name="theme-color" content="#0B1A33">
<title>Farewell prototype</title>
<meta name="claude:search" content="A playable prototype of Farewell, a semi-cooperative worker-placement board game about an animal crew keeping a space station alive. Players pass one device, submit secret event cards, place tokens on an ISS-style board, ship cubes by rocket and build upgrades. Dark space-themed board with illustrated cards; includes rule switches, difficulty levels and a guided tour.">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400;0,9..144,700;1,9..144,400&family=Inter:wght@400;600;700;800&family=Space+Grotesk:wght@500;700&display=swap" rel="stylesheet">
<style>{css}</style></head>
<body><div id="app"></div><div id="toasts" aria-live="polite"></div>
<script>{body}
FW.boot();</script></body></html>'''
    (ROOT / 'dist').mkdir(exist_ok=True)
    (ROOT / 'dist/index.html').write_text(html)
    print('dist/index.html', len(html)//1024, 'KB')
main()
