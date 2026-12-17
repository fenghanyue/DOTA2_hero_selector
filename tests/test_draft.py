import json
from pathlib import Path
import unittest
from tempfile import TemporaryDirectory

from scripts import build_draft as build


class DraftTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rows, cls.hashes = build.load([build.EXAMPLE])

    def test_official_sample(self):
        self.assertEqual(len(self.rows), 830)
        with self.assertRaisesRegex(ValueError, "No eligible matches"):
            build.make_model(self.rows, self.hashes)
        roles = build.summarize(self.rows)['roles']
        for p in range(1, 6):
            stats = [values[p] for values in roles.values() if p in values]
            self.assertEqual(sum(item[0] for item in stats), 1660)
            self.assertEqual(sum(item[1] for item in stats), 830)
            for n, w, friends, foes in stats:
                for pairs, k in ((friends, 4), (foes, 5)):
                    self.assertEqual(sum(v[0] for v in pairs.values()), n * k)
                    self.assertEqual(sum(v[1] for v in pairs.values()), w * k)

    def test_cutoff_and_stale_labels(self):
        start = int(build.timestamp(build.START_742))
        times = [start, start + 1, build.timestamp("2026-11-24T23:39:04Z"),
                 build.timestamp("2026-11-25T06:00:00Z")]
        games = [dict(self.rows[i], start_time=int(t), patch=60 if i == 1 else 61)
                 for i, t in enumerate(times)]
        self.assertEqual(build.partition(games), {'7.42+': games[1:]})
        model = build.make_model(games, [])
        self.assertEqual(model['reported'], {60: 1, 61: 2})
        self.assertEqual(model['excluded'], 1)
        self.assertEqual(model['versions']['7.42+'], build.summarize(games[1:]))

    def test_bad_rows(self):
        r = self.rows[0]
        for changes in [dict(position_source='inferred'), dict(dire=r['radiant']),
                        dict(dire=[1, 2]), dict(radiant_win=1), dict(patch=62),
                        dict(match_id=True), dict(game_mode=1), dict(lobby_type=0)]:
            self.assertFalse(build.valid(dict(r, **changes)))

    def test_conflicts_fail_closed(self):
        rows, _ = build.load([build.EXAMPLE, build.EXAMPLE])
        self.assertEqual(rows, self.rows)
        with TemporaryDirectory() as scratch:
            f = Path(scratch) / "duplicate.jsonl"
            f.write_text(json.dumps(dict(self.rows[0], radiant_win=not self.rows[0]['radiant_win'])))
            with self.assertRaisesRegex(ValueError, "Conflicting"):
                build.load([build.EXAMPLE, f])
