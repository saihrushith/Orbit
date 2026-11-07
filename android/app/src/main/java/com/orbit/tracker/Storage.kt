package com.orbit.tracker

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import org.json.JSONObject

/** Where the app talks to: the Orbit dashboard's call-tracking API. */
const val INGEST_URL = "https://orbit-plum-sigma.vercel.app/api/track"

/** The salesperson's choices and the app's small bits of state. */
class Prefs(ctx: Context) {
    private val sp = ctx.applicationContext.getSharedPreferences("orbit_tracker", Context.MODE_PRIVATE)

    var token: String
        get() = sp.getString("token", "") ?: ""
        set(v) = sp.edit().putString("token", v.trim()).apply()

    /** Work SIM: its label (sent as the line), subscription id and ICCID. */
    var simLabel: String
        get() = sp.getString("simLabel", "") ?: ""
        set(v) = sp.edit().putString("simLabel", v).apply()
    var simSubId: Int
        get() = sp.getInt("simSubId", -1)
        set(v) = sp.edit().putInt("simSubId", v).apply()
    var simIccId: String
        get() = sp.getString("simIccId", "") ?: ""
        set(v) = sp.edit().putString("simIccId", v).apply()
    var simSlot: Int
        get() = sp.getInt("simSlot", 0)
        set(v) = sp.edit().putInt("simSlot", v).apply()

    /** Work WhatsApp: its package (com.whatsapp or com.whatsapp.w4b) and label. */
    var waPackage: String
        get() = sp.getString("waPackage", "") ?: ""
        set(v) = sp.edit().putString("waPackage", v).apply()
    var waLabel: String
        get() = sp.getString("waLabel", "") ?: ""
        set(v) = sp.edit().putString("waLabel", v).apply()

    /** Newest call-log entry already handled (milliseconds). */
    var lastCallDate: Long
        get() = sp.getLong("lastCallDate", 0L)
        set(v) = sp.edit().putLong("lastCallDate", v).apply()

    var lastSentAt: Long
        get() = sp.getLong("lastSentAt", 0L)
        set(v) = sp.edit().putLong("lastSentAt", v).apply()

    /** Set when the dashboard says the setup code is unknown or removed. */
    var codeRejected: Boolean
        get() = sp.getBoolean("codeRejected", false)
        set(v) = sp.edit().putBoolean("codeRejected", v).apply()

    val ready: Boolean get() = token.isNotEmpty() && simSubId >= 0 && waPackage.isNotEmpty()
    val sim: Sim get() = Sim(simSubId, simIccId, simSlot, simLabel)
}

/** Events waiting to be sent. They live here until the dashboard has accepted them, so nothing is lost offline. */
class Queue(ctx: Context) : SQLiteOpenHelper(ctx.applicationContext, "queue.db", null, 1) {
    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE q (id INTEGER PRIMARY KEY AUTOINCREMENT, json TEXT NOT NULL)")
    }
    override fun onUpgrade(db: SQLiteDatabase, o: Int, n: Int) {}

    fun add(events: List<Event>) {
        if (events.isEmpty()) return
        writableDatabase.use { db ->
            db.beginTransaction()
            try {
                events.forEach { db.insert("q", null, ContentValues().apply { put("json", it.toJson().toString()) }) }
                db.setTransactionSuccessful()
            } finally { db.endTransaction() }
        }
    }

    /** Up to [limit] waiting events, oldest first, as (id, json). */
    fun take(limit: Int): List<Pair<Long, JSONObject>> = readableDatabase.rawQuery("SELECT id, json FROM q ORDER BY id LIMIT $limit", null).use { c ->
        buildList { while (c.moveToNext()) add(c.getLong(0) to JSONObject(c.getString(1))) }
    }

    fun remove(ids: List<Long>) {
        if (ids.isEmpty()) return
        writableDatabase.execSQL("DELETE FROM q WHERE id IN (${ids.joinToString(",")})")
    }

    fun size(): Int = readableDatabase.rawQuery("SELECT count(*) FROM q", null).use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }
}

/** The last few things the app noticed (no message text), shown on the status screen so a problem can be reported exactly. */
object Diag {
    private const val MAX = 25
    @Synchronized fun log(ctx: Context, line: String) {
        val sp = ctx.applicationContext.getSharedPreferences("orbit_tracker", Context.MODE_PRIVATE)
        val stamp = java.text.SimpleDateFormat("dd MMM HH:mm:ss", java.util.Locale.ENGLISH).format(java.util.Date())
        val lines = (sp.getString("diag", "") ?: "").split("\n").filter { it.isNotBlank() }.takeLast(MAX - 1) + "$stamp  $line"
        sp.edit().putString("diag", lines.joinToString("\n")).apply()
    }
    fun read(ctx: Context): String = ctx.applicationContext.getSharedPreferences("orbit_tracker", Context.MODE_PRIVATE).getString("diag", "") ?: ""
}
