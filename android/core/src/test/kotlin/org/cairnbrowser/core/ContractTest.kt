package org.cairnbrowser.core

import kotlinx.serialization.json.JsonElement
import java.io.File
import java.time.LocalDate
import java.time.LocalDateTime
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The fixtures are written by the desktop app's own code (test/ios-contract.test.ts) and shared
 * with the iPhone's tests, so all three read exactly what the desktop writes.
 */
class ContractTest {
    private fun text(name: String): String {
        val dir = System.getProperty("cairn.fixtures") ?: error("cairn.fixtures is not set")
        return File(dir, name).readText()
    }

    private fun json(name: String): JsonElement = parseJson(text(name)) ?: error("bad fixture $name")

    @Test fun readsTheLibraryTheComputerWrites() {
        val lib = assertNotNull(Library.read(text("library.json")))
        assertEquals(listOf("Personal", "School"), lib.spaces.map { it.name }, "private spaces never sync")
        val school = lib.spaces[1]
        assertEquals("📚", school.badge)
        assertEquals("P", lib.spaces[0].badge)
        assertEquals("#2f6fdf", school.tint)
        assertEquals(1.1, school.textSize)
        assertEquals("School", lib.accountOf(school).name)
        assertEquals("student@school.example", lib.accountOf(school).email)
        assertEquals(MAIN_ACCOUNT_ID, lib.accountOf(lib.spaces[0]).id)
        assertEquals(listOf("fav_mail", "fav_cal"), lib.favorites)
        assertEquals("https://mail.example.com/favicon.ico", lib.tab("fav_mail")?.favicon)
        assertEquals("News", lib.tab("pin_news")?.label, "a renamed pinned tab shows its name")
        assertEquals(listOf("read_1", "folder_deep"), lib.folder("folder_read")?.children)
        assertEquals(listOf("pin_news", "read_1", "read_2"), lib.tabs(lib.spaces[0].pinned).map { it.id })
        assertEquals("https://example.com/ünïcode?q=a b", lib.tab("read_2")?.url)
        assertNull(lib.tab("today_a"), "today's tabs stay on the computer")
        assertNull(lib.tab("pin_secret"))
    }

    @Test fun damagedLibraryMatchesTheDesktop() {
        val got = assertNotNull(Library.read(text("library-messy.json")))
        val want = json("library-messy.expected.json")
        val ws = want["spaces"].arr!!
        assertEquals(ws.map { it["id"].str }, got.spaces.map { it.id })
        for ((g, w) in got.spaces.zip(ws)) {
            assertEquals(w["name"].str, g.name)
            assertEquals(w["icon"].str, g.icon)
            assertEquals(w["tint"].str, g.tint)
            assertEquals(w["pinned"].arr!!.map { it.str }, g.pinned)
            assertEquals(w["account"].str, g.account, "space ${g.id}")
            assertEquals(w["textSize"].num, g.textSize)
        }
        assertEquals(want["favorites"].arr!!.map { it.str }, got.favorites)
        val wi = want["items"].obj!!
        assertEquals(wi.keys, got.items.keys)
        for ((id, w) in wi) {
            when (val item = got.items[id]) {
                is Item.Tab -> {
                    assertEquals("tab", w["kind"].str)
                    assertEquals(w["url"].str, item.tab.url)
                    assertEquals(w["title"].str, item.tab.title)
                    assertEquals(w["rename"].str, item.tab.rename)
                }
                is Item.Dir -> {
                    assertEquals("folder", w["kind"].str)
                    assertEquals(w["children"].arr!!.map { it.str }, item.folder.children)
                    assertEquals(w["name"].str, item.folder.name)
                }
                null -> error("missing $id")
            }
        }
        val wa = want["accounts"].arr!!
        assertEquals(wa.map { it["id"].str }, got.accounts.map { it.id })
        assertEquals(wa.map { it["name"].str }, got.accounts.map { it.name })
        assertEquals(wa.map { it["partition"].str }, got.accounts.map { it.partition })
        assertEquals(wa.map { it["email"].str }, got.accounts.map { it.email })
    }

