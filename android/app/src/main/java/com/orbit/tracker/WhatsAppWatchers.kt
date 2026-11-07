package com.orbit.tracker

/**
 * Pure logic behind the WhatsApp screen reading. The accessibility service turns what is on the screen into the small
 * snapshots below; these classes decide what happened. No Android classes here, so they are unit tested on a computer.
 */

private val TIMER = Regex("^(\\d{1,2}):(\\d{2})(?::(\\d{2}))?$")

/** "01:05" -> 65, "1:02:03" -> 3723, anything else -> null. */
fun parseTimer(text: String): Int? {
    val m = TIMER.matchEntire(text.trim()) ?: return null
    val a = m.groupValues[1].toInt(); val b = m.groupValues[2].toInt(); val c = m.groupValues[3]
    return if (c.isEmpty()) a * 60 + b else a * 3600 + b * 60 + c.toInt()
}

/** What is on the WhatsApp call screen: the other person (name or number) and the texts shown. */
data class CallSnapshot(val title: String, val texts: List<String>)

data class FinishedCall(val title: String, val outgoing: Boolean, val durationSec: Int, val startedAtMs: Long)

/** Follows one WhatsApp call from the moment its screen appears to the moment it closes. */
class CallWatcher {
    private var title: String? = null
    private var startedAt = 0L
    private var lastSec = 0
    private var outgoing = false

    /** Feed the call screen every time it changes (null when the call screen is not showing). Returns the call when it has just ended. */
    fun onScreen(snap: CallSnapshot?, nowMs: Long): FinishedCall? {
        if (snap == null) {
            val t = title ?: return null
            val done = FinishedCall(t, outgoing, lastSec, startedAt)
            title = null; lastSec = 0; outgoing = false
            return done
        }
        if (title == null) { title = snap.title; startedAt = nowMs }
        for (text in snap.texts) {
            val low = text.lowercase()
            if (low.contains("calling") || low.contains("ringing")) outgoing = true
            parseTimer(text)?.let { if (it > lastSec) lastSec = it }
        }
        return null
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
