package com.stegovault.android.ui

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.EditNote
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.FolderOpen
import androidx.compose.material.icons.filled.FolderZip
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.LockOpen
import androidx.compose.material.icons.filled.OpenInNew
import androidx.compose.material.icons.filled.PhotoLibrary
import androidx.compose.material.icons.filled.Save
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.VerifiedUser
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material.icons.filled.WarningAmber
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.PrimaryTabRow
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import java.text.NumberFormat
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun StegoScreen(viewModel: StegoViewModel = viewModel()) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val context = LocalContext.current

    // SAF & Photo Picker launchers — no legacy external storage permissions required
    val pickInputFileLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri ->
        uri?.let {
            viewModel.selectInputMode(0)
            viewModel.onInputFileSelected(context, it)
        }
    }

    val pickInputGalleryLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        uri?.let {
            viewModel.selectInputMode(1)
            viewModel.onInputFileSelected(context, it)
        }
    }

    val pickCoverImageLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri ->
        uri?.let { viewModel.onCoverImageSelected(context, it) }
    }

    val pickCoverGalleryLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        uri?.let { viewModel.onCoverImageSelected(context, it) }
    }

    val encodeSaveLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument("image/png")
    ) { uri ->
        uri?.let { viewModel.encodeAndSave(context, it) }
    }

    val pickStegoPngLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri ->
        uri?.let { viewModel.onStegoImageSelected(context, it) }
    }

    val pickStegoGalleryLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        uri?.let { viewModel.onStegoImageSelected(context, it) }
    }

    val decodeSaveLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument("*/*")
    ) { uri ->
        uri?.let { viewModel.writeDecodedFile(context, it) }
    }

    if (uiState.showEncodeDoneDialog) {
        AlertDialog(
            onDismissRequest = viewModel::dismissEncodeDoneDialog,
            icon = {
                Icon(
                    imageVector = Icons.Filled.CheckCircle,
                    contentDescription = null,
                    tint = Color(0xFF0F766E)
                )
            },
            title = {
                Text(
                    text = "Encoding Done",
                    fontWeight = FontWeight.SemiBold
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = uiState.statusMessage
                            ?: "Your hidden image has been saved."
                    )
                    Text(
                        text = "When sharing on WhatsApp, always send it as a file/document (or Safe ZIP) so it isn't shrunk.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            },
            confirmButton = {
                if (uiState.lastEncodedShareName != null) {
                    Button(
                        onClick = {
                            viewModel.dismissEncodeDoneDialog()
                            viewModel.shareEncodedAsFile(
                                context = context,
                                preferWhatsApp = true,
                                wrapInZip = false
                            )
                        }
                    ) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Filled.Send,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(Modifier.width(6.dp))
                        Text("Share to WhatsApp")
                    }
                } else {
                    Button(onClick = viewModel::dismissEncodeDoneDialog) {
                        Text("OK")
                    }
                }
            },
            dismissButton = if (uiState.lastEncodedShareName != null) {
                {
                    TextButton(onClick = viewModel::dismissEncodeDoneDialog) {
                        Text("Done")
                    }
                }
            } else {
                null
            }
        )
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text(
                            text = "StegoVault",
                            fontWeight = FontWeight.SemiBold
                        )
                        Text(
                            text = "v1.1",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            )
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
        ) {
            PrimaryTabRow(selectedTabIndex = uiState.selectedTab) {
                Tab(
                    selected = uiState.selectedTab == 0,
                    onClick = { viewModel.selectTab(0) },
                    text = { Text("Encode") },
                    icon = { Icon(Icons.Filled.Lock, contentDescription = null) }
                )
                Tab(
                    selected = uiState.selectedTab == 1,
                    onClick = { viewModel.selectTab(1) },
                    text = { Text("Decode") },
                    icon = { Icon(Icons.Filled.LockOpen, contentDescription = null) }
                )
            }

            if (uiState.isProcessing) {
                LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
            }

            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                PrivacyBanner()

                uiState.errorMessage?.let { error ->
                    StatusBanner(
                        message = error,
                        isError = true
                    )
                }

                if (uiState.selectedTab != 0) {
                    uiState.statusMessage?.let { status ->
                        StatusBanner(
                            message = status,
                            isError = false
                        )
                    }
                }

                if (uiState.selectedTab == 0) {
                    EncodeTabContent(
                        uiState = uiState,
                        onSelectInputMode = viewModel::selectInputMode,
                        onSecretMessageChange = viewModel::updateSecretMessage,
                        onPickInputFile = { pickInputFileLauncher.launch(arrayOf("*/*")) },
                        onPickInputFromGallery = {
                            pickInputGalleryLauncher.launch(
                                PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageAndVideo)
                            )
                        },
                        onPickCoverFromGallery = {
                            pickCoverGalleryLauncher.launch(
                                PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
                            )
                        },
                        onPickCoverFromFiles = { pickCoverImageLauncher.launch(arrayOf("image/*")) },
                        onKeyChange = viewModel::updateEncodeKey,
                        onToggleKeyVisibility = viewModel::toggleEncodeKeyVisibility,
                        onEncodeAndSave = {
                            encodeSaveLauncher.launch(viewModel.suggestedStegoFilename())
                        },
                        onShareWhatsAppFile = {
                            viewModel.shareEncodedAsFile(
                                context = context,
                                preferWhatsApp = true,
                                wrapInZip = false
                            )
                        },
                        onShareWhatsAppZip = {
                            viewModel.shareEncodedAsFile(
                                context = context,
                                preferWhatsApp = true,
                                wrapInZip = true
                            )
                        },
                        onShareOtherApps = {
                            viewModel.shareEncodedAsFile(
                                context = context,
                                preferWhatsApp = false,
                                wrapInZip = false
                            )
                        }
                    )
                } else {
                    DecodeTabContent(
                        uiState = uiState,
                        onPickStegoFromGallery = {
                            pickStegoGalleryLauncher.launch(
                                PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
                            )
                        },
                        onPickStegoFromFiles = {
                            pickStegoPngLauncher.launch(
                                arrayOf(
                                    "image/png",
                                    "application/zip",
                                    "application/x-zip-compressed",
                                    "application/octet-stream"
                                )
                            )
                        },
                        onKeyChange = viewModel::updateDecodeKey,
                        onToggleKeyVisibility = viewModel::toggleDecodeKeyVisibility,
                        onDecodePreview = { viewModel.decodeForPreview(context) },
                        onOpenDecodedExternally = { viewModel.openDecodedPreviewExternally(context) },
                        onSaveDecodedFile = {
                            uiState.decodedPreview?.file?.filename?.let { filename ->
                                decodeSaveLauncher.launch(filename)
                            }
                        }
                    )
                }
            }
        }
    }
}

