package com.sharkord.nativeshell

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import com.reactnativecommunity.webview.RNCWebView

private const val CHANNEL_ID = "voice"
private const val NOTIFICATION_ID = 1

// keeps a call in the webview running while the phone is locked or another app is open
class VoiceService : Service() {
  private var wakeLock: PowerManager.WakeLock? = null
  private var monitor: DeviceMonitor? = null
  private var title = ""
  private var channelName = ""
  private var foregroundType: Int? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    title = intent?.getStringExtra(EXTRA_TITLE) ?: ""
    channelName = intent?.getStringExtra(EXTRA_CHANNEL_NAME) ?: ""

    if (!enterForeground(getWantedType())) {
      stopSelf()

      return START_NOT_STICKY
    }

    if (current == null) {
      begin()
    }

    // the webview owns the call, restarting the service without it would be pointless
    return START_NOT_STICKY
  }

  // swiping the app away destroys the webview and the call with it
  override fun onTaskRemoved(rootIntent: Intent?) {
    VoiceLog.add(this, "service: app swiped away")
    stopSelf()
  }

  override fun onDestroy() {
    monitor?.stop()
    monitor = null

    wakeLock?.release()
    wakeLock = null

    RNCWebView.keepVisible = false
    current = null

    VoiceLog.add(this, "service: stopped")
    super.onDestroy()
  }

  // the microphone can be granted after the call started. android only accepts the new type
  // while the app is visible, so an unchanged type must not be sent again
  fun refreshType() {
    val wantedType = getWantedType()

    if (wantedType != foregroundType) {
      enterForeground(wantedType)
    }
  }

  private fun begin() {
    // no timeout, a call has no maximum length and the lock ends with the service
    val powerManager = getSystemService(PowerManager::class.java)
    val lock = powerManager.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "sharkord:voice")

    lock.setReferenceCounted(false)
    lock.acquire()
    wakeLock = lock

    RNCWebView.keepVisible = true
    current = this

    VoiceLog.clear(this)
    VoiceLog.add(this, "service: started")

    val deviceMonitor = DeviceMonitor(this)

    deviceMonitor.start()
    monitor = deviceMonitor
  }

  // android rejects the microphone type without the permission, but listening needs none
  private fun getWantedType(): Int {
    val playback = ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
    val permission = checkSelfPermission(Manifest.permission.RECORD_AUDIO)

    if (
      permission != PackageManager.PERMISSION_GRANTED ||
      Build.VERSION.SDK_INT < Build.VERSION_CODES.R
    ) {
      return playback
    }

    return playback or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
  }

  private fun enterForeground(type: Int): Boolean {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        startForeground(NOTIFICATION_ID, createNotification(), type)
      } else {
        startForeground(NOTIFICATION_ID, createNotification())
      }

      foregroundType = type

      return true
    } catch (error: RuntimeException) {
      // thrown when the app is no longer visible
      VoiceLog.add(this, "service: could not enter the foreground, $error")

      return false
    }
  }

  private fun createNotification(): Notification {
    val channel = NotificationChannel(
      CHANNEL_ID,
      channelName,
      NotificationManager.IMPORTANCE_LOW
    )
    val notificationManager = getSystemService(NotificationManager::class.java)

    notificationManager.createNotificationChannel(channel)

    val launchIntent = packageManager.getLaunchIntentForPackage(packageName)
    val openApp = PendingIntent.getActivity(
      this,
      0,
      launchIntent,
      PendingIntent.FLAG_IMMUTABLE
    )

    return Notification.Builder(this, CHANNEL_ID)
      .setContentTitle(title)
      .setContentText(channelName)
      .setSmallIcon(android.R.drawable.ic_btn_speak_now)
      .setContentIntent(openApp)
      .setOngoing(true)
      .build()
  }

  companion object {
    const val EXTRA_TITLE = "title"
    const val EXTRA_CHANNEL_NAME = "channelName"

    @Volatile
    var current: VoiceService? = null
      private set
  }
}
