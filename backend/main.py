import io
import csv
import json
from pathlib import Path
from typing import Optional
import os
from fastapi import FastAPI, Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session, joinedload

from database import Base, engine, get_db
import models
import schemas
from master_service import build_master_summaries, build_case_results
from routes_admin import router as admin_router

Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="Lightweight Testcase Manager",
    root_path=os.getenv("TESTCASES_ROOT_PATH", "/testcases/api"),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(admin_router)

LOCALES_DIR = Path(
    os.getenv("TESTCASES_LOCALES_DIR", str(Path(__file__).resolve().parent.parent / "locales"))
)
_TRANSLATION_CACHE: dict[str, tuple[float, dict]] = {}


def _get_case_translations(app_code: str, lang: Optional[str]) -> dict:
    clean_lang = (lang or "").strip().lower()
    if clean_lang not in ("de", "en", "es", "fr", "it", "pl"):
        return {}
    file_path = LOCALES_DIR / f"cases_{clean_lang}.json"
    if not file_path.is_file():
        return {}
    try:
        mtime = file_path.stat().st_mtime
        cached = _TRANSLATION_CACHE.get(clean_lang)
        if not cached or cached[0] != mtime:
            data = json.loads(file_path.read_text(encoding="utf-8"))
            _TRANSLATION_CACHE[clean_lang] = (mtime, data)
        else:
            data = cached[1]
        return data.get(app_code.upper(), {})
    except Exception:
        return {}


def _translate_fields(tc: models.TestCase, trans_map: dict) -> dict:
    tr = trans_map.get(tc.tc_code) or {}
    return {
        "module": tr.get("module") or tc.module,
        "description": tr.get("description") or tc.description,
        "input_values": tr.get("input_values") if "input_values" in tr else (tc.input_values or ""),
        "actions": tr.get("actions") or tc.actions,
        "expected_outcome": tr.get("expected_outcome") or tc.expected_outcome,
    }


def _next_tc_code(db: Session, app_code: str) -> str:
    existing = db.query(models.TestCase.tc_code).filter(models.TestCase.app_code == app_code).all()
    max_num = 0
    for (code,) in existing:
        digits = "".join(ch for ch in (code or "") if ch.isdigit())
        if digits:
            max_num = max(max_num, int(digits))
    return f"#{max_num + 1:04d}"


@app.get("/apps")
def list_apps(db: Session = Depends(get_db)):
    tc_rows = db.query(models.TestCase.app_code).distinct().all()
    cyc_rows = db.query(models.TestCycle.app_code).distinct().all()
    return sorted({r[0] for r in (tc_rows + cyc_rows) if r[0]})


@app.get("/cases")
def list_test_cases(
    app_code: str = "",
    module: Optional[str] = None,
    lang: Optional[str] = None,
    include_summary: bool = True,
    db: Session = Depends(get_db),
):
    clean_app = app_code.strip().upper()
    if not clean_app:
        return []
    q = db.query(models.TestCase).filter(models.TestCase.app_code == clean_app)
    cases = q.order_by(models.TestCase.tc_code.asc(), models.TestCase.id.asc()).all()
    trans_map = _get_case_translations(clean_app, lang)

    summary_map = {}
    if include_summary and cases:
        summary_map = build_master_summaries(db, clean_app, [c.id for c in cases])

    result = []
    for c in cases:
        tr = _translate_fields(c, trans_map)
        if module and tr["module"] != module:
            continue
        item = {
            "id": c.id,
            "app_code": c.app_code,
            "tc_code": c.tc_code,
            "module": tr["module"],
            "description": tr["description"],
            "input_values": tr["input_values"],
            "actions": tr["actions"],
            "expected_outcome": tr["expected_outcome"],
            "related_cases": c.related_cases or "",
            "is_active": c.is_active,
        }
        if include_summary:
            summary = summary_map.get(c.id) or {
                "critical_status": "UNTESTED",
                "tester_statuses": [],
                "tested_by_map": {},
                "involved_testers": [],
                "active_exec_count": 0,
            }
            item.update(summary)
        result.append(item)
    return result


