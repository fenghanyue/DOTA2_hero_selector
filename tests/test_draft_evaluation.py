"""Pooled report tests. Shift roster timestamps only in a throwaway fixture."""
import json
import math
import subprocess
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from scripts import build_draft as build


class DraftEvaluationTests(unittest.TestCase):
    def evaluate(self, src, *args):
        return subprocess.run(
            [sys.executable, "-B", str(build.ROOT / "scripts/evaluate_draft.py"),
             str(src), *args], check=False, capture_output=True, text=True,
        )

    def test_report_keeps_cutoff_ties_together_and_excludes_prelaunch(self):
        rows, _ = build.load([build.EXAMPLE])
        kickoff = math.ceil(build.timestamp(build.START_742))
        with TemporaryDirectory() as temp:
            fixture = Path(temp) / "synthetic-ranked.jsonl"
            with fixture.open("w", encoding="utf-8") as out:
                for i, row in enumerate(rows):
                    offset = -1 if i < 10 else 0 if i < 630 else 1 if i < 730 else 2
                    # A stale source label must not disqualify a post-launch match.
                    row = dict(row, start_time=kickoff + offset, patch=60 if i % 2 else 61)
                    out.write(json.dumps(row) + "\n")
            run = self.evaluate(fixture, "--expect", "830", "--expect-used", "820")
            self.assertEqual(run.returncode, 0, run.stderr)
            report = json.loads(run.stdout)
            self.assertEqual(report["excluded_before_7_42"], 10)
            self.assertEqual(list(report["versions"]), ["7.42+"])
            split = report["versions"]["7.42+"]
            self.assertEqual(split["train"]["matches"], 620)
            self.assertEqual(split["test"]["matches"], 200)
            self.assertEqual(split["train"]["last"], build.iso(kickoff))
            self.assertEqual(split["test"]["first"], build.iso(kickoff + 1))
            self.assertEqual(split["overall"]["views"], 2000)
            self.assertEqual(split["overall"]["metrics"]["fair_coin"]["brier"], 0.25)

    def test_report_rejects_prelaunch_only_source(self):
        run = self.evaluate(build.EXAMPLE)
        self.assertNotEqual(run.returncode, 0)
        self.assertIn("No eligible 7.42+ cohort", run.stderr)
        self.assertEqual(run.stdout, "")
