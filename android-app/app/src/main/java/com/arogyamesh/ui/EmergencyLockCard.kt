package com.arogyamesh.ui

import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.google.zxing.BarcodeFormat
import com.google.zxing.qrcode.QRCodeWriter

/**
 * Lock-Screen Zero-Trust Emergency Card displaying Blood Group, Allergies,
 * and dynamic Break-Glass QR/NFC token.
 */
@Composable
fun EmergencyLockCard(
    patientName: String = "Ramesh Kumar Sharma",
    bloodGroup: String = "O+",
    allergies: List<String> = listOf("Penicillin (Anaphylaxis)", "Sulfa Drugs"),
    breakGlassToken: String = "BG-QR-1001-SECURE"
) {
    val qrBitmap = remember(breakGlassToken) { generateQrBitmap(breakGlassToken, 360) }

    Card(
        modifier = Modifier
            .fillMaxWidth()
            .padding(16.dp),
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(containerColor = Color(0xFFFFF1F2))
    ) {
        Column(
            modifier = Modifier.padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "EMERGENCY BREAK-GLASS ID",
                    color = Color(0xFFBE123C),
                    fontWeight = FontWeight.ExtraBold,
                    style = MaterialTheme.typography.labelLarge
                )
                Box(
                    modifier = Modifier
                        .background(Color(0xFFBE123C), RoundedCornerShape(8.dp))
                        .padding(horizontal = 10.dp, vertical = 4.dp)
                ) {
                    Text(bloodGroup, color = Color.White, fontWeight = FontWeight.Bold)
                }
            }

            Text(patientName, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.titleMedium)
            Text(
                text = "Critical Allergies: ${allergies.joinToString(", ")}",
                color = Color(0xFF881337),
                style = MaterialTheme.typography.bodySmall,
                fontWeight = FontWeight.SemiBold
            )

            qrBitmap?.let { bmp ->
                Image(
                    bitmap = bmp.asImageBitmap(),
                    contentDescription = "Break-Glass QR Token",
                    modifier = Modifier
                        .size(160.dp)
                        .align(Alignment.CenterHorizontally)
                )
            }

            Text(
                text = "ER Doctors: Scan QR or tap NFC for 30-min ephemeral vitals unlock. Full history remains AES-256-GCM sealed.",
                style = MaterialTheme.typography.labelSmall,
                color = Color(0xFF475569)
            )
        }
    }
}

private fun generateQrBitmap(content: String, size: Int): Bitmap? = runCatching {
    val matrix = QRCodeWriter().encode(content, BarcodeFormat.QR_CODE, size, size)
    Bitmap.createBitmap(size, size, Bitmap.Config.RGB_565).apply {
        for (x in 0 until size) {
            for (y in 0 until size) {
                setPixel(x, y, if (matrix[x, y]) android.graphics.Color.BLACK else android.graphics.Color.WHITE)
            }
        }
    }
}.getOrNull()
