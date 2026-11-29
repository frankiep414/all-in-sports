#!/usr/bin/env python3
"""Compare published AIR session stats with the original STREET assignments."""

import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import sys

STAT_FIELDS = {
    "goals": "raw_goals",
    "assists": "raw_assists",
    "tackles": "raw_tackles",
    "interceptions": "raw_interceptions",
    "saves": "raw_saves",
}


def assigned_stats(players, street_ids):
    selected = [players[player_id] for player_id in street_ids]
    return {
        "fixtures_played": sum(player["games_played"] for player in selected),
        **{
            field: sum(player["stats"].get(source, 0) for player in selected)
            for field, source in STAT_FIELDS.items()
        },
    }


def fixture_wins(match, street_ids, expected_games):
    """Return a win count only when the source covers every assigned game."""
    ids = set(street_ids)
    games = {}
    for fixture in match["fixtures"]:
        data = fixture["match_data"]
        teams = data["team_assignments"]
        matching_sides = [side for side in ("teamA", "teamB") if ids.intersection(teams[side])]
        if not matching_sides:
            continue
        if len(matching_sides) != 1 or fixture["id"] in games:
            return None
        score = data.get("match_score") or {}
        scores = [score.get(side) for side in ("teamA", "teamB")]
        if any(type(value) is not int or value < 0 for value in scores):
            return None
        side = matching_sides[0]
        opponent = "teamB" if side == "teamA" else "teamA"
        games[fixture["id"]] = score[side] > score[opponent]
    return sum(games.values()) if len(games) == expected_games else None


def validate(manifest_path, snapshot):
    manifest = json.loads(manifest_path.read_text())
    rows = {row["id"]: row for row in snapshot}
    if len(rows) != len(snapshot):
        raise ValueError("Duplicate AIR row IDs in the database snapshot")

    dates = {session["date"] for session in manifest}
    seen_rows = set()
    seen_submissions = set()
    issues = []
    for session in manifest:
        path = manifest_path.parent / session["export"]
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest() != session["sha256"]:
            raise ValueError(f"STREET export checksum mismatch for {path}")
        match = json.loads(data)["result"]["matchData"]
        submission = match["source_submission_id"]
        if submission != session["submission_id"] or submission in seen_submissions:
            raise ValueError(f"Unexpected or duplicate STREET submission {submission}")
        seen_submissions.add(submission)
        players = match["session"]["players"]
        alias_use = Counter()
        for entry in session["rows"]:
            row_id = entry["id"]
            street_ids = entry["street_ids"]
            if row_id in seen_rows or not street_ids or len(street_ids) != len(set(street_ids)):
                raise ValueError(f"Invalid or duplicate mapping for AIR row {row_id}")
            seen_rows.add(row_id)
            alias_use.update(street_ids)
            row = rows[row_id]
            if row["player_id"] != entry["player_id"] or row["session_date"] != session["date"]:
                raise ValueError(f"AIR row identity or date changed for {row_id}")
            expected = assigned_stats(players, street_ids)
            if "fixtures_won" in row:
                expected["fixtures_won"] = fixture_wins(match, street_ids, expected["fixtures_played"])
            for field, value in expected.items():
                if row[field] != value:
                    issues.append(f"AIR row {row_id} {field}: database {row[field]}, STREET {value}")
            for fixture in match["fixtures"]:
                teams = fixture["match_data"]["team_assignments"]
                assignments = set(teams["teamA"]) | set(teams["teamB"])
                if len(assignments.intersection(street_ids)) > 1:
                    issues.append(f"AIR row {row_id}: overlapping aliases in {submission}/{fixture['id']}")
        for alias, uses in alias_use.items():
            if uses > 1:
                issues.append(f"STREET ID {alias} mapped {uses} times in {submission}")

    unmapped = {row["id"] for row in snapshot if row["session_date"] in dates} - seen_rows
    if unmapped:
        issues.append(f"Missing mappings for AIR rows {sorted(unmapped)}")
    return len(seen_rows), issues


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("snapshot", type=Path)
    parser.add_argument("--before", type=Path, help="Database snapshot captured before the import")
    parser.add_argument("--rating-effective-date", help="Preserve ratings earlier than this YYYY-MM-DD date")
    args = parser.parse_args()
    if bool(args.before) != bool(args.rating_effective_date):
        parser.error("--before and --rating-effective-date must be used together")
    try:
        snapshot = json.loads(args.snapshot.read_text())
        count, issues = validate(args.manifest, snapshot)
        if args.before:
            after = {row["id"]: row for row in snapshot}
            for row in json.loads(args.before.read_text()):
                if row["session_date"] < args.rating_effective_date:
                    if row["id"] not in after or after[row["id"]]["air_rating"] != row["air_rating"]:
                        issues.append(f"Historical AIR rating changed or missing for row {row['id']}")
    except (KeyError, TypeError, ValueError, OSError) as exc:
        parser.exit(1, f"Validation failed: {exc}\n")
    for issue in issues:
        print(issue, file=sys.stderr)
    print(f"Compared {count} AIR records. Found {len(issues)} issue(s).")
    return bool(issues)


if __name__ == "__main__":
    sys.exit(main())
