"""Convert the saved generative-agent runs in the assignment ZIP into replay files.

Usage (from the cafe_replay_game folder):
    python converter/convert_runs.py path\\to\\Agentic_LLM_Assignment_4_Final_Nov2026.zip

Reads the ZIP directly (nothing is extracted) and writes:
    data/map.js            the real 140x100 tile map ("the_spiral")
    data/index.js          one catalogue entry per converted run
    data/runs/<id>.js      one replay file per run
    data/conversion_report.json  counts, checks and anything missing

Only the Python standard library is used. The output files are plain
JavaScript assignments so the game works when index.html is opened directly
from disk (no web server needed).
"""
import argparse
import json
import re
import sys
import zipfile
from datetime import datetime
from pathlib import Path

SCHEMA = 'cafe-replay/1'
HERE = Path(__file__).resolve().parent
GAME = HERE.parent
DAY0 = datetime(2023, 2, 13)
AGENTS = ('Bernard Lowe', 'Dolores Abernathy', 'Maeve Millay')
TIME_FMT = '%B %d, %Y, %H:%M:%S'


class ConversionError(Exception):
    pass


class Archive:
    """Read files from the assignment ZIP, whatever its top-level folder."""

    def __init__(self, path):
        self.zip = zipfile.ZipFile(path)
        names = self.zip.namelist()
        marker = 'maze/the_spiral/matrix/maze_meta_info.json'
        hits = [n for n in names if n.endswith(marker)]
        if not hits:
            raise ConversionError(f'{path}: no {marker} found - is this the assignment ZIP?')
        self.prefix = hits[0][:-len(marker)]
        self.names = set(names)

    def has(self, rel):
        return self.prefix + rel in self.names

    def text(self, rel):
        return self.zip.read(self.prefix + rel).decode('utf-8')

    def json(self, rel):
        return json.loads(self.text(rel))

    def list(self, rel_dir):
        start = self.prefix + rel_dir.rstrip('/') + '/'
        return sorted(n[len(self.prefix):] for n in self.names if n.startswith(start) and not n.endswith('/'))

    def open(self, rel):
        return self.zip.open(self.prefix + rel)


def secs(dt):
    return int((dt - DAY0).total_seconds())


def parse_created(value):
    return secs(datetime.fromisoformat(value))


# ---------------------------------------------------------------- map
def convert_map(ar):
    base = 'maze/the_spiral/matrix/'
    meta = ar.json(base + 'maze_meta_info.json')
    w, h = meta['maze_width'], meta['maze_height']
    out = {'width': w, 'height': h, 'world': meta.get('world_name'), 'layers': {}}
    for layer in ('collision', 'sector', 'arena', 'game_object', 'spawning_location'):
        raw = [int(v) for v in re.split(r'[\s,]+', ar.text(base + f'maze/{layer}_maze.csv').strip()) if v]
        if len(raw) != w * h:
            raise ConversionError(f'{layer}_maze.csv has {len(raw)} cells, expected {w * h}')
        names = {}
        if layer != 'collision':
            for line in ar.text(base + f'special_blocks/{layer}_blocks.csv').splitlines():
                parts = [p.strip() for p in line.split(',')]
                if parts and parts[0].isdigit():
                    names[int(parts[0])] = parts[1:]
        ids = sorted({v for v in raw if v})
        index = {v: i + 1 for i, v in enumerate(ids)}
        out['layers'][layer] = {
            'cells': [index.get(v, 0) for v in raw],
            'names': [None] + [(':'.join(names[v][1:]) if v in names else str(v)) for v in ids],
        }
    return out