@app.post("/cases")
def create_test_case(payload: schemas.TestCaseCreate, db: Session = Depends(get_db)):
    app_code = payload.app_code.strip().upper()
    if not app_code:
        raise HTTPException(status_code=400, detail="App-Kürzel darf nicht leer sein.")
    tc_code = (payload.tc_code or "").strip() or _next_tc_code(db, app_code)

    exists = db.query(models.TestCase).filter(
        models.TestCase.app_code == app_code,
        models.TestCase.tc_code == tc_code,
    ).first()
    if exists:
        raise HTTPException(status_code=400, detail=f"Testcase {tc_code} existiert in {app_code} bereits.")

    tc = models.TestCase(
        app_code=app_code,
        tc_code=tc_code,
        module=payload.module.strip() or "General",
        description=payload.description.strip(),
        input_values=(payload.input_values or "").strip() or None,
        actions=payload.actions.strip(),
        expected_outcome=payload.expected_outcome.strip(),
        related_cases=(payload.related_cases or "").strip() or None,
        is_active=payload.is_active,
    )
    db.add(tc)
    db.commit()
    db.refresh(tc)
    return {"status": "success", "id": tc.id, "tc_code": tc.tc_code}


@app.put("/cases/{case_id}")
def update_test_case(case_id: int, payload: schemas.TestCaseUpdate, db: Session = Depends(get_db)):
    tc = db.query(models.TestCase).filter(models.TestCase.id == case_id).first()
    if not tc:
        raise HTTPException(status_code=404, detail="Testcase nicht gefunden.")

    data = payload.model_dump(exclude_unset=True)
    for k, v in data.items():
        setattr(tc, k, v)
    db.commit()
    return {"status": "success"}


@app.get("/cases/{case_id}/results")
def get_case_results(case_id: int, lang: Optional[str] = None, db: Session = Depends(get_db)):
    tc = db.query(models.TestCase).filter(models.TestCase.id == case_id).first()
    if not tc:
        raise HTTPException(status_code=404, detail="Testcase nicht gefunden.")

    trans_map = _get_case_translations(tc.app_code, lang)
    tr = _translate_fields(tc, trans_map)
    return build_case_results(db, tc, tr)


@app.get("/cases/{case_id}/history")
def get_case_history(case_id: int, lang: Optional[str] = None, db: Session = Depends(get_db)):
    tc = db.query(models.TestCase).filter(models.TestCase.id == case_id).first()
    if not tc:
        raise HTTPException(status_code=404, detail="Testcase nicht gefunden.")

    trans_map = _get_case_translations(tc.app_code, lang)
    tr = _translate_fields(tc, trans_map)

    entries = db.query(models.TestHistory).filter(
        models.TestHistory.test_case_id == case_id
    ).order_by(models.TestHistory.changed_at.desc(), models.TestHistory.id.desc()).all()

    return {
        "tc_code": tc.tc_code,
        "module": tr["module"],
        "description": tr["description"],
        "history": [
            {
                "id": h.id,
                "cycle_name": h.cycle_name,
                "old_result": h.old_result,
                "new_result": h.new_result,
                "changed_by": h.changed_by or "-",
                "follow_up": h.follow_up or "",
                "comment_dev": h.comment_dev or "",
                "changed_at": h.changed_at.strftime("%Y-%m-%d %H:%M") if h.changed_at else "-",
            }
            for h in entries
        ],
    }


@app.get("/cycles")
def list_cycles(app_code: str = "", include_archived: bool = False, db: Session = Depends(get_db)):
    clean_app = app_code.strip().upper()
    if not clean_app:
        return []
    q = db.query(models.TestCycle).filter(models.TestCycle.app_code == clean_app)
    if not include_archived:
        q = q.filter(models.TestCycle.is_archived == False)
    cycles = q.order_by(models.TestCycle.is_archived.asc(), models.TestCycle.id.desc()).all()

    res = []
    for cyc in cycles:
        execs = db.query(models.TestExecution).filter(models.TestExecution.cycle_id == cyc.id).all()
        counts = {"OPEN": 0, "OK": 0, "NOK": 0, "CBT": 0, "FR": 0, "TBD": 0, "FIX-RETEST": 0}
        testers_set = set()
        for ex in execs:
            counts[ex.result] = counts.get(ex.result, 0) + 1
            if ex.planned_tester:
                testers_set.add(ex.planned_tester.strip().upper())
            if ex.tested_by:
                testers_set.add(ex.tested_by.strip().upper())
        res.append({
            "id": cyc.id,
            "app_code": cyc.app_code,
            "name": cyc.name,
            "notes": cyc.notes or "",
            "is_closed": bool(cyc.is_closed),
            "is_archived": bool(cyc.is_archived),
            "archived_at": cyc.archived_at.strftime("%Y-%m-%d %H:%M") if cyc.archived_at else "",
            "round_label": cyc.round_label or "",
            "created_at": cyc.created_at.strftime("%Y-%m-%d") if cyc.created_at else "",
            "total": len(execs),
            "counts": counts,
            "testers": sorted(testers_set),
        })
    return res


