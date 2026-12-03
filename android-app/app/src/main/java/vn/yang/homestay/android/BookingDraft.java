package vn.yang.homestay.android;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import org.json.JSONException;
import org.json.JSONObject;

/** Client validation improves feedback; the server remains authoritative. */
public final class BookingDraft {
    public static final ZoneId HANOI = ZoneId.of("Asia/Ho_Chi_Minh");
    public final long unitId;
    public final String checkIn, checkOut, promotion;
    public final int guests;

    public BookingDraft(long unitId, String checkIn, String checkOut, int guests, String promotion) {
        this.unitId = unitId; this.checkIn = checkIn; this.checkOut = checkOut;
        this.guests = guests; this.promotion = promotion.trim();
    }

    public void validate(int capacity, LocalDate today) {
        LocalDate start, end;
        try { start = LocalDate.parse(checkIn); end = LocalDate.parse(checkOut); }
        catch (RuntimeException e) { throw new IllegalArgumentException("Vui lòng chọn đủ ngày nhận và trả phòng."); }
        if (unitId < 1 || start.isBefore(today) || !end.isAfter(start))
            throw new IllegalArgumentException("Ngày nhận phải từ hôm nay; ngày trả phải sau ngày nhận.");
        if (ChronoUnit.DAYS.between(start, end) > 30)
            throw new IllegalArgumentException("Ứng dụng hỗ trợ tối đa 30 đêm mỗi yêu cầu.");
        if (guests < 1 || guests > capacity)
            throw new IllegalArgumentException("Số khách vượt sức chứa của căn.");
    }

    public JSONObject payload() throws JSONException {
        return new JSONObject().put("unit_id", unitId).put("check_in", checkIn)
            .put("check_out", checkOut).put("adults", guests).put("children", 0)
            .put("promotion_code", promotion);
    }
}