# ---------------------------------------------------------------- logs
def read_sessions(ar, log_dir):
    sessions = []
    for rel in [n for n in ar.list(log_dir) if n.endswith('/run.jsonl')]:
        s = {'log': rel, 'firstStep': None, 'lastStep': None, 'firstSim': None, 'lastSim': None,
             'wallStart': None, 'wallEnd': None, 'okCalls': 0, 'failedCalls': 0, 'retries': 0,
             'ending': 'no stop message in log', 'malformedLines': 0}
        with ar.open(rel) as f:
            for raw in f:
                try:
                    e = json.loads(raw)
                except ValueError:
                    s['malformedLines'] += 1
                    continue
                msg = e.get('msg')
                s['wallStart'] = s['wallStart'] or e.get('time')
                s['wallEnd'] = e.get('time', s['wallEnd'])
                if msg == 'step_start' and s['firstStep'] is None:
                    s['firstStep'], s['firstSim'] = e.get('step'), e.get('sim_time')
                elif msg == 'step_end':
                    s['lastStep'], s['lastSim'] = e.get('step'), e.get('sim_time')
                elif msg == 'llm_call_ok':
                    s['okCalls'] += 1
                elif msg == 'llm_call_fail':
                    s['failedCalls'] += 1
                elif msg == 'llm_retry':
                    s['retries'] += 1
                elif msg == 'simulation target reached':
                    s['ending'] = 'simulation target reached'
                elif msg == 'panic':
                    s['ending'] = 'server stopped with an error: ' + str(e.get('panic', ''))[:160]
        sessions.append(s)
    sessions.sort(key=lambda s: (s['firstStep'] is None, s['firstStep'] or 0, s['wallStart'] or ''))
    return sessions


# ---------------------------------------------------------------- run
def split_description(desc):
    if ' @ ' in desc:
        act, addr = desc.rsplit(' @ ', 1)
    else:
        act, addr = desc, ''
    return act.strip(), addr.strip()


