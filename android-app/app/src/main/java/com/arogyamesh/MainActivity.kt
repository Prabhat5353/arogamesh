package com.arogyamesh

import android.os.Bundle
import android.speech.tts.TextToSpeech
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.arogyamesh.ui.AuthScreen
import com.arogyamesh.ui.CanvaHomeScreen
import com.arogyamesh.ui.EmergencyLockCard
import com.arogyamesh.ui.LabRxScreen
import com.arogyamesh.ui.ScannerScreen
import java.util.Locale

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme(
                colorScheme = lightColorScheme(
                    primary = Color(0xFF1D868B),
                    secondary = Color(0xFF122B41),
                    error = Color(0xFFD41616),
                    background = Color(0xFFF8FAFC)
                )
            ) {
                ArogyaApp()
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ArogyaApp(vm: ArogyaViewModel = viewModel()) {
    val context = LocalContext.current
    val session by vm.session.collectAsState()
    var selectedTab by remember { mutableIntStateOf(0) }
    var selectedLang by remember { mutableStateOf("en") }
    val p2pStatus by vm.p2pManager.status.collectAsState()
    val salts by vm.salts.collectAsState()

    val tts = remember {
        var engine: TextToSpeech? = null
        engine = TextToSpeech(context) { status ->
            if (status == TextToSpeech.SUCCESS) {
                engine?.language = Locale("hi", "IN")
            }
        }
        engine
    }
    DisposableEffect(Unit) { onDispose { tts.shutdown() } }

    if (session == null) {
        AuthScreen(onLoginSuccess = { r, n, e, bg -> vm.signIn(r, n, e, bg) })
        return
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Medicap (${selectedLang.uppercase()})") },
                actions = {
                    TextButton(onClick = {
                        val langs = listOf("en", "hi", "bn", "ta", "mr", "te")
                        selectedLang = langs[(langs.indexOf(selectedLang) + 1) % langs.size]
                    }) {
                        Text("Lang: ${selectedLang.uppercase()}", color = Color.White, fontWeight = FontWeight.Bold)
                    }
                    TextButton(onClick = { vm.signOut() }) {
                        Text("Logout", color = Color.White)
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = Color(0xFF1D868B),
                    titleContentColor = Color.White
                )
            )
        },
        bottomBar = {
            NavigationBar {
                val tabs = listOf(
                    "Home" to Icons.Default.Home,
                    "Scan" to Icons.Default.QrCodeScanner,
                    "Lab/Rx" to Icons.Default.Description,
                    "Cabinet" to Icons.Default.Medication,
                    "Mesh" to Icons.Default.WifiTethering,
                    "ER Card" to Icons.Default.HealthAndSafety
                )
                tabs.forEachIndexed { idx, (label, icon) ->
                    NavigationBarItem(
                        selected = selectedTab == idx,
                        onClick = { selectedTab = idx },
                        label = { Text(label) },
                        icon = { Icon(icon, contentDescription = label) }
                    )
                }
            }
        }
    ) { padding ->
        Column(modifier = Modifier.padding(padding)) {
            when (selectedTab) {
                0 -> CanvaHomeScreen(
                    userName = session?.name ?: "User",
                    selectedLang = selectedLang,
                    onNavigateTab = { selectedTab = it },
                    onSpeakSample = { msg ->
                        tts.language = if (selectedLang == "en") Locale.US else Locale(selectedLang, "IN")
                        tts.speak(msg, TextToSpeech.QUEUE_FLUSH, null, "am1")
                    }
                )
                1 -> ScannerScreen(
                    selectedLang = selectedLang,
                    onSpeak = { msg ->
                        tts.language = if (selectedLang == "en") Locale.US else Locale(selectedLang, "IN")
                        tts.speak(msg, TextToSpeech.QUEUE_FLUSH, null, "am2")
                    }
                )
                2 -> LabRxScreen(
                    onSpeak = { msg ->
                        tts.language = if (selectedLang == "en") Locale.US else Locale(selectedLang, "IN")
                        tts.speak(msg, TextToSpeech.QUEUE_FLUSH, null, "am3")
                    }
                )
                3 -> Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Family Medicine Cabinet & Govt Schemes (Offline Room DB)", style = MaterialTheme.typography.titleMedium)
                    salts.forEach { s ->
                        Card(modifier = Modifier.fillMaxWidth()) {
                            Column(modifier = Modifier.padding(12.dp)) {
                                Text(s.canonicalName, style = MaterialTheme.typography.titleSmall)
                                Text("Jan Aushadhi: ${s.janAushadhiBrand} (₹${s.unitPriceInr}/tab)")
                            }
                        }
                    }
                }
                4 -> Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("Offline P2P Mesh Status: $p2pStatus", style = MaterialTheme.typography.titleSmall)
                    Button(
                        onClick = { vm.p2pManager.startMeshNode("ASHA-Node-01") },
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF1D868B))
                    ) {
                        Text("Start Nearby Connections P2P Mesh")
                    }
                }
                5 -> EmergencyLockCard(
                    patientName = session?.name ?: "Patient",
                    bloodGroup = session?.bloodGroup ?: "O+",
                    breakGlassToken = session?.qrToken ?: "BG-QR-1001-SECURE"
                )
            }
        }
    }
}
