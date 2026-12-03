from course_validation import validate_course

import json, collections, pathlib, shutil

p = pathlib.Path(__file__).resolve().parent
(p / "dist").mkdir(exist_ok=True)
for filename in ("index.html", "app.js", "style.css"):
    shutil.copyfile(p / "static" / filename, p / "dist" / filename)


def load(file, fallback=None):
    f = p / file
    return json.loads(f.read_text()) if f.exists() else fallback


def item(rows, prefix):
    out = []
    for n, r in enumerate(rows, 1):
        assert len(r) >= 5, r
        o, stem, opts, correct, why, *extra = r
        assert isinstance(opts, list) and len(opts) >= 2 and len(set(opts)) == len(opts), r
        assert (
            isinstance(correct, list)
            and correct
            and len(set(correct)) == len(correct)
            and all(0 <= x < len(opts) for x in correct)
        ), r
        out.append(
            dict(
                id=f"{prefix}{n:03}",
                o=o,
                stem=stem,
                options=opts,
                correct=correct,
                explain=why,
                difficulty=(extra + ["Applied"])[0],
                misconception=(extra + ["", "Knowledge gap"])[1] or "Knowledge gap",
            )
        )
    return out


extra = []
for line in (p / "supplement.txt").read_text().splitlines():
    o, q, a, b, c, exp, d = line.split("|")
    extra.append([o, q, [a, b, c], [0], exp, d])
diagnostic = item(load("diagnostic-36-reviewed.json"), "Q")
# Keep IDs namespaced by content batch to preserve progress across publishing.
bank = (
    load("special.json")
    + item(load("bank-ci.json", []), "CI")
    + item(load("bank-ci-extra.json", []), "CX")
    + item(load("bank-ds.json", []), "DS")
    + item(extra, "SU")
)
lessons = load("lessons.json")
objectives = load("objectives.json")
challenges = load("challenges.json")
ids = {q[0] for q in objectives}
for q in diagnostic + bank:
    assert q["o"] in ids, q
assert len({q["stem"].casefold().strip() for q in diagnostic + bank}) == len(diagnostic + bank)
assert set(lessons["lessons"]) == ids == {q["o"] for q in diagnostic}
assert ids == {i for x in lessons["labs"] for i in x["objectives"]}
# Five non-overlapping forms. Draw round-robin across available objectives, not one service at a time.
by = {}
for d in "CDIS":
    buckets = [
        collections.deque(q["id"] for q in bank if q["o"] == o[0])
        for o in objectives
        if o[0][0] == d
    ]
    by[d] = [b.popleft() for _ in range(max(map(len, buckets), default=0)) for b in buckets if b]
slots = {"C": 9, "D": 12, "I": 9, "S": 10}
n = min(5, min(len(by[d]) // v for d, v in slots.items()))
exams = []
import random

for i in range(n):
    form = [q for d, k in slots.items() for q in by[d][i * k : (i + 1) * k]]
    random.Random(200 + i).shuffle(form)
    exams.append(form)
workbench = load("workbench.json")
assert [ex["id"] for ex in workbench] == [
    "W0-01",
    "W1-01",
    "W1-02",
    "W2-01",
    "W3-01",
    "W3-02",
]
assert all(
    ex["steps"] and ex["predict"] and ex["done"] and ex["goals"] and set(ex["goals"]) <= ids
    for ex in workbench
)
result = dict(
    workbench=workbench,
    objectives=objectives,
    diagnostic=diagnostic,
    bank=bank,
    exams=exams,
    **lessons,
    **challenges,
)
validate_course(result)
(p / "dist" / "data.js").write_text(
    "window.ACADEMY = " + json.dumps(result, ensure_ascii=False, separators=(",", ":")) + ";\n"
)
print(
    f"{len(diagnostic)} diagnostic; {len(bank)} practice; {len(exams)} exams; "
    + str({d: len(v) for d, v in by.items()})
)
