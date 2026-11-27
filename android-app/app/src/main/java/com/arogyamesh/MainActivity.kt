package com.arogyamesh

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.arogyamesh.ui.EmergencyLockCard
import com.arogyamesh.ui.ScannerScreen

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme(
                colorScheme = lightColorScheme(
                    primary = Color(0xFF0D9488),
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
    var selectedTab by remember { mutableIntStateOf(0) }
    val p2pStatus by vm.p2pManager.status.collectAsState()
    val salts by vm.salts.collectAsState()

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("ArogyaMesh Android") },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = Color(0xFF0D9488),
                    titleContentColor = Color.White
                )
            )
        },
        bottomBar = {
            NavigationBar {
                NavigationBarItem(
                    selected = selectedTab == 0,
                    onClick = { selectedTab = 0 },
                    label = { Text("Scanner") },
                    icon = {}
                )
                NavigationBarItem(
                    selected = selectedTab == 1,
                    onClick = { selectedTab = 1 },
                    label = { Text("P2P Mesh") },
                    icon = {}
                )
                NavigationBarItem(
                    selected = selectedTab == 2,
                    onClick = { selectedTab = 2 },
                    label = { Text("ER Card") },
                    icon = {}
                )
            }
        }
    ) { padding ->
        Column(modifier = Modifier.padding(padding)) {
            when (selectedTab) {
                0 -> ScannerScreen(onCaptureSample = {})
                1 -> Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("Offline P2P Mesh Status: $p2pStatus", style = MaterialTheme.typography.titleSmall)
                    Button(
                        onClick = { vm.p2pManager.startMeshNode("ASHA-Node-01") },
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF0D9488))
                    ) {
                        Text("Start Nearby Connections P2P Mesh")
                    }
                    Text("Offline Room SQLite Pre-bundled Salts: ${salts.size}")
                }
                2 -> EmergencyLockCard()
            }
        }
    }
}
