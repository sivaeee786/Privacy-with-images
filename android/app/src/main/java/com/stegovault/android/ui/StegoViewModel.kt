package com.stegovault.android.ui

import android.content.ContentResolver
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.OpenableColumns
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.stegovault.android.crypto.DecryptedFile
import com.stegovault.android.crypto.PreparedPayload
import com.stegovault.android.crypto.StegoCrypto
import com.stegovault.android.crypto.StegoCryptoException
import com.stegovault.android.stego.LsbSteganography
import com.stegovault.android.stego.StegoEncodingException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

data class SelectedFileInfo(
    val uri: Uri,
    val name: String,
    val originalSizeBytes: Long,
    val preparedPayload: PreparedPayload
) {
    val effectiveSizeBytes: Long
        get() = preparedPayload.bytes.size.toLong()

    val isCompressed: Boolean
        get() = preparedPayload.isCompressed
}

data class SelectedImageInfo(
    val uri: Uri,
    val name: String,
    val width: Int,
    val height: Int,
    val capacityBytes: Long,
    val previewBitmap: Bitmap
)

data class DecodedPreviewResult(
    val file: DecryptedFile,
    val previewBitmap: Bitmap? = null,
    val previewText: String? = null
)

data class StegoUiState(
    val selectedTab: Int = 0,
    // Encode state
    val inputFile: SelectedFileInfo? = null,
    val coverImage: SelectedImageInfo? = null,
    val encodeKey: String = "",
    val isEncodeKeyVisible: Boolean = false,
    // Decode state
    val stegoImage: SelectedImageInfo? = null,
    val decodeKey: String = "",
    val isDecodeKeyVisible: Boolean = false,
    val decodedPreview: DecodedPreviewResult? = null,
    // Shared status
    val isProcessing: Boolean = false,
    val statusMessage: String? = null,
    val errorMessage: String? = null
) {
    val requiredPayloadBytes: Long?
        get() = inputFile?.let { StegoCrypto.estimatePacketSizeBytes(it.name, it.effectiveSizeBytes) }

    val exceedsCapacity: Boolean
        get() {
            val req = requiredPayloadBytes ?: return false
            val cap = coverImage?.capacityBytes ?: return false
            return req > cap
        }

    val canEncode: Boolean
        get() = !isProcessing &&
            inputFile != null &&
            coverImage != null &&
            encodeKey.isNotEmpty() &&
            !exceedsCapacity

    val canDecode: Boolean
        get() = !isProcessing &&
            stegoImage != null &&
            decodeKey.isNotEmpty()
}

class StegoViewModel : ViewModel() {

    private val _uiState = MutableStateFlow(StegoUiState())
    val uiState: StateFlow<StegoUiState> = _uiState.asStateFlow()

    fun selectTab(index: Int) {
        _uiState.update { it.copy(selectedTab = index, errorMessage = null, statusMessage = null) }
    }

    fun updateEncodeKey(value: String) {
        _uiState.update { it.copy(encodeKey = value, errorMessage = null) }
    }

    fun toggleEncodeKeyVisibility() {
        _uiState.update { it.copy(isEncodeKeyVisible = !it.isEncodeKeyVisible) }
    }

    fun updateDecodeKey(value: String) {
        _uiState.update { it.copy(decodeKey = value, errorMessage = null) }
    }

    fun toggleDecodeKeyVisibility() {
        _uiState.update { it.copy(isDecodeKeyVisible = !it.isDecodeKeyVisible) }
    }

