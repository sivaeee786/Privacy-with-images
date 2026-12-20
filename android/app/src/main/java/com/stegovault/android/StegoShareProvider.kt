package com.stegovault.android

import android.net.Uri
import androidx.core.content.FileProvider

/**
 * FileProvider that reports shared stego files as a generic binary file.
 *
 * WhatsApp (and some other apps) ignore the MIME type on the share intent and ask the
 * provider instead. The stock FileProvider answers "image/png" from the .png name, so
 * WhatsApp treated the stego PNG as a photo and recompressed it, destroying the hidden
 * data. Answering a non-image type makes them send it as a document, byte for byte.
 *
 * The type is StegoVault's own (not "application/octet-stream"): WhatsApp picks the
 * document's file ending from the type, and octet-stream turned "stego_x.png" into
 * "stego_x.bin". A type with no known ending lets it keep the original .png name.
 */
class StegoShareProvider : FileProvider() {
    override fun getType(uri: Uri): String? {
        if (uri.pathSegments.firstOrNull() == ENCODED_SHARE_ROOT) {
            return STEGO_SHARE_MIME
        }
        return super.getType(uri)
    }

    companion object {
        /** Must match the `name` of the encoded_share entry in res/xml/file_paths.xml. */
        const val ENCODED_SHARE_ROOT = "encoded_share"

        /** Non-image type for shared stego PNGs, with no file ending mapped to it. */
        const val STEGO_SHARE_MIME = "application/x-stegovault-png"
    }
}
