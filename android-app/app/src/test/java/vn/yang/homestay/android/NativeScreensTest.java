package vn.yang.homestay.android;

import static org.junit.Assert.*;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;
import androidx.annotation.NonNull;
import androidx.lifecycle.ViewModel;
import androidx.lifecycle.ViewModelProvider;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

/** All data are isolated fixtures. Activity creation cannot call a production API. */
@RunWith(RobolectricTestRunner.class) @Config(sdk={26,35})
public class NativeScreensTest {
    private MainModel model;
    private int modelsCreated;
    @Before public void setup() throws Exception {
        model=new MainModel(new ApiClient("https://example.invalid/backend/customer-api.php"));
        model.loaded=true;
        ((YangApplication)RuntimeEnvironment.getApplication()).modelFactory=new ViewModelProvider.Factory() {
            @NonNull @Override public <T extends ViewModel> T create(@NonNull Class<T> type) { modelsCreated++;return type.cast(model); }
        };
    }
    @Test public void rendersNativeCatalogWithServerFields() throws Exception {
        model.units.add(new JSONObject("{\"id\":1,\"name\":\"Fixture Studio\",\"base_price\":850000,\"max_guests\":2,\"property\":{\"district\":\"Hoàn Kiếm\"}}"));
        try(var controller=Robolectric.buildActivity(MainActivity.class).setup()) {
            String text=allText(controller.get().findViewById(R.id.content));
            assertTrue(text.contains("Fixture Studio")); assertTrue(text.contains("850.000 ₫"));
            assertTrue(text.contains("Hoàn Kiếm"));
        }
    }
    @Test public void quoteAndUncertainBookingRenderDifferentActions() throws Exception {
        model.screen=MainModel.Screen.DETAIL; model.authenticated=true;
        model.unit=new JSONObject("{\"id\":1,\"name\":\"Fixture Studio\",\"max_guests\":2}");
        model.draft=new BookingDraft(1,"2027-01-02","2027-01-04",2,"");
        model.quote=new JSONObject("{\"total_amount\":1800000,\"subtotal\":1700000,\"cleaning_fee\":100000,\"discount_amount\":0}");
        model.gate.quoted();
        try(var controller=Robolectric.buildActivity(MainActivity.class).setup()) {
            String text=allText(controller.get().findViewById(R.id.content));
            assertTrue(text.contains("1.800.000 ₫")); assertTrue(text.contains("Gửi yêu cầu đặt chỗ"));
            model.gate.begin(); model.gate.uncertain(); model.changed.setValue(1);
            text=allText(controller.get().findViewById(R.id.content));
            assertFalse(text.contains("Gửi yêu cầu đặt chỗ")); assertTrue(text.contains("Kiểm tra Đơn đặt"));
        }
    }
    @Test public void activityRecreationKeepsDraftAndModel() throws Exception {
        model.queryDraft="Từ khóa chưa gửi";
        try(var controller=Robolectric.buildActivity(MainActivity.class).setup()) {
            controller.recreate();
            assertEquals(1,modelsCreated);
            assertTrue(allText(controller.get().findViewById(R.id.content)).contains("Từ khóa chưa gửi"));
        }
    }
    private String allText(View view) {
        StringBuilder s=new StringBuilder();
        if(view instanceof TextView)s.append(((TextView)view).getText()).append('\n');
        if(view instanceof ViewGroup)for(int i=0;i<((ViewGroup)view).getChildCount();i++)s.append(allText(((ViewGroup)view).getChildAt(i)));
        return s.toString();
    }
}
