package com.sharkord.nativeshell

import android.content.Intent
import android.net.Uri
import android.os.PowerManager
import android.provider.Settings
import com.reactnativecommunity.webview.RNCWebView
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val MEDIA_REQUEST_EVENT = "onMediaRequest"

class SharkordNativeModule : Module() {
  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val mediaRequests = MediaRequests { id, origin, audio, video ->
    sendEvent(
      MEDIA_REQUEST_EVENT,
      mapOf("id" to id, "origin" to origin, "audio" to audio, "video" to video)
    )
  }

  override fun definition() = ModuleDefinition {
    Name("SharkordNative")

    Events(MEDIA_REQUEST_EVENT)

    OnCreate {
      RNCWebView.mediaGate = mediaRequests
    }

    OnDestroy {
      RNCWebView.mediaGate = null
    }

    Function("answerMediaRequest") { id: Int, isAllowed: Boolean ->
      mediaRequests.answer(id, isAllowed)
    }

    // throws when the app is in the background, android does not allow it from there
    Function("startVoiceService") { title: String, channelName: String ->
      val intent = Intent(context, VoiceService::class.java)

      intent.putExtra(VoiceService.EXTRA_TITLE, title)
      intent.putExtra(VoiceService.EXTRA_CHANNEL_NAME, channelName)
      context.startService(intent)

      Unit
    }

    Function("stopVoiceService") {
      context.stopService(Intent(context, VoiceService::class.java))

      Unit
    }

    Function("refreshVoiceService") {
      VoiceService.current?.refreshType()

      Unit
    }

    Function("addVoiceLog") { message: String ->
      VoiceLog.add(context, message)
    }

    Function("readVoiceLog") {
      VoiceLog.read(context)
    }

    Function("isBatteryUnrestricted") {
      val powerManager = context.getSystemService(PowerManager::class.java)

      powerManager.isIgnoringBatteryOptimizations(context.packageName)
    }

    Function("requestUnrestrictedBattery") {
      val intent = Intent(
        Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
        Uri.parse("package:${context.packageName}")
      )

      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)

      Unit
    }

    AsyncFunction("clearServerData") { origin: String ->
      ServerData.clear(context, origin)
    }.runOnQueue(Queues.MAIN)
  }
}
