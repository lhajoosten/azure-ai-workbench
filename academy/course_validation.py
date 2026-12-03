"""Validate the assembled Academy data contract before publishing course assets."""

import re
from collections import Counter
from collections.abc import Mapping
from typing import Final
from urllib.parse import unquote, urlsplit

OBJECTIVES: Final = frozenset(
    f"{domain}{n}"
    for domain, count in (("C", 7), ("D", 12), ("I", 4), ("S", 4))
    for n in range(1, count + 1)
)
EXAM_SLOTS: Final = {"C": 9, "D": 12, "I": 9, "S": 10}
MIN_PER_LAB: Final = 2
DIFFICULTIES: Final = frozenset({"Foundation", "Applied", "Advanced", "Expert"})
PLACEHOLDERS: Final = frozenset({"todo", "tbd", "n/a", "none", "placeholder", "coming soon"})
WORD = re.compile(r"[\w]+(?:['’-][\w]+)*")
STABLE_ID = re.compile(r"[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*")
LEARN_DOC_PATH = re.compile(
    r"/(?:[a-z]{2}-[a-z]{2}/)?(?:azure|troubleshoot|training|credentials|cli|python)/[^/]"
)


class CourseValidationError(ValueError):
    """Describe the first invalid field without modifying the course payload."""


def _check(condition: bool, path: str, reason: str) -> None:
    if not condition:
        raise CourseValidationError(f"{path}: {reason}")


def _mapping(value: object, path: str) -> Mapping[str, object]:
    if not isinstance(value, dict):
        raise CourseValidationError(f"{path}: expected an object with string keys")
    result: dict[str, object] = {}
    for key, entry in value.items():
        if not isinstance(key, str):
            raise CourseValidationError(f"{path}: expected an object with string keys")
        result[key] = entry
    return result


def _array(value: object, path: str) -> list[object]:
    if not isinstance(value, list):
        raise CourseValidationError(f"{path}: expected an array")
    result: list[object] = list(value)
    return result


def _text(value: object, path: str, *, words: int = 1) -> str:
    if not isinstance(value, str):
        raise CourseValidationError(f"{path}: expected text")
    value = value.strip()
    _check(
        len(WORD.findall(value)) >= words and value.casefold().rstrip(".!") not in PLACEHOLDERS,
        path,
        f"expected meaningful text ({words}+ words)",
    )
    return value


def _normalized(text: str) -> str:
    return " ".join(text.casefold().split())


def _text_list(value: object, path: str, *, minimum: int, words: int = 1) -> list[str]:
    rows = _array(value, path)
    result = [_text(item, f"{path}[{i}]", words=words) for i, item in enumerate(rows)]
    _check(len(result) >= minimum, path, f"expected at least {minimum} entries")
    _check(len({_normalized(item) for item in result}) == len(result), path, "repeated text")
    return result


def _identifier(value: object, path: str) -> str:
    text = _text(value, path)
    _check(STABLE_ID.fullmatch(text) is not None, path, "invalid stable ID")
    return text


def _positive_minutes(value: object, path: str) -> None:
    _check(type(value) is int and value > 0, path, "expected positive whole minutes")


def _references(value: object, path: str, *, workbench: bool = False) -> None:
    url = _text(value, path)
    try:
        parts = urlsplit(url)
        hostname = parts.hostname
        explicit_port = parts.port
    except ValueError as exc:
        raise CourseValidationError(f"{path}: invalid URL") from exc
    decoded_path = unquote(parts.path)
    workbench_root = "/lhajoosten/azure-ai-workbench/blob/"
    path_allowed = (
        decoded_path.startswith(workbench_root)
        and len(decoded_path.removeprefix(workbench_root).split("/")) >= 2
        if workbench
        else LEARN_DOC_PATH.match(decoded_path) is not None
    )
    trusted_host = "github.com" if workbench else "learn.microsoft.com"
    _check(
        parts.scheme == "https"
        and hostname == trusted_host
        and parts.username is None
        and parts.password is None
        and explicit_port is None
        and path_allowed
        and not any(segment in (".", "..") for segment in decoded_path.split("/"))
        and not any(ch.isspace() or ch == "\\" for ch in url + decoded_path),
        path,
        f"expected an official HTTPS {'Workbench exercise' if workbench else 'Microsoft Learn'} URL",
    )


