"""Temporal audit of the browser scorer. Python 3.10+, Node 18+, no network.

Usage: python3 scripts/evaluate_draft.py [--expect TOTAL] [--expect-used ELIGIBLE] \
       --output docs/draft-evaluation.json verified/batch1/matches.jsonl ...
"""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import subprocess

from build_draft import ROOT, START_742, iso, load, partition, summarize


def evaluate_version(rows, version):
    """All views from a match stay together. No timestamp can straddle the split."""
    index = len(rows) * 4 // 5
    while index and rows[index - 1]["start_time"] == rows[index]["start_time"]:
        index -= 1
    if not index:
        return {"matches": len(rows), "status": "no_distinct_train_time"}
    train, test = rows[:index], rows[index:]
    payload = {"version": version, "stats": summarize(train), "test": test}
    raw = subprocess.run(
        ["node", str(ROOT / "scripts/evaluate_draft.js")],
        input=json.dumps(payload, separators=(",", ":")), text=True,
        stdout=subprocess.PIPE, check=True)
    return {
        "status": "evaluated", "matches": len(rows),
        "train": {"matches": index, "first": iso(train[0]["start_time"]),
                  "last": iso(train[-1]["start_time"])},
        "test": {"matches": len(test), "first": iso(test[0]["start_time"]),
                 "last": iso(test[-1]["start_time"])},
        **json.loads(raw.stdout),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", nargs="+", type=Path)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--expect", type=int, help="require this many unique input matches")
    parser.add_argument("--expect-used", type=int, help="require this many eligible matches")
    args = parser.parse_args()
    rows, hashes = load(args.files)
    if args.expect is not None and len(rows) != args.expect:
        raise ValueError(f"Expected {args.expect} unique matches, got {len(rows)}")
    groups = partition(rows)
    if set(groups) != {"7.42+"} or not groups["7.42+"]:
        raise ValueError("No eligible 7.42+ cohort by match start time")
    used = len(groups["7.42+"])
    if args.expect_used is not None and used != args.expect_used:
        raise ValueError(f"Expected {args.expect_used} eligible matches, got {used}")
    files = ["scripts/build_draft.py", "scripts/evaluate_draft.py",
             "scripts/evaluate_draft.js", "web/recommend.js", "web/heroes.js"]
    report = {
        "source": "supplied ranked rows", "unique": len(rows),
        "eligible": used, "excluded_before_7_42": len(rows) - used, "input_sha256": hashes,
        "code_sha256": {f: sha256((ROOT / f).read_bytes()).hexdigest() for f in files},
        "start_7_42_inclusive": START_742,
        "method": [
            "All 7.42+ matches pooled by kickoff time, independent of the OpenDota patch label.",
            "Earliest 80% of the pooled cohort trains; all cutoff ties move to test.",
            "Both teams, all five roles per match. Views are correlated, not independent matches.",
            "Two allies and two opponents sampled without the candidate; same heroes in each case.",
            "role_only ignores context; unknown hides all four roles; mixed shows one per side; known shows all four.",
            "Brier and natural-log loss use only actual picks passing the same role eligibility gate; lower is better.",
            "five_available counts drafts with five legal suggestions. top5_matches_choice is agreement with the recorded pick, not win-rate lift.",
            "Final lineups masked to simulate a partial draft. No actual pick order or counterfactual wins observed.",
        ],
        "versions": {v: evaluate_version(batch, v) for v, batch in sorted(groups.items())},
    }
    body = json.dumps(report, indent=2, ensure_ascii=False, allow_nan=False) + "\n"
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(body, encoding="utf-8")
    else:
        print(body, end="")


if __name__ == "__main__":
    main()