    fun onInputFileSelected(context: Context, uri: Uri) {
        viewModelScope.launch {
            _uiState.update { it.copy(isProcessing = true, errorMessage = null, statusMessage = null) }
            try {
                val info = withContext(Dispatchers.Default) {
                    loadAndCompressFileInfo(context.contentResolver, uri)
                }
                _uiState.update { it.copy(inputFile = info, isProcessing = false) }
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(
                        isProcessing = false,
                        errorMessage = e.message ?: "Unable to read the selected input file."
                    )
                }
            }
        }
    }

    fun onCoverImageSelected(context: Context, uri: Uri) {
        viewModelScope.launch {
            _uiState.update { it.copy(isProcessing = true, errorMessage = null, statusMessage = null) }
            try {
                val imageInfo = withContext(Dispatchers.Default) {
                    loadImageInfo(context.contentResolver, uri)
                }
                _uiState.update { it.copy(coverImage = imageInfo, isProcessing = false) }
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(
                        isProcessing = false,
                        errorMessage = e.message ?: "Unable to load the selected cover image."
                    )
                }
            }
        }
    }

    fun onStegoImageSelected(context: Context, uri: Uri) {
        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isProcessing = true,
                    errorMessage = null,
                    statusMessage = null,
                    decodedPreview = null
                )
            }
            try {
                val imageInfo = withContext(Dispatchers.Default) {
                    loadImageInfo(context.contentResolver, uri)
                }
                _uiState.update { it.copy(stegoImage = imageInfo, isProcessing = false) }
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(
                        isProcessing = false,
                        errorMessage = e.message ?: "Unable to load the selected PNG image."
                    )
                }
            }
        }
    }

    fun suggestedStegoFilename(): String {
        val rawName = _uiState.value.coverImage?.name ?: "image"
        val base = rawName.substringBeforeLast('.')
        return "stego_$base.png"
    }

    fun encodeAndSave(context: Context, outputUri: Uri) {
        val state = _uiState.value
        val fileInfo = state.inputFile ?: return
        val coverInfo = state.coverImage ?: return
        val personalKey = state.encodeKey

        viewModelScope.launch {
            _uiState.update { it.copy(isProcessing = true, errorMessage = null, statusMessage = null) }
            try {
                val packetSize = withContext(Dispatchers.Default) {
                    val resolver = context.contentResolver
                    val packet = StegoCrypto.encryptPrepared(
                        filename = fileInfo.name,
                        prepared = fileInfo.preparedPayload,
                        personalKey = personalKey
                    )

                    val coverBitmap = resolver.openInputStream(coverInfo.uri)?.use {
                        LsbSteganography.decodeBitmapUnpremultiplied(it)
                    } ?: throw StegoEncodingException("Could not open cover image for encoding.")

                    try {
                        resolver.openOutputStream(outputUri)?.use { out ->
                            LsbSteganography.embed(coverBitmap, packet, out)
                        } ?: throw StegoEncodingException("Could not open destination URI for writing.")
                    } finally {
                        coverBitmap.recycle()
                    }
                    packet.size
                }

                val compressionNote = if (fileInfo.isCompressed) " (compressed)" else ""
                _uiState.update {
                    it.copy(
                        isProcessing = false,
                        statusMessage = "Hidden ${fileInfo.name}$compressionNote ($packetSize bytes) inside PNG."
                    )
                }
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(
                        isProcessing = false,
                        errorMessage = e.message ?: "Encoding failed."
                    )
                }
            }
        }
    }

    fun decodeForPreview(context: Context) {
        val state = _uiState.value
        val stegoInfo = state.stegoImage ?: return
        val personalKey = state.decodeKey

        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isProcessing = true,
                    errorMessage = null,
                    statusMessage = null,
                    decodedPreview = null
                )
            }
            try {
                val previewResult = withContext(Dispatchers.Default) {
                    val resolver = context.contentResolver
                    val stegoBitmap = resolver.openInputStream(stegoInfo.uri)?.use {
                        LsbSteganography.decodeBitmapUnpremultiplied(it)
                    } ?: throw StegoEncodingException("Could not open stego PNG image.")

                    val packet = try {
                        LsbSteganography.extract(stegoBitmap)
                    } finally {
                        stegoBitmap.recycle()
                    }

                    val decrypted = StegoCrypto.decrypt(packet, personalKey)
                    buildPreviewResult(decrypted)
                }

                _uiState.update {
                    it.copy(
                        isProcessing = false,
                        decodedPreview = previewResult
                    )
                }
            } catch (e: StegoCryptoException) {
                _uiState.update {
                    it.copy(isProcessing = false, errorMessage = e.message)
                }
            } catch (e: StegoEncodingException) {
                _uiState.update {
                    it.copy(isProcessing = false, errorMessage = e.message)
                }
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(
                        isProcessing = false,
                        errorMessage = e.message ?: "Decoding failed."
                    )
                }
            }
        }
    }

    fun writeDecodedFile(context: Context, outputUri: Uri) {
        val decrypted = _uiState.value.decodedPreview?.file ?: return

        viewModelScope.launch {
            _uiState.update { it.copy(isProcessing = true, errorMessage = null) }
            try {
                withContext(Dispatchers.Default) {
                    context.contentResolver.openOutputStream(outputUri)?.use { out ->
                        out.write(decrypted.data)
                    } ?: throw StegoEncodingException("Could not open output file for writing.")
                }

                _uiState.update {
                    it.copy(
                        isProcessing = false,
                        statusMessage = "Saved ${decrypted.filename} (${decrypted.data.size} bytes)."
                    )
                }
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(
                        isProcessing = false,
                        errorMessage = e.message ?: "Failed to save restored file."
                    )
                }
            }
        }
    }

    private fun buildPreviewResult(decrypted: DecryptedFile): DecodedPreviewResult {
        val bitmap = BitmapFactory.decodeByteArray(decrypted.data, 0, decrypted.data.size)
        if (bitmap != null) {
            return DecodedPreviewResult(file = decrypted, previewBitmap = bitmap)
        }

        val textPreview = extractPrintableTextPreview(decrypted.data)
        return DecodedPreviewResult(file = decrypted, previewText = textPreview)
    }

    private fun extractPrintableTextPreview(bytes: ByteArray): String? {
        if (bytes.isEmpty()) return ""
        val sampleLimit = minOf(bytes.size, 8192)
        for (i in 0 until sampleLimit) {
            val b = bytes[i].toInt() and 0xFF
            if (b == 0) return null // binary NUL byte
        }
        val decoded = String(bytes, 0, sampleLimit, Charsets.UTF_8)
        val nonPrintableCount = decoded.count { ch ->
            ch.isISOControl() && ch != '\n' && ch != '\r' && ch != '\t'
        }
        if (nonPrintableCount > decoded.length / 20) return null
        return if (bytes.size > sampleLimit) "${decoded.take(4000)}\n..." else decoded.take(4000)
    }

    private fun queryDisplayName(resolver: ContentResolver, uri: Uri): String {
        var displayName = "selected_file"
        resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
            ?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (nameIdx != -1 && !cursor.isNull(nameIdx)) {
                        displayName = cursor.getString(nameIdx)
                    }
                }
            }
        return displayName
    }

    private fun loadAndCompressFileInfo(resolver: ContentResolver, uri: Uri): SelectedFileInfo {
        val displayName = queryDisplayName(resolver, uri)
        val rawBytes = resolver.openInputStream(uri)?.use { it.readBytes() }
            ?: throw StegoEncodingException("Could not open selected input file.")
        val prepared = StegoCrypto.compressIfSmaller(rawBytes)
        return SelectedFileInfo(
            uri = uri,
            name = displayName,
            originalSizeBytes = rawBytes.size.toLong(),
            preparedPayload = prepared
        )
    }

    private fun loadImageInfo(resolver: ContentResolver, uri: Uri): SelectedImageInfo {
        val displayName = queryDisplayName(resolver, uri)

        val boundsOptions = BitmapFactory.Options().apply {
            inJustDecodeBounds = true
            inPremultiplied = false
        }
        resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, boundsOptions) }

        val fullWidth = boundsOptions.outWidth
        val fullHeight = boundsOptions.outHeight
        if (fullWidth <= 0 || fullHeight <= 0) {
            throw StegoEncodingException("Selected file is not a valid image.")
        }

        val maxPreviewDim = 1024
        var sampleSize = 1
        while ((fullWidth / sampleSize) > maxPreviewDim || (fullHeight / sampleSize) > maxPreviewDim) {
            sampleSize *= 2
        }

        val previewOptions = BitmapFactory.Options().apply {
            inSampleSize = sampleSize
            inPreferredConfig = Bitmap.Config.ARGB_8888
        }
        val previewBitmap = resolver.openInputStream(uri)?.use {
            BitmapFactory.decodeStream(it, null, previewOptions)
        } ?: throw StegoEncodingException("Unable to decode image preview.")

        return SelectedImageInfo(
            uri = uri,
            name = displayName,
            width = fullWidth,
            height = fullHeight,
            capacityBytes = LsbSteganography.calculateCapacityBytes(fullWidth, fullHeight),
            previewBitmap = previewBitmap
        )
    }
}