def validate_question(question: Mapping[str, object], path: str) -> None:
    """Check that the client can grade an entire response without invalid indices."""
    _identifier(question.get("id"), f"{path}.id")
    _identifier(question.get("o"), f"{path}.o")
    _text(question.get("stem"), f"{path}.stem", words=3)
    _text(question.get("explain"), f"{path}.explain", words=5)
    _text(question.get("misconception"), f"{path}.misconception")
    difficulty = _text(question.get("difficulty"), f"{path}.difficulty")
    _check(difficulty in DIFFICULTIES, f"{path}.difficulty", "unknown difficulty")

    # Choices can be symbols, identifiers or short code; punctuation itself is valid content.
    raw_choices = _array(question.get("options"), f"{path}.options")
    if len(raw_choices) < 2 or any(
        not isinstance(choice, str) or not choice.strip() for choice in raw_choices
    ):
        raise CourseValidationError(f"{path}.options: expected at least two nonempty choices")
    choices = {_normalized(choice) for choice in raw_choices if isinstance(choice, str)}
    _check(len(choices) == len(raw_choices), f"{path}.options", "repeated choices")

    correct = _array(question.get("correct"), f"{path}.correct")
    indices: set[int] = set()
    for item in correct:
        if type(item) is not int or not 0 <= item < len(raw_choices):
            raise CourseValidationError(f"{path}.correct: answer index out of range or non-integer")
        indices.add(item)
    _check(
        bool(correct) and len(indices) == len(correct),
        f"{path}.correct",
        "empty or duplicate indices",
    )

    kind = question.get("format")
    _check(kind in (None, "ordering", "matching"), f"{path}.format", "unknown question format")
    if kind in ("ordering", "matching"):
        _check(
            len(correct) == len(raw_choices),
            f"{path}.correct",
            "expected one answer position for every choice",
        )
    if kind == "matching":
        pairs = _text_list(question.get("pairs"), f"{path}.pairs", minimum=2)
        _check(
            len(pairs) == len(raw_choices), f"{path}.pairs", "pair count must match choice count"
        )
    else:
        _check("pairs" not in question, f"{path}.pairs", "only matching questions may define pairs")


def _objective_catalog(value: object) -> set[str]:
    result: set[str] = set()
    for i, entry in enumerate(_array(value, "objectives")):
        path = f"objectives[{i}]"
        fields = _array(entry, path)
        if len(fields) != 4:
            raise CourseValidationError(f"{path}: expected ID, service, objective and source")
        identifier = _identifier(fields[0], f"{path}.id")
        _check(identifier not in result, path, f"duplicate objective {identifier}")
        _text(fields[1], f"{path}.service")
        _text(fields[2], f"{path}.skill", words=2)
        _references(fields[3], f"{path}.source")
        result.add(identifier)
    _check(result == OBJECTIVES, "objectives", "must match the reviewed 27-objective blueprint")
    return result


def _mapped_ids(value: object, path: str, objectives: set[str]) -> set[str]:
    references = set(_text_list(value, path, minimum=1))
    _check(references <= objectives, path, f"unknown objectives {sorted(references - objectives)}")
    return references


def _question_corpora(course: Mapping[str, object], objectives: set[str]) -> dict[str, str]:
    seen_ids: set[str] = set()
    seen_stems: set[str] = set()
    bank: dict[str, str] = {}
    for corpus in ("diagnostic", "bank"):
        rows = _array(course.get(corpus), corpus)
        limit_ok = (30 <= len(rows) <= 40) if corpus == "diagnostic" else len(rows) >= 250
        _check(limit_ok, corpus, "requires 30–40 diagnostic or at least 250 practice questions")
        covered: set[str] = set()
        for i, row in enumerate(rows):
            path = f"{corpus}[{i}]"
            question = _mapping(row, path)
            validate_question(question, path)
            identifier = _identifier(question.get("id"), f"{path}.id")
            objective = _identifier(question.get("o"), f"{path}.o")
            stem = _normalized(_text(question.get("stem"), f"{path}.stem"))
            _check(objective in objectives, f"{path}.o", f"unknown objective {objective}")
            _check(identifier not in seen_ids, f"{path}.id", f"duplicate question ID {identifier}")
            _check(stem not in seen_stems, f"{path}.stem", "duplicate question stem")
            seen_ids.add(identifier)
            seen_stems.add(stem)
            covered.add(objective)
            if corpus == "bank":
                bank[identifier] = objective
        _check(
            covered == objectives, corpus, f"uncovered objectives {sorted(objectives - covered)}"
        )
    return bank


