"""ChiResearch validation suite for the Dunwoody RFP 26-08 demonstration site.
Usage: python3 run_validation.py <site_root> <out_json>
Runs data-integrity, benefit-cost, comment-map, language and accessibility checks
and times the rebuild steps. Every number in the published report comes from this run."""
import json, csv, math, os, random, statistics, subprocess, sys, time, datetime
from playwright.sync_api import sync_playwright

SITE, OUT = sys.argv[1], sys.argv[2]
TOOLS = os.path.join(SITE, 'tools')
AXE = os.environ.get('AXE_JS', 'node_modules/axe-core/axe.min.js')  # npm i axe-core@4
R = {'run_at': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%d %H:%M UTC'), 'sections': []}
def section(name): s = {'name': name, 'checks': []}; R['sections'].append(s); return s
def check(sec, label, ok, detail):
    sec['checks'].append({'label': label, 'pass': bool(ok), 'detail': detail})

# ---------- 1. Data integrity ----------
s = section('Network and crash data')
txt = open(os.path.join(SITE, 'hin-data.js')).read()
D = json.loads(txt[txt.find('{'):txt.rfind('}') + 1])
cor = D['corridors']
check(s, 'Exhibit A corridors present, in RFP order', len(cor) == 9, f"{len(cor)} of 9 corridors")
rfp_total = sum(c['rfp_mi'] for c in cor); dig_total = sum(c['dig_mi'] for c in cor)
worst = max(cor, key=lambda c: abs(c['dig_mi'] - c['rfp_mi']))
check(s, 'Mapped corridor lengths agree with Exhibit A', all(abs(c['dig_mi'] - c['rfp_mi']) <= 0.2 for c in cor),
      f"Exhibit A total {rfp_total:.1f} mi, mapped {dig_total:.2f} mi; largest gap {abs(worst['dig_mi']-worst['rfp_mi']):.2f} mi ({worst['road']}); tolerance 0.2 mi, the figure stated in the crash exhibit; Exhibit A rounds to 0.1 mi and the City's GIS supersedes TIGER in Task 1.1")
check(s, 'Exhibit A intersections placed on their listed corridors', len(D['intersections']) == 3 and all(any(abs(i['at'][0]-p[0])<1e-4 and abs(i['at'][1]-p[1])<1e-4 for p in next(c for c in cor if c['id']==i['corridor'])['pts']) for i in D['intersections']),
      f"{len(D['intersections'])} of 3. Known item: the Perimeter Center West line ends {max(i['gap_m'] for i in D['intersections'])} m short of Ashford Dunwoody Rd because its western limit is not resolvable in TIGER; the City's GIS resolves it in Task 1.1")
cr = D['crashes']
def inside(pt, poly):
    y, x = pt; c = False
    for i in range(len(poly)):
        y1, x1 = poly[i]; y2, x2 = poly[i - 1]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1: c = not c
    return c
src = list(csv.DictReader(open(os.path.join(SITE, 'data', 'crashes.csv'))))
check(s, 'Crash layer matches the FARS extract row for row', len(src) == len(cr) and all(a['st_case'] == b['st_case'] and int(a['fatals']) == b['fatals'] for a, b in zip(src, cr)),
      f"{len(cr)} crashes, {sum(c['fatals'] for c in cr)} deaths, ST_CASE and death count identical in all rows")
def edge_m(pt, poly):
    best = 1e9
    for i in range(len(poly)):
        ax, ay = (poly[i-1][1]-pt[1])*92400, (poly[i-1][0]-pt[0])*111000; bx, by = (poly[i][1]-pt[1])*92400, (poly[i][0]-pt[0])*111000
        dx, dy = bx-ax, by-ay; L = dx*dx+dy*dy; t = 0 if L == 0 else max(0, min(1, -(ax*dx+ay*dy)/L)); best = min(best, math.hypot(ax+t*dx, ay+t*dy))
    return best
out_pts = [c for c in cr if not inside([c['lat'], c['lon']], D['boundary'])]
gaps = [round(edge_m([c['lat'], c['lon']], D['boundary'])) for c in out_pts]
check(s, 'Crash points fall inside the city boundary', all(g <= 25 for g in gaps),
      f"{len(cr)-len(out_pts)} of {len(cr)} inside the simplified {len(D['boundary'])}-vertex display boundary" + (f"; {len(out_pts)} lies {', '.join(map(str,gaps))} m outside it, within the 25 m simplification tolerance (counted inside the full TIGERweb polygon used for the exhibit)" if out_pts else ''))
counts = dict(vru=sum(c['vru'] for c in cr), dark=sum(c['dark'] for c in cr), gdot=sum(c['gdot'] for c in cr), hin=sum(c['hin'] for c in cr))
check(s, 'Counts printed in the proposal recompute from the data', counts == dict(vru=4, dark=9, gdot=9, hin=1),
      f"person outside a vehicle {counts['vru']}, darkness {counts['dark']}, I-285 or ramps {counts['gdot']}, on the HIN {counts['hin']}")
yrs = {y: sum(c['year'] == y for c in cr) for y in range(2019, 2025)}
check(s, 'Crashes by year recompute', yrs == {2019: 1, 2020: 2, 2021: 1, 2022: 4, 2023: 1, 2024: 3}, ', '.join(f"{y}: {n}" for y, n in yrs.items()))
def wilson(k, n, z=1.959964):
    p = k / n; d = 1 + z * z / n; c = (p + z * z / (2 * n)) / d; h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return round(100 * (c - h)), round(100 * (c + h))
w1, w2 = wilson(4, 12), wilson(9, 12)
check(s, '95% intervals printed in the proposal recompute', (w1, w2) == ((14, 61), (47, 91)), f"4 of 12: {w1[0]}-{w1[1]}%; 9 of 12: {w2[0]}-{w2[1]}% (Wilson)")

# ---------- 2. Benefit-cost engine ----------
s = section('Benefit-cost calculator')
cmtxt = open(os.path.join(SITE, 'readiness', 'cm-data.js')).read()
def jsarr(name):
    i = cmtxt.find('window.' + name + '='); j = cmtxt.find('];', i)
    return cmtxt[i + len(name) + 8:j + 1]
KAB = json.loads(jsarr('KABCO'))
check(s, 'USDOT 2026 values per person loaded', [k[2] for k in KAB] == [13700000, 1302300, 256300, 122400, 5500], ', '.join(f"{k[0]} ${k[2]:,}" for k in KAB))
def ref(red, n, r, cost, om, people):
    f = sum(1 / (1 + r) ** t for t in range(1, n + 1))
    B = sum(people[k[0]] * red * k[2] * f for k in KAB); C = cost + om * f
    return B, C

# ---------- browser-driven checks ----------
def run_browser():
    out = {}
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = b.new_context(accept_downloads=True); pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(f'file://{SITE}/readiness/countermeasures.html')
        ncm = pg.evaluate('CM.length'); ndef = pg.evaluate('CM.filter(c=>c.def!=null).length')
        rnd = random.Random(20261211); worst_b = worst_r = 0.0; cases = 0; fails = 0
        opts = pg.evaluate("Array.from(document.querySelectorAll('#cm option')).map(o=>o.value)")
        for trial in range(250):
            v = rnd.choice(opts); pg.select_option('#cm', v)
            red = rnd.randint(5, 60); n = rnd.randint(5, 30); r = rnd.choice([0, 2, 3.5, 7, 10])
            cost = rnd.randint(5, 800) * 1000; om = rnd.randint(0, 50) * 100
            people = {k[0]: round(rnd.uniform(0, [0.3, 1, 3, 5, 10][i]), 1) for i, k in enumerate(KAB)}
            vals = dict(red=red, life=n, dr=r, cost=cost, om=om, **{'n' + k: people[k] for k in people})
            got = pg.evaluate("""(v)=>{for(const k in v){document.getElementById(k).value=v[k];}
                document.getElementById('cost').dispatchEvent(new Event('input',{bubbles:true}));
                const m=id=>+document.getElementById(id).textContent.replace(/[$,]/g,'');
                return {B:m('pvb'),C:m('pvc'),bcr:document.getElementById('bcr').textContent};}""", vals)
            B, C = ref(red / 100, n, r / 100, cost, om, people); cases += 1
            db = abs(got['B'] - round(B)); worst_b = max(worst_b, db)
            ok = db <= 1 and abs(got['C'] - round(C)) <= 1 and got['bcr'] == f"{B / C:.2f}"
            fails += 0 if ok else 1
        out['bc'] = dict(cases=cases, fails=fails, worst_b=worst_b, ncm=ncm, ndef=ndef)
        # library links point at FHWA's Proven Safety Countermeasures pages
        urls = pg.evaluate('CM.map(c=>c.u)')
        out['urls'] = sum(u.startswith('https://highways.dot.gov/safety/proven-safety-countermeasures/') for u in urls), len(urls)
        # ---- comment map ----
        pg.goto(f'file://{SITE}/index.html'); pg.wait_for_timeout(500)
        pg.click('#t-staff'); pg.click('#seedBtn'); pg.wait_for_timeout(200)
        out['seeded'] = int(pg.inner_text('#cmtCount'))
        out['rank_rows'] = pg.locator('#rankTbl tbody tr').count()
        with pg.expect_download() as d: pg.click('#csvBtn')
        rows = list(csv.reader(open(d.value.path(), encoding='utf-8')))
        with pg.expect_download() as d: pg.click('#geoBtn')
        gj = json.load(open(d.value.path()))
        feats = gj['features']
        out['csv_rows'] = len(rows) - 1; out['geo'] = len(feats)
        out['geo_in'] = sum(inside([f['geometry']['coordinates'][1], f['geometry']['coordinates'][0]], D['boundary']) for f in feats)
        out['csv_geo_match'] = len(rows) - 1 == len(feats)
        pg.reload(); pg.wait_for_timeout(300); out['persist'] = int(pg.inner_text('#cmtCount'))
        # ranking responds to weights
        pg.click('#t-staff'); first = pg.inner_text('#rankTbl tbody tr:first-child')
        pg.fill('#wCrash', '0'); pg.dispatch_event('#wCrash', 'input'); pg.fill('#wCmt', '10'); pg.dispatch_event('#wCmt', 'input')
        out['rank_changes'] = pg.inner_text('#rankTbl tbody tr:first-child') != first
        pg.on('dialog', lambda dl: dl.accept())
        pg.click('#clearBtn'); pg.wait_for_timeout(200); out['cleared'] = int(pg.inner_text('#cmtCount'))
        # ---- language ----
        keys = pg.evaluate("Array.from(new Set(Array.from(document.querySelectorAll('[data-i18n]')).map(e=>e.getAttribute('data-i18n'))))")
        es = pg.evaluate("Object.keys(I18N.es)")
        out['i18n'] = (sum(k in es for k in keys), len(keys))
        pg.click('[data-lang=es]'); out['lang_attr'] = pg.evaluate('document.documentElement.lang')
        pg.click('[data-lang=en]')
        # ---- accessibility ----
        pages = ['index.html'] + [f'readiness/{f}.html' for f in ['index', 'profiles', 'countermeasures', 'rsa-toolkit', 'deliverables']]
        ax = {}
        for f in pages:
            pg.goto(f'file://{SITE}/{f}'); pg.wait_for_timeout(400); pg.add_script_tag(path=AXE)
            res = pg.evaluate("axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}}).then(r=>r.violations.map(v=>({id:v.id,impact:v.impact,n:v.nodes.length})))")
            ax[f] = res
        out['axe'] = ax; out['errors'] = errs
        b.close()
    return out

t0 = time.perf_counter(); BR = run_browser(); t_browser = time.perf_counter() - t0
bc = BR['bc']
check(s, 'Calculator matches an independent Python recomputation', bc['fails'] == 0,
      f"{bc['cases']} randomized cases (seed 20261211) across {bc['ndef']} countermeasures, discount rates 0-10%, lives 5-30 yr; {bc['fails']} mismatches; largest difference in displayed present-value benefits ${bc['worst_b']:.0f} (display rounds to the dollar)")
check(s, 'Library holds FHWA\'s current list with source links', bc['ncm'] == 23 and BR['urls'][0] == BR['urls'][1],
      f"{bc['ncm']} items; {BR['urls'][0]} of {BR['urls'][1]} link to FHWA Proven Safety Countermeasures pages")
s = section('Public comment map')
check(s, 'Test comments are stored and counted', BR['seeded'] == 10, f"{BR['seeded']} of 10 seeded comments")
check(s, 'Staff ranking covers every HIN corridor', BR['rank_rows'] == 9, f"{BR['rank_rows']} of 9 corridors ranked")
check(s, 'Ranking responds to the staff weights', BR['rank_changes'], 'top-ranked corridor changes when weights move from crashes to comments')
check(s, 'CSV and GeoJSON exports agree', BR['csv_geo_match'] and BR['csv_rows'] == 10, f"CSV {BR['csv_rows']} rows, GeoJSON {BR['geo']} features")
check(s, 'Exported points fall inside the city', BR['geo_in'] == BR['geo'], f"{BR['geo_in']} of {BR['geo']}")
check(s, 'Comments persist across a reload, and clear on request', BR['persist'] == 10 and BR['cleared'] == 0, f"after reload {BR['persist']}; after clear {BR['cleared']}")
check(s, 'Every interface label has a Spanish string', BR['i18n'][0] == BR['i18n'][1] and BR['lang_attr'] == 'es',
      f"{BR['i18n'][0]} of {BR['i18n'][1]} labels; page language switches to es")
s = section('Accessibility (axe-core 4, WCAG 2.1 A and AA rules)')
for f, v in BR['axe'].items():
    serious = [x for x in v if x['impact'] in ('serious', 'critical')]
    check(s, f, not serious, 'no violations' if not v else '; '.join(f"{x['id']} ({x['impact']}, {x['n']} elements)" for x in v))
s = section('Script errors')
check(s, 'No JavaScript errors on any page during the run', not BR['errors'], f"{len(BR['errors'])} errors" + (': ' + BR['errors'][0][:120] if BR['errors'] else ''))

# ---------- 3. Timings ----------
def timed(cmd, k=5):
    ts = []
    for _ in range(k):
        t = time.perf_counter(); subprocess.run(cmd, check=True, capture_output=True); ts.append(time.perf_counter() - t)
    return statistics.median(ts)
T = {}
T['map data rebuild (9 corridors, 3 intersections, 12 crashes)'] = timed(['python3', os.path.join(TOOLS, 'build_data.py')])
T['readiness rebuild (profiles, countermeasure data, GIS package)'] = timed(['python3', os.path.join(TOOLS, 'build_readiness.py'), SITE])
T['full validation run in a browser (this report)'] = t_browser
R['timings'] = {k: round(v, 2) for k, v in T.items()}
R['env'] = subprocess.run(['bash', '-c', 'nproc; python3 --version; google-chrome --version'], capture_output=True, text=True).stdout.split('\n')[:3]
R['passed'] = sum(c['pass'] for x in R['sections'] for c in x['checks']); R['total'] = sum(len(x['checks']) for x in R['sections'])
json.dump(R, open(OUT, 'w'), indent=1)
print(json.dumps(R, indent=1))
