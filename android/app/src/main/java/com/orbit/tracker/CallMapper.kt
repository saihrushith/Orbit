package com.orbit.tracker

import android.provider.CallLog

/** An active SIM of the phone. */
data class Sim(val subId: Int, val iccId: String, val slot: Int, val label: String)

/** One row of the Android call log. */
data class CallRow(val number: String, val type: Int, val dateMs: Long, val durationSec: Int, val accountId: String?)

object CallMapper {
    /** The call log names the SIM by its subscription id on most phones and by its ICCID on others. */
    fun simMatches(accountId: String?, sim: Sim, onlySim: Boolean): Boolean {
        if (accountId.isNullOrEmpty()) return onlySim // some phones leave it empty; safe only when there is one SIM
        if (accountId == sim.subId.toString()) return true
        return sim.iccId.isNotEmpty() && (accountId == sim.iccId || accountId.startsWith(sim.iccId) || sim.iccId.startsWith(accountId))
    }

    /** A call-log row on the work SIM as an event, or null when it is another SIM, blocked, voicemail or has no number. */
    fun map(row: CallRow, sim: Sim, onlySim: Boolean): Event? {
        if (row.number.filter { it.isDigit() }.length < 6) return null
        if (!simMatches(row.accountId, sim, onlySim)) return null
        return when (row.type) {
            CallLog.Calls.OUTGOING_TYPE -> Event("call", "out", row.number, row.dateMs, row.durationSec, false, sim.label)
            CallLog.Calls.INCOMING_TYPE -> Event("call", "in", row.number, row.dateMs, row.durationSec, false, sim.label)
            CallLog.Calls.MISSED_TYPE, CallLog.Calls.REJECTED_TYPE -> Event("call", "in", row.number, row.dateMs, 0, true, sim.label)
            else -> null
        }
    }
}
