"""Durable scan state machine with validated transitions (incl. EXPIRED)."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from enum import Enum
from typing import Set


class ScanState(str, Enum):
    QUEUED = "queued"
    VALIDATING = "validating"
    DISCOVERING = "discovering"
    SCANNING = "scanning"
    NORMALIZING = "normalizing"
    REPORTING = "reporting"
    COMPLETED = "completed"
    COMPLETED_WITH_WARNINGS = "completed_with_warnings"
    FAILED = "failed"
    CANCELLED = "cancelled"
    EXPIRED = "expired"
    REJECTED = "rejected"


TERMINAL_STATES: Set[ScanState] = {
    ScanState.COMPLETED,
    ScanState.COMPLETED_WITH_WARNINGS,
    ScanState.FAILED,
    ScanState.CANCELLED,
    ScanState.EXPIRED,
    ScanState.REJECTED,
}

ACTIVE_STATES: Set[ScanState] = {
    ScanState.QUEUED,
    ScanState.VALIDATING,
    ScanState.DISCOVERING,
    ScanState.SCANNING,
    ScanState.NORMALIZING,
    ScanState.REPORTING,
}

_VALID_TRANSITIONS: dict[ScanState, Set[ScanState]] = {
    ScanState.QUEUED: {ScanState.VALIDATING, ScanState.CANCELLED, ScanState.EXPIRED, ScanState.REJECTED},
    ScanState.VALIDATING: {ScanState.DISCOVERING, ScanState.FAILED, ScanState.CANCELLED, ScanState.EXPIRED, ScanState.REJECTED},
    ScanState.DISCOVERING: {ScanState.SCANNING, ScanState.FAILED, ScanState.CANCELLED, ScanState.EXPIRED},
    ScanState.SCANNING: {ScanState.NORMALIZING, ScanState.FAILED, ScanState.CANCELLED, ScanState.EXPIRED},
    ScanState.NORMALIZING: {ScanState.REPORTING, ScanState.FAILED, ScanState.CANCELLED, ScanState.EXPIRED},
    ScanState.REPORTING: {ScanState.COMPLETED, ScanState.COMPLETED_WITH_WARNINGS, ScanState.FAILED, ScanState.CANCELLED},
    ScanState.COMPLETED: set(),
    ScanState.COMPLETED_WITH_WARNINGS: set(),
    ScanState.FAILED: set(),
    ScanState.CANCELLED: set(),
    ScanState.EXPIRED: set(),
    ScanState.REJECTED: set(),
}


@dataclass
class StateTransition:
    from_state: ScanState
    to_state: ScanState
    timestamp: str


class ScanStateMachine:
    """Durable scan state machine with validated transitions."""

    def __init__(self) -> None:
        self._transitions: list[StateTransition] = []

    def valid_next_states(self, current: ScanState) -> Set[ScanState]:
        return _VALID_TRANSITIONS.get(current, set())

    def can_transition(self, from_state: ScanState, to_state: ScanState) -> bool:
        return to_state in self.valid_next_states(from_state)

    def transition(self, from_state: ScanState, to_state: ScanState) -> StateTransition:
        if not self.can_transition(from_state, to_state):
            raise ValueError(
                f"Invalid state transition: {from_state.value} -> {to_state.value}. "
                f"Valid next states: {sorted(s.value for s in self.valid_next_states(from_state))}"
            )
        transition = StateTransition(
            from_state=from_state,
            to_state=to_state,
            timestamp=datetime.now(timezone.utc).isoformat(),
        )
        self._transitions.append(transition)
        return transition

    def get_transition_history(self) -> list[StateTransition]:
        return list(self._transitions)
