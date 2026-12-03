"""Check that each AI-200 coverage row links to one local assignment."""

from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
GROUPS = {
    "C": (7, "CONTAINERS.md"),
    "D": (12, "DATA_SERVICES.md"),
    "I": (4, "INTEGRATION.md"),
    "O": (4, "OPERATIONS.md"),
}
ROW = re.compile(r"^\| \[([A-Z]\d{2})\]\(([^)]+)\)", re.MULTILINE)
HEADING = re.compile(r"^## ([CDIO]\d{2})\s*$", re.MULTILINE)


def check(root: Path) -> list[str]:
    """Return all local traceability errors without making filesystem writes."""
    errors: list[str] = []
    docs = root / "docs"
    coverage = (docs / "EXAM_COVERAGE.md").read_text(encoding="utf-8")
    rows: dict[str, str] = {}
    for objective, target in ROW.findall(coverage):
        if objective in rows:
            errors.append(f"{objective}: duplicate coverage row")
        rows[objective] = target

    expected: set[str] = set()
    for prefix, (count, filename) in GROUPS.items():
        group = {f"{prefix}{number:02}" for number in range(1, count + 1)}
        expected.update(group)
        path = docs / "exercises" / filename
        if not path.is_file():
            errors.append(f"{filename}: missing assignment file")
            continue
        headings = HEADING.findall(path.read_text(encoding="utf-8"))
        for objective in sorted(group):
            target = f"exercises/{filename}#{objective.lower()}"
            if rows.get(objective) != target:
                errors.append(f"{objective}: expected coverage link {target}")
            copies = headings.count(objective)
            if copies != 1:
                errors.append(f"{objective}: expected one assignment heading, found {copies}")
        for objective in sorted(set(headings).difference(group)):
            errors.append(f"{filename}: unexpected assignment {objective}")

    for objective in sorted(rows.keys() - expected):
        errors.append(f"{objective}: unexpected coverage row")
    return errors


def main() -> int:
    try:
        errors = check(ROOT)
    except (OSError, UnicodeError) as error:
        print(f"Cannot read the Academy materials: {error}", file=sys.stderr)
        return 1
    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    count = sum(count for count, _ in GROUPS.values())
    print(f"OK: {count} AI-200 objectives link to unique local assignments.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
