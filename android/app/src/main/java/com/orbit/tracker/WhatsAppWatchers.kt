package com.orbit.tracker

/**
 * Pure logic behind the WhatsApp detection. The Android services turn what they see (notifications, the open chat) into the small
 * values below; these classes decide what happened. No Android classes here, so they are unit tested on a computer.
 */

/** What WhatsApp's call notification says. candidates = texts that may hold the other person's name or number. */
data class CallNote(val key: String, val candidates: List<String>, val chronometer: Boolean, val whenMs: Long, val actions: Int)

data class CallDone(val candidates: List<String>, val outgoing: Boolean, val durationSec: Int, val startedAtMs: Long)

/**
 * Follows a WhatsApp call through its notification: ringing (no timer), connected (the notification shows a running timer, whose start
 * time is the notification's `when`), ended (the notification is removed). Duration = end minus the moment it connected.
 * A call that never connected is not reported here (an incoming one already arrives as WhatsApp's "missed call" notification).
 */
class CallNotifTracker {
    private class Live(var candidates: List<String>, var incoming: Boolean, var sawRing: Boolean, var connectedAt: Long)

    private val live = HashMap<String, Live>()
    private var lastRingIncoming: Boolean? = null
    private var lastRingAt = 0L

    fun onPosted(n: CallNote, nowMs: Long) {
        val l = live.getOrPut(n.key) { Live(n.candidates, false, false, 0L) }
        l.candidates = n.candidates
        if (!n.chronometer) {
            if (l.connectedAt == 0L) {
                l.sawRing = true
                l.incoming = n.actions >= 2 // incoming rings show answer and decline; an outgoing call only has hang up
                lastRingIncoming = l.incoming; lastRingAt = nowMs
            }
        } else if (l.connectedAt == 0L) {
            l.connectedAt = if (n.whenMs in (nowMs - 6 * 3_600_000L)..nowMs) n.whenMs else nowMs
            // WhatsApp may switch from the ringing notification to a new one when the call connects: keep the direction we saw
            if (!l.sawRing && lastRingIncoming != null && nowMs - lastRingAt < 60_000) l.incoming = lastRingIncoming == true
        }
    }

    /** Returns the call when it ends after having connected. */
    fun onRemoved(key: String, nowMs: Long): CallDone? {
        val l = live.remove(key) ?: return null
        if (l.connectedAt == 0L) return null
        return CallDone(l.candidates, !l.incoming, ((nowMs - l.connectedAt) / 1000).toInt().coerceAtLeast(0), l.connectedAt)
    }
}

/** What is on an open WhatsApp chat: who it is with, the last message bubble and whether the list is at the bottom. */
data class ChatSnapshot(val title: String, val lastKey: String?, val lastOutgoing: Boolean, val atBottom: Boolean)

/** Counts a message as sent when a new outgoing bubble appears at the bottom of an open chat. Opening a chat only sets the baseline. */
class ChatWatcher {
    private val seen = HashMap<String, String?>()

    /** Returns the chat title when a message was just sent in it. */
    fun onChat(snap: ChatSnapshot): String? {
        val known = seen.containsKey(snap.title)
        val previous = seen[snap.title]
        if (snap.atBottom) seen[snap.title] = snap.lastKey
        if (!known || !snap.atBottom) return null
        return if (snap.lastOutgoing && snap.lastKey != null && snap.lastKey != previous) snap.title else null
    }
}

/** Remembers recent notifications so WhatsApp re-posting one is not counted twice. */
class Recent(private val max: Int = 100) {
    private val keys = LinkedHashSet<String>()
    /** True the first time a key is seen. */
    fun firstTime(key: String): Boolean {
        if (!keys.add(key)) return false
        if (keys.size > max) keys.remove(keys.first())
        return true
    }
}
