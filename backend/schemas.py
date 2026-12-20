from pydantic import BaseModel
from typing import Optional, List


class TesterCreate(BaseModel):
    code: str
    name: str
    is_active: bool = True


class TesterUpdate(BaseModel):
    name: Optional[str] = None
    is_active: Optional[bool] = None


class TestCaseCreate(BaseModel):
    app_code: str
    tc_code: Optional[str] = None
    module: str = "General"
    description: str
    input_values: Optional[str] = None
    actions: str
    expected_outcome: str
    related_cases: Optional[str] = None
    is_active: bool = True


class TestCaseUpdate(BaseModel):
    module: Optional[str] = None
    description: Optional[str] = None
    input_values: Optional[str] = None
    actions: Optional[str] = None
    expected_outcome: Optional[str] = None
    related_cases: Optional[str] = None
    is_active: Optional[bool] = None


class TestCycleCreate(BaseModel):
    app_code: str
    name: str
    notes: Optional[str] = None
    planned_tester: Optional[str] = None
    test_case_ids: List[int] = []


class CycleAddCases(BaseModel):
    test_case_ids: List[int]
    planned_tester: Optional[str] = None


class CycleStatusUpdate(BaseModel):
    is_closed: Optional[bool] = None
    is_archived: Optional[bool] = None
    round_label: Optional[str] = None


class ArchiveRoundRequest(BaseModel):
    round_label: str


class ExecutionUpdate(BaseModel):
    result: str
    planned_tester: Optional[str] = None
    tested_by: Optional[str] = None
    follow_up: Optional[str] = None
    comment_dev: Optional[str] = None
    related_cases: Optional[str] = None
