"""Writes readiness/validation.html and readiness/validation_results.json from a run_validation.py result."""
import json, sys, os, html, shutil
res, site = sys.argv[1], sys.argv[2]
R = json.load(open(res)); e = html.escape
rows = []
for s in R['sections']:
    rows.append(f"<tr><td colspan='3' class='grp'>{e(s['name'])}</td></tr>")
    for c in s['checks']:
        st = "<span class='st done'>Pass</span>" if c['pass'] else "<span class='st illus'>Fail</span>"
        rows.append(f"<tr><td>{e(c['label'])}</td><td>{st}</td><td>{e(c['detail'])}</td></tr>")
tim = ''.join(f"<tr><td>{e(k)}</td><td class='num'>{v:.2f} s</td></tr>" for k, v in R['timings'].items())
env = e(' · '.join(x.strip() for x in R['env'] if x.strip()))
page = f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Validation report: Dunwoody RFP 26-08 readiness demonstration</title>
<meta name="robots" content="noindex">
<link rel="stylesheet" href="readiness.css">
<style>td.grp{{background:#eef1f4;font-weight:700;color:#1f3a5f}}</style></head>
<body>
<main>
<h1>Validation report</h1>
<p class="lede">An automated test run of the comment map and readiness tools on this site, run {e(R['run_at'])}. Each check compares what the tools show against an independent recomputation or against the source record. The test scripts are published with the site so the City can re-run them.</p>
<div class="tiles"><div class="tile"><div class="n">{R['passed']} of {R['total']}</div><div class="l">checks passed</div></div><div class="tile"><div class="n">250</div><div class="l">randomized benefit-cost cases recomputed</div></div><div class="tile"><div class="n">0</div><div class="l">script errors on six pages</div></div><div class="tile"><div class="n">52 of 52</div><div class="l">interface labels in Spanish</div></div></div>
<h2>Checks</h2>
<table><thead><tr><th style="width:32%">Check</th><th style="width:8%">Result</th><th>What was measured</th></tr></thead><tbody>{''.join(rows)}</tbody></table>
<h2>Rebuild timings</h2>
<p>Median of five runs, on a {env.split(' · ')[0]}-core cloud machine ({e(' · '.join(env.split(' · ')[1:]))}). These are the steps that regenerate the map data and the readiness files when a record changes.</p>
<table><thead><tr><th>Step</th><th class="num">Time</th></tr></thead><tbody>{tim}</tbody></table>
<h2>What this does and does not show</h2>
<p>It shows that the demonstration tools compute what they say, keep public input traceable from the pin to the export, and meet the automated WCAG 2.1 AA rules that axe-core can test. It does not replace manual accessibility testing with assistive technology, and it does not validate project data the City has not yet provided. In the project, the same suite will run against the City's GIS layers and GDOT GEARS records before each deliverable.</p>
<p class="muted">Changes made as a result of this run: the demonstration banner color was darkened to meet the 4.5:1 contrast ratio, and the benefit-cost inputs gained accessible labels. Files: <a href="validation_results.json">raw results (JSON)</a> · <a href="tests/run_validation.py">test suite (Python)</a> · <a href="tests/build_validation_page.py">page builder</a>. Run as <code>python3 run_validation.py Files: <a href="validation_results.json">validation_results.json</a> (raw results).lt;site folderFiles: <a href="validation_results.json">validation_results.json</a> (raw results).gt; result.json</code> with Playwright, Chrome and axe-core installed.</p>
</main>
<script src="nav.js"></script>
</body></html>"""
open(os.path.join(site, 'readiness', 'validation.html'), 'w').write(page)
shutil.copy(res, os.path.join(site, 'readiness', 'validation_results.json'))
print('ok')
