package com.sharkord.nativeshell

import com.reactnativecommunity.webview.RNCWebView
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

private class PendingRequest(val allow: Runnable, val deny: Runnable)

// holds a page's request for the microphone or the camera until the app answers it
class MediaRequests(
  private val onRequest: (id: Int, origin: String, audio: Boolean, video: Boolean) -> Unit
) : RNCWebView.MediaGate {
  private val nextId = AtomicInteger()
  private val pending = ConcurrentHashMap<Int, PendingRequest>()

  override fun onRequest(
    origin: String,
    audio: Boolean,
    video: Boolean,
    allow: Runnable,
    deny: Runnable
  ) {
    val id = nextId.incrementAndGet()

    pending[id] = PendingRequest(allow, deny)
    onRequest(id, origin, audio, video)
  }

  fun answer(id: Int, isAllowed: Boolean) {
    val request = pending.remove(id) ?: return

    if (isAllowed) {
      request.allow.run()
    } else {
      request.deny.run()
    }
  }
}
