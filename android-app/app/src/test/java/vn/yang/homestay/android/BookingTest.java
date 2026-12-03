package vn.yang.homestay.android;

import static org.junit.Assert.*;
import java.time.LocalDate;
import org.junit.Test;

public class BookingTest {
    private final LocalDate today=LocalDate.of(2026,12,3);
    @Test public void acceptsCheckoutExclusiveAcrossYearAndLeapDay() {
        new BookingDraft(1,"2026-12-31","2027-01-02",2,"").validate(2,today);
        new BookingDraft(1,"2028-02-28","2028-03-01",1,"").validate(2,today);
    }
    @Test public void rejectsInvalidDatesPastCapacityAndLongStay() {
        for(BookingDraft d:new BookingDraft[]{
            new BookingDraft(1,"2027-02-29","2027-03-02",1,""),
            new BookingDraft(1,"2026-12-02","2026-12-05",1,""),
            new BookingDraft(1,"2026-12-05","2026-12-05",1,""),
            new BookingDraft(1,"2026-12-05","2026-12-06",3,""),
            new BookingDraft(1,"2026-12-05","2027-02-06",1,"")}) {
            assertThrows(IllegalArgumentException.class,()->d.validate(2,today));
        }
    }
    @Test public void gatePreventsDoubleTapAndRetryAfterUncertainResult() {
        BookingGate gate=new BookingGate(); assertFalse(gate.begin());
        gate.quoted(); assertTrue(gate.begin()); assertFalse(gate.begin());
        gate.uncertain(); gate.reset(); gate.quoted(); assertFalse(gate.begin());
        gate.reconciled(); gate.quoted(); assertTrue(gate.begin());
        gate.succeeded(); assertFalse(gate.begin());
    }
}
