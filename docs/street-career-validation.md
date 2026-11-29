# Weekly STREET career validation

1. Archive each original STREET JSON export with its date, division, submission ID and SHA-256 checksum. Keep the export and the verified alias mapping with the weekly import record.
2. Create a manifest with one entry per export. Each entry has `date` (ISO date), `export` (path relative to the manifest), `sha256`, `submission_id` and `rows`. Each item in `rows` has the AIR row `id`, the All In `player_id`, and an array of string `street_ids` from that submission. Use confirmed identities scoped to the submission. An alias can identify a different person in another submission.
3. Compare the proposed AIR rows to the originals with `python3 scripts/validate-street-career.py manifest.json proposed.json`. Supply every confirmed AIR row on each audited date. Snapshots are JSON arrays with `id`, `player_id`, `session_date`, `fixtures_played`, `goals`, `assists`, `tackles`, `interceptions`, `saves`, and `air_rating`. The validator uses STREET's tagged action counts and games played. Review duplicate aliases and same-fixture overlaps before publishing.
4. Capture the production snapshot before writing. Apply verified changes in one transaction and keep linked STREET rows consistent. Verify the read-back with `python3 scripts/validate-street-career.py manifest.json after.json --before before.json --rating-effective-date YYYY-MM-DD`. Use the date of the new weekly ratings to guard historical AIR values.
5. Compare the public career page with the read-back totals. Its Appearances column counts distinct session dates. Fixture appearance counts are retained in `fixtures_played` and used to weight career AIR. Archive the run result and any source discrepancies with the weekly import.

For weekly imports, populate `fixtures_won` on each AIR row from the original fixture
assignments and final scores. Count one win per distinct fixture when the
player's assigned team outscored the opponent. Leave the value null when
assignments overlap across opposing sides, scores are missing, or verified
fixture coverage differs from `fixtures_played`. Use zero for a fully verified
session with no wins. Include `fixtures_won` in the proposed and read-back
snapshots so the validator compares it with STREET.

For new recaps, include the session division (Men or Coed) and role (outfield or GK)
in each confirmed row's source label. Game Recaps reads those rows automatically
and uses Open for records without a division label. Verify the new date and each
published division from the homepage’s Latest Game Recap link.
