"""Protect coverage, grading and simulator eligibility with synthetic course data."""

import unittest
from typing import cast
from collections.abc import Callable

from course_validation import EXAM_SLOTS, OBJECTIVES, CourseValidationError, validate_course

REFERENCE = "https://learn.microsoft.com/en-us/azure/azure-functions/functions-overview"
HINTS = ["Inspect the platform event log.", "Compare the deployed configuration first."]


def _question(identifier: str, objective: str, **fields: object) -> dict[str, object]:
    return {
        "id": identifier,
        "o": objective,
        "stem": f"How should the worker respond in scenario {identifier}?",
        "options": ["Confirm and record.", "Assume it succeeded."],
        "correct": [0],
        "explain": "Observe the outcome before recording successful completion.",
        "misconception": "Knowledge gap",
        "difficulty": "Applied",
        **fields,
    }


def _scenario(identifier: str, objective: str) -> dict[str, object]:
    return {
        "id": identifier,
        "title": f"Simulated case {identifier}",
        "objective": objective,
        "context": "The ingestion worker stopped processing messages.",
        "evidence": "Activation logs show the worker was stopped.",
        "hints": HINTS.copy(),
        "criteria": ["Identify the first failing step.", "Propose a minimal recovery test."],
        "source": REFERENCE,
    }


def _course() -> dict[str, object]:
    """Build the smallest self-contained data set covering the current blueprint and exam slots."""
    objectives = sorted(OBJECTIVES)
    diagnostic = [
        _question(f"Q{i:03}", code) for i, code in enumerate(objectives + objectives[:3], start=1)
    ]
    bank = [
        _question(f"B{domain}{idx:03}", code)
        for domain in EXAM_SLOTS
        for codes in ([code for code in objectives if code.startswith(domain)],)
        for idx, code in enumerate((codes * 63)[:63], start=1)
    ]
    exams = [
        [
            f"B{domain}{idx:03}"
            for domain, size in EXAM_SLOTS.items()
            for idx in range(1 + i * size, 1 + (i + 1) * size)
        ]
        for i in range(5)
    ]
    lab: dict[str, object] = {
        "id": "P1",
        "title": "Build a worker",
        "objectives": objectives.copy(),
        "minutes": 20,
        "context": "A test worker consumes document jobs.",
        "task": "Measure the time to completion locally.",
        "acceptance": "Prove the worker commits a result.",
        "validation": "Check the output against expected data.",
        "reflection": "Which observation directly confirms the outcome?",
        "cost": "This exercise uses no Azure resources.",
        "cleanup": "Stop and remove your test worker.",
        "hints": HINTS.copy(),
        "source": REFERENCE,
    }
    workbench: dict[str, object] = {
        "id": "W0-01",
        "title": "Test a worker",
        "goals": ["C1"],
        "start": "Open a fresh local test repository.",
        "predict": "Predict the worker's next visible state.",
        "done": "Verify the worker processed one job.",
        "transfer": "Describe what would change using a real broker.",
        "steps": ["Start an isolated test worker."],
        "link": "https://github.com/lhajoosten/azure-ai-workbench/blob/main/docs/exercises/WARMUP.md",
    }
    return {
        "objectives": [
            [code, "Azure service", "Learn reliable behavior", REFERENCE] for code in objectives
        ],
        "diagnostic": diagnostic,
        "bank": bank,
        "exams": exams,
        "lessons": {
            code: [
                "Use verified resource identities.",
                "Check behavior under ordinary load.",
                "Avoid permanently cached settings.",
                "Run a controlled test case.",
            ]
            for code in objectives
        },
        "labs": [lab],
        "incidents": [_scenario("T01", "C1")],
        "architecture": [_scenario("A01", "S1")],
        "workbench": [workbench],
    }


def _entry(course: dict[str, object], key: str, index: int = 0) -> dict[str, object]:
    entries = course[key]
    assert isinstance(entries, list)
    entry = entries[index]
    assert isinstance(entry, dict)
    return cast(dict[str, object], entry)


def _forms(course: dict[str, object]) -> list[list[str]]:
    exams = course["exams"]
    assert isinstance(exams, list)
    return cast(list[list[str]], exams)


