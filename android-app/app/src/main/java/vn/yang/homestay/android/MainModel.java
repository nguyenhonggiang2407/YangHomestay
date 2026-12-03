package vn.yang.homestay.android;

import android.os.Handler;
import android.os.Looper;
import androidx.lifecycle.MutableLiveData;
import androidx.lifecycle.ViewModel;
import java.io.IOException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

/** Retains screens/draft/session on rotation. Serial IO also avoids PHP session contention. */
public final class MainModel extends ViewModel {
    public enum Screen { SEARCH, DETAIL, FAVORITES, LOGIN, BOOKINGS }
    public final MutableLiveData<Integer> changed = new MutableLiveData<>(0);
    public final ApiClient api;
    public final BookingGate gate = new BookingGate();
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    private boolean cleared;
    public Screen screen = Screen.SEARCH;
    public boolean busy, authenticated, loaded;
    public String message = "", query = "", district = "", customer = "";
    public String queryDraft = "", districtDraft = "";
    public int page = 1, totalPages;
    public long selectedId;
    public final List<JSONObject> units = new ArrayList<>();
    public final List<JSONObject> favorites = new ArrayList<>();
    public final List<JSONObject> bookings = new ArrayList<>();
    public JSONObject unit, quote;
    public BookingDraft draft;

    public MainModel() { this(new ApiClient(BuildConfig.API_URL)); }
    MainModel(ApiClient api) { this.api = api; }

    private interface Done { void accept(JSONObject result) throws Exception; }
    private void run(Callable<JSONObject> work, Done done, boolean booking) {
        if (busy) return;
        busy = true; message = ""; emit();
        io.execute(() -> {
            try {
                JSONObject result = work.call();
                main.post(() -> {
                    if (cleared) return;
                    busy = false;
                    try { done.accept(result); }
                    catch (Exception e) { message = "Dữ liệu máy chủ chưa đúng định dạng."; }
                    emit();
                });
            } catch (Exception e) {
                main.post(() -> {
                    if (cleared) return;
                    busy = false;
                    if (booking) {
                        // Only validation/conflict/auth rejections have a definite negative outcome.
                        int status = e instanceof ApiClient.ApiException ? ((ApiClient.ApiException)e).status : 0;
                        if (status == 400 || status == 401 || status == 403 || status == 409 || status == 419 || status == 422 || status == 429) { gate.rejected(); quote = null; }
                        else gate.uncertain();
                    }
                    if (e instanceof ApiClient.ApiException) {
                        ApiClient.ApiException failure = (ApiClient.ApiException)e;
                        message = failure.getMessage();
                        if (failure.status == 401) {
                            authenticated = false; customer = "";
                            favorites.clear(); bookings.clear(); screen = Screen.LOGIN;
                        }
                    } else message = e instanceof IOException
                        ? "Kết nối chậm hoặc bị ngắt. Vui lòng thử lại sau." : "Không thể đọc dữ liệu từ máy chủ.";
                    if (booking && gate.state() == BookingGate.State.UNCERTAIN)
                        message = "Chưa xác định được kết quả gửi đơn. Hãy tải Đơn đặt để kiểm tra trước khi gửi lại.";
                    emit();
                });
            }
        });
    }

    public void search(String text, String area, boolean next) {
        if (busy) return;
        query = text.trim(); district = area;
        if (!next) { queryDraft = text; districtDraft = area; }
        screen = Screen.SEARCH;
        int requested = next ? page + 1 : 1;
        run(() -> api.get("units", ApiClient.params("search",query,"district",district,"page",String.valueOf(requested),"limit","12")), r -> {
            JSONObject data = r.getJSONObject("data");
            if (!next) units.clear();
            append(units, data.getJSONArray("items"));
            page = requested;
            totalPages = data.getJSONObject("pagination").optInt("total_pages"); loaded = true;
        }, false);
    }

    public void home() { if (!busy) { screen = Screen.SEARCH; message = ""; emit(); } }
    public void loginScreen() { if (!busy) { screen = Screen.LOGIN; message = ""; emit(); } }

