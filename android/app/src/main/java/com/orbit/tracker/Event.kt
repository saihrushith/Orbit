package com.orbit.tracker

import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant

/** One thing to tell the dashboard: a call, a WhatsApp call or a WhatsApp message. Never any message text. */
data class Event(
    val kind: String,        // "call" | "whatsapp_call" | "whatsapp_message"
    val direction: String,   // "in" | "out"
    val phone: String,
    val startedAtMs: Long,
    val durationSec: Int,
    val missed: Boolean,
    val line: String         // the work SIM / work WhatsApp label this happened on
) {
    fun toJson(): JSONObject = JSONObject()
        .put("kind", kind).put("direction", direction).put("phone", phone)
        .put("startedAt", Instant.ofEpochMilli(startedAtMs).toString())
        .put("durationSec", durationSec).put("missed", missed).put("line", line)
}

object Payload {
    /** The body of an `ingest` call to /api/track. */
    fun build(workSim: String, workWhatsapp: String, events: List<Event>): String =
        JSONObject().put("action", "ingest").put("workSim", workSim).put("workWhatsapp", workWhatsapp)
            .put("events", JSONArray().also { arr -> events.forEach { arr.put(it.toJson()) } }).toString()
}
