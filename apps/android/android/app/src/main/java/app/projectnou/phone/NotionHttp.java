package app.projectnou.phone;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONException;
import org.json.JSONObject;

/** The only place the token is sent: https to api.notion.com, with no redirects. Nothing here is logged. */
final class NotionHttp implements Notion.Api {
    private static final String API = "https://api.notion.com/v1";
    private static final String VERSION = "2026-03-11";
    private static final int MAX_REPLY = 4_000_000;
    private final String token;

    NotionHttp(String token) { this.token = token; }

    @Override
    public JSONObject call(String path, JSONObject body) throws Notion.Fail {
        for (int attempt = 0; attempt < 3; attempt++) {
            HttpsURLConnection connection = null;
            try {
                connection = (HttpsURLConnection) new URL(API + path).openConnection();
                connection.setInstanceFollowRedirects(false);
                connection.setConnectTimeout(20_000);
                connection.setReadTimeout(20_000);
                connection.setRequestProperty("Authorization", "Bearer " + token);
                connection.setRequestProperty("Notion-Version", VERSION);
                if (body != null) {
                    connection.setRequestMethod("POST");
                    connection.setDoOutput(true);
                    connection.setRequestProperty("Content-Type", "application/json");
                    try (OutputStream out = connection.getOutputStream()) { out.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
                }
                int status = connection.getResponseCode();
                if (status == 429 && attempt < 2) {
                    pause(connection.getHeaderField("Retry-After"));
                    continue;
                }
                if (status == 200) {
                    try (InputStream in = connection.getInputStream()) { return new JSONObject(read(in)); }
                }
                if (status == 401) throw new Notion.Fail("auth", "Notion refused the token. Paste it again in the deck's Notion settings.");
                if (status == 403 || status == 404) throw new Notion.Fail("access", "Notion cannot show that database to this token. In Notion, share the database with your integration and check it can read content.");
                if (status == 429 || status >= 500) throw new Notion.Fail("busy", "Notion is busy. Try again in a minute.");
                throw new Notion.Fail("other", "Notion answered with error " + status);
            } catch (JSONException e) {
                throw new Notion.Fail("busy", "Notion sent a reply that could not be read");
            } catch (IOException e) {
                throw new Notion.Fail("offline", "Could not reach Notion");
            } finally {
                if (connection != null) connection.disconnect();
            }
        }
        throw new Notion.Fail("busy", "Notion is busy. Try again in a minute.");
    }

    private static void pause(String retryAfter) {
        long seconds = 1;
        try { seconds = Math.min(10, Math.max(1, Long.parseLong(retryAfter))); } catch (NumberFormatException ignored) { /* one second */ }
        try { Thread.sleep(seconds * 1000); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
    }

    static String read(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] chunk = new byte[8192];
        for (int n; (n = in.read(chunk)) > 0; ) {
            out.write(chunk, 0, n);
            if (out.size() > MAX_REPLY) throw new IOException("Too large");
        }
        return out.toString("UTF-8");
    }
}
