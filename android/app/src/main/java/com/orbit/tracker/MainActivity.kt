package com.orbit.tracker

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.text.format.DateFormat
import android.view.Gravity
import android.view.View
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Spinner
import android.widget.TextView
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import java.util.Date
import java.util.concurrent.Executors

/** The whole app: paste the setup code, pick the work SIM and work WhatsApp, grant the permissions, see that it is running. */
class MainActivity : Activity() {
    private lateinit var prefs: Prefs
    private lateinit var code: EditText
    private lateinit var simSpinner: Spinner
    private lateinit var waSpinner: Spinner
    private lateinit var status: TextView
    private lateinit var checklist: LinearLayout
    private var sims: List<Sim> = emptyList()
    private var apps: List<Pair<String, String>> = emptyList() // package to label

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        prefs = Prefs(this)
        val pad = (16 * resources.displayMetrics.density).toInt()
        val column = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(pad, pad * 2, pad, pad) }
        fun label(text: String) = TextView(this).apply { this.text = text; textSize = 14f; setPadding(0, pad, 0, pad / 4) }

        column.addView(TextView(this).apply { text = "Orbit Tracker"; textSize = 22f })
        column.addView(label("1. Setup code (from your admin)"))
        code = EditText(this).apply { setText(prefs.token); hint = "Paste the code"; setSingleLine() }
        column.addView(code)
        column.addView(label("2. Work SIM (only this SIM's calls are sent)"))
        simSpinner = Spinner(this); column.addView(simSpinner)
        column.addView(label("3. Work WhatsApp (only this one is read)"))
        waSpinner = Spinner(this); column.addView(waSpinner)
        column.addView(label("4. Permissions"))
        checklist = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        column.addView(checklist)
        column.addView(Button(this).apply { text = "Save and start"; setOnClickListener { save() } })
        status = TextView(this).apply { textSize = 14f; setPadding(0, pad, 0, 0); gravity = Gravity.START }
        column.addView(status)
        setContentView(ScrollView(this).apply { addView(column) })
    }

    override fun onResume() {
        super.onResume()
        loadChoices()
        renderChecklist()
        renderStatus()
    }

    private fun loadChoices() {
        sims = activeSims(this)
        simSpinner.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_dropdown_item, if (sims.isEmpty()) listOf("Grant phone permission first") else sims.map { it.label })
        sims.indexOfFirst { it.subId == prefs.simSubId }.takeIf { it >= 0 }?.let(simSpinner::setSelection)

        val pm = packageManager
        apps = listOf("com.whatsapp" to "WhatsApp", "com.whatsapp.w4b" to "WhatsApp Business").filter {
            try { pm.getPackageInfo(it.first, 0); true } catch (e: PackageManager.NameNotFoundException) { false }
        }
        waSpinner.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_dropdown_item, if (apps.isEmpty()) listOf("WhatsApp not found") else apps.map { it.second })
        apps.indexOfFirst { it.first == prefs.waPackage }.takeIf { it >= 0 }?.let(waSpinner::setSelection)
    }

    private data class Item(val name: String, val ok: Boolean, val fix: () -> Unit)

    private fun granted(p: String) = ContextCompat.checkSelfPermission(this, p) == PackageManager.PERMISSION_GRANTED

    private fun renderChecklist() {
        val items = listOf(
            Item("Call log (reads call time and length)", granted(Manifest.permission.READ_CALL_LOG)) { requestPermissions(arrayOf(Manifest.permission.READ_CALL_LOG), 1) },
            Item("Phone state (lists your SIMs)", granted(Manifest.permission.READ_PHONE_STATE)) { requestPermissions(arrayOf(Manifest.permission.READ_PHONE_STATE), 2) },
            Item("Contacts (turns a saved name into a number)", granted(Manifest.permission.READ_CONTACTS)) { requestPermissions(arrayOf(Manifest.permission.READ_CONTACTS), 3) },
            Item("Notifications (shows the small running icon)", granted(Manifest.permission.POST_NOTIFICATIONS)) { requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 4) },
            Item("Notification access (incoming WhatsApp messages)", NotificationManagerCompat.getEnabledListenerPackages(this).contains(packageName)) { startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) },
            Item("Accessibility (WhatsApp calls and sent messages)", accessibilityOn()) { startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)) },
            Item("Battery: unrestricted (keeps it running)", getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(packageName)) {
                startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName")))
            }
        )
        checklist.removeAllViews()
        items.forEach { item ->
            checklist.addView(LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL
                addView(TextView(this@MainActivity).apply { text = (if (item.ok) "✓  " else "✗  ") + item.name; textSize = 13f; layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f) })
                if (!item.ok) addView(Button(this@MainActivity).apply { text = "Allow"; setOnClickListener { item.fix() } })
            })
        }
    }

    private fun accessibilityOn(): Boolean {
        val enabled = Settings.Secure.getString(contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES).orEmpty()
        return enabled.contains("$packageName/")
    }

    private fun save() {
        prefs.token = code.text.toString()
        sims.getOrNull(simSpinner.selectedItemPosition)?.let { prefs.simSubId = it.subId; prefs.simIccId = it.iccId; prefs.simSlot = it.slot; prefs.simLabel = it.label }
        apps.getOrNull(waSpinner.selectedItemPosition)?.let { prefs.waPackage = it.first; prefs.waLabel = it.second }
        prefs.codeRejected = false
        if (prefs.ready) {
            TrackerService.start(this)
            Executors.newSingleThreadExecutor().execute { Tracker.readCallLog(applicationContext); Tracker.kick(applicationContext); runOnUiThread { renderStatus() } }
        }
        renderStatus()
    }

    private fun renderStatus() {
        val sent = if (prefs.lastSentAt > 0) DateFormat.format("dd MMM, hh:mm a", Date(prefs.lastSentAt)).toString() else "not yet"
        status.text = when {
            !prefs.ready -> "Not set up yet. Fill in steps 1 to 3, then tap Save and start."
            prefs.codeRejected -> "The setup code was not accepted. Ask your admin for a new one."
            else -> "Running on ${prefs.simLabel} and ${prefs.waLabel}.\nLast sent to the dashboard: $sent\nWaiting to send: ${Queue(this).size()}"
        } + "\n\nRecent activity:\n" + Diag.read(this).ifBlank { "(nothing yet)" }
        status.visibility = View.VISIBLE
    }
}
