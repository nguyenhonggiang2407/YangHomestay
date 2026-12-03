package vn.yang.homestay.android;

import static org.junit.Assert.*;
import android.os.Looper;
import java.net.InetAddress;
import okhttp3.mockwebserver.MockResponse;
import okhttp3.mockwebserver.MockWebServer;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class) @Config(sdk=35)
public class MainModelTest {
    private MockWebServer server;
    private MainModel model;
    @Before public void start() throws Exception {
        server=new MockWebServer();server.start(InetAddress.getByName("127.0.0.1"),0);
        model=new MainModel(new ApiClient("http://127.0.0.1:"+server.getPort()+"/backend/customer-api.php",true));
        model.authenticated=true;
        model.unit=new JSONObject("{\"id\":1,\"max_guests\":2}");
        java.time.LocalDate day=java.time.LocalDate.now(BookingDraft.HANOI).plusDays(1);
        model.draft=new BookingDraft(1,day.toString(),day.plusDays(1).toString(),1,"");
        model.quote=new JSONObject("{\"total_amount\":850000}");model.gate.quoted();
    }
    @After public void stop() throws Exception { model.onCleared();server.shutdown(); }
    private void reply(int status,String data) { server.enqueue(new MockResponse().setResponseCode(status).setHeader("Content-Type","application/json").setBody(data)); }
    private void csrf() { reply(200,"{\"success\":true,\"data\":{\"token\":\"fixture-csrf\"}}"); }
    private void waitForModel() throws Exception {
        long end=System.nanoTime()+10_000_000_000L;
        while(model.busy&&System.nanoTime()<end) { Shadows.shadowOf(Looper.getMainLooper()).idle();Thread.sleep(10); }
        Shadows.shadowOf(Looper.getMainLooper()).idle();assertFalse("background request completed",model.busy);
    }
    @Test public void definiteBookingRejectionRequiresNewQuoteInsteadOfDeadSubmitButton() throws Exception {
        csrf();reply(419,"{\"success\":false,\"message\":\"Expired\"}");
        model.book();model.book();waitForModel();
        assertNull(model.quote);assertEquals(BookingGate.State.EMPTY,model.gate.state());
        assertEquals(2,server.getRequestCount());
        reply(200,"{\"success\":true,\"data\":{\"available\":true}}");
        reply(200,"{\"success\":true,\"data\":{\"total_amount\":850000}}");
        model.quote(model.draft);waitForModel();assertEquals(BookingGate.State.QUOTED,model.gate.state());
    }
    @Test public void ambiguousBookingFailureCannotReplayUntilHistoryReadSucceeds() throws Exception {
        csrf();reply(503,"{\"success\":false,\"message\":\"Temporary error\"}");
        model.book();waitForModel();model.book();
        assertEquals(BookingGate.State.UNCERTAIN,model.gate.state());assertEquals(2,server.getRequestCount());
        reply(200,"{\"success\":true,\"data\":[]}");
        model.history();waitForModel();assertEquals(BookingGate.State.EMPTY,model.gate.state());
    }
    @Test public void editedSearchDraftDoesNotChangeSubmittedPaginationCriteria() throws Exception {
        String result="{\"success\":true,\"data\":{\"items\":[],\"pagination\":{\"total_pages\":2}}}";
        reply(200,result);model.search("Studio","Tây Hồ",false);waitForModel();
        model.queryDraft="New unsent query";
        reply(200,result);model.search(model.query,model.district,true);waitForModel();
        assertTrue(server.takeRequest().getPath().contains("search=Studio"));
        String next=server.takeRequest().getPath();assertTrue(next.contains("search=Studio"));assertTrue(next.contains("page=2"));
        assertEquals("New unsent query",model.queryDraft);
    }
}