    public void detail(long id) {
        if (busy) return;
        screen = Screen.DETAIL; selectedId = id; unit = null; quote = null;
        // An unresolved booking survives navigation and rotation until history reconciliation.
        gate.reset();
        run(() -> api.get("unit-detail", ApiClient.params("id",String.valueOf(id))), r -> {
            unit = r.getJSONObject("data");
            if (draft == null || draft.unitId != id)
                draft = new BookingDraft(id, "", "", 1, "");
        }, false);
    }

    public void login(String email, String password) {
        if (email.trim().isEmpty() || password.isEmpty()) { message = "Nhập email và mật khẩu."; emit(); return; }
        run(() -> api.post("login", new JSONObject().put("email",email.trim()).put("password",password)), r -> {
            authenticated = true; customer = r.getJSONObject("data").optString("full_name");
            screen = Screen.SEARCH; message = "Đã đăng nhập. Chọn căn để tiếp tục.";
        }, false);
    }

    public void logout() {
        run(() -> api.post("logout", new JSONObject()), r -> {
            api.clearSession(); authenticated = false; customer = "";
            favorites.clear(); bookings.clear(); quote = null; draft = null;
            gate.reset(); screen = Screen.LOGIN; message = "Đã đăng xuất.";
        }, false);
    }

    public void favorites() {
        if (busy) return;
        if (!authenticated) { loginScreen(); return; }
        screen = Screen.FAVORITES;
        run(() -> api.get("favorites", Map.of()), r -> {
            favorites.clear();
            JSONArray rows = r.getJSONArray("data");
            for (int i = 0; i < rows.length(); i++) {
                JSONObject u = rows.getJSONObject(i).optJSONObject("unit");
                if (u != null) favorites.add(u);
            }
        }, false);
    }

    public void favorite(long id, boolean remove) {
        if (!authenticated) { loginScreen(); return; }
        run(() -> api.post(remove ? "remove-favorite" : "add-favorite",new JSONObject().put("unit_id",id)), r -> {
            if (remove) favorites.removeIf(u -> u.optLong("id") == id);
            message = remove ? "Đã bỏ lưu." : "Đã lưu vào tài khoản của bạn.";
        }, false);
    }

    public void history() {
        if (busy) return;
        if (!authenticated) { loginScreen(); return; }
        screen = Screen.BOOKINGS;
        run(() -> api.get("my-bookings",Map.of()), r -> {
            bookings.clear(); append(bookings,r.getJSONArray("data"));
            gate.reconciled();
        }, false);
    }

    public void quote(BookingDraft requested) {
        if (busy || gate.state() == BookingGate.State.UNCERTAIN || unit == null) return;
        draft = requested;
        try { requested.validate(unit.optInt("max_guests",1),LocalDate.now(BookingDraft.HANOI)); }
        catch (IllegalArgumentException e) { message = e.getMessage(); emit(); return; }
        quote = null; gate.reset();
        run(() -> {
            JSONObject a = api.get("availability",ApiClient.params("unit_id",String.valueOf(draft.unitId),"check_in",draft.checkIn,"check_out",draft.checkOut));
            if (!a.getJSONObject("data").optBoolean("available")) throw new ApiClient.ApiException(409,"Căn không còn trống trong những ngày đã chọn.");
            return api.get("booking-quote",ApiClient.params("unit_id",String.valueOf(draft.unitId),"check_in",draft.checkIn,"check_out",draft.checkOut,"guests",String.valueOf(draft.guests),"promotion_code",draft.promotion));
        }, r -> { quote = r.getJSONObject("data"); gate.quoted(); }, false);
    }

    public void editDates() { if (!busy) { quote = null; gate.reset(); emit(); } }

    public void book() {
        if (busy || draft == null || quote == null) return;
        if (!authenticated) { loginScreen(); return; }
        if (!gate.begin()) return;
        run(() -> api.post("create-booking",draft.payload()), r -> {
            gate.succeeded(); quote = null;
            message = "Đã gửi yêu cầu đặt chỗ. Mở Đơn đặt để xem trạng thái máy chủ.";
        }, true);
    }

    private static void append(List<JSONObject> target, JSONArray array) throws Exception {
        for (int i = 0; i < array.length(); i++) target.add(array.getJSONObject(i));
    }
    private void emit() { changed.setValue(changed.getValue() + 1); }
    @Override protected void onCleared() { cleared = true; io.shutdownNow(); main.removeCallbacksAndMessages(null); }
}
