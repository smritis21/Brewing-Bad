"""Check the converted replay files against the original assignment ZIP.

Run from the cafe_replay_game folder:
    python -m unittest discover -s tests -p "test_*.py"
Set CAFE_ZIP to the ZIP path if it is not ../Agentic_LLM_Assignment_4_Final_Nov2026.zip.
"""
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
import zipfile
from datetime import datetime
from pathlib import Path

GAME = Path(__file__).resolve().parent.parent
ZIP = Path(os.environ.get('CAFE_ZIP', GAME.parent / 'Agentic_LLM_Assignment_4_Final_Nov2026.zip'))
sys.path.insert(0, str(GAME / 'converter'))
import convert_runs  # noqa: E402


def load_js(path):
    text = Path(path).read_text(encoding='utf-8')
    body = text.split('\n', 1)[1]
    return json.loads(body[body.index('=') + 1:].rstrip().rstrip(';'))


@unittest.skipUnless(ZIP.exists(), f'assignment ZIP not found at {ZIP}')
class AgainstZip(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.ar = convert_runs.Archive(ZIP)
        cls.index = load_js(GAME / 'data' / 'index.js')
        cls.runs = {e['id']: load_js(GAME / e['file']) for e in cls.index}

    def test_all_steps_positions_activities_and_chats_match_source(self):
        for rid, run in self.runs.items():
            sim = run['sourcePaths']['simulation']
            conv_by_step = {}
            for c in run['conversations']:
                for s in range(c['start'], c['end'] + 1):
                    conv_by_step[s] = c
            for i, t in enumerate(run['times']):
                d = self.ar.json(f'{sim}/movement/{i}.json')
                clock = datetime.strptime(d['meta']['curr_time'], '%B %d, %Y, %H:%M:%S')
                self.assertEqual(t, int((clock - datetime(2023, 2, 13)).total_seconds()), f'{rid} step {i} clock')
                for a in run['agents']:
                    p = d['persona'][a]
                    self.assertEqual(run['positions'][a][2 * i:2 * i + 2], p['movement'], f'{rid} {a} step {i}')
                    acts = [x for x in run['activities'][a] if x[0] <= i][-1]
                    desc = acts[1] + (' @ ' + acts[2] if acts[2] else '')
                    self.assertEqual(desc, p['description'].strip(), f'{rid} {a} step {i} activity')
                    self.assertEqual(acts[3], p['pronunciato'] or '')
                    if p.get('chat'):
                        c = conv_by_step.get(i)
                        self.assertIsNotNone(c, f'{rid} step {i}: source chat not staged')
                        self.assertIn(a, c['participants'])
                        self.assertEqual(c['lines'], p['chat'], f'{rid} step {i} {a}: dialogue/speaker mismatch')
                    else:
                        c = conv_by_step.get(i)
                        if c:  # the other participant carries it; this agent must not be a speaker-only phantom
                            self.assertTrue(any(self.ar.json(f'{sim}/movement/{i}.json')['persona'][b].get('chat') == c['lines']
                                                for b in c['participants']))

    def test_chat_memories_cross_check(self):
        for rid, run in self.runs.items():
            for c in run['conversations']:
                for a, m in c['memory'].items():
                    node = self.ar.json(f"{run['sourcePaths']['simulation']}/personas/{a}/bootstrap_memory/associative_memory/nodes.json")[m['node']]
                    self.assertEqual(node['filling'], c['lines'])
                    self.assertEqual(node['valence'], m['valence'])

    def test_final_checkpoint_and_logs(self):
        for rid, run in self.runs.items():
            meta = self.ar.json(run['sourcePaths']['simulation'] + '/reverie/meta.json')
            self.assertEqual(run['finalCheckpoint']['step'], meta['step'])
            self.assertTrue(run['sessions'], f'{rid}: no log sessions')
        gpt3 = self.runs['ex3_negbias_gpt4o_mini_run1']['sessions']
        self.assertEqual(gpt3[-1]['ending'], 'simulation target reached')
        self.assertEqual(gpt3[-1]['lastStep'], 2525)
        qwen = self.runs['ex3_negbias_qwen25_new']['sessions']
        self.assertEqual(sum(s['failedCalls'] for s in qwen), 26)
        self.assertEqual(qwen[-1]['lastStep'], 2130)
        self.assertEqual(qwen[-1]['ending'], 'no stop message in log')


class ConverterErrors(unittest.TestCase):
    def run_conv(self, *args):
        return subprocess.run([sys.executable, '-I', str(GAME / 'converter' / 'convert_runs.py'), *args],
                              capture_output=True, text=True)

    def test_missing_zip(self):
        r = self.run_conv('does_not_exist.zip', '--out', tempfile.mkdtemp())
        self.assertEqual(r.returncode, 2)
        self.assertIn('cannot open', r.stderr)

    def test_not_an_assignment_zip(self):
        tmp = Path(tempfile.mkdtemp())
        z = tmp / 'other.zip'
        with zipfile.ZipFile(z, 'w') as f:
            f.writestr('hello.txt', 'hi')
        r = self.run_conv(str(z), '--out', str(tmp / 'out'))
        self.assertEqual(r.returncode, 2)
        self.assertIn('maze_meta_info.json', r.stderr)

    @unittest.skipUnless(ZIP.exists(), 'assignment ZIP needed for the map files')
    def test_missing_step_and_missing_run_are_reported(self):
        tmp = Path(tempfile.mkdtemp())
        z = tmp / 'broken.zip'
        with zipfile.ZipFile(ZIP) as src, zipfile.ZipFile(z, 'w') as dst:
            for n in src.namelist():
                if '/maze/' in n or ('/simulation/ex4_v1_openai_planning/' in n and not n.endswith('/movement/7.json')):
                    dst.writestr(n, src.read(n))
        cat = tmp / 'cat.json'
        cat.write_text(json.dumps({'runs': [
            {'id': 'ex4_v1_openai_planning', 'simulation': 'simulation/ex4_v1_openai_planning', 'logs': 'logs_ex4/x'},
            {'id': 'ghost', 'simulation': 'simulation/ghost'}]}), encoding='utf-8')
        r = self.run_conv(str(z), '--out', str(tmp / 'out'), '--catalogue', str(cat))
        self.assertIn('SKIPPED  ex4_v1_openai_planning', r.stdout)
        self.assertIn('not contiguous', r.stdout)
        self.assertIn('MISSING  ghost', r.stdout)
        report = json.loads((tmp / 'out' / 'conversion_report.json').read_text(encoding='utf-8'))
        self.assertEqual(len(report['missing']), 2)
        self.assertEqual(r.returncode, 1)


if __name__ == '__main__':
    unittest.main()