def validate_exam_forms(value: object, bank: Mapping[str, str]) -> None:
    """Require five disjoint practice-only forms with the reviewed AI-200 distribution."""
    exams = _array(value, "exams")
    _check(len(exams) == 5, "exams", "expected five full forms")
    used: set[str] = set()
    for index, selection in enumerate(exams):
        path = f"exams[{index}]"
        form = _text_list(selection, path, minimum=sum(EXAM_SLOTS.values()))
        domains: Counter[str] = Counter()
        for key in form:
            if key not in bank:
                raise CourseValidationError(f"{path}: {key} is not a practice-bank question")
            _check(key not in used, path, f"question {key} reused across forms")
            used.add(key)
            domains[bank[key][:1]] += 1
        _check(domains == EXAM_SLOTS, path, f"unexpected exam domain allocation {dict(domains)}")


def _lessons(value: object, objectives: set[str]) -> None:
    lessons = _mapping(value, "lessons")
    _check(set(lessons) == objectives, "lessons", "expected exactly one lesson per objective")
    for identifier, lesson in lessons.items():
        path = f"lessons.{identifier}"
        fields = _text_list(lesson, path, minimum=4, words=3)
        _check(len(fields) == 4, path, "expected four distinct lesson sections")


def _unique_entry(row: object, path: str, ids: set[str]) -> Mapping[str, object]:
    entry = _mapping(row, path)
    identifier = _identifier(entry.get("id"), f"{path}.id")
    _check(identifier not in ids, f"{path}.id", f"duplicate exercise or scenario ID {identifier}")
    ids.add(identifier)
    _text(entry.get("title"), f"{path}.title", words=2)
    return entry


def _detail_fields(row: Mapping[str, object], path: str, *fields: str) -> None:
    for key in fields:
        _text(row.get(key), f"{path}.{key}", words=4)


def _hands_on_content(course: Mapping[str, object], objectives: set[str]) -> None:
    ids: set[str] = set()
    coverage: set[str] = set()
    for index, value in enumerate(_array(course.get("labs"), "labs")):
        path = f"labs[{index}]"
        row = _unique_entry(value, path, ids)
        coverage |= _mapped_ids(row.get("objectives"), f"{path}.objectives", objectives)
        _positive_minutes(row.get("minutes"), f"{path}.minutes")
        _detail_fields(
            row,
            path,
            "context",
            "task",
            "acceptance",
            "validation",
            "reflection",
            "cost",
            "cleanup",
        )
        _text_list(row.get("hints"), f"{path}.hints", minimum=MIN_PER_LAB, words=3)
        _references(row.get("source"), f"{path}.source")
    _check(coverage == objectives, "labs", f"uncovered objectives {sorted(objectives - coverage)}")

    for group in ("incidents", "architecture"):
        rows = _array(course.get(group), group)
        _check(bool(rows), group, "expected at least one scenario")
        for index, value in enumerate(rows):
            path = f"{group}[{index}]"
            row = _unique_entry(value, path, ids)
            objective = _identifier(row.get("objective"), f"{path}.objective")
            _check(objective in objectives, f"{path}.objective", f"unknown objective {objective}")
            _detail_fields(row, path, "context", "evidence")
            _text_list(row.get("hints"), f"{path}.hints", minimum=2, words=3)
            _text_list(row.get("criteria"), f"{path}.criteria", minimum=2, words=3)
            _references(row.get("source"), f"{path}.source")
            if "minutes" in row:
                _positive_minutes(row.get("minutes"), f"{path}.minutes")
            # Case simulations do not provision resources. If cost or cleanup is offered,
            # require both fields so the provisioning boundary remains explicit.
            if "cost" in row or "cleanup" in row:
                _detail_fields(row, path, "cost", "cleanup")

    workbench = _array(course.get("workbench"), "workbench")
    _check(bool(workbench), "workbench", "expected at least one exercise")
    for index, value in enumerate(workbench):
        path = f"workbench[{index}]"
        row = _unique_entry(value, path, ids)
        _mapped_ids(row.get("goals"), f"{path}.goals", objectives)
        _detail_fields(row, path, "start", "predict", "done", "transfer")
        _text_list(row.get("steps"), f"{path}.steps", minimum=1, words=3)
        _references(row.get("link"), f"{path}.link", workbench=True)


def validate_course(course: Mapping[str, object]) -> None:
    """Raise before asset publication if the assembled course violates a local contract."""
    objectives = _objective_catalog(course.get("objectives"))
    bank = _question_corpora(course, objectives)
    validate_exam_forms(course.get("exams"), bank)
    _lessons(course.get("lessons"), objectives)
    _hands_on_content(course, objectives)