class CourseIntegrityTests(unittest.TestCase):
    def assert_rejects(self, pattern: str, mutation: Callable[[dict[str, object]], object]) -> None:
        course = _course()
        mutation(course)
        with self.assertRaisesRegex(CourseValidationError, pattern):
            validate_course(course)

    def test_valid(self) -> None:
        course = _course()
        _entry(course, "diagnostic").update(
            format="matching",
            pairs=["First condition", "Second condition"],
            correct=[1, 0],
        )
        _entry(course, "diagnostic", 1).update(format="ordering", correct=[1, 0])
        validate_course(course)

    def test_rejects_ungradable_metadata(self) -> None:
        for indices in ([2], [-1], [True], [], [0, 0], ["0"]):
            with self.subTest(indices=indices):
                self.assert_rejects(
                    r"diagnostic\[0\]\.correct",
                    lambda c, indices=indices: _entry(c, "diagnostic").update(correct=indices),
                )

    def test_requires_full_grading_for_ordering_and_matching(self) -> None:
        self.assert_rejects(
            r"diagnostic\[0\]\.correct.*every choice",
            lambda c: _entry(c, "diagnostic").update(format="ordering"),
        )
        self.assert_rejects(
            r"diagnostic\[0\]\.pairs.*pair count",
            lambda c: _entry(c, "diagnostic").update(
                format="matching",
                correct=[0, 1],
                pairs=["First condition", "Second condition", "Unexpected condition"],
            ),
        )

    def test_rejects_duplicate_id_and_normalized_duplicate_stem_across_corpora(self) -> None:
        self.assert_rejects(
            r"bank\[0\]\.id.*duplicate",
            lambda c: _entry(c, "bank").update(id=_entry(c, "diagnostic")["id"]),
        )
        self.assert_rejects(
            r"bank\[0\]\.stem.*duplicate",
            lambda c: _entry(c, "bank").update(
                stem=f"  {str(_entry(c, 'diagnostic')['stem']).upper().replace(' ', '   ')}  "
            ),
        )

    def test_rejects_unmapped_or_uncovered_objective(self) -> None:
        self.assert_rejects(
            r"diagnostic\[0\]\.o.*unknown objective",
            lambda c: _entry(c, "diagnostic").update(o="C99"),
        )
        self.assert_rejects(
            r"diagnostic: uncovered objectives",
            lambda c: _entry(c, "diagnostic", 14).update(o="C1"),
        )

    def test_rejects_duplicate_and_unknown_exam_selections(self) -> None:
        def duplicate_within(c: dict[str, object]) -> None:
            _forms(c)[0][1] = _forms(c)[0][0]

        def duplicate_across(c: dict[str, object]) -> None:
            _forms(c)[1][0] = _forms(c)[0][0]

        def diagnostic_question(c: dict[str, object]) -> None:
            _forms(c)[0][0] = "Q001"

        self.assert_rejects("repeated text", duplicate_within)
        self.assert_rejects("reused across forms", duplicate_across)
        self.assert_rejects("not a practice-bank question", diagnostic_question)

    def test_rejects_exam_domain_drift_even_if_form_size_and_uniqueness_match(self) -> None:
        def shift_domain(c: dict[str, object]) -> None:
            _forms(c)[0][0] = "BD063"

        self.assert_rejects("unexpected exam domain allocation", shift_domain)

    def test_requires_microsoft_learn_links_and_remediation(self) -> None:
        for untrusted in (
            "http://learn.microsoft.com/azure/example",
            "https://learn.microsoft.com.example/azure/example",
            "https://learn.microsoft.com@other.example/azure/example",
            "https://example.com@learn.microsoft.com/azure/example",
            "https://learn.microsoft.com/",
            "https://learn.microsoft.com/redirect?url=https://example.com",
            "https://learn.microsoft.com/azure/%2e%2e/example",
        ):
            with self.subTest(untrusted=untrusted):

                def change_link(c: dict[str, object], untrusted: str = untrusted) -> None:
                    rows = c["objectives"]
                    assert isinstance(rows, list) and isinstance(rows[0], list)
                    rows[0][3] = untrusted

                self.assert_rejects(r"objectives\[0\]\.source.*official HTTPS", change_link)
        self.assert_rejects(
            r"diagnostic\[0\]\.explain.*meaningful",
            lambda c: _entry(c, "diagnostic").update(explain="TODO"),
        )

    def test_rejects_incomplete_labs_and_scenarios(self) -> None:
        for key, value in (("cost", ""), ("cleanup", "TBD"), ("minutes", 0), ("minutes", True)):
            with self.subTest(key=key, value=value):
                self.assert_rejects(
                    rf"labs\[0\]\.{key}",
                    lambda c, key=key, value=value: _entry(c, "labs").update({key: value}),
                )
        self.assert_rejects(
            r"architecture\[0\]\.criteria",
            lambda c: _entry(c, "architecture").update(criteria=["Fix it."]),
        )
        self.assert_rejects(
            r"incidents\[0\]\.hints.*repeated text",
            lambda c: _entry(c, "incidents").update(hints=[HINTS[0], HINTS[0].upper()]),
        )
        self.assert_rejects(
            r"architecture\[0\]\.objective.*unknown objective",
            lambda c: _entry(c, "architecture").update(objective="S99"),
        )
        self.assert_rejects(
            r"workbench\[0\].goals.*unknown objectives",
            lambda c: _entry(c, "workbench").update(goals=["I99"]),
        )
