package com.stegovault.android.ui

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.OpenableColumns
import android.webkit.MimeTypeMap
import android.widget.Toast
import androidx.core.content.FileProvider
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.stegovault.android.crypto.DecryptedFile
import com.stegovault.android.crypto.PreparedPayload
import com.stegovault.android.crypto.StegoCrypto
import com.stegovault.android.crypto.StegoCryptoException
import com.stegovault.android.stego.LsbSteganography
import com.stegovault.android.stego.StegoEncodingException
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.util.Locale
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

data class SelectedFileInfo(
    val uri: Uri,
    val originalName: String,
    val originalBytes: ByteArray,
    val originalSizeBytes: Long,
    val originalPrepared: PreparedPayload,
    val isImage: Boolean,
    val name: String,
    val preparedPayload: PreparedPayload,
    val resizeSummary: String? = null
) {
    val effectiveSizeBytes: Long
        get() = preparedPayload.bytes.size.toLong()

    val isCompressed: Boolean
        get() = preparedPayload.isCompressed || resizeSummary != null

    override fun equals(other: Any?): Boolean {
        if (this === other) return true
        if (other !is SelectedFileInfo) return false
        return uri == other.uri &&
            name == other.name &&
            originalSizeBytes == other.originalSizeBytes &&
            preparedPayload == other.preparedPayload &&
            resizeSummary == other.resizeSummary
    }

    override fun hashCode(): Int {
        var result = uri.hashCode()
        result = 31 * result + name.hashCode()
        result = 31 * result + originalSizeBytes.hashCode()
        result = 31 * result + preparedPayload.hashCode()
        result = 31 * result + (resizeSummary?.hashCode() ?: 0)
        return result
    }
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
    val inputMode: Int = 0,
    val secretMessage: String = "",
    // Encode state
    val pickedFile: SelectedFileInfo? = null,
    val messageInput: SelectedFileInfo? = null,
    val coverImage: SelectedImageInfo? = null,
    val encodeKey: String = "",
    val isEncodeKeyVisible: Boolean = false,
    val lastEncodedShareFilePath: String? = null,
    val lastEncodedShareName: String? = null,
    val showEncodeDoneDialog: Boolean = false,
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
    val inputFile: SelectedFileInfo?
        get() = if (inputMode == 2) messageInput else pickedFile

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

    fun selectInputMode(mode: Int) {
        _uiState.update { it.copy(inputMode = mode, errorMessage = null, statusMessage = null) }
    }

    fun updateSecretMessage(text: String) {
        if (text.isEmpty()) {
            _uiState.update {
                it.copy(
                    secretMessage = "",
                    messageInput = null,
                    errorMessage = null,
                    statusMessage = null
                )
            }
            return
        }
        val rawBytes = text.toByteArray(Charsets.UTF_8)
        val prepared = StegoCrypto.compressIfSmaller(rawBytes)
        val info = SelectedFileInfo(
            uri = Uri.EMPTY,
            originalName = "secret_message.txt",
            originalBytes = rawBytes,
            originalSizeBytes = rawBytes.size.toLong(),
            originalPrepared = prepared,
            isImage = false,
            name = "secret_message.txt",
            preparedPayload = prepared
        )
        _uiState.update {
            it.copy(
                secretMessage = text,
                messageInput = info,
                errorMessage = null,
                statusMessage = null
            )
        }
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
                val currentCover = _uiState.value.coverImage
                val info = withContext(Dispatchers.Default) {
                    val base = loadAndCompressFileInfo(context.contentResolver, uri)
                    fitInputToCoverCapacity(base, currentCover)
                }
                _uiState.update { it.copy(pickedFile = info, isProcessing = false) }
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
                val currentInput = _uiState.value.pickedFile
                val (imageInfo, fittedInput) = withContext(Dispatchers.Default) {
                    val cover = loadImageInfo(context.contentResolver, uri)
                    val updatedInput = currentInput?.let { fitInputToCoverCapacity(it, cover) }
                    cover to updatedInput
                }
                _uiState.update {
                    it.copy(
                        coverImage = imageInfo,
                        pickedFile = fittedInput ?: it.pickedFile,
                        isProcessing = false
                    )
                }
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
                val (imageInfo, wasZip) = withContext(Dispatchers.Default) {
                    val resolver = context.contentResolver
                    val displayName = queryDisplayName(resolver, uri)
                    val mimeType = resolver.getType(uri)
                    val looksLikeZip = mimeType == "application/zip" ||
                        mimeType == "application/x-zip-compressed" ||
                        displayName.endsWith(".zip", ignoreCase = true) ||
                        hasZipMagicHeader(resolver, uri)

                    if (looksLikeZip) {
                        val extractedFile = extractFirstPngFromZipToCache(context, resolver, uri)
                        val info = loadImageInfo(resolver, Uri.fromFile(extractedFile))
                            .copy(name = extractedFile.name)
                        info to true
                    } else {
                        loadImageInfo(resolver, uri) to false
                    }
                }
                _uiState.update {
                    it.copy(
                        stegoImage = imageInfo,
                        isProcessing = false,
                        statusMessage = if (wasZip) "Extracted ${imageInfo.name} from ZIP." else null
                    )
                }
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(
                        isProcessing = false,
                        errorMessage = e.message ?: "Unable to load the selected PNG or ZIP file."
                    )
                }
            }
        }
    }

    private fun hasZipMagicHeader(resolver: ContentResolver, uri: Uri): Boolean {
        return try {
            val header = ByteArray(4)
            val read = resolver.openInputStream(uri)?.use { it.read(header) } ?: 0
            read == 4 &&
                header[0] == 0x50.toByte() &&
                header[1] == 0x4B.toByte() &&
                header[2] == 0x03.toByte() &&
                header[3] == 0x04.toByte()
        } catch (_: Exception) {
            false
        }
    }

    private fun extractFirstPngFromZipToCache(
        context: Context,
        resolver: ContentResolver,
        zipUri: Uri
    ): File {
        val inputDir = File(context.cacheDir, "stego_zip_input").apply {
            if (exists()) {
                listFiles()?.forEach { it.delete() }
            } else {
                mkdirs()
            }
        }
        val maxPngBytes = 150L * 1024L * 1024L

        resolver.openInputStream(zipUri)?.use { rawIn ->
            ZipInputStream(rawIn).use { zipIn ->
                while (true) {
                    val entry = zipIn.nextEntry ?: break
                    val entryName = entry.name
                    val isCandidatePng = !entry.isDirectory &&
                        !entryName.startsWith("__MACOSX/") &&
                        entryName.endsWith(".png", ignoreCase = true)

                    if (!isCandidatePng) {
                        zipIn.closeEntry()
                        continue
                    }

                    val safeName = sanitizeShareFilename(entryName, "stego_image.png")
                    val outFile = File(inputDir, safeName)
                    var totalBytes = 0L
                    try {
                        FileOutputStream(outFile).use { out ->
                            val buffer = ByteArray(8192)
                            while (true) {
                                val read = zipIn.read(buffer)
                                if (read <= 0) break
                                totalBytes += read
                                if (totalBytes > maxPngBytes) {
                                    throw StegoEncodingException("The PNG inside this ZIP file is too large.")
                                }
                                out.write(buffer, 0, read)
                            }
                        }
                        zipIn.closeEntry()
                    } catch (e: Exception) {
                        outFile.delete()
                        throw e
                    }

                    if (!hasPngMagicHeader(outFile)) {
                        outFile.delete()
                        throw StegoEncodingException("The file inside this ZIP is not a valid PNG image.")
                    }
                    return outFile
                }
            }
        } ?: throw StegoEncodingException("Could not open the selected ZIP file.")

        throw StegoEncodingException("No PNG image was found inside this ZIP file.")
    }

    private fun hasPngMagicHeader(file: File): Boolean {
        return try {
            val expected = byteArrayOf(
                0x89.toByte(), 0x50.toByte(), 0x4E.toByte(), 0x47.toByte(),
                0x0D.toByte(), 0x0A.toByte(), 0x1A.toByte(), 0x0A.toByte()
            )
            val header = ByteArray(8)
            val read = file.inputStream().use { it.read(header) }
            read == 8 && header.contentEquals(expected)
        } catch (_: Exception) {
            false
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
        val rawSuggestedName = suggestedStegoFilename()
        val appContext = context.applicationContext

        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isProcessing = true,
                    errorMessage = null,
                    statusMessage = null,
                    lastEncodedShareFilePath = null,
                    lastEncodedShareName = null,
                    showEncodeDoneDialog = false
                )
            }
            try {
                val (packetSize, cachedFile) = withContext(Dispatchers.Default) {
                    val resolver = appContext.contentResolver
                    val packet = StegoCrypto.encryptPrepared(
                        filename = fileInfo.name,
                        prepared = fileInfo.preparedPayload,
                        personalKey = personalKey
                    )

                    val coverBitmap = resolver.openInputStream(coverInfo.uri)?.use {
                        LsbSteganography.decodeBitmapUnpremultiplied(it)
                    } ?: throw StegoEncodingException("Could not open cover image for encoding.")

                    val safeShareName = sanitizeShareFilename(rawSuggestedName, "stego_image.png")
                    val shareDir = File(appContext.cacheDir, "encoded_share").apply {
                        if (exists()) {
                            listFiles()?.forEach { it.delete() }
                        } else {
                            mkdirs()
                        }
                    }
                    val tempShareFile = File(shareDir, safeShareName)

                    val cachedForShare: File? = try {
                        FileOutputStream(tempShareFile).use { tempOut ->
                            LsbSteganography.embed(coverBitmap, packet, tempOut)
                        }
                        resolver.openOutputStream(outputUri)?.use { out ->
                            tempShareFile.inputStream().use { input ->
                                input.copyTo(out)
                            }
                        } ?: throw StegoEncodingException("Could not open destination file for writing.")
                        tempShareFile
                    } catch (cacheError: Exception) {
                        tempShareFile.delete()
                        if (cacheError is StegoEncodingException) {
                            throw cacheError
                        }
                        resolver.openOutputStream(outputUri)?.use { out ->
                            LsbSteganography.embed(coverBitmap, packet, out)
                        } ?: throw StegoEncodingException("Could not open destination file for writing.")
                        null
                    } finally {
                        coverBitmap.recycle()
                    }

                    packet.size to cachedForShare
                }

                val note = when {
                    fileInfo.resizeSummary != null -> " (resized photo)"
                    fileInfo.preparedPayload.isCompressed -> " (compressed)"
                    else -> ""
                }
                val doneMessage = "Encoding Done! Hidden ${fileInfo.name}$note ($packetSize bytes) inside PNG."
                _uiState.update {
                    it.copy(
                        isProcessing = false,
                        lastEncodedShareFilePath = cachedFile?.absolutePath,
                        lastEncodedShareName = cachedFile?.name,
                        showEncodeDoneDialog = true,
                        statusMessage = doneMessage
                    )
                }
                Toast.makeText(appContext, "Encoding Done!", Toast.LENGTH_LONG).show()
            } catch (e: Exception) {
                val errMsg = e.message ?: "Encoding failed."
                _uiState.update {
                    it.copy(
                        isProcessing = false,
                        errorMessage = errMsg
                    )
                }
                Toast.makeText(appContext, errMsg, Toast.LENGTH_LONG).show()
            }
        }
    }

    fun dismissEncodeDoneDialog() {
        _uiState.update { it.copy(showEncodeDoneDialog = false) }
    }

    fun shareEncodedAsFile(
        context: Context,
        preferWhatsApp: Boolean,
        wrapInZip: Boolean
    ) {
        val state = _uiState.value
        val sourcePath = state.lastEncodedShareFilePath ?: return
        val sourceName = state.lastEncodedShareName ?: "stego_image.png"

        viewModelScope.launch {
            _uiState.update { it.copy(errorMessage = null) }
            try {
                val (shareUri, mimeType, displayName) = withContext(Dispatchers.IO) {
                    val sourceFile = File(sourcePath)
                    if (!sourceFile.exists() || sourceFile.length() == 0L) {
                        throw StegoEncodingException("Encoded file is no longer cached. Please save it again to share.")
                    }

                    val targetFile: File
                    val targetMime: String
                    if (wrapInZip) {
                        val shareDir = sourceFile.parentFile ?: File(context.cacheDir, "encoded_share").apply { mkdirs() }
                        val zipBase = sourceName.substringBeforeLast('.').ifBlank { "stego_image" }
                        val zipFile = File(shareDir, "$zipBase.zip")
                        if (zipFile.exists()) zipFile.delete()
                        ZipOutputStream(FileOutputStream(zipFile)).use { zipOut ->
                            zipOut.putNextEntry(ZipEntry(sourceName))
                            sourceFile.inputStream().use { input ->
                                input.copyTo(zipOut)
                            }
                            zipOut.closeEntry()
                        }
                        targetFile = zipFile
                        targetMime = "application/zip"
                    } else {
                        targetFile = sourceFile
                        targetMime = "application/octet-stream"
                    }

                    val contentUri = FileProvider.getUriForFile(
                        context,
                        "${context.packageName}.fileprovider",
                        targetFile
                    )
                    Triple(contentUri, targetMime, targetFile.name)
                }

                fun buildShareIntent(targetPackage: String?): Intent {
                    return Intent(Intent.ACTION_SEND).apply {
                        type = mimeType
                        putExtra(Intent.EXTRA_STREAM, shareUri)
                        clipData = ClipData.newRawUri(displayName, shareUri)
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        if (targetPackage != null) {
                            setPackage(targetPackage)
                        }
                        if (context !is Activity) {
                            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        }
                    }
                }

                if (preferWhatsApp) {
                    val launchedWhatsApp = try {
                        context.startActivity(buildShareIntent("com.whatsapp"))
                        true
                    } catch (_: ActivityNotFoundException) {
                        try {
                            context.startActivity(buildShareIntent("com.whatsapp.w4b"))
                            true
                        } catch (_: ActivityNotFoundException) {
                            false
                        }
                    }
                    if (!launchedWhatsApp) {
                        val chooser = Intent.createChooser(buildShareIntent(null), "Share as file").apply {
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                            if (context !is Activity) {
                                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                            }
                        }
                        context.startActivity(chooser)
                    }
                } else {
                    val chooser = Intent.createChooser(buildShareIntent(null), "Share as file").apply {
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        if (context !is Activity) {
                            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        }
                    }
                    context.startActivity(chooser)
                }
            } catch (_: ActivityNotFoundException) {
                _uiState.update {
                    it.copy(errorMessage = "No app found on this device to share this file.")
                }
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(errorMessage = e.message ?: "Could not open share sheet.")
                }
            }
        }
    }

    private fun sanitizeShareFilename(rawName: String, fallback: String): String {
        val base = rawName
            .substringAfterLast('/')
            .substringAfterLast('\\')
            .trim()
        return base
            .replace(Regex("[^A-Za-z0-9._-]"), "_")
            .trimStart('.')
            .ifBlank { fallback }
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

    fun openDecodedPreviewExternally(context: Context) {
        val preview = _uiState.value.decodedPreview ?: return
        val decrypted = preview.file

        viewModelScope.launch {
            _uiState.update { it.copy(errorMessage = null) }
            try {
                val (uri, mimeType) = withContext(Dispatchers.IO) {
                    val previewDir = File(context.cacheDir, "decoded_preview").apply {
                        if (exists()) {
                            listFiles()?.forEach { it.delete() }
                        } else {
                            mkdirs()
                        }
                    }

                    val rawBase = decrypted.filename
                        .substringAfterLast('/')
                        .substringAfterLast('\\')
                        .trim()
                    val safeName = rawBase
                        .replace(Regex("[^A-Za-z0-9._-]"), "_")
                        .trimStart('.')
                        .ifBlank {
                            if (preview.previewBitmap != null) "preview.png" else "decoded_file"
                        }

                    val tempFile = File(previewDir, safeName)
                    tempFile.writeBytes(decrypted.data)

                    val ext = safeName.substringAfterLast('.', "").lowercase(Locale.ROOT)
                    val resolvedMime = if (ext.isNotEmpty()) {
                        MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext)
                    } else {
                        null
                    } ?: when {
                        preview.previewBitmap != null -> "image/*"
                        preview.previewText != null -> "text/plain"
                        else -> "*/*"
                    }

                    val contentUri = FileProvider.getUriForFile(
                        context,
                        "${context.packageName}.fileprovider",
                        tempFile
                    )
                    contentUri to resolvedMime
                }

                val viewIntent = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(uri, mimeType)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                val chooser = Intent.createChooser(viewIntent, "Open with").apply {
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    if (context !is Activity) {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                }
                context.startActivity(chooser)
            } catch (_: ActivityNotFoundException) {
                _uiState.update {
                    it.copy(errorMessage = "No app found on this device to open ${decrypted.filename}.")
                }
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(errorMessage = e.message ?: "Could not open temporary preview file.")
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
            if (b == 0) return null
        }
        val decoded = String(bytes, 0, sampleLimit, Charsets.UTF_8)
        val nonPrintableCount = decoded.count { ch ->
            ch.isISOControl() && ch != '\n' && ch != '\r' && ch != '\t'
        }
        if (nonPrintableCount > decoded.length / 20) return null
        return if (bytes.size > sampleLimit) "${decoded.take(4000)}\n..." else decoded.take(4000)
    }

    private fun fitInputToCoverCapacity(
        info: SelectedFileInfo,
        cover: SelectedImageInfo?
    ): SelectedFileInfo {
        if (!info.isImage || cover == null) {
            return info.copy(
                name = info.originalName,
                preparedPayload = info.originalPrepared,
                resizeSummary = null
            )
        }

        val originalNeeded = StegoCrypto.estimatePacketSizeBytes(
            info.originalName,
            info.originalPrepared.bytes.size.toLong()
        )
        if (originalNeeded <= cover.capacityBytes) {
            return info.copy(
                name = info.originalName,
                preparedPayload = info.originalPrepared,
                resizeSummary = null
            )
        }

        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(info.originalBytes, 0, info.originalBytes.size, bounds)
        val origW = bounds.outWidth
        val origH = bounds.outHeight
        if (origW <= 0 || origH <= 0) return info

        val jpgName = info.originalName.substringBeforeLast('.') + ".jpg"
        val overhead = StegoCrypto.estimatePacketSizeBytes(jpgName, 0L)
        val targetPayloadBytes = cover.capacityBytes - overhead
        if (targetPayloadBytes <= 512L) return info

        val origMaxDim = max(origW, origH)
        var sampleSize = 1
        while ((origMaxDim / sampleSize) > 2048) {
            sampleSize *= 2
        }
        val decodeOpts = BitmapFactory.Options().apply { inSampleSize = sampleSize }
        val baseBitmap = BitmapFactory.decodeByteArray(info.originalBytes, 0, info.originalBytes.size, decodeOpts)
            ?: return info

        val candidateDims = listOf(1600, 1280, 1024, 800, 640, 480, 320, 240)
            .map { min(origMaxDim, it) }
            .filter { it >= 120 }
            .distinct()
            .sortedDescending()
        val qualities = listOf(82, 72, 60, 48, 36)

        var bestBytes: ByteArray? = null
        var bestW = origW
        var bestH = origH

        try {
            for (maxDim in candidateDims) {
                val scale = min(1.0f, maxDim.toFloat() / origMaxDim.toFloat())
                val targetW = max(1, (origW * scale).roundToInt())
                val targetH = max(1, (origH * scale).roundToInt())
                val scaled = if (baseBitmap.width == targetW && baseBitmap.height == targetH) {
                    baseBitmap
                } else {
                    Bitmap.createScaledBitmap(baseBitmap, targetW, targetH, true)
                }

                try {
                    for (quality in qualities) {
                        val out = ByteArrayOutputStream()
                        scaled.compress(Bitmap.CompressFormat.JPEG, quality, out)
                        val jpegBytes = out.toByteArray()

                        if (bestBytes == null || jpegBytes.size < bestBytes.size) {
                            bestBytes = jpegBytes
                            bestW = targetW
                            bestH = targetH
                        }

                        if (jpegBytes.size.toLong() <= targetPayloadBytes) {
                            return info.copy(
                                name = jpgName,
                                preparedPayload = PreparedPayload(jpegBytes, isCompressed = false),
                                resizeSummary = "Auto-resized ${origW}×${origH} → ${targetW}×${targetH}"
                            )
                        }
                    }
                } finally {
                    if (scaled !== baseBitmap) {
                        scaled.recycle()
                    }
                }
            }
        } finally {
            baseBitmap.recycle()
        }

        val fallbackBytes = bestBytes ?: return info
        return if (fallbackBytes.size < info.originalPrepared.bytes.size) {
            info.copy(
                name = jpgName,
                preparedPayload = PreparedPayload(fallbackBytes, isCompressed = false),
                resizeSummary = "Auto-resized ${origW}×${origH} → ${bestW}×${bestH}"
            )
        } else {
            info
        }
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
        val mimeType = resolver.getType(uri)
        val rawBytes = resolver.openInputStream(uri)?.use { it.readBytes() }
            ?: throw StegoEncodingException("Could not open selected input file.")

        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size, bounds)
        val isImage = (mimeType?.startsWith("image/") == true) ||
            (bounds.outWidth > 0 && bounds.outHeight > 0)

        val prepared = if (isImage) {
            PreparedPayload(rawBytes, isCompressed = false)
        } else {
            StegoCrypto.compressIfSmaller(rawBytes)
        }

        return SelectedFileInfo(
            uri = uri,
            originalName = displayName,
            originalBytes = rawBytes,
            originalSizeBytes = rawBytes.size.toLong(),
            originalPrepared = prepared,
            isImage = isImage,
            name = displayName,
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