@app.post("/cycles")
def create_cycle(payload: schemas.TestCycleCreate, db: Session = Depends(get_db)):
    app_code = payload.app_code.strip().upper()
    if not app_code:
        raise HTTPException(status_code=400, detail="App-Kürzel darf nicht leer sein.")
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Zyklus-Name darf nicht leer sein.")

    exists = db.query(models.TestCycle).filter(
        models.TestCycle.app_code == app_code,
        models.TestCycle.name == name,
    ).first()
    if exists:
        raise HTTPException(
            status_code=400,
            detail=f"Testzyklus '{name}' existiert bereits (ggf. im Archiv – bitte z. B. 'R2-{name}' verwenden).",
        )

    planned_code = (payload.planned_tester or "").strip().upper() or None
    cycle = models.TestCycle(
        app_code=app_code,
        name=name,
        notes=(payload.notes or "").strip() or None,
    )
    db.add(cycle)
    db.flush()

    unique_ids = sorted(set(payload.test_case_ids))
    for tc_id in unique_ids:
        db.add(models.TestExecution(
            cycle_id=cycle.id,
            test_case_id=tc_id,
            result="OPEN",
            planned_tester=planned_code,
        ))
        db.add(models.TestHistory(
            test_case_id=tc_id,
            cycle_name=cycle.name,
            old_result=None,
            new_result="OPEN",
            changed_by=planned_code,
        ))

    db.commit()
    db.refresh(cycle)
    return {"status": "success", "id": cycle.id, "added": len(unique_ids)}


@app.post("/cycles/{cycle_id}/add-cases")
def add_cases_to_cycle(cycle_id: int, payload: schemas.CycleAddCases, db: Session = Depends(get_db)):
    cycle = db.query(models.TestCycle).filter(models.TestCycle.id == cycle_id).first()
    if not cycle:
        raise HTTPException(status_code=404, detail="Testzyklus nicht gefunden.")
    if cycle.is_archived:
        raise HTTPException(status_code=400, detail="Archivierte Zyklen sind schreibgeschützt.")
    if cycle.is_closed:
        raise HTTPException(status_code=400, detail="Geschlossene Zyklen können nicht erweitert werden.")

    planned_code = (payload.planned_tester or "").strip().upper() or None
    existing_ids = {
        r[0] for r in db.query(models.TestExecution.test_case_id)
        .filter(models.TestExecution.cycle_id == cycle_id).all()
    }
    added = 0
    for tc_id in sorted(set(payload.test_case_ids)):
        if tc_id not in existing_ids:
            db.add(models.TestExecution(
                cycle_id=cycle_id,
                test_case_id=tc_id,
                result="OPEN",
                planned_tester=planned_code,
            ))
            db.add(models.TestHistory(
                test_case_id=tc_id,
                cycle_name=cycle.name,
                old_result=None,
                new_result="OPEN",
                changed_by=planned_code,
            ))
            added += 1
    db.commit()
    return {"status": "success", "added": added}


@app.get("/cycles/{cycle_id}/executions")
def get_cycle_executions(
    cycle_id: int,
    result: Optional[str] = None,
    module: Optional[str] = None,
    tester: Optional[str] = None,
    search: Optional[str] = None,
    lang: Optional[str] = None,
    db: Session = Depends(get_db),
):
    cycle = db.query(models.TestCycle).filter(models.TestCycle.id == cycle_id).first()
    if not cycle:
        raise HTTPException(status_code=404, detail="Testzyklus nicht gefunden.")

    trans_map = _get_case_translations(cycle.app_code, lang)
    execs = (
        db.query(models.TestExecution)
        .options(joinedload(models.TestExecution.test_case))
        .filter(models.TestExecution.cycle_id == cycle_id)
        .all()
    )

    items = []
    for ex in execs:
        tc = ex.test_case
        if not tc:
            continue
        tr = _translate_fields(tc, trans_map)
        if result and result != "ALL" and ex.result != result:
            continue
        if module and module != "ALL" and tr["module"] != module:
            continue
        if tester and tester != "ALL":
            t_up = tester.strip().upper()
            p_up = (ex.planned_tester or "").strip().upper()
            d_up = (ex.tested_by or "").strip().upper()
            if t_up == "UNASSIGNED":
                if p_up or d_up:
                    continue
            elif t_up not in (p_up, d_up):
                continue
        if search:
            s = search.lower()
            haystack = f"{tc.tc_code} {tr['module']} {tr['description']} {tr['actions']} {tr['expected_outcome']} {tc.related_cases or ''} {ex.planned_tester or ''} {ex.tested_by or ''} {ex.follow_up or ''} {ex.comment_dev or ''}".lower()
            if s not in haystack:
                continue

        items.append({
            "execution_id": ex.id,
            "test_case_id": tc.id,
            "tc_code": tc.tc_code,
            "module": tr["module"],
            "description": tr["description"],
            "input_values": tr["input_values"],
            "actions": tr["actions"],
            "expected_outcome": tr["expected_outcome"],
            "related_cases": tc.related_cases or "",
            "result": ex.result,
            "planned_tester": ex.planned_tester or "",
            "tested_by": ex.tested_by or "",
            "follow_up": ex.follow_up or "",
            "comment_dev": ex.comment_dev or "",
            "updated_at": ex.updated_at.strftime("%Y-%m-%d %H:%M") if ex.updated_at else "",
        })

    items.sort(key=lambda x: x["tc_code"])
    return items


