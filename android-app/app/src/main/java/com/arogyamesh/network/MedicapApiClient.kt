package com.arogyamesh.network

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.DataOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID

data class StripScanResult(
    val matched: Boolean,
    val canonicalName: String,
    val treatmentUse: String,
    val savingsPercent: Double,
    val transcriptEn: String,
    val transcriptLocalized: String,
    val salts: List<String>,
    val alternatives: List<Triple<String, Double, Boolean>>, // brand, unitPrice, isJanAushadhi
    val onlineVendors: List<Triple<String, String, String>> // platform, priceLabel, buyUrl
)

data class RxLabResult(
    val doctorSummary: String,
    val schedules: List<String>,
    val labFindings: List<String>,
    val detectedSalts: List<String>
)

object MedicapApiClient {
    // Default emulator host; can be changed in UI for physical device over LAN/adb reverse
    var mlBaseUrl: String = "http://10.0.2.2:8000"

    suspend fun scanMedicineStrip(
        imageBytes: ByteArray?,
        brandHint: String = "",
        lang: String = "en"
    ): Result<StripScanResult> = withContext(Dispatchers.IO) {
        runCatching {
            val boundary = "----MedicapBoundary${UUID.randomUUID()}"
            val conn = (URL("$mlBaseUrl/api/v1/scan-medicine").openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                doOutput = true
                connectTimeout = 8000
                readTimeout = 20000
                setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
            }

            DataOutputStream(conn.outputStream).use { out ->
                fun writeField(name: String, value: String) {
                    out.writeBytes("--$boundary\r\n")
                    out.writeBytes("Content-Disposition: form-data; name=\"$name\"\r\n\r\n")
                    out.write(value.toByteArray(Charsets.UTF_8))
                    out.writeBytes("\r\n")
                }
                if (brandHint.isNotBlank()) writeField("brand_hint", brandHint)
                writeField("lang", lang)
                writeField("include_tts", "false")
                if (imageBytes != null) {
                    out.writeBytes("--$boundary\r\n")
                    out.writeBytes("Content-Disposition: form-data; name=\"file\"; filename=\"strip.jpg\"\r\n")
                    out.writeBytes("Content-Type: image/jpeg\r\n\r\n")
                    out.write(imageBytes)
                    out.writeBytes("\r\n")
                }
                out.writeBytes("--$boundary--\r\n")
            }

            val text = conn.inputStream.bufferedReader().readText()
            val root = JSONObject(text)
            val cm = root.optJSONObject("clinical_match") ?: JSONObject()
            val matched = cm.optBoolean("matched", false)
            val saltInfo = cm.optJSONObject("salt_info") ?: JSONObject()
            val vt = root.optJSONObject("voice_transcript") ?: JSONObject()

            val alts = mutableListOf<Triple<String, Double, Boolean>>()
            val altArr = cm.optJSONArray("alternatives") ?: JSONArray()
            for (i in 0 until altArr.length()) {
                val a = altArr.getJSONObject(i)
                alts.add(Triple(a.optString("brand_name"), a.optDouble("unit_price_inr", 0.0), a.optInt("is_jan_aushadhi") == 1))
            }

            val vendors = mutableListOf<Triple<String, String, String>>()
            val vArr = cm.optJSONArray("online_price_comparison") ?: JSONArray()
            for (i in 0 until vArr.length()) {
                val v = vArr.getJSONObject(i)
                vendors.add(Triple(v.optString("platform"), "₹${v.optDouble("estimated_price_inr")}", v.optString("buy_url")))
            }

            val salts = mutableListOf<String>()
            val sArr = root.optJSONObject("extracted")?.optJSONArray("salts") ?: JSONArray()
            for (i in 0 until sArr.length()) salts.add(sArr.getString(i))

            StripScanResult(
                matched = matched,
                canonicalName = saltInfo.optString("canonical_name", brandHint.ifBlank { "Scanned Medicine" }),
                treatmentUse = saltInfo.optString(if (lang == "hi") "purpose_hi" else "purpose_en", "Consult doctor or search brand."),
                savingsPercent = cm.optDouble("savings_percent", 0.0),
                transcriptEn = vt.optString("en", ""),
                transcriptLocalized = vt.optString("selected_text", vt.optString("hi", "")),
                salts = salts,
                alternatives = alts,
                onlineVendors = vendors
            )
        }
    }

    suspend fun scanPrescriptionOrLab(
        imageBytes: ByteArray?,
        rxText: String
    ): Result<RxLabResult> = withContext(Dispatchers.IO) {
        runCatching {
            val boundary = "----MedicapRxBoundary${UUID.randomUUID()}"
            val conn = (URL("$mlBaseUrl/api/v1/scan-prescription").openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                doOutput = true
                connectTimeout = 8000
                readTimeout = 20000
                setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
            }

            DataOutputStream(conn.outputStream).use { out ->
                fun writeField(name: String, value: String) {
                    out.writeBytes("--$boundary\r\n")
                    out.writeBytes("Content-Disposition: form-data; name=\"$name\"\r\n\r\n")
                    out.write(value.toByteArray(Charsets.UTF_8))
                    out.writeBytes("\r\n")
                }
                if (rxText.isNotBlank()) writeField("prescription_text", rxText)
                writeField("include_tts", "false")
                if (imageBytes != null) {
                    out.writeBytes("--$boundary\r\n")
                    out.writeBytes("Content-Disposition: form-data; name=\"file\"; filename=\"rx_lab.jpg\"\r\n")
                    out.writeBytes("Content-Type: image/jpeg\r\n\r\n")
                    out.write(imageBytes)
                    out.writeBytes("\r\n")
                }
                out.writeBytes("--$boundary--\r\n")
            }

            val root = JSONObject(conn.inputStream.bufferedReader().readText())
            val summary = root.optJSONObject("doctor_summary")?.optString("en") ?: "Analyzed successfully."

            val schedules = mutableListOf<String>()
            val sArr = root.optJSONArray("medication_schedules") ?: JSONArray()
            for (i in 0 until sArr.length()) {
                schedules.add(sArr.getJSONObject(i).optString("instruction_en"))
            }

            val labs = mutableListOf<String>()
            val lArr = root.optJSONArray("lab_findings") ?: JSONArray()
            for (i in 0 until lArr.length()) {
                val lf = lArr.getJSONObject(i)
                labs.add("${lf.optString("display_name")}: ${lf.optDouble("value")} ${lf.optString("unit")} (${lf.optString("status")}) — ${lf.optString("meaning_en")}")
            }

            val salts = mutableListOf<String>()
            val dArr = root.optJSONArray("detected_salts") ?: JSONArray()
            for (i in 0 until dArr.length()) salts.add(dArr.getString(i))

            RxLabResult(summary, schedules, labs, salts)
        }
    }

    suspend fun askAssistant(question: String, lang: String): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            val conn = (URL("$mlBaseUrl/api/v1/assistant/chat").openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                doOutput = true
                connectTimeout = 6000
                readTimeout = 15000
                setRequestProperty("Content-Type", "application/json")
            }
            val body = JSONObject().put("question", question).put("lang", lang).toString()
            conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            val root = JSONObject(conn.inputStream.bufferedReader().readText())
            if (lang == "en") root.optString("answer_en") else root.optString("answer_localized")
        }
    }
}
