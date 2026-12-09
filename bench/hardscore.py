import json, sys, jiwer
tags = sys.argv[1:]; sys.argv = sys.argv[:1]
exec(open('score.py').read().split('strategies = {}')[0])
seg2 = {s['id']: s for s in json.load(open('data/segments2.json'))}
for t in tags:
    r = json.load(open(f'results/hard-{t}.json'))
    refs = [norm(seg2[x['id']]['ref'], seg2[x['id']]['lang']) for x in r]; hyps = [norm(x['text'], x['lang']) or 'x' for x in r]
    ok = sum(x['lang'] == seg2[x['id']]['lang'] for x in r)
    print(f"{t:20s} WER {100*jiwer.wer(refs, hyps):5.1f}%  idioma {ok}/{len(r)}")