def convert_run(ar, entry, report):
    sim = entry['simulation']
    steps_rel = [n for n in ar.list(sim + '/movement') if n.endswith('.json')]
    if not steps_rel:
        raise ConversionError(f'{sim}/movement contains no step files')
    steps = sorted(int(Path(n).stem) for n in steps_rel)
    missing = sorted(set(range(steps[0], steps[-1] + 1)) - set(steps))
    if steps[0] != 0 or missing:
        raise ConversionError(f'{sim}: movement steps not contiguous from 0 (missing {missing[:5]})')

    times, pos, acts = [], {a: [] for a in AGENTS}, {a: [] for a in AGENTS}
    chat_segments = []          # [agent, key, startStep, endStep, lines]
    open_seg = {}
    for i in steps:
        d = ar.json(f'{sim}/movement/{i}.json')
        times.append(secs(datetime.strptime(d['meta']['curr_time'], TIME_FMT)))
        persona = d.get('persona', {})
        for a in AGENTS:
            if a not in persona:
                raise ConversionError(f'{sim}/movement/{i}.json has no entry for {a}')
            p = persona[a]
            x, y = p['movement']
            pos[a] += [int(x), int(y)]
            act, addr = split_description(p.get('description') or '')
            emoji = p.get('pronunciato') or ''
            if not acts[a] or acts[a][-1][1:] != [act, addr, emoji]:
                acts[a].append([i, act, addr, emoji])
            chat = p.get('chat')
            key = json.dumps(chat, ensure_ascii=False) if chat else None
            seg = open_seg.get(a)
            if seg and seg[1] == key:
                seg[3] = i
            else:
                if key:
                    seg = [a, key, i, i, chat]
                    chat_segments.append(seg)
                    open_seg[a] = seg
                else:
                    open_seg.pop(a, None)

    # Merge both participants' copies of the same conversation.
    convos = []
    for a, key, s0, s1, lines in sorted(chat_segments, key=lambda c: (c[2], c[0])):
        for c in convos:
            if c['_key'] == key and s0 <= c['end'] + 1 and s1 >= c['start'] - 1:
                c['start'], c['end'] = min(c['start'], s0), max(c['end'], s1)
                c['carriers'].add(a)
                break
        else:
            convos.append({'_key': key, 'start': s0, 'end': s1, 'carriers': {a},
                           'lines': [[str(sp), str(tx)] for sp, tx in lines]})

    # Memories, plans and agent configuration.
    memories, plans, config, chat_nodes = {}, {}, {}, {}
    for a in AGENTS:
        root = f'{sim}/personas/{a}/bootstrap_memory'
        nodes = ar.json(root + '/associative_memory/nodes.json')
        if isinstance(nodes, list):
            nodes = {f'node_{k}': v for k, v in enumerate(nodes)}
        mem = []
        for nid, n in nodes.items():
            if not isinstance(n, dict) or n.get('type') not in ('event', 'thought', 'chat'):
                continue
            t = parse_created(n['created'])
            val = n.get('valence') if isinstance(n.get('valence'), (int, float)) else None
            expanded = bool(n.get('original_description')) and n.get('original_description') != n.get('description')
            mem.append([t, n['type'], val, n.get('poignancy'), n.get('description', ''), nid, 1 if expanded else 0])
            if n['type'] == 'thought' and n.get('predicate') == 'plan':
                plans[a] = {'created': t, 'text': n.get('description', ''), 'node': nid}
            if n['type'] == 'chat' and isinstance(n.get('filling'), list):
                chat_nodes.setdefault(a, []).append((nid, t, val, n.get('description', ''), n.get('object'),
                                                     json.dumps(n['filling'], ensure_ascii=False)))
        mem.sort(key=lambda m: (m[0], int(re.sub(r'\D', '', m[5]) or 0)))
        memories[a] = mem
        sc = ar.json(root + '/scratch.json')
        config[a] = {k: sc.get(k) for k in ('age', 'innate', 'learned', 'lifestyle', 'living_area',
                                             'daily_plan_req', 'valence_w', 'negativity_bias',
                                             'asymetric_encoding', 'recency_w', 'relevance_w', 'importance_w')}

    matched_nodes = 0
    for idx, c in enumerate(convos):
        c['id'] = f'c{idx + 1}'
        speakers = []
        for sp, _ in c['lines']:
            if sp not in speakers:
                speakers.append(sp)
        c['participants'] = sorted(set(speakers) | c.pop('carriers'))
        c['memory'] = {}
        for a in c['participants']:
            for nid, t, val, summ, obj, filling in chat_nodes.get(a, []):
                if filling == c['_key']:
                    c['memory'][a] = {'node': nid, 'created': t, 'valence': val, 'summary': summ, 'with': obj}
                    matched_nodes += 1
                    break
        del c['_key']
        unknown = [sp for sp in speakers if sp not in AGENTS]
        if unknown:
            report['warnings'].append(f'{entry["id"]} {c["id"]}: speakers outside the three agents: {unknown}')

    # Chat memories whose transcript never appears in the movement records.
    used = {(a, m['node']) for c in convos for a, m in c['memory'].items()}
    memory_only = []
    for a, items in chat_nodes.items():
        for nid, t, val, summ, obj, filling in items:
            if (a, nid) not in used:
                memory_only.append({'agent': a, 'node': nid, 'created': t, 'valence': val, 'summary': summ,
                                    'with': obj, 'lines': [[str(s), str(x)] for s, x in json.loads(filling)]})
    memory_only.sort(key=lambda m: m['created'])

    total_chat_nodes = sum(len(v) for v in chat_nodes.values())
    sessions = read_sessions(ar, entry['logs']) if entry.get('logs') else []
    if not sessions:
        report['warnings'].append(f'{entry["id"]}: no server logs found under {entry.get("logs")}')
    final_meta = ar.json(sim + '/reverie/meta.json') if ar.has(sim + '/reverie/meta.json') else {}

    gaps = [[i - 1, i, times[i - 1], times[i]] for i in range(1, len(times)) if times[i] - times[i - 1] != 10]
    run = {
        'schema': SCHEMA,
        'id': entry['id'],
        'meta': {k: entry.get(k) for k in ('exercise', 'title', 'condition', 'model', 'embedding', 'notes', 'source')},
        'sourcePaths': {'simulation': sim, 'logs': entry.get('logs')},
        'date': '2023-02-13',
        'secondsPerStep': final_meta.get('sec_per_step', 10),
        'agents': list(AGENTS),
        'config': config,
        'plans': plans,
        'times': times,
        'gaps': gaps,
        'positions': pos,
        'activities': acts,
        'conversations': convos,
        'memoryOnlyChats': memory_only,
        'memories': memories,
        'sessions': sessions,
        'finalCheckpoint': {'curr_time': final_meta.get('curr_time'), 'step': final_meta.get('step')},
    }
    report['runs'][entry['id']] = {
        'steps': len(times), 'firstTime': times[0], 'lastTime': times[-1], 'gaps': gaps,
        'conversations': len(convos), 'conversationLines': sum(len(c['lines']) for c in convos),
        'chatMemoryNodes': total_chat_nodes, 'chatMemoryNodesMatched': matched_nodes,
        'memoryOnlyChats': [f'{m["agent"]} {m["node"]}' for m in memory_only],
        'memories': {a: len(m) for a, m in memories.items()},
        'activityChanges': {a: len(v) for a, v in acts.items()},
        'sessions': len(sessions),
    }
    return run


