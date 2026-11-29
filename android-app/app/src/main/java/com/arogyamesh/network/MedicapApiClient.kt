package com.arogyamesh.network

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.DataOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.UUID

data class StripScanResult(
    val matched: Boolean,
    val canonicalName: String,
    val treatmentUse: String,
    val savingsPercent: Double,
    val transcriptEn: String,
    val transcriptLocalized: String,
    val salts: List<String>,
    val alternatives: List<Triple<String, Double, Boolean>>,
    val onlineVendors: List<Triple<String, String, String>>,
    val onlineFallbackSource: String = "",
    val onlineFallbackIndications: String = ""
)

data class RxLabResult(
    val doctorSummary: String,
    val schedules: List<String>,
    val labFindings: List<String>,
    val detectedSalts: List<String>
)

data class BillAuditResult(
    val totalBilled: Double,
    val totalActualGeneric: Double,
    val totalOverpaid: Double,
    val overallPct: Double,
    val itemsSummary: List<String>
)

data class BroadcastItem(
    val id: String,
    val title: String,
    val message: String,
    val severity: String
)

object MedicapApiClient {
    var customServerUrl: String = "http://127.0.0.1:8000"
    var gwBaseUrl: String = "http://127.0.0.1:4000"

    private fun candidateUrls(): List<String> = listOf(
        customServerUrl.trimEnd('/'),
        "http://127.0.0.1:8000",
        "http://10.0.2.2:8000"
    ).distinct()

    private fun openPostMultipart(path: String): Pair<HttpURLConnection, String> {
        var lastErr: Exception? = null
        val boundary = "----MedicapBoundary${UUID.randomUUID()}"
        for (base in candidateUrls()) {
            try {
                val conn = (URL("$base$path").openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    doOutput = true
                    connectTimeout = 3500
                    readTimeout = 20000
                    setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
                }
                conn.connect()
                return conn to boundary
            } catch (e: Exception) {
                lastErr = e
            }
        }
        throw lastErr ?: IllegalStateException("Backend unreachable")
    }

    suspend fun fetchOnlineFallbackDirect(query: String): Pair<String, String>? = withContext(Dispatchers.IO) {
        runCatching {
            val token = URLEncoder.encode(query.trim().split(" ").first(), "UTF-8")
            val conn = (URL("https://api.fda.gov/drug/label.json?search=openfda.generic_name:$token&limit=1").openConnection() as HttpURLConnection).apply {
                connectTimeout = 4500
                readTimeout = 5000
            }
            val root = JSONObject(conn.inputStream.bufferedReader().readText())
            val res = root.getJSONArray("results").getJSONObject(0)
            val ind = res.optJSONArray("indications_and_usage")?.optString(0)
                ?: res.optJSONArray("purpose")?.optString(0)
                ?: "Online FDA clinical label found."
            "OpenFDA Online Mode" to ind.take(320)
        }.getOrNull()
    }

