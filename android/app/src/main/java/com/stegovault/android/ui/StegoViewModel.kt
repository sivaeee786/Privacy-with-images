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
    val sizeBytes: Long
)

data class SelectedImageInfo(
    val uri: Uri,
    val name: String,
    val width: Int,
    val height: Int,
    val capacityBytes: Long,
    val previewBitmap: Bitmap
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
    val pendingDecryptedFile: DecryptedFile? = null,
    // Shared status
    val isProcessing: Boolean = false,
    val statusMessage: String? = null,
    val errorMessage: String? = null
) {
    val requiredPayloadBytes: Long?
        get() = inputFile?.let { StegoCrypto.estimatePacketSizeBytes(it.name, it.sizeBytes) }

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

    fun clearMessages() {
        _uiState.update { it.copy(errorMessage = null, statusMessage = null) }
    }

    fun onInputFileSelected(context: Context, uri: Uri) {
        viewModelScope.launch {
            _uiState.update { it.copy(isProcessing = true, errorMessage = null, statusMessage = null) }
            try {
                val info = withContext(Dispatchers.Default) {
                    queryFileInfo(context.contentResolver, uri)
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
            _uiState.update { it.copy(isProcessing = true, errorMessage = null, statusMessage = null) }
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
                    val fileBytes = resolver.openInputStream(fileInfo.uri)?.use { it.readBytes() }
                        ?: throw StegoEncodingException("Could not open input file for reading.")

                    val packet = StegoCrypto.encrypt(
                        filename = fileInfo.name,
                        fileBytes = fileBytes,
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

                _uiState.update {
                    it.copy(
                        isProcessing = false,
                        statusMessage = "Encoded ${fileInfo.name} ($packetSize encrypted bytes) into lossless PNG."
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

    fun extractAndPrepareSave(context: Context, onReadyToSave: (String) -> Unit) {
        val state = _uiState.value
        val stegoInfo = state.stegoImage ?: return
        val personalKey = state.decodeKey

        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isProcessing = true,
                    errorMessage = null,
                    statusMessage = null,
                    pendingDecryptedFile = null
                )
            }
            try {
                val decrypted = withContext(Dispatchers.Default) {
                    val resolver = context.contentResolver
                    val stegoBitmap = resolver.openInputStream(stegoInfo.uri)?.use {
                        LsbSteganography.decodeBitmapUnpremultiplied(it)
                    } ?: throw StegoEncodingException("Could not open stego PNG image.")

                    val packet = try {
                        LsbSteganography.extract(stegoBitmap)
                    } finally {
                        stegoBitmap.recycle()
                    }

                    StegoCrypto.decrypt(packet, personalKey)
                }

                _uiState.update {
                    it.copy(
                        isProcessing = false,
                        pendingDecryptedFile = decrypted
                    )
                }
                onReadyToSave(decrypted.filename)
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

    fun writePendingDecryptedFile(context: Context, outputUri: Uri) {
        val decrypted = _uiState.value.pendingDecryptedFile ?: return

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
                        pendingDecryptedFile = null,
                        statusMessage = "Restored ${decrypted.filename} (${decrypted.data.size} bytes)."
                    )
                }
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(
                        isProcessing = false,
                        errorMessage = e.message ?: "Failed to write restored file."
                    )
                }
            }
        }
    }

    fun cancelPendingSave() {
        _uiState.update { it.copy(pendingDecryptedFile = null) }
    }

    private fun queryFileInfo(resolver: ContentResolver, uri: Uri): SelectedFileInfo {
        var displayName = "selected_file"
        var sizeBytes = -1L

        resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)
            ?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    val sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE)
                    if (nameIdx != -1 && !cursor.isNull(nameIdx)) {
                        displayName = cursor.getString(nameIdx)
                    }
                    if (sizeIdx != -1 && !cursor.isNull(sizeIdx)) {
                        sizeBytes = cursor.getLong(sizeIdx)
                    }
                }
            }

        if (sizeBytes < 0L) {
            sizeBytes = resolver.openInputStream(uri)?.use { stream ->
                var total = 0L
                val buf = ByteArray(8192)
                while (true) {
                    val read = stream.read(buf)
                    if (read == -1) break
                    total += read
                }
                total
            } ?: 0L
        }

        return SelectedFileInfo(uri = uri, name = displayName, sizeBytes = sizeBytes)
    }

    private fun loadImageInfo(resolver: ContentResolver, uri: Uri): SelectedImageInfo {
        val fileInfo = queryFileInfo(resolver, uri)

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
            name = fileInfo.name,
            width = fullWidth,
            height = fullHeight,
            capacityBytes = LsbSteganography.calculateCapacityBytes(fullWidth, fullHeight),
            previewBitmap = previewBitmap
        )
    }
}
