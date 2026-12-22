package com.sharkord.nativeshell

import android.annotation.SuppressLint
import android.content.Context
import android.webkit.WebView
import android.webkit.WebViewClient

private const val CLEAR_PAGE = """
<script>
  localStorage.clear();
  sessionStorage.clear();
  indexedDB.databases().then((all) => all.forEach(({ name }) => indexedDB.deleteDatabase(name)));
</script>
"""
private const val CLEAR_TIME_MS = 2_000L

object ServerData {
  // android can only clear the storage of every server at once, or of a whole host with all of
  // its ports. an empty page with the server's origin reaches exactly its own, also offline
  @SuppressLint("SetJavaScriptEnabled")
  fun clear(context: Context, origin: String) {
    val webView = WebView(context)

    webView.settings.javaScriptEnabled = true
    webView.settings.domStorageEnabled = true
    webView.webViewClient = object : WebViewClient() {
      override fun onPageFinished(view: WebView, url: String?) {
        view.postDelayed({ view.destroy() }, CLEAR_TIME_MS)
      }
    }
    webView.loadDataWithBaseURL("$origin/", CLEAR_PAGE, "text/html", "utf-8", null)
  }
}
