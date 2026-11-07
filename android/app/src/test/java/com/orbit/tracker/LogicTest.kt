package com.orbit.tracker

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class LogicTest {
    private val sim = Sim(subId = 3, iccId = "8991000000000000001", slot = 1, label = "SIM 2 Jio")

    @Test fun timerParsing() {
        assertEquals(65, parseTimer("01:05"))
        assertEquals(3723, parseTimer("1:02:03"))
        assertNull(parseTimer("Calling"))
    }

    @Test fun callLogRowsOnTheWorkSimBecomeEvents() {
        val out = CallMapper.map(CallRow("+61400111222", 2, 1000, 95, "3"), sim, onlySim = false)!!
        assertEquals(Event("call", "out", "+61400111222", 1000, 95, false, "SIM 2 Jio"), out)
        val missed = CallMapper.map(CallRow("+61400111222", 3, 2000, 0, "3"), sim, false)!!
        assertTrue(missed.missed); assertEquals("in", missed.direction)
        assertEquals(30, CallMapper.map(CallRow("+61400111222", 1, 3000, 30, "3"), sim, false)!!.durationSec)
    }

    @Test fun otherSimBlockedAndShortNumbersAreDropped() {
        assertNull(CallMapper.map(CallRow("+61400111222", 2, 1, 5, "9"), sim, false))
        assertNull(CallMapper.map(CallRow("+61400111222", 6, 1, 0, "3"), sim, false))
        assertNull(CallMapper.map(CallRow("100", 2, 1, 5, "3"), sim, false))
    }

    @Test fun simMatchingByIccidAndMissingAccount() {
        assertTrue(CallMapper.simMatches("8991000000000000001", sim, false))
        assertTrue(CallMapper.simMatches("899100000000000000", sim, false))
        assertFalse(CallMapper.simMatches(null, sim, false))
        assertTrue(CallMapper.simMatches("", sim, true))
    }

    @Test fun whatsappCallEndsWithTimerAsDuration() {
        val w = CallWatcher()
        assertNull(w.onScreen(CallSnapshot("Priya", listOf("Calling…")), 1000))
        assertNull(w.onScreen(CallSnapshot("Priya", listOf("00:04")), 5000))
        assertNull(w.onScreen(CallSnapshot("Priya", listOf("00:19")), 20000))
        val done = w.onScreen(null, 21000)!!
        assertEquals(FinishedCall("Priya", true, 19, 1000), done)
        assertNull(w.onScreen(null, 22000))
    }

    @Test fun unansweredIncomingCallHasZeroDuration() {
        val w = CallWatcher()
        w.onScreen(CallSnapshot("+61400111222", listOf("WhatsApp voice call")), 1000)
        val done = w.onScreen(null, 9000)!!
        assertFalse(done.outgoing); assertEquals(0, done.durationSec)
    }

    @Test fun messageSentOnlyWhenANewOutgoingBubbleAppearsInAnOpenChat() {
        val w = ChatWatcher()
        assertNull(w.onChat(ChatSnapshot("Priya", "a", lastOutgoing = true, atBottom = true)))   // opening: baseline only
        assertNull(w.onChat(ChatSnapshot("Priya", "a", true, true)))                              // nothing new
        assertNull(w.onChat(ChatSnapshot("Priya", "old", true, false)))                           // scrolled up: ignored
        assertEquals("Priya", w.onChat(ChatSnapshot("Priya", "b", true, true)))                  // new outgoing bubble
        assertNull(w.onChat(ChatSnapshot("Priya", "c", false, true)))                             // incoming: not ours
    }

    @Test fun repeatedNotificationsCountOnce() {
        val r = Recent(2)
        assertTrue(r.firstTime("x")); assertFalse(r.firstTime("x"))
        r.firstTime("y"); r.firstTime("z")
        assertTrue(r.firstTime("x")) // pushed out, so seen as new again
    }

    @Test fun payloadMatchesWhatTheServerExpects() {
        val body = JSONObject(Payload.build("SIM 2 Jio", "WhatsApp Business", listOf(Event("call", "out", "+61400111222", 1_700_000_000_000, 95, false, "SIM 2 Jio"))))
        assertEquals("ingest", body.getString("action"))
        assertEquals("SIM 2 Jio", body.getString("workSim"))
        val e = body.getJSONArray("events").getJSONObject(0)
        assertEquals("2023-11-14T22:13:20Z", e.getString("startedAt"))
        assertEquals(95, e.getInt("durationSec")); assertEquals("SIM 2 Jio", e.getString("line"))
    }
}
