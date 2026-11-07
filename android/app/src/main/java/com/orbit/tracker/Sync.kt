package com.orbit.tracker

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.CallLog
import android.provider.ContactsContract
import android.telephony.SubscriptionManager
import androidx.core.content.ContextCompat
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Constraints
import androidx.work.WorkerParameters
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.TimeUnit

private fun Context.has(permission: String) = ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED

/** The phone's active SIMs (needs the phone-state permission). */
fun activeSims(ctx: Context): List<Sim> {
    if (!ctx.has(Manifest.permission.READ_PHONE_STATE)) return emptyList()
    val sm = ctx.getSystemService(SubscriptionManager::class.java) ?: return emptyList()
    @Suppress("MissingPermission")
    val subs = sm.activeSubscriptionInfoList ?: return emptyList()
    return subs.map {
        val carrier = it.carrierName?.toString().orEmpty().ifBlank { "SIM" }
        Sim(it.subscriptionId, it.iccId.orEmpty(), it.simSlotIndex, "SIM ${it.simSlotIndex + 1} $carrier")
    }.sortedBy { it.slot }
}

/** Turns a WhatsApp contact name into a phone number using the phone's contacts. Unsaved chats already show the number. */
object ContactResolver {
    fun number(ctx: Context, title: String): String? {
        if (title.filter { it.isDigit() }.length >= 6 && title.all { it.isDigit() || it in "+ -()" }) return title
        if (!ctx.has(Manifest.permission.READ_CONTACTS)) return null
        val uri: Uri = ContactsContract.CommonDataKinds.Phone.CONTENT_URI
        ctx.contentResolver.query(uri, arrayOf(ContactsContract.CommonDataKinds.Phone.NUMBER),
            "${ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME} = ?", arrayOf(title), null)?.use { c ->
            if (c.moveToFirst()) return c.getString(0)
        }
        return null
    }
}

object Tracker {
    /** Adds events to the queue and asks for an upload soon. */
    fun record(ctx: Context, events: List<Event>) {
        if (events.isEmpty()) return
        Queue(ctx).add(events)
        kick(ctx)
    }

    fun kick(ctx: Context) {
        val req = OneTimeWorkRequestBuilder<SyncWorker>().setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).build()
        WorkManager.getInstance(ctx).enqueueUniqueWork("orbit-sync-now", ExistingWorkPolicy.REPLACE, req)
    }

    fun schedule(ctx: Context) {
        val req = PeriodicWorkRequestBuilder<SyncWorker>(15, TimeUnit.MINUTES).setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).build()
        WorkManager.getInstance(ctx).enqueueUniquePeriodicWork("orbit-sync", ExistingPeriodicWorkPolicy.KEEP, req)
    }

    /** Reads the work SIM's new call-log entries into the queue. The first run starts from now, not from old history. */
    fun readCallLog(ctx: Context) {
        val prefs = Prefs(ctx)
        if (!prefs.ready || !ctx.has(Manifest.permission.READ_CALL_LOG)) return
        if (prefs.lastCallDate == 0L) { prefs.lastCallDate = System.currentTimeMillis(); return }
        val onlySim = activeSims(ctx).size <= 1
        val events = ArrayList<Event>()
        var newest = prefs.lastCallDate
        ctx.contentResolver.query(CallLog.Calls.CONTENT_URI,
            arrayOf(CallLog.Calls.NUMBER, CallLog.Calls.TYPE, CallLog.Calls.DATE, CallLog.Calls.DURATION, CallLog.Calls.PHONE_ACCOUNT_ID),
            "${CallLog.Calls.DATE} > ?", arrayOf(prefs.lastCallDate.toString()), "${CallLog.Calls.DATE} ASC")?.use { c ->
            while (c.moveToNext()) {
                val date = c.getLong(2)
                newest = maxOf(newest, date)
                CallMapper.map(CallRow(c.getString(0).orEmpty(), c.getInt(1), date, c.getInt(3), c.getString(4)), prefs.sim, onlySim)?.let(events::add)
            }
        }
        Queue(ctx).add(events)
        prefs.lastCallDate = newest
    }

    /** Sends everything waiting, in batches. Returns true when the queue is empty or nothing is wrong with the connection. */
    fun upload(ctx: Context): Boolean {
        val prefs = Prefs(ctx)
        if (!prefs.ready) return true
        val queue = Queue(ctx)
        while (true) {
            val batch = queue.take(200)
            val body = Payload.build(prefs.simLabel, prefs.waLabel, emptyList()).let {
                JSONObject(it).put("events", JSONArray().also { arr -> batch.forEach { (_, json) -> arr.put(json) } }).toString()
            }
            val status = try { post(prefs.token, body) } catch (e: Exception) { return false }
            when {
                status == 200 -> { prefs.codeRejected = false; prefs.lastSentAt = System.currentTimeMillis(); queue.remove(batch.map { it.first }) }
                status == 401 -> { prefs.codeRejected = true; return true }
                else -> return false // 429 / 5xx: try again later, keep the events
            }
            if (batch.size < 200) return true
        }
    }

    private fun post(token: String, body: String): Int {
        val conn = URL(INGEST_URL).openConnection() as HttpURLConnection
        try {
            conn.requestMethod = "POST"; conn.connectTimeout = 15_000; conn.readTimeout = 30_000; conn.doOutput = true
            conn.setRequestProperty("Content-Type", "application/json"); conn.setRequestProperty("Authorization", "Bearer $token")
            conn.outputStream.use { it.write(body.toByteArray()) }
            return conn.responseCode
        } finally { conn.disconnect() }
    }
}

class SyncWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {
    override suspend fun doWork(): Result {
        Tracker.readCallLog(applicationContext)
        return if (Tracker.upload(applicationContext)) Result.success() else Result.retry()
    }
}
