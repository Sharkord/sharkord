package com.sharkord.nativeshell

import android.content.Context
import android.util.Log
import java.io.File
import java.time.LocalTime
import java.time.temporal.ChronoUnit

// written to disk, so the log survives android killing the app
object VoiceLog {
  private fun getFile(context: Context) = File(context.filesDir, "voice-log.txt")

  @Synchronized
  fun add(context: Context, message: String) {
    val time = LocalTime.now().truncatedTo(ChronoUnit.SECONDS)

    Log.i("SharkordVoice", message)
    getFile(context).appendText("$time $message\n")
  }

  @Synchronized
  fun read(context: Context): String {
    val file = getFile(context)

    return if (file.exists()) file.readText() else ""
  }

  @Synchronized
  fun clear(context: Context) {
    getFile(context).delete()
  }
}
