package app.projectnou.phone;

import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Reading Notion: the same rules as the desktop's deck_notion.rs. No Android here, so it is unit tested on the PC.
 */
final class Notion {
    private static final int MAX_REQUESTS = 60;
    private static final int MAX_DEPTH = 3;
    private static final Pattern HEX32 = Pattern.compile("[0-9a-fA-F]{32}");
    private static final Pattern DATE = Pattern.compile("\\d{4}-\\d{2}-\\d{2}");

    /** "offline" and "busy" may show the saved deck; the others need the settings looked at. */
    static final class Fail extends Exception {
        final String kind;
        Fail(String kind, String message) { super(message); this.kind = kind; }
    }

    /** One request: a body makes it a POST. */
    interface Api { JSONObject call(String path, JSONObject body) throws Fail; }

    static final class Source {
        final String id, dateProperty, name;
        Source(String id, String dateProperty, String name) { this.id = id; this.dateProperty = dateProperty; this.name = name; }
    }

    private Notion() {}

    /** The id in a pasted Notion link (or a bare id), without the view that follows "?". */
    static String parseId(String text) {
        if (text == null) return null;
        String path = text.trim().split("[?#]", 2)[0].replaceAll("/+$", "");
        String last = path.substring(path.lastIndexOf('/') + 1).replace("-", "");
        if (last.length() < 32) return null;
        String id = last.substring(last.length() - 32);
        return HEX32.matcher(id).matches() ? id.toLowerCase(Locale.ROOT) : null;
    }

    private static JSONArray array(JSONObject o, String name) {
        JSONArray a = o.optJSONArray(name);
        return a == null ? new JSONArray() : a;
    }

    private static String title(JSONObject o) {
        JSONObject first = array(o, "title").optJSONObject(0);
        return first == null ? "" : first.optString("plain_text");
    }

    private static String chosenId(List<JSONObject> sources, boolean byTitle) {
        JSONObject chosen = null;
        for (JSONObject s : sources) {
            if ("Daily".equals(byTitle ? title(s) : s.optString("name"))) { chosen = s; break; }
            if (chosen == null) chosen = s;
        }
        return chosen == null || chosen.optString("id").isEmpty() ? null : chosen.optString("id");
    }

    private static List<JSONObject> objects(JSONArray a) {
        List<JSONObject> out = new ArrayList<>();
        for (int i = 0; i < a.length(); i++) if (a.optJSONObject(i) != null) out.add(a.optJSONObject(i));
        return out;
    }

    /** A database reply naming no data source: look for one belonging to it among those the token can see, never another's. */
    private static String searchSource(Api api, String id) throws Fail, JSONException {
        JSONObject query = new JSONObject().put("filter", new JSONObject().put("property", "object").put("value", "data_source")).put("page_size", 100);
        List<JSONObject> ours = new ArrayList<>();
        for (JSONObject s : objects(array(api.call("/search", query), "results"))) {
            JSONObject parent = s.optJSONObject("parent");
            if (parent != null && id.equals(parseId(parent.optString("database_id")))) ours.add(s);
        }
        String found = chosenId(ours, true);
        if (found == null) throw new Fail("access", "That looks like a linked view. Open the original database in Notion, share it with your integration and paste its link.");
        return found;
    }

    /** From a database (or data source) id to the data source to query and its date column. */
    static Source findSource(Api api, String id) throws Fail {
        try {
            String sourceId = null;
            try {
                JSONObject database = api.call("/databases/" + id, null);
                sourceId = chosenId(objects(array(database, "data_sources")), false);
                if (sourceId == null) sourceId = searchSource(api, id);
            } catch (Fail e) {
                if (sourceId != null || e.getMessage().startsWith("That looks like") || !(e.kind.equals("access") || e.kind.equals("other"))) throw e;
                sourceId = id;
            }
            JSONObject source = api.call("/data_sources/" + sourceId, null);
            JSONObject properties = source.optJSONObject("properties");
            String date = null;
            if (properties != null) {
                for (Iterator<String> keys = properties.keys(); keys.hasNext(); ) {
                    String name = keys.next();
                    JSONObject property = properties.optJSONObject(name);
                    if (property != null && "date".equals(property.optString("type")) && (date == null || name.equals("Date"))) date = name;
                }
            }
            if (date == null) throw new Fail("other", "That database has no date column");
            String name = title(source);
            return new Source(sourceId, date, name.isEmpty() ? "your database" : name);
        } catch (JSONException e) {
            throw new Fail("busy", "Notion sent a reply that could not be read");
        }
    }

    private static JSONArray children(Api api, String id, int depth, int[] used) throws Fail, JSONException {
        JSONArray all = new JSONArray();
        String cursor = null;
        while (true) {
            if (++used[0] > MAX_REQUESTS) throw new Fail("other", "Today's page is too long to read");
            JSONObject page = api.call("/blocks/" + id + "/children?page_size=100" + (cursor == null ? "" : "&start_cursor=" + cursor), null);
            for (JSONObject block : objects(array(page, "results"))) {
                String kind = block.optString("type");
                if (block.optBoolean("has_children") && depth < MAX_DEPTH && !kind.equals("child_page") && !kind.equals("child_database")) {
                    String child = parseId(block.optString("id"));
                    if (child != null) block.put("children", children(api, child, depth + 1, used));
                }
                all.put(block);
            }
            cursor = parseId(page.optString("next_cursor"));
            if (cursor == null || !page.optBoolean("has_more")) return all;
        }
    }

    /** The day's page and its blocks, or {"page": null} when there is none. Only that date is asked for. */
    static JSONObject fetchDay(Api api, String sourceId, String dateProperty, String date) throws Fail {
        if (date == null || !DATE.matcher(date).matches()) throw new Fail("other", "Not a date");
        try {
            JSONObject query = new JSONObject()
                .put("filter", new JSONObject().put("property", dateProperty).put("date", new JSONObject().put("equals", date)))
                .put("page_size", 10);
            JSONObject page = null;
            for (JSONObject p : objects(array(api.call("/data_sources/" + sourceId + "/query", query), "results"))) {
                if (!p.optBoolean("in_trash") && (page == null || p.optString("last_edited_time").compareTo(page.optString("last_edited_time")) > 0)) page = p;
            }
            if (page == null) return new JSONObject().put("page", JSONObject.NULL);
            String id = parseId(page.optString("id"));
            if (id == null) throw new Fail("busy", "Notion sent a page without an id");
            return new JSONObject().put("page", new JSONObject().put("url", page.optString("url"))).put("blocks", children(api, id, 0, new int[] { 0 }));
        } catch (JSONException e) {
            throw new Fail("busy", "Notion sent a reply that could not be read");
        }
    }

    /** The only links the deck opens: Claude's new chat and Notion pages, as plain printable ASCII. */
    static boolean allowedLink(String url) {
        return url != null && url.length() <= 14_000
            && url.matches("[!-~]+") && !url.matches(".*[\"'<>\\\\^`|].*")
            && (url.startsWith("https://claude.ai/new?q=") || url.startsWith("https://app.notion.com/") || url.startsWith("https://www.notion.so/"));
    }
}
