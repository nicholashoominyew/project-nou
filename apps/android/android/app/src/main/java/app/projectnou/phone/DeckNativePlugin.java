package app.projectnou.phone;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONException;
import org.json.JSONObject;

/** What the page may ask of the phone: Notion (read only), the saved deck, and opening an allowed link. */
@CapacitorPlugin(name = "DeckNative")
public class DeckNativePlugin extends Plugin {
    private static final String CACHE = "morning-deck-cache.json";
    private static final int CACHE_MAX = 1_000_000;
    private final ExecutorService work = Executors.newSingleThreadExecutor();

    private TokenStore store() { return new TokenStore(getContext()); }
    private File cache() { return new File(getContext().getFilesDir(), CACHE); }

    private JSObject state() {
        TokenStore store = store();
        String name = store.prefs().getString("name", "");
        boolean connected = store.has() && store.prefs().contains("source");
        return new JSObject().put("connected", connected).put("name", connected ? name : "");
    }

    @PluginMethod
    public void status(PluginCall call) { call.resolve(state()); }

    /** Checks the token and database with Notion first; nothing is stored unless both work. An empty token keeps the saved one. */
    @PluginMethod
    public void connect(PluginCall call) {
        String typed = call.getString("token", "").trim();
        String id = Notion.parseId(call.getString("database", ""));
        work.execute(() -> {
            try {
                if (id == null) throw new Notion.Fail("other", "Paste the link to your daily database");
                String token = typed.isEmpty() ? savedToken() : typed;
                if (!token.matches("[!-~]+")) throw new Notion.Fail("auth", "That does not look like a Notion token");
                Notion.Source source = Notion.findSource(new NotionHttp(token), id);
                TokenStore store = store();
                store.save(token);
                store.prefs().edit().putString("source", source.id).putString("date", source.dateProperty).putString("name", source.name).apply();
                cache().delete(); // it may belong to another database
                call.resolve(state());
            } catch (Notion.Fail e) {
                call.reject(e.getMessage(), e.kind);
            } catch (Exception e) {
                call.reject("Android could not protect the token", "other");
            }
        });
    }

    @PluginMethod
    public void disconnect(PluginCall call) {
        store().forget();
        cache().delete();
        call.resolve();
    }

    private String savedToken() throws Notion.Fail {
        try { return store().load(); }
        catch (Exception e) { throw new Notion.Fail("auth", "The Notion token is not saved. Paste it in the deck's Notion settings."); }
    }

    @PluginMethod
    public void fetch(PluginCall call) {
        String date = call.getString("date", "");
        work.execute(() -> {
            try {
                TokenStore store = store();
                String source = store.prefs().getString("source", null);
                if (source == null) throw new Notion.Fail("auth", "Notion is not connected");
                JSONObject day = Notion.fetchDay(new NotionHttp(savedToken()), source, store.prefs().getString("date", "Date"), date);
                call.resolve(JSObject.fromJSONObject(day));
            } catch (Notion.Fail e) {
                call.reject(e.getMessage(), e.kind);
            } catch (JSONException e) {
                call.reject("Notion sent a reply that could not be read", "busy");
            }
        });
    }

    @PluginMethod
    public void cacheSave(PluginCall call) {
        JSObject deck = call.getObject("deck");
        byte[] bytes = deck == null ? new byte[0] : deck.toString().getBytes(StandardCharsets.UTF_8);
        if (bytes.length == 0 || bytes.length > CACHE_MAX) { call.reject("The deck cannot be saved", "other"); return; }
        File next = new File(getContext().getFilesDir(), CACHE + ".new");
        try (OutputStream out = new FileOutputStream(next)) { out.write(bytes); }
        catch (IOException e) { call.reject("The deck cannot be saved", "other"); return; }
        if (next.renameTo(cache())) call.resolve(); else call.reject("The deck cannot be saved", "other");
    }

    @PluginMethod
    public void cacheLoad(PluginCall call) {
        JSObject reply = new JSObject();
        try (InputStream in = new FileInputStream(cache())) { reply.put("deck", new JSONObject(NotionHttp.read(in))); }
        catch (IOException | JSONException e) { reply.put("deck", JSONObject.NULL); }
        call.resolve(reply);
    }

    @PluginMethod
    public void openLink(PluginCall call) {
        String url = call.getString("url", "");
        if (!Notion.allowedLink(url)) { call.reject("That link is not one the Morning Deck opens", "other"); return; }
        try {
            getContext().startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("Nothing on this phone can open the link", "other");
        }
    }
}