    /** readSent on the desktop (src/shared/library.ts): web pages only, a week at most, newest first. */
    @Test fun sentTabsReadLikeTheDesktop() {
        val now = 1_800_000_000_000.0
        val raw = parseJson(
            """[{"url":"javascript:alert(1)","title":"x","at":$now},
               {"url":"https://old.example","title":"","at":${now - 8 * 86_400_000}},
               {"url":"https://a.example","title":"A","at":${now - 1000}},
               {"url":"https://b.example","title":"B","at":$now},
               {"url":"https://b.example","title":"B","at":$now},
               "nope"]""",
        )
        assertEquals(listOf("https://b.example", "https://a.example"), Library.readSent(raw, now).map { it.url })
    }

    @Test fun unusableLibrariesAreRefused() {
        for (t in listOf("", "null", "[]", """{"version":2,"spaces":[{"id":"a"}],"items":{}}""", """{"version":1,"spaces":[],"items":{}}""", """{"version":1,"spaces":[{"name":"no id"}],"items":{}}""", """{"version":1,"spaces":[{"id":"a"}]}""")) {
            assertNull(Library.read(t), t)
        }
    }

    @Test fun everyPresetReadsAsItself() {
        for (id in Setup.PRESET_IDS) assertEquals(Setup.preset(id), Setup.read(text("setup-$id.json")), id)
    }

    @Test fun damagedSetupsMatchTheDesktop() {
        val want = json("setup-messy.expected.json").obj!!
        assertTrue(want.isNotEmpty())
        for ((name, w) in want) {
            val got = Setup.read(text("setup-messy-$name.json"))
            assertEquals(w["name"].str, got.name, name)
            assertEquals(w["basedOn"].str, got.basedOn, name)
            assertEquals(w.path("theme.mode").str, got.themeMode.id, name)
            assertEquals(w.path("theme.accent").str, got.accent, name)
            assertEquals(w.path("search.engine").str, got.search.engine.id, name)
            assertEquals(w.path("search.customUrl").str, got.search.customURL, name)
            assertEquals(w["blockAds"].bool, got.blockAds, name)
            assertEquals(w["allowAds"].arr!!.map { it.str }, got.allowAds, name)
            assertEquals(w.path("theme.radius").str, got.radius.id, name)
            assertEquals(w.path("theme.density").str, got.density.id, name)
            assertEquals(w.path("theme.font").str, got.font.id, name)
            assertEquals(w.path("theme.contrast").str, got.contrast.id, name)
            assertEquals(w["sites"].arr!!.map { SiteRule(it["match"].str!!, it["css"].str, it["zoom"].num, it["ads"].bool) }, got.sites, name)
            assertEquals(w["archiveAfterHours"].num?.toInt(), got.archiveAfterHours, name)
            assertEquals(w["history"].bool, got.history, name)
            assertEquals(w["searchSuggestions"].bool, got.searchSuggestions, name)
        }
    }

    @Test fun siteZoomAndCssFollowTheDesktop() {
        val setup = Setup.read(text("setup-messy-site-rules.json"))
        val space = Space(id = "s", name = "S", textSize = 1.1)
        assertEquals(1.26, setup.zoom("read.example", space), "rounded to hundredths, and a site's zoom beats the space's")
        assertEquals(1.1, setup.zoom("elsewhere.example", space))
        assertEquals(1.0, setup.zoom("elsewhere.example", null))
        assertEquals(listOf("p { line-height: 1.7 }"), setup.rules("read.example").mapNotNull { it.css })
        assertTrue(setup.rules("leak.example").isEmpty(), "CSS that can load something is refused")
        assertTrue(setup.rules("a.wide.example").isEmpty(), "zoom under 0.5 is ignored")
    }

    @Test fun routesSendSitesToTheirSpace() {
        val lib = assertNotNull(Library.read(text("library.json")))
        assertEquals(listOf("canvas.school.example", "docs.example.com/a/school"), lib.spaces[1].routes)
        assertEquals(2, lib.spaces[1].schedule.size)
        val cases = json("routes.json").arr!!
        assertTrue(cases.size > 5)
        for (c in cases) assertEquals(c["space"].str, lib.routeFor(c["url"].str!!)?.id, c["url"].str)
    }

