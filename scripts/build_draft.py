"""Build offline draft statistics from approved ranked training JSONL files."""
import argparse
from collections import Counter
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EXAMPLE = ROOT / "samples/opendota/ranked-official-20261112-1000/matches.jsonl"
SOURCE = "valve_metadata_lane_selection_flags"
START_742 = "2026-11-18T21:28:07.019Z"


def timestamp(value):
    dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        raise ValueError("A UTC offset is required")
    return dt.timestamp()


def iso(t):
    return datetime.fromtimestamp(t, timezone.utc).isoformat()


def valid(row):
    def positive(x):
        return type(x) is int and x > 0

    teams = [row.get(k) for k in ("radiant", "dire")]
    if not all(type(team) is list and len(team) == 5 for team in teams):
        return False
    heroes = sum(teams, [])
    return (all(positive(x) for x in heroes) and len(set(heroes)) == 10
            and type(row.get("radiant_win")) is bool
            and positive(row.get("match_id")) and positive(row.get("start_time"))
            and row.get("patch") in (60, 61) and row.get("game_mode") == 22
            and row.get("lobby_type") == 7 and row.get("position_source") == SOURCE)


def load(paths):
    rows, inputs = {}, []
    for path in paths:
        raw = path.read_bytes()
        digest = sha256(raw).hexdigest()
        if path.resolve() == EXAMPLE.resolve() and digest != (
                "03c4ef80157f6a008a1b3d7373fe3f855ec20de840d9f2435651cf7e84006988"):
            raise ValueError("Repository sample hash mismatch")
        inputs.append(digest)
        for i, line in enumerate(raw.splitlines(), 1):
            row = json.loads(line)
            if not isinstance(row, dict) or not valid(row):
                raise ValueError(f"Invalid official ranked row: {path}:{i}")
            if rows.setdefault(row["match_id"], row) != row:
                raise ValueError(f"Conflicting match_id: {path}:{i}")
    if not rows:
        raise ValueError("No ranked matches")
    return sorted(rows.values(), key=lambda r: (r["start_time"], r["match_id"])), sorted(inputs)


def partition(rows):
    # OpenDota reported some matches after the 7.42 launch as patch 60.
    start = timestamp(START_742)
    current = [r for r in rows if r["start_time"] >= start]
    return {"7.42+": current} if current else {}


def summarize(rows):
    # Each candidate role has one base record and two context maps.
    # A map value [n,w] uses the candidate team's win, for either side.
    roles = {}
    for row in rows:
        for side, opponent in (("radiant", "dire"), ("dire", "radiant")):
            win = int(row["radiant_win"] == (side == "radiant"))
            for pos, hero in enumerate(row[side], 1):
                record = roles.setdefault(hero, {}).setdefault(pos, [0, 0, {}, {}])
                record[0] += 1
                record[1] += win
                for bucket, team in zip(record[2:], (row[side], row[opponent])):
                    for other_pos, other in enumerate(team, 1):
                        if other == hero:
                            continue
                        counts = bucket.setdefault(other * 10 + other_pos, [0, 0])
                        counts[0] += 1
                        counts[1] += win
    return {"count": len(rows), "from": iso(rows[0]["start_time"]),
            "to": iso(rows[-1]["start_time"]), "roles": roles}


def make_model(rows, inputs):
    groups = partition(rows)
    if not groups:
        raise ValueError("No eligible matches after 7.42 launch")
    current = groups["7.42+"]
    return {"schema": 1, "inputs": inputs, "unique": len(rows),
            "reported": dict(Counter(row["patch"] for row in current)),
            "cutoff": START_742, "excluded": len(rows) - len(current),
            "versions": {"7.42+": summarize(current)}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", nargs="+", type=Path)
    parser.add_argument("--output", type=Path, default=ROOT / "web/model.js")
    parser.add_argument("--expect", type=int, help="Require exactly this many unique matches")
    args = parser.parse_args()
    rows, hashes = load(args.files)
    if args.expect is not None and len(rows) != args.expect:
        raise ValueError(f"Expected {args.expect} unique matches, got {len(rows)}")
    model = make_model(rows, hashes)
    payload = json.dumps(model, separators=(",", ":"), ensure_ascii=False, sort_keys=True)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text("globalThis.DRAFT_MODEL=" + payload + ";\n", encoding="utf8")
    print(args.output, "unique", len(rows), "excluded", model["excluded"],
          {v: b["count"] for v, b in model["versions"].items()})


if __name__ == "__main__":
    main()
