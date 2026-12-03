package vn.yang.homestay.android;

import static org.junit.Assert.*;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import okhttp3.mockwebserver.MockWebServer;
import okhttp3.mockwebserver.MockResponse;
import okhttp3.mockwebserver.RecordedRequest;
import okhttp3.mockwebserver.Dispatcher;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class) @Config(sdk={26,35})
public class ApiClientTest {
    private MockWebServer server;
    private ApiClient api;
    private final List<String> requests=new ArrayList<>();
    private int csrfRequests,posts;
    private volatile String response="{\"success\":true,\"data\":{\"id\":1}}";
    private volatile int status=200;
    @Before public void start() throws Exception {
        server=new MockWebServer();
        server.setDispatcher(new Dispatcher() {
          @Override public MockResponse dispatch(RecordedRequest exchange) {
            String query=exchange.getPath().split("\\?",2)[1];
            String body=exchange.getBody().readUtf8();
            requests.add(exchange.getMethod()+" "+query+" "+body);
            String payload=response; int code=status;
            MockResponse reply=new MockResponse().setHeader("Content-Type","application/json");
            if(query.equals("action=get-csrf")) {
                csrfRequests++; payload="{\"success\":true,\"data\":{\"token\":\"local-test-csrf\"}}"; code=200;
                reply.addHeader("Set-Cookie","PHPSESSID=loopback-only; Path=/; HttpOnly");
            }
            if(exchange.getMethod().equals("POST")) {
                posts++;
                if(!"local-test-csrf".equals(exchange.getHeader("X-CSRF-Token"))
                    || !String.valueOf(exchange.getHeader("Cookie")).contains("loopback-only")) {
                    code=403; payload="{\"success\":false,\"message\":\"Missing test session\"}";
                }
            }
            return reply.setResponseCode(code).setBody(payload);
          }
        });
        server.start(java.net.InetAddress.getByName("127.0.0.1"),0); api=new ApiClient("http://127.0.0.1:"+server.getPort()+"/backend/customer-api.php",true);
    }
    @After public void stop() throws Exception { server.shutdown(); }
    @Test public void sessionCsrfAndMethodsRemainIsolated() throws Exception {
        api.post("login",new JSONObject().put("email","local@example.invalid").put("password","dummy"));
        api.get("units",ApiClient.params("district","Tây Hồ & phố cổ","limit","6"));
        assertEquals(1,csrfRequests); assertEquals(1,posts);
        assertTrue(requests.get(2).contains("district=T%C3%A2y+H%E1%BB%93+%26+ph%E1%BB%91+c%E1%BB%95"));
        assertTrue(requests.get(2).startsWith("GET ")); assertFalse(requests.get(2).contains("dummy"));
    }
    @Test public void csrf419IsNotAutomaticallyReplayedAndRefreshesNextRequest() throws Exception {
        status=419; response="{\"success\":false,\"message\":\"Expired\"}";
        ApiClient.ApiException e=assertThrows(ApiClient.ApiException.class,()->api.post("create-booking",new JSONObject().put("unit_id",1)));
        assertEquals(419,e.status); assertEquals(1,posts); assertEquals(1,csrfRequests);
        status=200; response="{\"success\":true,\"data\":{}}";
        api.post("add-favorite",new JSONObject().put("unit_id",1));
        assertEquals(2,csrfRequests); assertEquals(2,posts);
    }
    @Test public void rejectsHtmlAndConflictWithoutTreatingThemAsSuccess() throws Exception {
        response="<html>upstream error</html>";
        assertThrows(ApiClient.ApiException.class,()->api.get("units",Map.of()));
        response="{\"success\":false,\"message\":\"Không còn phòng\"}"; status=409;
        assertEquals(409,assertThrows(ApiClient.ApiException.class,()->api.get("booking-quote",Map.of())).status);
    }
    @Test public void sessionIsClearedAndHttpProductionEndpointsAreRejected() throws Exception {
        api.post("login",new JSONObject()); api.clearSession(); api.post("login",new JSONObject());
        assertEquals(2,csrfRequests);
        assertThrows(IllegalArgumentException.class,()->new ApiClient("http://example.com/api"));
        assertThrows(IllegalArgumentException.class,()->new ApiClient("https://name:secret@example.com/api"));
        assertThrows(IllegalArgumentException.class,()->new ApiClient("https://example.com/api?key=secret"));
        ApiClient secure=new ApiClient("https://example.com/backend/customer-api.php");
        assertEquals("https://example.com/assets/demo.jpg",secure.asset("assets/demo.jpg").toString());
        assertThrows(IllegalArgumentException.class,()->secure.asset("https://other.example/image.jpg"));
    }
    @Test public void boundedResponsePreventsUnboundedAllocation() {
        assertThrows(java.io.IOException.class,()->ApiClient.readLimited(new ByteArrayInputStream(new byte[101]),100));
    }
}
