package com.stegovault.android

import android.net.Uri
import androidx.core.content.FileProvider

/**
 * FileProvider that reports shared stego files as a generic binary file.
 *
 * WhatsApp (and some other apps) ignore the MIME type on the share intent and ask the
 * provider instead. The stock FileProvider answers "image/png" from the .png name, so
 * WhatsApp treated the stego PNG as a photo and recompressed it, destroying the hidden
 * data. Answering "application/octet-stream" makes them send it as a document, byte for byte.
 */
class StegoShareProvider : FileProvider() {
    override fun getType(uri: Uri): String? {
        if (uri.pathSegments.firstOrNull() == ENCODED_SHARE_ROOT) {
            return if (uri.lastPathSegment?.endsWith(".zip", ignoreCase = true) == true) {
                "application/zip"
            } else {
                "application/octet-stream"
            }
        }
        return super.getType(uri)
    }

    companion object {
        /** Must match the `name` of the encoded_share entry in res/xml/file_paths.xml. */
        const val ENCODED_SHARE_ROOT = "encoded_share"
    }
}
