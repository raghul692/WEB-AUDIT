"""Tests for the scan state machine."""

import pytest
try:
    from services.orchestrator.app.state_machine import ScanStateMachine, ScanState
except ImportError:
    from app.state_machine import ScanStateMachine, ScanState  # type: ignore


class TestScanStateMachine:
    """Tests for ScanStateMachine transitions."""

    def setup_method(self):
        self.sm = ScanStateMachine()

    def test_queued_to_validating(self):
        self.sm.transition(ScanState.QUEUED, ScanState.VALIDATING)
        history = self.sm.get_transition_history()
        assert len(history) == 1
        assert history[0].from_state == ScanState.QUEUED
        assert history[0].to_state == ScanState.VALIDATING

    def test_valid_transition_chain(self):
        """A full valid transition chain should work."""
        transitions = [
            (ScanState.QUEUED, ScanState.VALIDATING),
            (ScanState.VALIDATING, ScanState.DISCOVERING),
            (ScanState.DISCOVERING, ScanState.SCANNING),
            (ScanState.SCANNING, ScanState.NORMALIZING),
            (ScanState.NORMALIZING, ScanState.REPORTING),
            (ScanState.REPORTING, ScanState.COMPLETED),
        ]
        for from_state, to_state in transitions:
            self.sm.transition(from_state, to_state)
        assert len(self.sm.get_transition_history()) == 6

    def test_invalid_transition_raises(self):
        """Invalid transitions should raise ValueError."""
        with pytest.raises(ValueError, match="Invalid state transition"):
            self.sm.transition(ScanState.QUEUED, ScanState.COMPLETED)

    def test_cannot_go_backwards(self):
        """Cannot transition from a later state to an earlier state."""
        self.sm.transition(ScanState.QUEUED, ScanState.VALIDATING)
        with pytest.raises(ValueError):
            self.sm.transition(ScanState.VALIDATING, ScanState.QUEUED)

    def test_terminal_states_no_outgoing(self):
        """Terminal states (completed, failed, cancelled, rejected) have no outgoing transitions."""
        terminal_states = [
            ScanState.COMPLETED,
            ScanState.COMPLETED_WITH_WARNINGS,
            ScanState.FAILED,
            ScanState.CANCELLED,
            ScanState.REJECTED,
        ]
        for state in terminal_states:
            assert self.sm.valid_next_states(state) == set()

    def test_valid_next_states(self):
        """Valid next states from QUEUED should include VALIDATING, CANCELLED, REJECTED."""
        next_states = self.sm.valid_next_states(ScanState.QUEUED)
        assert ScanState.VALIDATING in next_states
        assert ScanState.CANCELLED in next_states
        assert ScanState.REJECTED in next_states
        assert ScanState.COMPLETED not in next_states

    def test_transition_history(self):
        """Transition history should record all transitions."""
        self.sm.transition(ScanState.QUEUED, ScanState.VALIDATING)
        self.sm.transition(ScanState.VALIDATING, ScanState.DISCOVERING)
        history = self.sm.get_transition_history()
        assert len(history) == 2
        assert all(hasattr(t, 'timestamp') for t in history)
        assert all(hasattr(t, 'from_state') for t in history)
        assert all(hasattr(t, 'to_state') for t in history)