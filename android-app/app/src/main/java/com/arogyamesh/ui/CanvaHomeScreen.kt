package com.arogyamesh.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

/**
 * Canva-Synced Home Dashboard for ArogyaMesh Android App
 * Matches DAHcGm3NrHE: #1D868B Teal, #122B41 Navy, #F8A441 Amber DDI, #D41616 Break-Glass.
 */
@Composable
fun CanvaHomeScreen(
    userName: String,
    selectedLang: String,
    onNavigateTab: (Int) -> Unit,
    onSpeakSample: (String) -> Unit
) {
    var showTranscript by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        // Hero Banner
        Text(
            text = "Scan. Compare. Stay Safe.",
            style = MaterialTheme.typography.headlineSmall,
            fontWeight = FontWeight.ExtraBold,
            color = Color(0xFF122B41)
        )
        Text(
            text = "Check medicine prices and interactions in one secure place.",
            style = MaterialTheme.typography.bodySmall,
            color = Color(0xFF5C697B)
        )

        // OCR Medicine Strip Scanner Card
        Card(
            colors = CardDefaults.cardColors(containerColor = Color.White),
            border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
            shape = RoundedCornerShape(20.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "OCR Medicine Strip Scanner",
                    fontWeight = FontWeight.ExtraBold,
                    color = Color(0xFF1D868B),
                    style = MaterialTheme.typography.titleMedium
                )
                Text(
                    text = "Scan your medicine strip to extract active salts, treatment uses & generic prices.",
                    style = MaterialTheme.typography.bodySmall,
                    color = Color(0xFF4D4D4D)
                )
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                    Button(
                        onClick = { onNavigateTab(1) },
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF1D868B)),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Default.QrCodeScanner, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Scan Strip")
                    }
                    OutlinedButton(
                        onClick = { onSpeakSample("Omeprazole 20 milligram is used to treat acidity, heartburn, and stomach ulcers.") },
                        border = BorderStroke(1.dp, Color(0xFF1D868B)),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Default.VolumeUp, contentDescription = null, tint = Color(0xFF1D868B), modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Voice (${selectedLang.uppercase()})", color = Color(0xFF1D868B))
                    }
                }

                // Inline Transcript Toggle
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("Your scan is processed securely", style = MaterialTheme.typography.labelSmall, color = Color(0xFF1D868B))
                    TextButton(onClick = { showTranscript = !showTranscript }) {
                        Text(if (showTranscript) "Hide Transcript" else "Show Transcript", color = Color(0xFF1D868B))
                    }
                }
                if (showTranscript) {
                    Surface(color = Color(0xFFF8FAFC), shape = RoundedCornerShape(12.dp)) {
                        Text(
                            text = "Omeprazole 20mg is used to treat acidity, heartburn, gas, and stomach ulcers. Save up to 82% with Jan Aushadhi.",
                            style = MaterialTheme.typography.bodySmall,
                            modifier = Modifier.padding(12.dp)
                        )
                    }
                }
            }
        }

        // Compare Generic Prices Horizontal Carousel
        Text(
            text = "Compare generic prices",
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.ExtraBold,
            color = Color(0xFF122B41)
        )
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            val vendors = listOf(
                Triple("Jan Aushadhi", "82% OFF • Best Price", true),
                Triple("Tata 1mg", "15% OFF MRP", false),
                Triple("PharmEasy", "18% OFF MRP", false),
                Triple("Flipkart Health+", "20% OFF MRP", false),
                Triple("Amazon Pharmacy", "12% OFF MRP", false)
            )
            vendors.forEach { (name, badge, highlight) ->
                Card(
                    colors = CardDefaults.cardColors(containerColor = if (highlight) Color(0xFFF0FDFA) else Color.White),
                    border = BorderStroke(if (highlight) 2.dp else 1.dp, if (highlight) Color(0xFF1D868B) else Color(0xFFE2E8F0)),
                    shape = RoundedCornerShape(16.dp),
                    modifier = Modifier.width(155.dp)
                ) {
                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(name, fontWeight = FontWeight.ExtraBold, color = Color(0xFF122B41), style = MaterialTheme.typography.labelLarge)
                        Text("Generic equivalent", style = MaterialTheme.typography.labelSmall, color = Color(0xFF5C697B))
                        Text(badge, fontWeight = FontWeight.Bold, color = Color(0xFF1D868B), style = MaterialTheme.typography.labelSmall)
                    }
                }
            }
        }

        // Amber Drug-Drug Interaction Card
        Card(
            colors = CardDefaults.cardColors(containerColor = Color(0xFFFFFBEB)),
            border = BorderStroke(1.dp, Color(0xFFF8A441)),
            shape = RoundedCornerShape(18.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("Drug-Drug Interaction", fontWeight = FontWeight.ExtraBold, color = Color(0xFF122B41))
                Text("1,639+ interaction rules active offline — review before combining medicines.", style = MaterialTheme.typography.bodySmall, color = Color(0xFF5C697B))
                OutlinedButton(
                    onClick = { onNavigateTab(3) },
                    border = BorderStroke(1.dp, Color(0xFFF8A441)),
                    shape = RoundedCornerShape(10.dp)
                ) {
                    Text("Review Interactions", color = Color(0xFFD97706))
                }
            }
        }

        // Lab Report & Prescription Reader Shortcut Card
        Card(
            colors = CardDefaults.cardColors(containerColor = Color(0xFFF0FDFA)),
            border = BorderStroke(1.dp, Color(0xFF1D868B)),
            shape = RoundedCornerShape(18.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("Lab Report & Prescription Reader", fontWeight = FontWeight.ExtraBold, color = Color(0xFF122B41))
                Text("Upload doctor prescription or lab report from Gallery for pill schedule & doctor-like summary.", style = MaterialTheme.typography.bodySmall, color = Color(0xFF5C697B))
                Button(
                    onClick = { onNavigateTab(2) },
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF1D868B)),
                    shape = RoundedCornerShape(10.dp)
                ) {
                    Text("Open Lab & Rx Reader")
                }
            }
        }

        // Crimson ER Break-Glass Card
        Card(
            colors = CardDefaults.cardColors(containerColor = Color(0xFFFEF2F2)),
            border = BorderStroke(1.dp, Color(0xFFFECACA)),
            shape = RoundedCornerShape(18.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("ER Break-Glass", fontWeight = FontWeight.ExtraBold, color = Color(0xFFD41616))
                Text("30:00", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.ExtraBold, color = Color(0xFFD41616))
                Button(
                    onClick = { onNavigateTab(5) },
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFD41616)),
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Start emergency access")
                }
            }
        }
    }
}
