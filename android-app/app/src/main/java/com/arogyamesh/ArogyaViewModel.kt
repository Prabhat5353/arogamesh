package com.arogyamesh

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.room.Room
import com.arogyamesh.data.ArogyaDatabase
import com.arogyamesh.data.GenericSaltEntity
import com.arogyamesh.data.TriageDeltaEntity
import com.arogyamesh.p2p.NearbyP2PSyncManager
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

class ArogyaViewModel(app: Application) : AndroidViewModel(app) {
    private val db = Room.databaseBuilder(app, ArogyaDatabase::class.java, "arogyamesh.db").build()
    private val dao = db.arogyaDao()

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
}
