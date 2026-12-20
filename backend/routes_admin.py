import re
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from database import get_db
import models
import schemas

router = APIRouter()


def _normalize_tester_code(raw: str) -> str:
    code = (raw or "").strip().upper()
    if not re.fullmatch(r"[A-Z0-9_-]{1,20}", code):
        raise HTTPException(
            status_code=400,
            detail="Ungültiges Tester-Kürzel (erlaubt: 1-20 Zeichen A-Z, 0-9, _ oder -).",
        )
    return code


@router.get("/testers")
def list_testers(include_inactive: bool = False, db: Session = Depends(get_db)):
    q = db.query(models.Tester)
    if not include_inactive:
        q = q.filter(models.Tester.is_active == True)
    rows = q.order_by(models.Tester.code.asc()).all()
    return [
        {
            "id": t.id,
            "code": t.code,
            "name": t.name,
            "is_active": bool(t.is_active),
            "created_at": t.created_at.strftime("%Y-%m-%d %H:%M") if t.created_at else "",
        }
        for t in rows
    ]


@router.post("/testers")
def create_tester(payload: schemas.TesterCreate, db: Session = Depends(get_db)):
    code = _normalize_tester_code(payload.code)
    name = (payload.name or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="Anzeigename darf nicht leer sein.")

    existing = db.query(models.Tester).filter(models.Tester.code == code).first()
    if existing:
        raise HTTPException(status_code=400, detail=f"Tester-Kürzel '{code}' existiert bereits.")

    tester = models.Tester(code=code, name=name, is_active=payload.is_active)
    db.add(tester)
    db.commit()
    db.refresh(tester)
    return {
        "status": "success",
        "id": tester.id,
        "code": tester.code,
        "name": tester.name,
        "is_active": bool(tester.is_active),
    }


@router.put("/testers/{tester_id}")
def update_tester(tester_id: int, payload: schemas.TesterUpdate, db: Session = Depends(get_db)):
    tester = db.query(models.Tester).filter(models.Tester.id == tester_id).first()
    if not tester:
        raise HTTPException(status_code=404, detail="Tester nicht gefunden.")

    if payload.name is not None:
        clean_name = payload.name.strip()
        if not clean_name:
            raise HTTPException(status_code=400, detail="Anzeigename darf nicht leer sein.")
        tester.name = clean_name
    if payload.is_active is not None:
        tester.is_active = bool(payload.is_active)

    db.commit()
    db.refresh(tester)
    return {
        "status": "success",
        "id": tester.id,
        "code": tester.code,
        "name": tester.name,
        "is_active": bool(tester.is_active),
    }


@router.put("/cycles/{cycle_id}/status")
def update_cycle_status(cycle_id: int, payload: schemas.CycleStatusUpdate, db: Session = Depends(get_db)):
    cycle = db.query(models.TestCycle).filter(models.TestCycle.id == cycle_id).first()
    if not cycle:
        raise HTTPException(status_code=404, detail="Testzyklus nicht gefunden.")

    if payload.is_closed is not None:
        cycle.is_closed = bool(payload.is_closed)

    if payload.is_archived is not None:
        if payload.is_archived:
            cycle.is_archived = True
            cycle.is_closed = True
            if not cycle.archived_at:
                cycle.archived_at = datetime.now()
            if payload.round_label is not None and payload.round_label.strip():
                cycle.round_label = payload.round_label.strip()
            elif not cycle.round_label:
                cycle.round_label = f"Archiv {cycle.name}"
        else:
            cycle.is_archived = False
            cycle.archived_at = None
            if payload.round_label is not None:
                cycle.round_label = payload.round_label.strip() or None
    elif payload.round_label is not None:
        cycle.round_label = payload.round_label.strip() or None

    db.commit()
    db.refresh(cycle)
    return {
        "status": "success",
        "id": cycle.id,
        "is_closed": bool(cycle.is_closed),
        "is_archived": bool(cycle.is_archived),
        "round_label": cycle.round_label or "",
    }


@router.post("/apps/{app_code}/archive-round")
def archive_active_round(app_code: str, payload: schemas.ArchiveRoundRequest, db: Session = Depends(get_db)):
    clean_app = (app_code or "").strip().upper()
    label = (payload.round_label or "").strip()
    if not label:
        raise HTTPException(status_code=400, detail="Bitte eine Bezeichnung für die archivierte Testrunde angeben.")

    cycles = (
        db.query(models.TestCycle)
        .filter(models.TestCycle.app_code == clean_app, models.TestCycle.is_archived == False)
        .all()
    )
    if not cycles:
        raise HTTPException(status_code=400, detail="Keine aktiven Zyklen zum Archivieren vorhanden.")

    now = datetime.now()
    for cyc in cycles:
        cyc.is_archived = True
        cyc.is_closed = True
        cyc.archived_at = now
        cyc.round_label = label

    db.commit()
    return {
        "status": "success",
        "app_code": clean_app,
        "round_label": label,
        "archived_cycles": len(cycles),
    }
