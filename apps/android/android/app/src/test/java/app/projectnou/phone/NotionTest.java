package app.projectnou.phone;

import static org.junit.Assert.*;

import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.Test;

/** Invented ids and content only: this repository is public. */
public class NotionTest {
    private static final String ID = "0123456789abcdef0123456789abcdef";
    private static final String SOURCE = "fedcba9876543210fedcba9876543210";
    private static final String OTHER = "ffffffffffffffffffffffffffffffff";

    private static JSONObject json(String text) {
        try { return new JSONObject(text.replace('\'', '"')); } catch (JSONException e) { throw new AssertionError(e); }
    }

    private static JSONObject sourceReply() {
        return json("{'title':[{'plain_text':'Daily'}],'properties':{'Made':{'type':'date'},'Date':{'type':'date'},'Name':{'type':'title'}}}");
    }

    @Test
    public void readsTheIdFromALinkButNotTheView() {
        for (String text : new String[] { ID, "01234567-89ab-cdef-0123-456789abcdef", "https://app.notion.com/p/" + ID + "?v=" + OTHER, "https://www.notion.so/me/My-daily-" + ID + "/" }) {
            assertEquals(text, ID, Notion.parseId(text));
        }
        assertNull(Notion.parseId("https://www.notion.so/nothing"));
    }

    @Test
    public void findsTheDataSourceAndItsDateColumn() throws Notion.Fail {
        Notion.Source source = Notion.findSource((path, body) -> path.startsWith("/databases/") ? json("{'data_sources':[{'id':'" + SOURCE + "','name':'Daily'}]}") : sourceReply(), ID);
        assertEquals(SOURCE, source.id);
        assertEquals("Date", source.dateProperty);
        assertEquals("Daily", source.name);
    }

    @Test
    public void saysSoWhenTheLinkIsOnlyAViewOfAnotherDatabase() {
        Notion.Fail fail = assertThrows(Notion.Fail.class, () -> Notion.findSource((path, body) -> {
            if (path.equals("/search")) return json("{'results':[{'id':'" + SOURCE + "','parent':{'database_id':'" + OTHER + "'}}]}");
            return json("{'data_sources':[]}");
        }, ID));
        assertTrue(fail.getMessage().contains("linked view"));
    }

    @Test
    public void asksForOneDateAndCollectsNestedAndFurtherBlocks() throws Exception {
        List<String> asked = new ArrayList<>();
        JSONObject day = Notion.fetchDay((path, body) -> {
            asked.add(path + (body == null ? "" : " " + body));
            if (path.endsWith("/query")) return json("{'results':[{'id':'" + ID + "','url':'https://www.notion.so/example','last_edited_time':'1'}]}");
            if (path.contains("/blocks/" + ID + "/") && !path.contains("start_cursor")) return json("{'results':[{'id':'" + OTHER + "','type':'toggle','has_children':true}],'has_more':true,'next_cursor':'" + SOURCE + "'}");
            return json("{'results':[{'type':'paragraph'}],'has_more':false}");
        }, SOURCE, "Date", "2026-01-05");
        assertTrue(asked.get(0).contains("\"equals\":\"2026-01-05\""));
        JSONArray blocks = day.getJSONArray("blocks");
        assertEquals(2, blocks.length());
        assertEquals(1, blocks.getJSONObject(0).getJSONArray("children").length());
    }

    @Test
    public void saysThereIsNoPageAndRefusesWhatIsNotADate() throws Exception {
        assertTrue(Notion.fetchDay((path, body) -> json("{'results':[]}"), SOURCE, "Date", "2026-01-05").isNull("page"));
        assertThrows(Notion.Fail.class, () -> Notion.fetchDay((path, body) -> json("{}"), SOURCE, "Date", "yesterday"));
    }

    @Test
    public void opensOnlyClaudesNewChatAndNotionPages() {
        assertTrue(Notion.allowedLink("https://claude.ai/new?q=Context%3A%20x"));
        assertTrue(Notion.allowedLink("https://www.notion.so/example#abc"));
        for (String bad : new String[] { "https://claude.ai/settings", "http://www.notion.so/x", "https://www.notion.so.example.com/x", "file:///sdcard/x", "https://app.notion.com/a b", "intent://x" }) {
            assertFalse(bad, Notion.allowedLink(bad));
        }
    }
}
