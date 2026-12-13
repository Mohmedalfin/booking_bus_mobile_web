#!/usr/bin/env python3
"""Menyusun bukti: salin tangkapan layar + results.json dan README tabel hasil dari .work/bb."""
import json, os, shutil, glob
R = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
W = os.path.join(R, 'tools/blackbox/.work/bb')
E = os.path.join(R, 'docs/features/shared/evidence/ph-06b-5')
os.makedirs(E + '/shots', exist_ok=True)
for f in glob.glob(E + '/shots/*.png'): os.remove(f)
for f in glob.glob(W + '/shots/TC-*.png'): shutil.copy(f, E + '/shots/')
res = []
for k in 'ABCDEF':
    p = f'{W}/results-{k}.json'
    if os.path.exists(p): res += json.load(open(p))
res.sort(key=lambda r: int(r['id'][3:]))
json.dump(res, open(E + '/results.json', 'w'), indent=2, ensure_ascii=False)
ADMIN = {13, 14, 15, 16, 17, 18, 19, 21, 23, 27, 28, 29, 31, 33}
BOTH = {24, 35}
def actor(i):
    return 'Customer + Admin' if i in BOTH else ('Admin (web)' if i in ADMIN else 'Customer (mobile)')
rows = ''.join(f"| {r['id']} | {actor(int(r['id'][3:]))} | {r['title']} | **{r['status']}** | {r['note'] or '—'} | [{r['id']}](shots/{r['id']}.png) |\n" for r in res)
n_pass = sum(r['status'] == 'PASS' for r in res)
tmpl = open(os.path.join(os.path.dirname(__file__), 'README.template.md')).read()
open(E + '/README.md', 'w').write(tmpl.replace('{{SUMMARY}}', f"**{n_pass}/{len(res)} PASS**, {len(res) - n_pass} FAIL").replace('{{ROWS}}', rows))
print(n_pass, len(res))
