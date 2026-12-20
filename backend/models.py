from sqlalchemy import Column, Integer, String, Text, Boolean, DateTime, ForeignKey, UniqueConstraint
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from database import Base


class Tester(Base):
    __tablename__ = "testers"
    __table_args__ = (
        UniqueConstraint("code", name="uq_tester_code"),
    )

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(20), nullable=False, index=True)
    name = Column(String(100), nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, server_default=func.now())


class TestCase(Base):
    __tablename__ = "test_cases"
    __table_args__ = (
        UniqueConstraint("app_code", "tc_code", name="uq_app_tc_code"),
    )

    id = Column(Integer, primary_key=True, index=True)
    app_code = Column(String(50), nullable=False, index=True)
    tc_code = Column(String(20), nullable=False, index=True)
    module = Column(String(100), nullable=False, default="General", index=True)
    description = Column(String(255), nullable=False)
    input_values = Column(Text, nullable=True)
    actions = Column(Text, nullable=False)
    expected_outcome = Column(Text, nullable=False)
    related_cases = Column(String(255), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())

    executions = relationship("TestExecution", back_populates="test_case", cascade="all, delete-orphan")
    history = relationship("TestHistory", back_populates="test_case", cascade="all, delete-orphan")


class TestCycle(Base):
    __tablename__ = "test_cycles"
    __table_args__ = (
        UniqueConstraint("app_code", "name", name="uq_app_cycle_name"),
    )

    id = Column(Integer, primary_key=True, index=True)
    app_code = Column(String(50), nullable=False, index=True)
    name = Column(String(100), nullable=False)
    notes = Column(Text, nullable=True)
    is_closed = Column(Boolean, default=False, nullable=False)
    is_archived = Column(Boolean, default=False, nullable=False, index=True)
    archived_at = Column(DateTime, nullable=True)
    round_label = Column(String(100), nullable=True)
    created_at = Column(DateTime, server_default=func.now())

    executions = relationship("TestExecution", back_populates="cycle", cascade="all, delete-orphan")


class TestExecution(Base):
    __tablename__ = "test_executions"
    __table_args__ = (
        UniqueConstraint("cycle_id", "test_case_id", name="uq_cycle_testcase"),
    )

    id = Column(Integer, primary_key=True, index=True)
    cycle_id = Column(Integer, ForeignKey("test_cycles.id", ondelete="CASCADE"), nullable=False, index=True)
    test_case_id = Column(Integer, ForeignKey("test_cases.id", ondelete="CASCADE"), nullable=False, index=True)
    result = Column(String(20), nullable=False, default="OPEN", index=True)  # OPEN, OK, NOK, CBT, FR, TBD, FIX-RETEST
    planned_tester = Column(String(20), nullable=True, index=True)
    tested_by = Column(String(20), nullable=True, index=True)
    follow_up = Column(Text, nullable=True)
    comment_dev = Column(Text, nullable=True)
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())

    cycle = relationship("TestCycle", back_populates="executions")
    test_case = relationship("TestCase", back_populates="executions")


class TestHistory(Base):
    __tablename__ = "test_history"

    id = Column(Integer, primary_key=True, index=True)
    test_case_id = Column(Integer, ForeignKey("test_cases.id", ondelete="CASCADE"), nullable=False, index=True)
    cycle_name = Column(String(100), nullable=False)
    old_result = Column(String(20), nullable=True)
    new_result = Column(String(20), nullable=False)
    changed_by = Column(String(20), nullable=True)
    follow_up = Column(Text, nullable=True)
    comment_dev = Column(Text, nullable=True)
    changed_at = Column(DateTime, server_default=func.now())

    test_case = relationship("TestCase", back_populates="history")
