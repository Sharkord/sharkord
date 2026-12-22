package com.sharkord.nativeshell

import android.app.ActivityManager
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.PowerManager
import android.os.SystemClock

private const val TICK_MS = 5_000L
private const val GAP_MS = 8_000L

// ticks outside the webview. when this one stalls too the whole app was suspended, when only
// the page stalls the webview is to blame
class DeviceMonitor(private val context: Context) {
  private val thread = HandlerThread("voice-monitor")
  private val powerManager = context.getSystemService(PowerManager::class.java)
  private val connectivityManager = context.getSystemService(ConnectivityManager::class.java)
  private var lastTickAt = 0L
  private var lastState = ""

  private val networkCallback = object : ConnectivityManager.NetworkCallback() {
    override fun onAvailable(network: Network) {
      VoiceLog.add(context, "network: available $network")
    }

    override fun onLost(network: Network) {
      VoiceLog.add(context, "network: lost $network")
    }

    override fun onBlockedStatusChanged(network: Network, blocked: Boolean) {
      VoiceLog.add(context, "network: blocked by android=$blocked")
    }
  }

  fun start() {
    VoiceLog.add(
      context,
      "device: ${Build.MANUFACTURER} ${Build.MODEL}, android ${Build.VERSION.RELEASE}"
    )
    logPreviousExit()

    thread.start()

    val handler = Handler(thread.looper)

    connectivityManager.registerDefaultNetworkCallback(networkCallback, handler)
    lastTickAt = SystemClock.elapsedRealtime()

    handler.post(object : Runnable {
      override fun run() {
        tick()
        handler.postDelayed(this, TICK_MS)
      }
    })
  }

  fun stop() {
    connectivityManager.unregisterNetworkCallback(networkCallback)
    thread.quit()
  }

  private fun tick() {
    // elapsedRealtime keeps counting while the cpu sleeps
    val now = SystemClock.elapsedRealtime()
    val gap = now - lastTickAt

    lastTickAt = now

    if (gap > GAP_MS) {
      VoiceLog.add(context, "NATIVE GAP ${gap / 1000}s")
    }

    val state = "screenOn=${powerManager.isInteractive} " +
      "doze=${powerManager.isDeviceIdleMode} " +
      "batterySaver=${powerManager.isPowerSaveMode} " +
      "batteryUnrestricted=${powerManager.isIgnoringBatteryOptimizations(context.packageName)}"

    if (state != lastState) {
      lastState = state
      VoiceLog.add(context, "state: $state")
    }
  }

  private fun logPreviousExit() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return

    val activityManager = context.getSystemService(ActivityManager::class.java)
    val exits = activityManager.getHistoricalProcessExitReasons(null, 0, 3)

    for (exit in exits) {
      val secondsAgo = (System.currentTimeMillis() - exit.timestamp) / 1000

      VoiceLog.add(
        context,
        "earlier exit ${secondsAgo}s ago: ${exit.processName} reason=${exit.reason} ${exit.description}"
      )
    }
  }
}
