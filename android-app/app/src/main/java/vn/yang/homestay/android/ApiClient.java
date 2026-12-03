package vn.yang.homestay.android;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.CookieManager;
import java.net.CookiePolicy;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONException;
import org.json.JSONObject;

/** Dedicated, in-memory cookies. Never changes the process-wide CookieHandler. */
public final class ApiClient {
    private final URI endpoint;
    private final CookieManager cookies = new CookieManager(null, CookiePolicy.ACCEPT_ORIGINAL_SERVER);
    private String csrf;

    public static final class ApiException extends Exception {
        public final int status;
        public ApiException(int status, String message) { super(message); this.status = status; }
    }

    public ApiClient(String url) { this(url, false); }

    // HTTP is available only to isolated loopback tests, never app configuration.
    ApiClient(String url, boolean loopbackTest) {
        endpoint = URI.create(url);
        boolean local = loopbackTest && "http".equals(endpoint.getScheme())
            && ("127.0.0.1".equals(endpoint.getHost()) || "localhost".equals(endpoint.getHost()));
        if ((!"https".equals(endpoint.getScheme()) && !local) || endpoint.getHost() == null
                || endpoint.getUserInfo() != null || endpoint.getQuery() != null || endpoint.getFragment() != null)
            throw new IllegalArgumentException("API endpoint must use HTTPS without credentials or query.");
    }

    public synchronized JSONObject get(String action, Map<String, String> params) throws Exception {
        return send("GET", action, params, null);
    }

    public synchronized JSONObject post(String action, JSONObject body) throws Exception {
        if (csrf == null) {
            csrf = send("GET", "get-csrf", Map.of(), null).getJSONObject("data").getString("token");
            if (csrf.isBlank()) throw new ApiException(419, "Không lấy được phiên bảo mật. Vui lòng thử lại.");
        }
        // A mutation is attempted once. In particular, never replay create-booking.
        return send("POST", action, Map.of(), body);
    }

    public synchronized void clearSession() { csrf = null; cookies.getCookieStore().removeAll(); }

    private JSONObject send(String method, String action, Map<String, String> params, JSONObject body) throws Exception {
        StringBuilder query = new StringBuilder("?action=").append(encode(action));
        for (Map.Entry<String, String> e : params.entrySet())
            if (e.getValue() != null && !e.getValue().isEmpty())
                query.append('&').append(encode(e.getKey())).append('=').append(encode(e.getValue()));
        URI target = URI.create(endpoint + query.toString());
        HttpURLConnection connection = (HttpURLConnection) target.toURL().openConnection();
        connection.setConnectTimeout(10_000); connection.setReadTimeout(45_000);
        connection.setInstanceFollowRedirects(false);
        connection.setRequestMethod(method);
        connection.setRequestProperty("Accept", "application/json");
        for (Map.Entry<String, List<String>> h : cookies.get(target, Map.of()).entrySet())
            if (!h.getValue().isEmpty()) connection.setRequestProperty(h.getKey(), String.join("; ", h.getValue()));
        try {
            if (body != null) {
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                connection.setRequestProperty("X-CSRF-Token", csrf);
                byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
                connection.setFixedLengthStreamingMode(bytes.length);
                try (var out = connection.getOutputStream()) { out.write(bytes); }
            }
            int status = connection.getResponseCode();
            cookies.put(target, connection.getHeaderFields());
            if (status == 419) csrf = null;
            if (status >= 300 && status < 400) throw new ApiException(status, "Máy chủ chuyển hướng ngoài API. Vui lòng thử lại sau.");
            InputStream stream = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
            if (stream == null) throw new ApiException(status, "Máy chủ không trả dữ liệu.");
            JSONObject result;
            try (stream) { result = new JSONObject(new String(readLimited(stream, 2_000_000), StandardCharsets.UTF_8)); }
            catch (JSONException e) { throw new ApiException(status, "Máy chủ trả dữ liệu không hợp lệ."); }
            if (status >= 400 || !result.optBoolean("success"))
                throw new ApiException(status, result.optString("message", "Không thể xử lý yêu cầu."));
            return result;
        } finally { connection.disconnect(); }
    }

    static byte[] readLimited(InputStream in, int limit) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192]; int n;
        while ((n = in.read(buffer)) != -1) {
            if (out.size() + n > limit) throw new IOException("Response exceeds size limit");
            out.write(buffer, 0, n);
        }
        return out.toByteArray();
    }

    private static String encode(String value) {
        try { return URLEncoder.encode(value, "UTF-8"); }
        catch (java.io.UnsupportedEncodingException impossible) { throw new IllegalStateException(impossible); }
    }

    public URI asset(String path) {
        URI root = endpoint.resolve("/");
        URI url = root.resolve(path);
        if (!"https".equals(url.getScheme()) || !root.getHost().equals(url.getHost())
                || url.getUserInfo() != null) throw new IllegalArgumentException("Image must be on the configured HTTPS host.");
        return url;
    }

    static Map<String, String> params(String... pairs) {
        Map<String, String> out = new LinkedHashMap<>();
        for (int i = 0; i < pairs.length; i += 2) out.put(pairs[i], pairs[i + 1]);
        return out;
    }
}
