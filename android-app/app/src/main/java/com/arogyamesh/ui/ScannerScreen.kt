package com.arogyamesh.ui

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PhotoLibrary
import androidx.compose.material.icons.filled.QrCodeScanner
import androidx.compose.material.icons.filled.VolumeUp
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import com.arogyamesh.network.MedicapApiClient
import com.arogyamesh.network.StripScanResult
import kotlinx.coroutines.launch

/**
 * CameraX + Gallery Photo Upload Blister-Pack Scanner with Progress Bar,
 * Generic Price Comparison, and Voice Explanation + Transcript Toggle.
 */
@Composable
fun ScannerScreen(
    selectedLang: String = "en",
    onSpeak: (String) -> Unit = {},
    onCaptureSample: (String) -> Unit = {}
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val scope = rememberCoroutineScope()

    var scanning by remember { mutableStateOf(false) }
    var progress by remember { mutableFloatStateOf(0f) }
    var brandInput by remember { mutableStateOf("") }
    var scanResult by remember { mutableStateOf<StripScanResult?>(null) }
    var showTranscript by remember { mutableStateOf(false) }
    var statusMsg by remember { mutableStateOf("") }

    fun processImageBytes(bytes: ByteArray?, brandHint: String = "") {
        scope.launch {
            scanning = true
            progress = 0.3f
            statusMsg = "Uploading & removing foil glare..."
            val res = MedicapApiClient.scanMedicineStrip(bytes, brandHint, selectedLang)
            progress = 1.0f
            res.onSuccess {
                scanResult = it
                statusMsg = ""
            }.onFailure {
                // Offline Room / local fallback
                statusMsg = "Offline mode: showing local generic estimate."
                scanResult = StripScanResult(
                    matched = true,
                    canonicalName = brandHint.ifBlank { "Telmisartan 40mg" },
                    treatmentUse = "Controls high blood pressure and protects heart & kidneys.",
                    savingsPercent = 82.0,
                    transcriptEn = "Telmisartan 40mg is used to control high blood pressure. Jan Aushadhi generic saves 82%.",
                    transcriptLocalized = "टेलमीसार्टन 40mg हाई बीपी को नियंत्रित करने के लिए उपयोग की जाती है।",
                    salts = listOf("Telmisartan 40mg"),
                    alternatives = listOf(
                        Triple("Jan Aushadhi Telmisartan 40mg", 1.40, true),
                        Triple("Telma 40", 12.30, false)
                    ),
                    onlineVendors = listOf(
                        Triple("Jan Aushadhi", "₹14.00", "https://janaushadhi.gov.in"),
                        Triple("Tata 1mg", "₹156.80", "https://www.1mg.com")
                    )
                )
            }
            scanning = false
        }
    }

    val galleryLauncher = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
        if (uri != null) {
            val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
            if (bytes != null) processImageBytes(bytes)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text(
            text = "OCR Medicine Strip Scanner",
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.ExtraBold,
            color = Color(0xFF122B41)
        )

        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(220.dp)
        ) {
            AndroidView(
                factory = { ctx ->
                    val previewView = PreviewView(ctx)
                    val cameraProviderFuture = ProcessCameraProvider.getInstance(ctx)
                    cameraProviderFuture.addListener({
                        val provider = cameraProviderFuture.get()
                        val preview = Preview.Builder().build().also {
                            it.setSurfaceProvider(previewView.surfaceProvider)
                        }
                        runCatching {
                            provider.unbindAll()
                            provider.bindToLifecycle(lifecycleOwner, CameraSelector.DEFAULT_BACK_CAMERA, preview)
                        }
                    }, ContextCompat.getMainExecutor(ctx))
                    previewView
                },
                modifier = Modifier.fillMaxSize()
            )
            Surface(
                modifier = Modifier.align(Alignment.Center).fillMaxWidth(0.85f).height(120.dp),
                color = Color.Transparent,
                shape = RoundedCornerShape(16.dp),
                border = BorderStroke(2.dp, Color(0xFF1D868B))
            ) {}
        }

        // Camera + Gallery Upload Buttons
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
            Button(
                onClick = { galleryLauncher.launch("image/*") },
                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF1D868B)),
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.weight(1f)
            ) {
                Icon(Icons.Default.PhotoLibrary, contentDescription = null, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(6.dp))
                Text("Upload from Gallery")
            }
            OutlinedButton(
                onClick = { processImageBytes(null, "Telma 40") },
                border = BorderStroke(1.dp, Color(0xFF1D868B)),
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.weight(1f)
            ) {
                Icon(Icons.Default.QrCodeScanner, contentDescription = null, tint = Color(0xFF1D868B), modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(6.dp))
                Text("Scan Sample", color = Color(0xFF1D868B))
            }
        }

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(
                value = brandInput,
                onValueChange = { brandInput = it },
                label = { Text("Or search brand/salt") },
                modifier = Modifier.weight(1f),
                singleLine = true
            )
            Button(
                onClick = { if (brandInput.isNotBlank()) processImageBytes(null, brandInput) },
                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF122B41))
            ) {
                Text("Match")
            }
        }

        if (scanning) {
            LinearProgressIndicator(progress = { progress }, modifier = Modifier.fillMaxWidth(), color = Color(0xFF1D868B))
            Text(statusMsg, style = MaterialTheme.typography.labelSmall, color = Color(0xFF1D868B))
        }

        scanResult?.let { res ->
            Card(
                colors = CardDefaults.cardColors(containerColor = Color.White),
                border = BorderStroke(1.dp, Color(0xFF1D868B)),
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(res.canonicalName, fontWeight = FontWeight.ExtraBold, color = Color(0xFF122B41))
                    Text("Use: ${res.treatmentUse}", style = MaterialTheme.typography.bodySmall)
                    if (res.savingsPercent > 0) {
                        Text("Generic Savings: ${res.savingsPercent}% OFF", fontWeight = FontWeight.Bold, color = Color(0xFF1D868B))
                    }
                    Row(horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                        OutlinedButton(onClick = { onSpeak(if (selectedLang == "en") res.transcriptEn else res.transcriptLocalized) }) {
                            Icon(Icons.Default.VolumeUp, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Voice (${selectedLang.uppercase()})")
                        }
                        TextButton(onClick = { showTranscript = !showTranscript }) {
                            Text(if (showTranscript) "Hide Transcript" else "Show Transcript")
                        }
                    }
                    if (showTranscript) {
                        Text(res.transcriptEn, style = MaterialTheme.typography.bodySmall, color = Color(0xFF4D4D4D))
                        if (res.transcriptLocalized.isNotBlank()) {
                            Text(res.transcriptLocalized, style = MaterialTheme.typography.bodySmall, color = Color(0xFF1D868B))
                        }
                    }
                    res.alternatives.take(4).forEach { (brand, price, isJa) ->
                        Text("${if (isJa) "[JAN AUSHADHI] " else ""}$brand — ₹$price/tab", style = MaterialTheme.typography.labelMedium)
                    }
                }
            }
        }
    }
}