@Composable
private fun EncodeTabContent(
    uiState: StegoUiState,
    onSelectInputMode: (Int) -> Unit,
    onSecretMessageChange: (String) -> Unit,
    onPickInputFile: () -> Unit,
    onPickInputFromGallery: () -> Unit,
    onPickCoverFromGallery: () -> Unit,
    onPickCoverFromFiles: () -> Unit,
    onKeyChange: (String) -> Unit,
    onToggleKeyVisibility: () -> Unit,
    onEncodeAndSave: () -> Unit,
    onShareWhatsAppFile: () -> Unit,
    onShareWhatsAppZip: () -> Unit,
    onShareOtherApps: () -> Unit
) {
    // 1. Secret Input Picker (File or Message)
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f))
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text(
                text = "1. Secret Input",
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.SemiBold
            )

            val compactPadding = PaddingValues(horizontal = 6.dp, vertical = 10.dp)
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                if (uiState.inputMode == 0 && uiState.pickedFile != null) {
                    Button(
                        onClick = onPickInputFile,
                        enabled = !uiState.isProcessing,
                        contentPadding = compactPadding,
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Filled.FolderOpen, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("File", maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                } else {
                    OutlinedButton(
                        onClick = onPickInputFile,
                        enabled = !uiState.isProcessing,
                        contentPadding = compactPadding,
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Filled.FolderOpen, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("File", maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }

                if (uiState.inputMode == 1 && uiState.pickedFile != null) {
                    Button(
                        onClick = onPickInputFromGallery,
                        enabled = !uiState.isProcessing,
                        contentPadding = compactPadding,
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Filled.PhotoLibrary, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Gallery", maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                } else {
                    OutlinedButton(
                        onClick = onPickInputFromGallery,
                        enabled = !uiState.isProcessing,
                        contentPadding = compactPadding,
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Filled.PhotoLibrary, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Gallery", maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }

                if (uiState.inputMode == 2) {
                    Button(
                        onClick = { onSelectInputMode(2) },
                        enabled = !uiState.isProcessing,
                        contentPadding = compactPadding,
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Filled.EditNote, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Message", maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                } else {
                    OutlinedButton(
                        onClick = { onSelectInputMode(2) },
                        enabled = !uiState.isProcessing,
                        contentPadding = compactPadding,
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Filled.EditNote, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Message", maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }

            if (uiState.inputMode == 2) {
                OutlinedTextField(
                    value = uiState.secretMessage,
                    onValueChange = onSecretMessageChange,
                    label = { Text("Secret Message") },
                    placeholder = { Text("Type your private message...") },
                    minLines = 3,
                    maxLines = 6,
                    enabled = !uiState.isProcessing,
                    modifier = Modifier.fillMaxWidth()
                )
            }

            uiState.inputFile?.let { file ->
                Text(
                    text = "File: ${file.name}",
                    style = MaterialTheme.typography.bodyMedium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = "Original Size: ${formatBytes(file.originalSizeBytes)}",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                if (file.resizeSummary != null && file.originalSizeBytes > 0) {
                    val savedPct = ((file.originalSizeBytes - file.effectiveSizeBytes) * 100) / file.originalSizeBytes
                    Text(
                        text = "${file.resizeSummary} · ${formatBytes(file.effectiveSizeBytes)} (-$savedPct%)",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.primary
                    )
                } else if (file.preparedPayload.isCompressed && file.originalSizeBytes > 0) {
                    val savedPct = ((file.originalSizeBytes - file.effectiveSizeBytes) * 100) / file.originalSizeBytes
                    Text(
                        text = "Compressed Payload: ${formatBytes(file.effectiveSizeBytes)} (-$savedPct%)",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.primary
                    )
                }
                uiState.requiredPayloadBytes?.let { required ->
                    Text(
                        text = "Encrypted Packet Size: ${formatBytes(required)}",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        }
    }

    // 2. Cover Image Picker & Capacity
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f))
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text(
                text = "2. Target Cover Image",
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.SemiBold
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedButton(
                    onClick = onPickCoverFromGallery,
                    enabled = !uiState.isProcessing,
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(Icons.Filled.PhotoLibrary, contentDescription = null)
                    Spacer(Modifier.width(6.dp))
                    Text("Gallery / Albums", maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                OutlinedButton(
                    onClick = onPickCoverFromFiles,
                    enabled = !uiState.isProcessing,
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(Icons.Filled.FolderOpen, contentDescription = null)
                    Spacer(Modifier.width(6.dp))
                    Text("Files", maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }

            uiState.coverImage?.let { image ->
                Image(
                    bitmap = image.previewBitmap.asImageBitmap(),
                    contentDescription = "Cover image preview",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(180.dp)
                        .clip(RoundedCornerShape(10.dp))
                )
                Text(
                    text = "Resolution: ${image.width} × ${image.height} px",
                    style = MaterialTheme.typography.bodyMedium
                )
                Text(
                    text = "Max Hidden Capacity: ${formatBytes(image.capacityBytes)}",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )

                if (uiState.exceedsCapacity) {
                    Text(
                        text = "Encrypted payload exceeds cover image capacity. Choose a larger image or a smaller file.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.error,
                        fontWeight = FontWeight.Medium
                    )
                }
            }
        }
    }

    // 3. Personal Key
    PasswordKeyField(
        label = "Personal Key",
        value = uiState.encodeKey,
        isVisible = uiState.isEncodeKeyVisible,
        enabled = !uiState.isProcessing,
        onValueChange = onKeyChange,
        onToggleVisibility = onToggleKeyVisibility
    )

    // 4. Encode & Save Action
    Button(
        onClick = onEncodeAndSave,
        enabled = uiState.canEncode,
        modifier = Modifier
            .fillMaxWidth()
            .height(52.dp)
    ) {
        if (uiState.isProcessing) {
            CircularProgressIndicator(
                modifier = Modifier.size(20.dp),
                strokeWidth = 2.dp,
                color = MaterialTheme.colorScheme.onPrimary
            )
            Spacer(Modifier.width(10.dp))
            Text("Encrypting & Embedding...")
        } else {
            Icon(Icons.Filled.Save, contentDescription = null)
            Spacer(Modifier.width(8.dp))
            Text("Encode & Save PNG")
        }
    }

    uiState.errorMessage?.let { error ->
        StatusBanner(
            message = error,
            isError = true
        )
    }

    uiState.statusMessage?.let { status ->
        StatusBanner(
            message = status,
            isError = false
        )
    }

    val shareName = uiState.lastEncodedShareName
    if (shareName != null) {
        ShareEncodedCard(
            filename = shareName,
            enabled = !uiState.isProcessing,
            onShareWhatsAppFile = onShareWhatsAppFile,
            onShareWhatsAppZip = onShareWhatsAppZip,
            onShareOtherApps = onShareOtherApps
        )
    } else {
        Text(
            text = "After saving, the saved message and Share to WhatsApp (as File) / Safe ZIP buttons will appear right below.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
    }

    SharingTipCard()
}

@Composable
private fun DecodeTabContent(
    uiState: StegoUiState,
    onPickStegoFromGallery: () -> Unit,
    onPickStegoFromFiles: () -> Unit,
    onKeyChange: (String) -> Unit,
    onToggleKeyVisibility: () -> Unit,
    onDecodePreview: () -> Unit,
    onOpenDecodedExternally: () -> Unit,
    onSaveDecodedFile: () -> Unit
) {
    val clipboardManager = LocalClipboardManager.current
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f))
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text(
                text = "1. Stego PNG or Safe ZIP",
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.SemiBold
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedButton(
                    onClick = onPickStegoFromGallery,
                    enabled = !uiState.isProcessing,
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(Icons.Filled.PhotoLibrary, contentDescription = null)
                    Spacer(Modifier.width(6.dp))
                    Text("Gallery / Albums", maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                OutlinedButton(
                    onClick = onPickStegoFromFiles,
                    enabled = !uiState.isProcessing,
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(Icons.Filled.FolderOpen, contentDescription = null)
                    Spacer(Modifier.width(6.dp))
                    Text("PNG / ZIP", maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }

            uiState.stegoImage?.let { image ->
                Image(
                    bitmap = image.previewBitmap.asImageBitmap(),
                    contentDescription = "Stego PNG preview",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(180.dp)
                        .clip(RoundedCornerShape(10.dp))
                )
                Text(
                    text = "${image.name} (${image.width} × ${image.height} px)",
                    style = MaterialTheme.typography.bodyMedium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }
    }

    PasswordKeyField(
        label = "Personal Key",
        value = uiState.decodeKey,
        isVisible = uiState.isDecodeKeyVisible,
        enabled = !uiState.isProcessing,
        onValueChange = onKeyChange,
        onToggleVisibility = onToggleKeyVisibility
    )

    Button(
        onClick = onDecodePreview,
        enabled = uiState.canDecode,
        modifier = Modifier
            .fillMaxWidth()
            .height(52.dp)
    ) {
        if (uiState.isProcessing) {
            CircularProgressIndicator(
                modifier = Modifier.size(20.dp),
                strokeWidth = 2.dp,
                color = MaterialTheme.colorScheme.onPrimary
            )
            Spacer(Modifier.width(10.dp))
            Text("Unlocking & Extracting...")
        } else {
            Icon(Icons.Filled.LockOpen, contentDescription = null)
            Spacer(Modifier.width(8.dp))
            Text("Decode & Preview")
        }
    }

    uiState.decodedPreview?.let { preview ->
        Card(
            modifier = Modifier.fillMaxWidth(),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f))
        ) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Text(
                    text = "Extracted File Preview",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.SemiBold
                )
                Text(
                    text = "${preview.file.filename} · ${formatBytes(preview.file.data.size.toLong())}",
                    style = MaterialTheme.typography.bodyMedium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )

                preview.previewBitmap?.let { bmp ->
                    Image(
                        bitmap = bmp.asImageBitmap(),
                        contentDescription = "Extracted image preview — tap to open in Gallery",
                        contentScale = ContentScale.Fit,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(220.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .clickable(enabled = !uiState.isProcessing) {
                                onOpenDecodedExternally()
                            }
                    )
                    Text(
                        text = "Tap photo to open in Gallery or another app (temporary file).",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.primary
                    )
                }

                preview.previewText?.let { text ->
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                    ) {
                        Text(
                            text = text,
                            style = MaterialTheme.typography.bodySmall,
                            modifier = Modifier.padding(12.dp)
                        )
                    }
                    OutlinedButton(
                        onClick = {
                            val fullText = String(preview.file.data, Charsets.UTF_8)
                            clipboardManager.setText(AnnotatedString(fullText))
                        },
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Icon(Icons.Filled.ContentCopy, contentDescription = null)
                        Spacer(Modifier.width(8.dp))
                        Text("Copy Message Text")
                    }
                }

                if (preview.previewBitmap == null && preview.previewText == null) {
                    Text(
                        text = "File ready to open temporarily or save (${formatBytes(preview.file.data.size.toLong())}).",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }

                OutlinedButton(
                    onClick = onOpenDecodedExternally,
                    enabled = !uiState.isProcessing,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(Icons.Filled.OpenInNew, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text("Open With... (Temp File)")
                }

                Button(
                    onClick = onSaveDecodedFile,
                    enabled = !uiState.isProcessing,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp)
                ) {
                    Icon(Icons.Filled.Save, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text("Download / Save File")
                }
            }
        }
    }
}

@Composable
private fun PasswordKeyField(
    label: String,
    value: String,
    isVisible: Boolean,
    enabled: Boolean,
    onValueChange: (String) -> Unit,
    onToggleVisibility: () -> Unit
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        label = { Text(label) },
        singleLine = true,
        enabled = enabled,
        visualTransformation = if (isVisible) VisualTransformation.None else PasswordVisualTransformation(),
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
        trailingIcon = {
            IconButton(onClick = onToggleVisibility) {
                Icon(
                    imageVector = if (isVisible) Icons.Filled.VisibilityOff else Icons.Filled.Visibility,
                    contentDescription = if (isVisible) "Hide personal key" else "Show personal key"
                )
            }
        },
        modifier = Modifier.fillMaxWidth()
    )
}

@Composable
private fun StatusBanner(message: String, isError: Boolean) {
    val containerColor = if (isError) {
        MaterialTheme.colorScheme.errorContainer
    } else {
        MaterialTheme.colorScheme.primaryContainer
    }
    val contentColor = if (isError) {
        MaterialTheme.colorScheme.onErrorContainer
    } else {
        MaterialTheme.colorScheme.onPrimaryContainer
    }

    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = containerColor)
    ) {
        Row(
            modifier = Modifier.padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Box(contentAlignment = Alignment.Center) {
                Icon(
                    imageVector = if (isError) Icons.Filled.ErrorOutline else Icons.Filled.CheckCircle,
                    contentDescription = null,
                    tint = contentColor
                )
            }
            Text(
                text = message,
                style = MaterialTheme.typography.bodyMedium,
                color = contentColor
            )
        }
    }
}

@Composable
private fun PrivacyBanner() {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(12.dp),
        colors = CardDefaults.cardColors(containerColor = Color(0xFF0F4C5C))
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Box(
                modifier = Modifier
                    .size(36.dp)
                    .clip(RoundedCornerShape(8.dp))
                    .background(Color(0xFF34D399).copy(alpha = 0.18f)),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = Icons.Filled.VerifiedUser,
                    contentDescription = null,
                    tint = Color(0xFF6EE7B7),
                    modifier = Modifier.size(20.dp)
                )
            }
            Text(
                text = buildAnnotatedString {
                    withStyle(SpanStyle(color = Color.White, fontWeight = FontWeight.SemiBold)) {
                        append("Everything runs privately on your device—")
                    }
                    withStyle(SpanStyle(color = Color(0xFFA7F3D0), fontWeight = FontWeight.SemiBold)) {
                        append("nothing is ever uploaded.")
                    }
                },
                style = MaterialTheme.typography.bodyMedium
            )
        }
    }
}

@Composable
private fun SharingTipCard() {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(12.dp),
        border = BorderStroke(1.dp, Color(0xFFFCD34D)),
        colors = CardDefaults.cardColors(containerColor = Color(0xFFFFFBEB))
    ) {
        Row(
            modifier = Modifier.padding(14.dp),
            verticalAlignment = Alignment.Top,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Box(
                modifier = Modifier
                    .size(36.dp)
                    .clip(RoundedCornerShape(8.dp))
                    .background(Color(0xFFFEF3C7)),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = Icons.Filled.WarningAmber,
                    contentDescription = null,
                    tint = Color(0xFFB45309),
                    modifier = Modifier.size(20.dp)
                )
            }
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    text = "Important Sharing Tip",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.SemiBold,
                    color = Color(0xFF451A03)
                )
                Text(
                    text = buildAnnotatedString {
                        append("Your image saves as a PNG file. When sending it to someone, ")
                        withStyle(
                            SpanStyle(
                                fontWeight = FontWeight.SemiBold,
                                textDecoration = TextDecoration.Underline
                            )
                        ) {
                            append("always send it as an original file or document")
                        }
                        append("—messaging apps that shrink photos will erase the hidden data.")
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = Color(0xFF78350F)
                )
            }
        }
    }
}

@Composable
private fun ShareEncodedCard(
    filename: String,
    enabled: Boolean,
    onShareWhatsAppFile: () -> Unit,
    onShareWhatsAppZip: () -> Unit,
    onShareOtherApps: () -> Unit
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(12.dp),
        border = BorderStroke(1.dp, Color(0xFF99F6E4)),
        colors = CardDefaults.cardColors(containerColor = Color(0xFFF0FDFA))
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Icon(
                    imageVector = Icons.Filled.Share,
                    contentDescription = null,
                    tint = Color(0xFF0F4C5C),
                    modifier = Modifier.size(20.dp)
                )
                Text(
                    text = "Share Hidden Image",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.SemiBold,
                    color = Color(0xFF0F4C5C)
                )
            }

            Text(
                text = "Ready: $filename. Sends as a file/document so WhatsApp and other apps won't shrink your photo.",
                style = MaterialTheme.typography.bodySmall,
                color = Color(0xFF134E4A),
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )

            Button(
                onClick = onShareWhatsAppFile,
                enabled = enabled,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp)
            ) {
                Icon(
                    imageVector = Icons.AutoMirrored.Filled.Send,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp)
                )
                Spacer(Modifier.width(8.dp))
                Text("Share to WhatsApp (as File)")
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedButton(
                    onClick = onShareWhatsAppZip,
                    enabled = enabled,
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(
                        imageVector = Icons.Filled.FolderZip,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(Modifier.width(6.dp))
                    Text("Safe ZIP", maxLines = 1, overflow = TextOverflow.Ellipsis)
                }

                OutlinedButton(
                    onClick = onShareOtherApps,
                    enabled = enabled,
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(
                        imageVector = Icons.Filled.Share,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(Modifier.width(6.dp))
                    Text("More Apps", maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }

            Text(
                text = "If WhatsApp still previews it as a photo, use Safe ZIP to guarantee it sends as a document.",
                style = MaterialTheme.typography.bodySmall,
                color = Color(0xFF0F766E)
            )
        }
    }
}

private fun formatBytes(bytes: Long): String {
    val nf = NumberFormat.getIntegerInstance(Locale.US)
    return "${nf.format(bytes)} bytes"
}
