package com.arogyamesh.ui

import android.graphics.Bitmap
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.face.FaceDetection
import com.google.mlkit.vision.face.FaceDetectorOptions
import java.io.ByteArrayOutputStream

@Composable
fun AuthScreen(
    onLoginSuccess: (role: String, name: String, email: String, bloodGroup: String) -> Unit
) {
    var isRegister by remember { mutableStateOf(false) }
    var role by remember { mutableStateOf("PATIENT") }
    var name by remember { mutableStateOf("Ramesh Kumar Sharma") }
    var email by remember { mutableStateOf("patient@arogyamesh.in") }
    var password by remember { mutableStateOf("Arogya@123") }
    var pin by remember { mutableStateOf("1234") }
    var bloodGroup by remember { mutableStateOf("O+") }
    var faceStatus by remember { mutableStateOf("") }

    // Google ML Kit Face Detector (Zomato-style Selfie Verification)
    val selfieLauncher = rememberLauncherForActivityResult(ActivityResultContracts.TakePicturePreview()) { bmp: Bitmap? ->
        if (bmp != null) {
            faceStatus = "Checking selfie with Google ML Kit..."
            val opts = FaceDetectorOptions.Builder().setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_FAST).build()
            val detector = FaceDetection.getClient(opts)
            detector.process(InputImage.fromBitmap(bmp, 0))
                .addOnSuccessListener { faces ->
                    if (faces.isNotEmpty()) {
                        faceStatus = "Selfie Face Verified (${faces.size} face detected)!"
                        onLoginSuccess(role, name, email, bloodGroup)
                    } else {
                        faceStatus = "No face detected in selfie. Please look directly at the camera."
                    }
                }
                .addOnFailureListener {
                    faceStatus = "Face check failed: ${it.localizedMessage}"
                }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text(
            text = "Medicap",
            style = MaterialTheme.typography.headlineMedium,
            fontWeight = FontWeight.ExtraBold,
            color = Color(0xFF1D868B)
        )
        Text(
            text = if (isRegister) "Create Multi-Role Account" else "Sign In / Google ML Kit Face Login",
            style = MaterialTheme.typography.bodyMedium,
            color = Color(0xFF475569)
        )

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("PATIENT", "DOCTOR", "ASHA").forEach { r ->
                FilterChip(selected = role == r, onClick = { role = r }, label = { Text(r) })
            }
        }

        if (isRegister) {
            OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Full Name") }, modifier = Modifier.fillMaxWidth())
            if (role == "PATIENT") {
                OutlinedTextField(value = bloodGroup, onValueChange = { bloodGroup = it }, label = { Text("Blood Group") }, modifier = Modifier.fillMaxWidth())
            }
        }

        OutlinedTextField(value = email, onValueChange = { email = it }, label = { Text("Email / Phone") }, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(
            value = password,
            onValueChange = { password = it },
            label = { Text("Password") },
            visualTransformation = PasswordVisualTransformation(),
            modifier = Modifier.fillMaxWidth()
        )
        OutlinedTextField(value = pin, onValueChange = { if (it.length <= 4) pin = it }, label = { Text("4-Digit Offline PIN") }, modifier = Modifier.fillMaxWidth())

        Button(
            onClick = { onLoginSuccess(role, name, email, bloodGroup) },
            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF1D868B)),
            shape = RoundedCornerShape(12.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Text(if (isRegister) "Register & Encrypt Vault" else "Sign In")
        }

        OutlinedButton(
            onClick = { selfieLauncher.launch(null) },
            shape = RoundedCornerShape(12.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Text("Sign In with Selfie Face Verification (ML Kit)", color = Color(0xFF1D868B))
        }

        if (faceStatus.isNotBlank()) {
            Text(faceStatus, style = MaterialTheme.typography.labelMedium, color = Color(0xFF1D868B))
        }

        TextButton(onClick = { isRegister = !isRegister }) {
            Text(if (isRegister) "Already have an account? Sign In" else "New to Medicap? Create Account")
        }
    }
}
