from datetime import datetime
from typing import Optional
from sqlalchemy.orm import Session, joinedload
import models

SEVERITY_RANK = {
    "NOK": 1,
    "FIX-RETEST": 2,
    "FR": 3,
    "TBD": 4,
    "CBT": 5,
    "OK": 6,
    "OPEN": 7,
    "UNTESTED": 99,
}


def _clean_code(val: Optional[str]) -> str:
    return (val or "").strip().upper()


def _execution_owner(ex: models.TestExecution) -> str:
    done = _clean_code(ex.tested_by)
    if done:
        return done
    planned = _clean_code(ex.planned_tester)
    if planned:
        return planned
    return ""


def _pick_critical(entries: list[dict]) -> str:
    if not entries:
        return "UNTESTED"

    named = [e for e in entries if e["tester"]]
    unassigned_non_open = [e for e in entries if not e["tester"] and e["result"] != "OPEN"]
    pool = named + unassigned_non_open if (named or unassigned_non_open) else entries

    best = min(pool, key=lambda e: SEVERITY_RANK.get(e["result"], 50))
    return best["result"]


def _serialize_execution(ex: models.TestExecution, tester_names: dict[str, str]) -> dict:
    owner = _execution_owner(ex)
    planned = _clean_code(ex.planned_tester)
    done = _clean_code(ex.tested_by)
    return {
        "execution_id": ex.id,
        "cycle_id": ex.cycle_id,
        "cycle_name": ex.cycle.name if ex.cycle else "Unknown",
        "is_closed": bool(ex.cycle.is_closed) if ex.cycle else False,
        "is_archived": bool(ex.cycle.is_archived) if ex.cycle else False,
        "round_label": (ex.cycle.round_label or "") if ex.cycle else "",
        "tester": owner,
        "tester_name": tester_names.get(owner, "") if owner else "",
        "planned_tester": planned,
        "tested_by": done,
        "result": ex.result,
        "follow_up": ex.follow_up or "",
        "comment_dev": ex.comment_dev or "",
        "updated_at": ex.updated_at.strftime("%Y-%m-%d %H:%M") if ex.updated_at else "",
    }


def _empty_summary() -> dict:
    return {
        "critical_status": "UNTESTED",
        "tester_statuses": [],
        "tested_by_map": {},
        "involved_testers": [],
        "active_exec_count": 0,
    }


def build_master_summaries(
    db: Session,
    app_code: str,
    case_ids: Optional[list[int]] = None,
) -> dict[int, dict]:
    if case_ids is not None and len(case_ids) == 0:
        return {}

    tester_names = {
        _clean_code(t.code): t.name
        for t in db.query(models.Tester).all()
    }

    q = (
        db.query(models.TestExecution)
        .join(models.TestCycle, models.TestExecution.cycle_id == models.TestCycle.id)
        .options(joinedload(models.TestExecution.cycle))
        .filter(
            models.TestCycle.app_code == app_code,
            models.TestCycle.is_archived == False,
        )
    )
    if case_ids is not None:
        q = q.filter(models.TestExecution.test_case_id.in_(case_ids))

    rows = q.all()
    rows.sort(key=lambda e: (e.cycle_id, e.updated_at or datetime.min, e.id))

    latest_by_case: dict[int, dict[str, dict]] = {}
    involved_by_case: dict[int, set[str]] = {}
    counts_by_case: dict[int, int] = {}

    for ex in rows:
        tc_id = ex.test_case_id
        counts_by_case[tc_id] = counts_by_case.get(tc_id, 0) + 1

        entry = _serialize_execution(ex, tester_names)
        latest_by_case.setdefault(tc_id, {})[entry["tester"]] = entry

        inv = involved_by_case.setdefault(tc_id, set())
        if entry["planned_tester"]:
            inv.add(entry["planned_tester"])
        if entry["tested_by"]:
            inv.add(entry["tested_by"])

    result: dict[int, dict] = {}
    target_ids = case_ids if case_ids is not None else list(latest_by_case.keys())
    for tc_id in target_ids:
        t_map = latest_by_case.get(tc_id)
        if not t_map:
            result[tc_id] = _empty_summary()
            continue

        all_entries = list(t_map.values())
        critical = _pick_critical(all_entries)

        named_entries = sorted(
            [e for e in all_entries if e["tester"]],
            key=lambda e: e["tester"],
        )
        unassigned_entry = t_map.get("")
        visible_badges = list(named_entries)
        if unassigned_entry and (unassigned_entry["result"] != "OPEN" or not named_entries):
            visible_badges.append(unassigned_entry)

        tested_by_map = {e["tester"]: e["result"] for e in named_entries}
        result[tc_id] = {
            "critical_status": critical,
            "tester_statuses": visible_badges,
            "tested_by_map": tested_by_map,
            "involved_testers": sorted(involved_by_case.get(tc_id, set())),
            "active_exec_count": counts_by_case.get(tc_id, 0),
        }

    return result


def build_case_results(db: Session, tc: models.TestCase, translated: dict) -> dict:
    tester_names = {
        _clean_code(t.code): t.name
        for t in db.query(models.Tester).all()
    }

    summary = build_master_summaries(db, tc.app_code, [tc.id]).get(tc.id, _empty_summary())

    execs = (
        db.query(models.TestExecution)
        .options(joinedload(models.TestExecution.cycle))
        .filter(models.TestExecution.test_case_id == tc.id)
        .all()
    )
    execs.sort(key=lambda e: (e.cycle_id, e.updated_at or datetime.min, e.id), reverse=True)

    active_execs = []
    archived_map: dict[str, dict[int, dict]] = {}

    for ex in execs:
        ser = _serialize_execution(ex, tester_names)
        if ser["is_archived"]:
            r_label = ser["round_label"] or "Archiv"
            cyc_map = archived_map.setdefault(r_label, {})
            cyc_bucket = cyc_map.setdefault(
                ser["cycle_id"],
                {
                    "cycle_id": ser["cycle_id"],
                    "cycle_name": ser["cycle_name"],
                    "archived_at": ex.cycle.archived_at.strftime("%Y-%m-%d %H:%M") if (ex.cycle and ex.cycle.archived_at) else "",
                    "executions": [],
                },
            )
            cyc_bucket["executions"].append(ser)
        else:
            active_execs.append(ser)

    archived_rounds = []
    for r_label, cyc_map in archived_map.items():
        cycles_list = sorted(cyc_map.values(), key=lambda c: c["cycle_id"], reverse=True)
        archived_rounds.append({
            "round_label": r_label,
            "cycles": cycles_list,
        })

    return {
        "test_case_id": tc.id,
        "tc_code": tc.tc_code,
        "module": translated["module"],
        "description": translated["description"],
        "summary": summary,
        "active_by_tester": summary["tester_statuses"],
        "active_executions": active_execs,
        "archived_rounds": archived_rounds,
    }
