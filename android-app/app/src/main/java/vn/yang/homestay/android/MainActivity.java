package vn.yang.homestay.android;

import android.app.DatePickerDialog;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.Spinner;
import android.widget.TextView;
import androidx.appcompat.app.AlertDialog;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.lifecycle.ViewModelProvider;
import java.text.NumberFormat;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/** Native Android views, with lifecycle-retained state. No WebView. */
public final class MainActivity extends AppCompatActivity {
    private static final int INK = Color.rgb(40,51,35), OLIVE = Color.rgb(61,73,55);
    private static final String[] DISTRICTS = {"Tất cả khu vực","Hoàn Kiếm","Ba Đình","Tây Hồ","Đống Đa","Cầu Giấy"};
    private MainModel model;
    private LinearLayout content;
    private Images images;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        setContentView(R.layout.activity_main);
        model = new ViewModelProvider(this,((YangApplication)getApplication()).modelFactory).get(MainModel.class);
        images = new Images(); content = findViewById(R.id.content);
        ViewCompat.setOnApplyWindowInsetsListener(findViewById(R.id.root),(v,insets) -> {
            var bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.ime());
            v.setPadding(bars.left,bars.top,bars.right,bars.bottom); return insets;
        });
        ((TextView)findViewById(R.id.environment)).setText(BuildConfig.BACKEND_LABEL);
        model.changed.observe(this,version -> render());
        if (!model.loaded && !model.busy) model.search("","",false);
    }

    private void render() {
        content.removeAllViews();
        findViewById(R.id.progress).setVisibility(model.busy ? View.VISIBLE : View.INVISIBLE);
        LinearLayout nav = findViewById(R.id.navigation); nav.removeAllViews();
        nav(nav,"Khám phá",model::home); nav(nav,"Yêu thích",model::favorites);
        nav(nav,"Đơn đặt",model::history); nav(nav,"Tài khoản",model::loginScreen);
        label(content,"BẢN TRẢI NGHIỆM PORTFOLIO",11,true);
        label(content,"Ảnh stock và dữ liệu demo. Yêu cầu đặt chỗ không phải giao dịch lưu trú thật.",12,false);
        if (!model.message.isEmpty()) {
            TextView message = label(content,model.message,15,true);
            message.setTextColor(Color.rgb(132,53,37)); message.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        }
        if (model.busy) label(content,"Đang tải dữ liệu… Máy chủ demo có thể cần thêm thời gian.",14,false);
        switch (model.screen) {
            case SEARCH: search(); break;
            case DETAIL: detail(); break;
            case FAVORITES: favoriteList(); break;
            case LOGIN: account(); break;
            case BOOKINGS: history(); break;
        }
    }

    private void search() {
        label(content,"Một góc Hà Nội,\nmột cảm giác như nhà.",29,true);
        EditText query = field(content,"Tên căn hoặc từ khóa",model.queryDraft,InputType.TYPE_CLASS_TEXT);
        watch(query,() -> model.queryDraft=query.getText().toString());
        Spinner area = spinner(content,"Khu vực",DISTRICTS);
        for (int i=1;i<DISTRICTS.length;i++) if (DISTRICTS[i].equals(model.districtDraft)) area.setSelection(i);
        area.setOnItemSelectedListener(new android.widget.AdapterView.OnItemSelectedListener() {
            @Override public void onItemSelected(android.widget.AdapterView<?> p,View v,int position,long id) { model.districtDraft=position==0 ? "" : DISTRICTS[position]; }
            @Override public void onNothingSelected(android.widget.AdapterView<?> p) { }
        });
        button(content,"Tìm homestay",() -> model.search(query.getText().toString(),area.getSelectedItemPosition()==0 ? "" : area.getSelectedItem().toString(),false));
        label(content,"Không gian dành cho chuyến đi của bạn",21,true);
        if (model.units.isEmpty() && !model.busy && model.loaded) label(content,"Không có căn phù hợp. Hãy đổi bộ lọc.",16,false);
        for (JSONObject unit : model.units) card(content,unit,false);
        if (model.page < model.totalPages) button(content,"Xem thêm căn",() -> model.search(model.query,model.district,true));
    }

    private void favoriteList() {
        label(content,"Những căn đã lưu",27,true);
        label(content,"Yêu thích được lưu trong tài khoản, dùng chung với website của môi trường này.",14,false);
        button(content,"Tải lại yêu thích",model::favorites);
        if (model.favorites.isEmpty() && !model.busy) label(content,"Chưa có căn đã lưu.",16,false);
        for (JSONObject unit : model.favorites) card(content,unit,true);
    }

    private void card(LinearLayout parent, JSONObject unit, boolean removable) {
        LinearLayout box = panel(parent);
        JSONObject cover = unit.optJSONObject("cover_image");
        if (cover != null) photo(box,cover,192);
        label(box,unit.optString("name"),21,true);
        JSONObject property = unit.optJSONObject("property");
        label(box,(property==null ? "Hà Nội" : property.optString("district","Hà Nội")) + " · " + unit.optInt("max_guests") + " khách",14,false);
        label(box,money(unit.optLong("base_price")) + " / đêm",18,true);
        button(box,"Xem căn",() -> model.detail(unit.optLong("id")));
        if (removable) button(box,"Bỏ lưu căn này",() -> model.favorite(unit.optLong("id"),true));
    }

    private void detail() {
        button(content,"← Về danh sách",model::home);
        JSONObject unit = model.unit;
        if (unit == null) { if (!model.busy) button(content,"Tải lại chi tiết",() -> model.detail(model.selectedId)); return; }
        label(content,unit.optString("name"),28,true);
        JSONObject property = unit.optJSONObject("property");
        label(content,property==null ? "Hà Nội" : property.optString("district") + ", Hà Nội",15,false);
        JSONArray gallery = unit.optJSONArray("gallery");
        if (gallery != null && gallery.length()>0) {
            HorizontalScrollView scroll = new HorizontalScrollView(this);
            scroll.setContentDescription("Bộ ảnh căn, vuốt ngang để xem thêm");
            LinearLayout row = new LinearLayout(this); row.setOrientation(LinearLayout.HORIZONTAL);
            scroll.addView(row); content.addView(scroll);
            for (int i=0;i<gallery.length();i++) {
                JSONObject item = gallery.optJSONObject(i); if(item==null) continue;
                ImageView image = photo(row,item,240);
                image.getLayoutParams().width = dp(285);
                image.setOnClickListener(v -> new AlertDialog.Builder(this)
                    .setTitle(item.optString("caption","Ảnh demo"))
                    .setView(largePhoto(item)).setPositiveButton("Đóng",null).show());
            }
        }
        label(content,unit.optInt("max_guests")+" khách · "+unit.optInt("bedrooms")+" phòng ngủ · "+unit.optInt("beds")+" giường",16,true);
        label(content,unit.optString("description",unit.optString("short_description")),16,false);
        JSONArray amenities = unit.optJSONArray("amenities");
        if (amenities != null) {
            StringBuilder names = new StringBuilder();
            for(int i=0;i<amenities.length();i++) {
                JSONObject a = amenities.optJSONObject(i);
                if(a!=null) names.append("• ").append(a.optString("name")).append('\n');
            }
            label(content,"Tiện nghi",20,true); label(content,names.toString().trim(),15,false);
        }
        label(content,"Nội quy",20,true); label(content,unit.optString("house_rules","Xem thông tin căn trước khi đặt."),15,false);
        button(content,"Lưu vào yêu thích",() -> model.favorite(unit.optLong("id"),false));
        bookingForm(unit);
    }

    private void bookingForm(JSONObject unit) {
        LinearLayout box = panel(content);
        label(box,"Lên kế hoạch lưu trú",23,true);
        label(box,money(unit.optLong("base_price"))+" / đêm · tổng giá lấy từ máy chủ",15,false);
        if (model.gate.state()==BookingGate.State.UNCERTAIN) {
            label(box,"Cần kiểm tra đơn vừa gửi trước khi tạo yêu cầu mới.",16,true);
            button(box,"Kiểm tra Đơn đặt",model::history); return;
        }
        if (model.gate.state()==BookingGate.State.SUCCEEDED) {
            button(box,"Xem Đơn đặt",model::history); return;
        }
        BookingDraft d = model.draft;
        if (d == null) return;
        if (model.quote != null) {
            label(box,d.checkIn + " → " + d.checkOut + " · " + d.guests + " khách",16,true);
            JSONObject q = model.quote;
            JSONArray nights = q.optJSONArray("nights");
            if (nights!=null) for(int i=0;i<nights.length();i++) {
                JSONObject n=nights.optJSONObject(i);
                if(n!=null) label(box,n.optString("date")+" · "+money(n.optLong("rate")),14,false);
            }
            label(box,"Tiền phòng: "+money(q.optLong("subtotal"))+"\nPhí dọn dẹp: "+money(q.optLong("cleaning_fee"))+"\nGiảm giá: "+money(q.optLong("discount_amount")),15,false);
            label(box,"Tổng dự kiến: "+money(q.optLong("total_amount")),22,true);
            label(box,"Giá và phòng trống được máy chủ kiểm tra lại khi gửi yêu cầu. Không thu tiền trong ứng dụng.",13,false);
            button(box,"Đổi ngày / số khách",model::editDates);
            button(box,model.authenticated ? "Gửi yêu cầu đặt chỗ" : "Đăng nhập để đặt chỗ",() -> {
                if (!model.authenticated) { model.loginScreen(); return; }
                new AlertDialog.Builder(this).setTitle("Gửi yêu cầu đặt chỗ?")
                    .setMessage(unit.optString("name")+"\n"+d.checkIn+" → "+d.checkOut+"\n"+money(q.optLong("total_amount"))+"\nĐây là bản demo portfolio.")
                    .setNegativeButton("Quay lại",null).setPositiveButton("Gửi yêu cầu",(dialog,which) -> model.book()).show();
            });
            return;
        }
        Button start = dateButton(box,"Nhận phòng",d.checkIn);
        Button end = dateButton(box,"Trả phòng",d.checkOut);
        String[] guests = new String[Math.max(1,Math.min(20,unit.optInt("max_guests",1)))];
        for (int i=0;i<guests.length;i++) guests[i]=String.valueOf(i+1);
        Spinner count = spinner(box,"Số khách (người lớn)",guests);
        count.setSelection(Math.min(guests.length-1,Math.max(0,d.guests-1)));
        EditText promo = field(box,"Mã ưu đãi (nếu có)",d.promotion,InputType.TYPE_CLASS_TEXT);
        watch(promo,() -> {
            BookingDraft current=model.draft;
            model.draft=new BookingDraft(current.unitId,current.checkIn,current.checkOut,current.guests,promo.getText().toString());
        });
        count.setOnItemSelectedListener(new android.widget.AdapterView.OnItemSelectedListener() {
            @Override public void onItemSelected(android.widget.AdapterView<?> p,View v,int position,long id) {
                BookingDraft current=model.draft;
                model.draft=new BookingDraft(current.unitId,current.checkIn,current.checkOut,position+1,current.promotion);
            }
            @Override public void onNothingSelected(android.widget.AdapterView<?> p) { }
        });
        label(box,"Hiện hỗ trợ 1–30 đêm, khách người lớn; ngày theo giờ Hà Nội.",12,false);
        button(box,"Kiểm tra phòng và tính giá",() -> model.quote(new BookingDraft(unit.optLong("id"),
            String.valueOf(start.getTag()),String.valueOf(end.getTag()),count.getSelectedItemPosition()+1,promo.getText().toString())));
    }

    private void account() {
        label(content,model.authenticated ? "Xin chào, "+model.customer : "Đăng nhập tài khoản",27,true);
        if(model.authenticated) { button(content,"Đăng xuất",model::logout); return; }
        label(content,"Dùng tài khoản khách hàng của đúng môi trường hiển thị ở đầu trang. Phiên chỉ giữ trong bộ nhớ; mật khẩu không được lưu.",14,false);
        EditText email=field(content,"Email","",InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS);
        EditText password=field(content,"Mật khẩu","",InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);
        password.setSaveEnabled(false); password.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        button(content,"Đăng nhập",() -> { String secret=password.getText().toString(); password.setText(""); model.login(email.getText().toString(),secret); });
        label(content,"Bản đầu chưa có đăng ký trong app. Bạn có thể đăng ký tài khoản thử trên website rồi quay lại.",13,false);
    }

    private void history() {
        label(content,"Đơn đặt của bạn",27,true);
        label(content,"Trạng thái trả về từ máy chủ; chỉ xem các đơn của phiên đăng nhập hiện tại.",14,false);
        button(content,"Tải lại Đơn đặt",model::history);
        if(model.bookings.isEmpty()&&!model.busy) label(content,"Chưa có đơn đặt.",16,false);
        for(JSONObject booking:model.bookings) {
            LinearLayout box=panel(content);
            label(box,booking.optString("booking_reference","Đơn #"+booking.optLong("id")),20,true);
            JSONObject u=booking.optJSONObject("unit");
            if(u!=null) label(box,u.optString("name"),17,true);
            label(box,booking.optString("check_in")+" → "+booking.optString("check_out"),15,false);
            label(box,"Trạng thái: "+status(booking.optString("status")),16,true);
            label(box,money(booking.optLong("total_amount")),18,true);
        }
    }

    private Button dateButton(LinearLayout parent,String title,String date) {
        Button b=button(parent,title+": "+(date.isEmpty()?"Chọn ngày":date),() -> {});
        b.setTag(date);
        b.setOnClickListener(v -> {
            LocalDate selected;
            try { selected=LocalDate.parse(String.valueOf(b.getTag())); } catch(Exception e) { selected=LocalDate.now(BookingDraft.HANOI); }
            DatePickerDialog dialog=new DatePickerDialog(this,(picker,y,m,d) -> {
                String value=LocalDate.of(y,m+1,d).toString(); b.setTag(value); b.setText(getString(R.string.date_choice,title,value));
                BookingDraft current=model.draft;
                if(current!=null) model.draft=new BookingDraft(current.unitId,
                    title.equals("Nhận phòng")?value:current.checkIn,
                    title.equals("Trả phòng")?value:current.checkOut,current.guests,current.promotion);
            },selected.getYear(),selected.getMonthValue()-1,selected.getDayOfMonth());
            dialog.show();
        });
        b.setContentDescription(title);
        return b;
    }

    private void watch(EditText field,Runnable changed) {
        field.addTextChangedListener(new android.text.TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s,int start,int count,int after) { }
            @Override public void onTextChanged(CharSequence s,int start,int before,int count) { changed.run(); }
            @Override public void afterTextChanged(android.text.Editable e) { }
        });
    }

    private ImageView photo(LinearLayout parent,JSONObject image,int height) {
        ImageView v=new ImageView(this); v.setScaleType(ImageView.ScaleType.CENTER_CROP);
        v.setBackgroundColor(Color.rgb(225,227,216));
        v.setContentDescription(image.optString("caption","Ảnh homestay demo"));
        LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,dp(height)); p.bottomMargin=dp(10); v.setLayoutParams(p); parent.addView(v);
        try { images.load(v,model.api.asset(image.optString("image_url"))); } catch(IllegalArgumentException ignored) { v.setContentDescription("Ảnh chưa có hoặc không được hỗ trợ"); }
        return v;
    }
    private ImageView largePhoto(JSONObject image) { LinearLayout temporary=new LinearLayout(this); ImageView v=photo(temporary,image,340); temporary.removeView(v); v.setScaleType(ImageView.ScaleType.FIT_CENTER); return v; }
    private LinearLayout panel(LinearLayout parent) {
        LinearLayout box=new LinearLayout(this); box.setOrientation(LinearLayout.VERTICAL); box.setPadding(dp(16),dp(16),dp(16),dp(16));
        GradientDrawable bg=new GradientDrawable(); bg.setColor(Color.WHITE); bg.setCornerRadius(dp(18)); bg.setStroke(dp(1),Color.rgb(222,224,214)); box.setBackground(bg);
        LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2); p.topMargin=dp(18); p.bottomMargin=dp(8); box.setLayoutParams(p); parent.addView(box); return box;
    }
    private TextView label(LinearLayout parent,String value,int size,boolean bold) {
        TextView t=new TextView(this); t.setText(value); t.setTextSize(size); t.setTextColor(INK); t.setLineSpacing(dp(3),1);
        if(bold)t.setTypeface(Typeface.DEFAULT,Typeface.BOLD);
        t.setPadding(0,dp(8),0,dp(8)); parent.addView(t,new LinearLayout.LayoutParams(-1,-2)); return t;
    }
    private EditText field(LinearLayout parent,String title,String value,int type) {
        label(parent,title,14,true); EditText e=new EditText(this); e.setInputType(type); e.setSingleLine(true); e.setText(value); e.setTextSize(16);
        e.setContentDescription(title); e.setHint(title); e.setEnabled(!model.busy); e.setMinHeight(dp(48)); parent.addView(e,new LinearLayout.LayoutParams(-1,-2)); return e;
    }
    private Spinner spinner(LinearLayout parent,String title,String[] options) {
        label(parent,title,14,true); Spinner s=new Spinner(this); s.setContentDescription(title); s.setMinimumHeight(dp(48));
        ArrayAdapter<String> a=new ArrayAdapter<>(this,android.R.layout.simple_spinner_item,options); a.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item); s.setAdapter(a); s.setEnabled(!model.busy); parent.addView(s,new LinearLayout.LayoutParams(-1,-2)); return s;
    }
    private Button button(LinearLayout parent,String title,Runnable action) {
        Button b=new Button(this); b.setText(title); b.setAllCaps(false); b.setTextSize(15); b.setMinHeight(dp(48)); b.setTextColor(OLIVE); b.setEnabled(!model.busy); b.setOnClickListener(v -> action.run()); parent.addView(b,new LinearLayout.LayoutParams(-1,-2)); return b;
    }
    private void nav(LinearLayout parent,String title,Runnable action) {
        Button b=button(parent,title,action); b.setTextSize(11); b.setMinWidth(0); b.setMinimumWidth(0); b.setPadding(dp(2),dp(4),dp(2),dp(4)); b.setLayoutParams(new LinearLayout.LayoutParams(0,-2,1));
    }
    static String money(long amount) { return NumberFormat.getIntegerInstance(Locale.forLanguageTag("vi-VN")).format(amount)+" ₫"; }
    static String status(String value) {
        switch(value) { case "pending":return "Chờ xác nhận"; case "confirmed":return "Đã xác nhận"; case "checkin":return "Đang lưu trú"; case "checkout":return "Đã trả phòng"; case "cancelled":return "Đã hủy"; default:return value; }
    }
    private int dp(int value) { return Math.round(value*getResources().getDisplayMetrics().density); }
    @Override protected void onDestroy() { if(images!=null) images.close(); super.onDestroy(); }
}
