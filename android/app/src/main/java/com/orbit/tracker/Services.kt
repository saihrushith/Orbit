package com.orbit.tracker

import android.accessibilityservice.AccessibilityService
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.database.ContentObserver
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.CallLog
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import java.util.concurrent.Executors

/** Keeps the app alive and reads the work SIM's call log the moment a call ends. */
class TrackerService : Service() {
    private val io = Executors.newSingleThreadExecutor()
    private val observer = object : ContentObserver(Handler(Looper.getMainLooper())) {
        override fun onChange(selfChange: Boolean) {
            io.execute { Tracker.readCallLog(applicationContext); Tracker.kick(applicationContext) }
        }
    }

    override fun onCreate() {
        super.onCreate()
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel("tracker", "Orbit Tracker", NotificationManager.IMPORTANCE_MIN))
        startForeground(1, Notification.Builder(this, "tracker").setContentTitle("Orbit Tracker is running").setSmallIcon(android.R.drawable.stat_sys_data_bluetooth).build())
        contentResolver.registerContentObserver(CallLog.Calls.CONTENT_URI, true, observer)
        Tracker.schedule(this)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int) = START_STICKY
    override fun onBind(intent: Intent?): IBinder? = null
    override fun onDestroy() { contentResolver.unregisterContentObserver(observer); super.onDestroy() }

    companion object {
        fun start(ctx: Context) {
            if (Prefs(ctx).ready) ctx.startForegroundService(Intent(ctx, TrackerService::class.java))
        }
    }
}

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED) TrackerService.start(ctx)
    }
}

/**
 * Incoming WhatsApp messages and missed calls, from the notifications WhatsApp shows. Only the sender and the kind are used;
 * the message text is never stored or sent.
 */
class WhatsAppNotifications : NotificationListenerService() {
    private val recent = Recent()
    private val calls = CallNotifTracker()

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        val prefs = Prefs(this)
        if (!prefs.ready || sbn.packageName != prefs.waPackage) return
        val n = sbn.notification
        val extras = n.extras
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
        val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString().orEmpty()

        if (n.category == Notification.CATEGORY_CALL) {
            val chrono = extras.getBoolean(Notification.EXTRA_SHOW_CHRONOMETER)
            val actions = n.actions?.size ?: 0
            val whenMs = n.`when`
            Diag.log(this, "call notif: chronometer=$chrono actions=$actions when=$whenMs ongoing=${n.flags and Notification.FLAG_ONGOING_EVENT != 0}")
            calls.onPosted(CallNote(sbn.key, listOf(title, text, extras.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString().orEmpty()), chrono, whenMs, actions), System.currentTimeMillis())
            return
        }

        if (n.flags and Notification.FLAG_GROUP_SUMMARY != 0) return
        if (extras.getBoolean(Notification.EXTRA_IS_GROUP_CONVERSATION)) return
        if (title.isEmpty() || title == "WhatsApp" || title == "WhatsApp Business") return
        if (!recent.firstTime("$title|$text|${sbn.postTime}")) return
        val missedCall = text.contains("missed", ignoreCase = true) && text.contains("call", ignoreCase = true)
        val phone = ContactResolver.number(this, title)
        Diag.log(this, (if (missedCall) "missed call" else "message") + " notif: number " + (if (phone != null) "found" else "NOT found for the sender name"))
        if (phone == null) return
        val event = if (missedCall) Event("whatsapp_call", "in", phone, sbn.postTime, 0, true, prefs.waLabel)
        else Event("whatsapp_message", "in", phone, sbn.postTime, 0, false, prefs.waLabel)
        Tracker.record(this, listOf(event))
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification) {
        val prefs = Prefs(this)
        if (!prefs.ready || sbn.packageName != prefs.waPackage || sbn.notification.category != Notification.CATEGORY_CALL) return
        val done = calls.onRemoved(sbn.key, System.currentTimeMillis()) ?: return
        val phone = done.candidates.firstNotNullOfOrNull { ContactResolver.number(this, it) }
        Diag.log(this, "call ended: ${done.durationSec}s, ${if (done.outgoing) "out" else "in"}, number " + (if (phone != null) "found" else "NOT found"))
        if (phone == null) return
        Tracker.record(this, listOf(Event("whatsapp_call", if (done.outgoing) "out" else "in", phone, done.startedAtMs, done.durationSec, false, prefs.waLabel)))
    }
}

/**
 * Reads the work WhatsApp's open chat to notice messages the salesperson sends.
 * It never leaves the chosen WhatsApp and never stores or sends any text, only that something happened, with whom and when.
 * The screen element names below are WhatsApp's own and may change with updates; they are the part to tune on a real phone.
 */
class WhatsAppAccessibility : AccessibilityService() {
    private val chats = ChatWatcher()

    override fun onAccessibilityEvent(event: AccessibilityEvent) {
        val prefs = Prefs(this)
        if (!prefs.ready || event.packageName?.toString() != prefs.waPackage) return
        val root = rootInActiveWindow ?: return
        try {
            val pkg = prefs.waPackage
            val title = textOf(findById(root, "$pkg:id/conversation_contact_name")) ?: return
            val bubbles = root.findAccessibilityNodeInfosByViewId("$pkg:id/message_text")
            val last = bubbles.lastOrNull()
            val key = last?.text?.toString()?.let { "${it.hashCode()}:${bubbles.size}" }
            val outgoing = last?.parent?.let { findById(it, "$pkg:id/status") != null } == true
            val list = findById(root, "$pkg:id/list")
            val atBottom = list?.let { !it.actionList.contains(AccessibilityNodeInfo.AccessibilityAction.ACTION_SCROLL_FORWARD) } ?: true
            chats.onChat(ChatSnapshot(title, key, outgoing, atBottom))?.let { who ->
                val phone = ContactResolver.number(this, who)
                Diag.log(this, "sent message seen: number " + (if (phone != null) "found" else "NOT found for the chat name"))
                if (phone != null) Tracker.record(this, listOf(Event("whatsapp_message", "out", phone, System.currentTimeMillis(), 0, false, prefs.waLabel)))
            }
        } finally { root.recycle() }
    }

    private fun findById(root: AccessibilityNodeInfo, id: String): AccessibilityNodeInfo? = root.findAccessibilityNodeInfosByViewId(id).firstOrNull()
    private fun textOf(node: AccessibilityNodeInfo?): String? = node?.text?.toString()?.takeIf { it.isNotBlank() }

    override fun onInterrupt() {}
}
