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
import com.arogyamesh.ui.EmergencyLockCard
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
                title = { Text("ArogyaMesh (${selectedLang.uppercase()})") },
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
                    "Cabinet" to Icons.Default.Medication,
                    "Mesh Sync" to Icons.Default.WifiTethering,
                    "Emergency ID" to Icons.Default.HealthAndSafety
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
                0 -> Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    Card(
                        colors = CardDefaults.cardColors(containerColor = Color(0xFF1D868B)),
                        shape = androidx.compose.foundation.shape.RoundedCornerShape(20.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(modifier = Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text("Scan. Compare. Stay Safe.", style = MaterialTheme.typography.titleLarge, color = Color.White)
                            Text("Namaste, ${session?.name} • ${session?.role} • Blood: ${session?.bloodGroup}", color = Color(0xFFCCFBF1), style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        ElevatedCard(modifier = Modifier.weight(1f)) {
                            Column(modifier = Modifier.padding(14.dp)) {
                                Text("Offline Salts", style = MaterialTheme.typography.labelMedium, color = Color(0xFF64748B))
                                Text("${salts.size} Ready", style = MaterialTheme.typography.titleMedium, color = Color(0xFF0D9488))
                            }
                        }
                        ElevatedCard(modifier = Modifier.weight(1f)) {
                            Column(modifier = Modifier.padding(14.dp)) {
                                Text("Vault Security", style = MaterialTheme.typography.labelMedium, color = Color(0xFF64748B))
                                Text("AES-256-GCM", style = MaterialTheme.typography.titleMedium, color = Color(0xFF0F172A))
                            }
                        }
                    }
                    // Canva-style DDI & ER Break-Glass Summary Cards
                    Card(
                        colors = CardDefaults.cardColors(containerColor = Color(0xFFFFFBEB)),
                        border = BorderStroke(1.dp, Color(0xFFF8A441)),
                        shape = RoundedCornerShape(16.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text("Drug-Drug Interaction Guard", fontWeight = FontWeight.Bold, color = Color(0xFF122B41))
                            Text("1,639+ clinical interaction pairs active offline.", style = MaterialTheme.typography.bodySmall)
                            OutlinedButton(onClick = {
                                tts.language = if (selectedLang == "en") Locale.US else Locale(selectedLang, "IN")
                                tts.speak("ArogyaMesh offline voice guidance is active.", TextToSpeech.QUEUE_FLUSH, null, "am1")
                            }) {
                                Text("Test Offline Voice Guidance (${selectedLang.uppercase()})")
                            }
                        }
                    }
                }
                1 -> ScannerScreen(onCaptureSample = {})
                2 -> Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Family Medicine Cabinet (Offline Room DB)", style = MaterialTheme.typography.titleMedium)
                    salts.forEach { s ->
                        Card(modifier = Modifier.fillMaxWidth()) {
                            Column(modifier = Modifier.padding(12.dp)) {
                                Text(s.canonicalName, style = MaterialTheme.typography.titleSmall)
                                Text("Jan Aushadhi: ${s.janAushadhiBrand} (₹${s.unitPriceInr}/tab)")
                            }
                        }
                    }
                }
                3 -> Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("Offline P2P Mesh Status: $p2pStatus", style = MaterialTheme.typography.titleSmall)
                    Button(
                        onClick = { vm.p2pManager.startMeshNode("ASHA-Node-01") },
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF0D9488))
                    ) {
                        Text("Start Nearby Connections P2P Mesh")
                    }
                }
                4 -> EmergencyLockCard(
                    patientName = session?.name ?: "Patient",
                    bloodGroup = session?.bloodGroup ?: "O+",
                    breakGlassToken = session?.qrToken ?: "BG-QR-1001-SECURE"
                )
            }
        }
    }
}
