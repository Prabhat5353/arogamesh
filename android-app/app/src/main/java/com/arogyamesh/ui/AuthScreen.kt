package com.arogyamesh.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp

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

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text(
            text = "ArogyaMesh",
            style = MaterialTheme.typography.headlineMedium,
            fontWeight = FontWeight.ExtraBold,
            color = Color(0xFF0D9488)
        )
        Text(
            text = if (isRegister) "Create Multi-Role Account" else "Sign In / Offline 4-Digit PIN",
            style = MaterialTheme.typography.bodyMedium,
            color = Color(0xFF475569)
        )

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("PATIENT", "DOCTOR", "ASHA").forEach { r ->
                FilterChip(
                    selected = role == r,
                    onClick = { role = r },
                    label = { Text(r) }
                )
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
            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF0D9488)),
            shape = RoundedCornerShape(12.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Text(if (isRegister) "Register & Encrypt Vault" else "Sign In")
        }

        TextButton(onClick = { isRegister = !isRegister }) {
            Text(if (isRegister) "Already have an account? Sign In" else "New to ArogyaMesh? Create Account")
        }
    }
}
