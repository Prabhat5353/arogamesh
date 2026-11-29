package com.arogyamesh.ui

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.arogyamesh.data.CabinetItemEntity

/**
 * Full Family Medicine Cabinet (Add & Delete in Room SQLite) + Govt Healthcare Schemes.
 */
@Composable
fun CabinetScreen(
    cabinetItems: List<CabinetItemEntity>,
    onAdd: (brand: String, salt: String) -> Unit,
    onDelete: (id: String) -> Unit
) {
    val context = LocalContext.current
    var newBrand by remember { mutableStateOf("") }
    var newSalt by remember { mutableStateOf("") }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text(
            text = "Family Medicine Cabinet (Offline Room DB)",
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.ExtraBold,
            color = Color(0xFF122B41)
        )

        // Add New Medicine Form
        Card(
            colors = CardDefaults.cardColors(containerColor = Color.White),
            border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = newBrand,
                        onValueChange = { newBrand = it },
                        label = { Text("Brand (e.g. Dolo 650)") },
                        modifier = Modifier.weight(1f),
                        singleLine = true
                    )
                    OutlinedTextField(
                        value = newSalt,
                        onValueChange = { newSalt = it },
                        label = { Text("Salt (Paracetamol)") },
                        modifier = Modifier.weight(1f),
                        singleLine = true
                    )
                }
                Button(
                    onClick = {
                        if (newBrand.isNotBlank()) {
                            onAdd(newBrand.trim(), newSalt.ifBlank { newBrand }.trim())
                            newBrand = ""
                            newSalt = ""
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF1D868B)),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Add to Family Cabinet")
                }
            }
        }

        // Cabinet Items with Delete Button
        if (cabinetItems.isEmpty()) {
            Text("Your medicine cabinet is empty.", style = MaterialTheme.typography.bodySmall, color = Color(0xFF5C697B))
        } else {
            cabinetItems.forEach { item ->
                Card(
                    colors = CardDefaults.cardColors(containerColor = Color.White),
                    border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(item.brandName, fontWeight = FontWeight.Bold, color = Color(0xFF122B41))
                            Text("${item.saltName} (${item.releaseType})", style = MaterialTheme.typography.bodySmall, color = Color(0xFF5C697B))
                        }
                        IconButton(onClick = { onDelete(item.id) }) {
                            Icon(Icons.Default.Delete, contentDescription = "Delete medicine", tint = Color(0xFFD41616))
                        }
                    }
                }
            }
        }

        // Government Healthcare Schemes & Facilities
        Text(
            text = "Government Healthcare Facilities & Schemes",
            style = MaterialTheme.typography.titleSmall,
            fontWeight = FontWeight.ExtraBold,
            color = Color(0xFF122B41),
            modifier = Modifier.padding(top = 8.dp)
        )
        val schemes = listOf(
            Triple("Ayushman Bharat PM-JAY", "₹5 Lakh/year cashless hospitalization", "https://pmjay.gov.in/"),
            Triple("PMBJP Jan Aushadhi Kendras", "50%–85% cheaper generic medicines", "https://janaushadhi.gov.in/"),
            Triple("ABHA Digital Health ID", "Shareable UID & longitudinal records", "https://abha.abdm.gov.in/")
        )
        schemes.forEach { (title, benefit, url) ->
            Card(
                colors = CardDefaults.cardColors(containerColor = Color(0xFFF0FDFA)),
                border = BorderStroke(1.dp, Color(0xFF1D868B)),
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier.padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(title, fontWeight = FontWeight.Bold, color = Color(0xFF1D868B))
                        Text(benefit, style = MaterialTheme.typography.bodySmall, color = Color(0xFF122B41))
                    }
                    TextButton(onClick = {
                        runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
                    }) {
                        Text("Portal")
                    }
                }
            }
        }
    }
}