    suspend fun scanMedicineStrip(
        imageBytes: ByteArray?,
        brandHint: String = "",
        lang: String = "en"
    ): Result<StripScanResult> = withContext(Dispatchers.IO) {
        runCatching {
            val (conn, boundary) = openPostMultipart("/api/v1/scan-medicine")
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

            val root = JSONObject(conn.inputStream.bufferedReader().readText())
            val cm = root.optJSONObject("clinical_match") ?: JSONObject()
            val matched = cm.optBoolean("matched", false)
            val saltInfo = cm.optJSONObject("salt_info") ?: JSONObject()
            val vt = root.optJSONObject("voice_transcript") ?: JSONObject()
            val onlineFb = root.optJSONObject("online_fallback_info")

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
                canonicalName = saltInfo.optString("canonical_name", onlineFb?.optString("name") ?: brandHint.ifBlank { "Scanned Medicine" }),
                treatmentUse = saltInfo.optString(if (lang == "hi") "purpose_hi" else "purpose_en", onlineFb?.optString("indications") ?: "Consult doctor or search brand."),
                savingsPercent = cm.optDouble("savings_percent", 0.0),
                transcriptEn = vt.optString("en", onlineFb?.optString("indications") ?: ""),
                transcriptLocalized = vt.optString("selected_text", vt.optString("hi", "")),
                salts = salts,
                alternatives = alts,
                onlineVendors = vendors,
                onlineFallbackSource = onlineFb?.optString("source") ?: "",
                onlineFallbackIndications = onlineFb?.optString("indications") ?: ""
            )
        }
    }

    suspend fun scanPrescriptionOrLab(
        imageBytes: ByteArray?,
        rxText: String
    ): Result<RxLabResult> = withContext(Dispatchers.IO) {
        runCatching {
            val (conn, boundary) = openPostMultipart("/api/v1/scan-prescription")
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
            var lastErr: Exception? = null
            for (base in candidateUrls()) {
                try {
                    val conn = (URL("$base/api/v1/assistant/chat").openConnection() as HttpURLConnection).apply {
                        requestMethod = "POST"
                        doOutput = true
                        connectTimeout = 3500
                        readTimeout = 15000
                        setRequestProperty("Content-Type", "application/json")
                    }
                    val body = JSONObject().put("question", question).put("lang", lang).toString()
                    conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
                    val root = JSONObject(conn.inputStream.bufferedReader().readText())
                    return@runCatching if (lang == "en") root.optString("answer_en") else root.optString("answer_localized")
                } catch (e: Exception) {
                    lastErr = e
                }
            }
            throw lastErr ?: IllegalStateException("Assistant unreachable")
        }
    }

    suspend fun scanMedicineBill(imageBytes: ByteArray?, billText: String): Result<BillAuditResult> = withContext(Dispatchers.IO) {
        runCatching {
            val (conn, boundary) = openPostMultipart("/api/v1/scan-bill")
            DataOutputStream(conn.outputStream).use { out ->
                if (billText.isNotBlank()) {
                    out.writeBytes("--$boundary\r\nContent-Disposition: form-data; name=\"bill_text\"\r\n\r\n")
                    out.write(billText.toByteArray(Charsets.UTF_8))
                    out.writeBytes("\r\n")
                }
                if (imageBytes != null) {
                    out.writeBytes("--$boundary\r\nContent-Disposition: form-data; name=\"file\"; filename=\"bill.jpg\"\r\nContent-Type: image/jpeg\r\n\r\n")
                    out.write(imageBytes)
                    out.writeBytes("\r\n")
                }
                out.writeBytes("--$boundary--\r\n")
            }
            val root = JSONObject(conn.inputStream.bufferedReader().readText())
            val items = mutableListOf<String>()
            val arr = root.optJSONArray("items") ?: JSONArray()
            for (i in 0 until arr.length()) {
                val it = arr.getJSONObject(i)
                items.add("${it.optString("billed_name")} (${it.optString("canonical_salt")}) — Paid ₹${it.optDouble("billed_price_inr")} vs Actual ₹${it.optDouble("actual_generic_price_inr")} (Save ${it.optDouble("savings_percent")}%)")
            }
            BillAuditResult(
                totalBilled = root.optDouble("total_billed_inr", 0.0),
                totalActualGeneric = root.optDouble("total_actual_generic_inr", 0.0),
                totalOverpaid = root.optDouble("total_overpaid_inr", 0.0),
                overallPct = root.optDouble("overall_savings_percent", 0.0),
                itemsSummary = items
            )
        }
    }

    suspend fun fetchBroadcasts(): List<BroadcastItem> = withContext(Dispatchers.IO) {
        for (gw in listOf(gwBaseUrl, "http://127.0.0.1:4000", "http://10.0.2.2:4000").distinct()) {
            try {
                val conn = (URL("$gw/api/v1/notifications?target=ANDROID").openConnection() as HttpURLConnection).apply {
                    connectTimeout = 2500
                    readTimeout = 4000
                }
                val root = JSONObject(conn.inputStream.bufferedReader().readText())
                val arr = root.optJSONArray("notifications") ?: JSONArray()
                val out = mutableListOf<BroadcastItem>()
                for (i in 0 until arr.length()) {
                    val b = arr.getJSONObject(i)
                    out.add(BroadcastItem(b.optString("id"), b.optString("title"), b.optString("message"), b.optString("severity")))
                }
                return@withContext out
            } catch (_: Exception) {}
        }
        emptyList()
    }
}