    @Test fun timetablesBringTheirSpaceForward() {
        val lib = assertNotNull(Library.read(text("library.json")))
        val cases = json("schedule.json").arr!!
        assertEquals(7 * 12, cases.size)
        for (c in cases) {
            val day = c["day"].num!!.toInt()
            val (h, m) = c["time"].str!!.split(":").map { it.toInt() }
            assertEquals(c["space"].str, lib.scheduledSpace(day, h * 60 + m)?.id, "$day ${c["time"].str}")
            // The same through a real date: 2026-12-13 is a Sunday.
            assertEquals(c["space"].str, lib.scheduledSpace(LocalDateTime.of(2026, 12, 13 + day, h, m))?.id)
        }
    }

    @Test fun routesAreTidiedLikeTheDesktop() {
        assertEquals("docs.google.com/a", cleanRoute(" https://www.Docs.Google.com/a/// "))
        assertNull(cleanRoute("localhost"))
        assertNull(cleanRoute("has space.com"))
        assertFalse(routeMatches("example.com", "https://notexample.com/"))
        assertTrue(routeMatches("example.com/a", "https://example.com/A/b"))
    }

    @Test fun citationsMatchTheDesktop() {
        val cases = json("citations.json").arr!!
        assertTrue(cases.size > 5)
        for (c in cases) {
            val m = c["meta"]
            val meta = PageMeta(m["title"].str!!, m["site"].str!!, m["url"].str!!, m["author"].str!!, m["published"].str!!)
            assertEquals(c["apa"].str, Cite.apa(meta))
            assertEquals(c["mla"].str, Cite.mla(meta, LocalDate.of(2026, 12, 12)))
        }
    }

    @Test fun sitesThatAllowAds() {
        val setup = Setup.read(text("setup-messy-site-rules.json"))
        assertTrue(setup.allowsAds("shop.example.com"))
        assertTrue(setup.allowsAds("m.shop.example.com"))
        assertFalse(setup.allowsAds("example.com"))
        assertFalse(setup.allowsAds("notshop.example.com"))
        assertTrue(setup.allowsAds("www.news.example"))
        assertFalse(setup.allowsAds("news.example"), "*. means subdomains only")
        assertFalse(setup.allowsAds("zoomed.example"))
    }

    @Test fun addressBarMatchesTheDesktop() {
        val cases = json("resolve-input.json").arr!!
        assertTrue(cases.size > 50)
        for (c in cases) {
            val search = Search(assertNotNull(SearchEngine.of(c.path("search.engine").str)), c.path("search.customUrl").str)
            assertEquals(c["url"].str, resolveInput(c["input"].str!!, search), "${c["input"].str} with ${search.engine.id}")
        }
    }

    @Test fun eachAccountGetsItsOwnStableCookieStore() {
        val main = Library.mainAccount()
        val school = Account("acct_school", "School", "persist:cairn-account-school")
        assertEquals(main.contextId, Library.mainAccount().contextId)
        assertNotEquals(main.contextId, school.contextId)
        assertEquals(school.contextId, Account("renamed", "Other name", school.partition).contextId, "keyed on the partition, which never changes")
    }

    @Test fun onlyWebPagesOpenInATab() {
        for (ok in listOf("https://example.com", "http://localhost:3000/x", "about:blank", "HTTPS://EXAMPLE.COM")) assertTrue(isNavigable(ok), ok)
        for (no in listOf("file:///etc/hosts", "javascript:alert(1)", "data:text/html,hi", "https://", "mailto:a@b.c", "", "about:config", "intent://x#Intent;end", "content://x")) assertFalse(isNavigable(no), no)
    }

    @Test fun typedTextNeverBecomesAFileOrScript() {
        val search = Search(SearchEngine.DUCKDUCKGO)
        assertFalse(isNavigable(resolveInput("file:///etc/hosts", search)))
        assertTrue(resolveInput("javascript:alert(1)", search).startsWith("https://duckduckgo.com/?q="))
    }
}
