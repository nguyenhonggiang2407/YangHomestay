package vn.yang.homestay.android;

/** Guards one booking attempt per quote, including ambiguous network failures. */
public final class BookingGate {
    public enum State { EMPTY, QUOTED, SENDING, SUCCEEDED, UNCERTAIN }
    private State state = State.EMPTY;
    public State state() { return state; }
    public void quoted() { if (state != State.SENDING && state != State.UNCERTAIN) state = State.QUOTED; }
    public boolean begin() {
        if (state != State.QUOTED) return false;
        state = State.SENDING; return true;
    }
    public void succeeded() { state = State.SUCCEEDED; }
    public void rejected() { state = State.EMPTY; }
    public void uncertain() { state = State.UNCERTAIN; }
    public void reset() { if (state != State.SENDING && state != State.UNCERTAIN) state = State.EMPTY; }
    // Called only after the booking history has successfully been refreshed.
    public void reconciled() { if (state == State.UNCERTAIN) state = State.EMPTY; }
}
