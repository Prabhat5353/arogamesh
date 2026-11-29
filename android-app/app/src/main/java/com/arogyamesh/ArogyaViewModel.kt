package com.arogyamesh

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.room.Room
import com.arogyamesh.data.ArogyaDatabase
import com.arogyamesh.data.CabinetItemEntity
import com.arogyamesh.data.GenericSaltEntity
import com.arogyamesh.data.TriageDeltaEntity
import com.arogyamesh.data.UserSessionEntity
import com.arogyamesh.p2p.NearbyP2PSyncManager
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

class ArogyaViewModel(app: Application) : AndroidViewModel(app) {
    private val db = Room.databaseBuilder(app, ArogyaDatabase::class.java, "arogyamesh.db")
        .fallbackToDestructiveMigration()
        .build()
    private val dao = db.arogyaDao()

    private val _session = MutableStateFlow<UserSessionEntity?>(null)
    val session: StateFlow<UserSessionEntity?> = _session

    private val _cabinet = MutableStateFlow<List<CabinetItemEntity>>(emptyList())
    val cabinet: StateFlow<List<CabinetItemEntity>> = _cabinet

    val p2pManager = NearbyP2PSyncManager(app) { incomingDelta ->
        viewModelScope.launch {
            dao.upsertDelta(
                TriageDeltaEntity(
                    recordId = "P2P-${System.currentTimeMillis()}",
                    patientId = "PAT-ABHA-1001",
                    clinicNode = "PHC-Peer-Relay",
                    encryptedPayload = incomingDelta,
                    vectorClockJson = "{\"peer\":1}",
                    hlcTimestamp = System.currentTimeMillis()
                )
            )
        }
    }

    private val _salts = MutableStateFlow<List<GenericSaltEntity>>(emptyList())
    val salts: StateFlow<List<GenericSaltEntity>> = _salts

    init {
        viewModelScope.launch {
            _session.value = dao.getActiveSession()
            val existingCab = dao.getCabinetItems()
            if (existingCab.isEmpty()) {
                dao.addCabinetItem(CabinetItemEntity("cab-1", "Warf 5", "Warfarin 5mg", "IR"))
                dao.addCabinetItem(CabinetItemEntity("cab-2", "Telma 40", "Telmisartan 40mg", "IR"))
            }
            _cabinet.value = dao.getCabinetItems()

            dao.insertSalts(
                listOf(
                    GenericSaltEntity(
                        saltHash = "telmisartan-40-ir",
                        canonicalName = "Telmisartan 40mg",
                        releaseType = "IR",
                        isNti = false,
                        janAushadhiBrand = "Jan Aushadhi Telmisartan 40mg",
                        unitPriceInr = 1.40,
                        purposeHi = "उच्च रक्तचाप (हाई बीपी) को नियंत्रित करता है।"
                    ),
                    GenericSaltEntity(
                        saltHash = "warfarin-5-ir",
                        canonicalName = "Warfarin 5mg",
                        releaseType = "IR",
                        isNti = true,
                        janAushadhiBrand = "Jan Aushadhi Warfarin 5mg",
                        unitPriceInr = 1.20,
                        purposeHi = "खून को पतला करने वाली संवेदनशील (NTI) दवा।"
                    )
                )
            )
            _salts.value = dao.searchSalts("")
        }
    }

    fun addToCabinet(brandName: String, saltName: String, releaseType: String = "IR") {
        viewModelScope.launch {
            val item = CabinetItemEntity("cab-${System.currentTimeMillis()}", brandName, saltName, releaseType)
            dao.addCabinetItem(item)
            _cabinet.value = dao.getCabinetItems()
        }
    }

    fun deleteFromCabinet(id: String) {
        viewModelScope.launch {
            dao.deleteCabinetItem(id)
            _cabinet.value = dao.getCabinetItems()
        }
    }

    fun signIn(role: String, name: String, email: String, bloodGroup: String) {
        viewModelScope.launch {
            val s = UserSessionEntity(
                userId = "PAT-ABHA-1001",
                role = role,
                name = name,
                email = email,
                bloodGroup = bloodGroup,
                qrToken = "BG-QR-1001-SECURE",
                offlinePinHash = "local-pin",
                accessToken = "jwt-offline-cached",
                refreshToken = "refresh-offline-cached"
            )
            dao.saveSession(s)
            _session.value = s
        }
    }

    fun signOut() {
        viewModelScope.launch {
            dao.clearSession()
            _session.value = null
        }
    }
}