def write_js(path, var_expr, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    body = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    path.write_text('window.CAFE_REPLAY=window.CAFE_REPLAY||{runs:{}};\n' + var_expr + '=' + body + ';\n',
                    encoding='utf-8')


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('zip', help='the assignment ZIP')
    ap.add_argument('--out', default=str(GAME / 'data'), help='output data folder (default: ./data)')
    ap.add_argument('--catalogue', default=str(HERE / 'run_catalogue.json'))
    args = ap.parse_args(argv)
    out = Path(args.out)
    try:
        ar = Archive(args.zip)
    except (OSError, zipfile.BadZipFile, ConversionError) as e:
        print(f'ERROR: cannot open {args.zip}: {e}', file=sys.stderr)
        return 2
    catalogue = json.loads(Path(args.catalogue).read_text(encoding='utf-8'))['runs']
    report = {'schema': SCHEMA, 'zip': Path(args.zip).name, 'runs': {}, 'missing': [], 'warnings': []}
    write_js(out / 'map.js', 'window.CAFE_REPLAY.map', convert_map(ar))
    index = []
    for entry in catalogue:
        if not ar.has(entry['simulation'] + '/reverie/meta.json') and not ar.list(entry['simulation'] + '/movement'):
            report['missing'].append(f'{entry["id"]}: {entry["simulation"]} not in ZIP')
            print(f'MISSING  {entry["id"]}: {entry["simulation"]} not found in the ZIP')
            continue
        try:
            run = convert_run(ar, entry, report)
        except (ConversionError, KeyError, ValueError) as e:
            report['missing'].append(f'{entry["id"]}: {e}')
            print(f'SKIPPED  {entry["id"]}: {e}')
            continue
        write_js(out / 'runs' / f'{entry["id"]}.js', f'window.CAFE_REPLAY.runs[{json.dumps(entry["id"])}]', run)
        r = report['runs'][entry['id']]
        index.append({'id': entry['id'], 'file': f'data/runs/{entry["id"]}.js',
                      **{k: entry.get(k) for k in ('exercise', 'title', 'condition', 'model')},
                      'firstTime': r['firstTime'], 'lastTime': r['lastTime'], 'steps': r['steps'],
                      'conversations': r['conversations']})
        print(f'OK       {entry["id"]}: {r["steps"]} steps, {r["conversations"]} conversations, '
              f'{r["chatMemoryNodesMatched"]}/{r["chatMemoryNodes"]} chat memories matched')
    write_js(out / 'index.js', 'window.CAFE_REPLAY.index', index)
    (out / 'conversion_report.json').write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding='utf-8')
    for w in report['warnings']:
        print('WARNING ', w)
    return 0 if index else 1


if __name__ == '__main__':
    sys.exit(main())