@app.put("/executions/{execution_id}")
def update_execution(execution_id: int, payload: schemas.ExecutionUpdate, db: Session = Depends(get_db)):
    ex = (
        db.query(models.TestExecution)
        .options(joinedload(models.TestExecution.cycle), joinedload(models.TestExecution.test_case))
        .filter(models.TestExecution.id == execution_id)
        .first()
    )
    if not ex:
        raise HTTPException(status_code=404, detail="Testausführung nicht gefunden.")
    if ex.cycle and ex.cycle.is_archived:
        raise HTTPException(status_code=400, detail="Archivierte Testrunde ist schreibgeschützt.")

    new_res = payload.result.strip().upper()
    if new_res not in ("OPEN", "OK", "NOK", "CBT", "FR", "TBD", "FIX-RETEST"):
        raise HTTPException(status_code=400, detail="Ungültiger Status (erlaubt: OPEN, OK, NOK, CBT, FR, TBD, FIX-RETEST).")

    old_res = ex.result
    ex.result = new_res
    ex.planned_tester = (payload.planned_tester or "").strip().upper() or None
    ex.tested_by = (payload.tested_by or "").strip().upper() or None
    ex.follow_up = (payload.follow_up or "").strip() or None
    ex.comment_dev = (payload.comment_dev or "").strip() or None

    if payload.related_cases is not None and ex.test_case:
        ex.test_case.related_cases = payload.related_cases.strip() or None

    db.add(models.TestHistory(
        test_case_id=ex.test_case_id,
        cycle_name=ex.cycle.name if ex.cycle else "Unknown",
        old_result=old_res,
        new_result=new_res,
        changed_by=ex.tested_by or ex.planned_tester,
        follow_up=ex.follow_up,
        comment_dev=ex.comment_dev,
    ))

    db.commit()
    return {"status": "success"}


@app.get("/cycles/{cycle_id}/export-csv")
def export_cycle_csv(cycle_id: int, lang: Optional[str] = None, db: Session = Depends(get_db)):
    cycle = db.query(models.TestCycle).filter(models.TestCycle.id == cycle_id).first()
    if not cycle:
        raise HTTPException(status_code=404, detail="Testzyklus nicht gefunden.")

    trans_map = _get_case_translations(cycle.app_code, lang)
    execs = (
        db.query(models.TestExecution)
        .options(joinedload(models.TestExecution.test_case))
        .filter(models.TestExecution.cycle_id == cycle_id)
        .all()
    )
    execs.sort(key=lambda e: e.test_case.tc_code if e.test_case else "")

    buf = io.StringIO()
    writer = csv.writer(buf, delimiter=";")
    writer.writerow(["Testcase", "Module", "Description", "Input Values", "Actions", "Outcome", "Related Cases", "Tester planned", "Tested by", "Result", "Follow Up", "Comment Development"])
    for ex in execs:
        tc = ex.test_case
        if not tc:
            continue
        tr = _translate_fields(tc, trans_map)
        writer.writerow([
            tc.tc_code, tr["module"], tr["description"], tr["input_values"],
            tr["actions"], tr["expected_outcome"], tc.related_cases or "",
            ex.planned_tester or "", ex.tested_by or "",
            ex.result, ex.follow_up or "", ex.comment_dev or "",
        ])

    buf.seek(0)
    lang_suffix = f"_{lang.upper()}" if lang else ""
    filename = f"Testcases_{cycle.app_code}_{cycle.name}{lang_suffix}.csv"
    return StreamingResponse(
        io.BytesIO(buf.getvalue().encode("utf-8-sig")),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
