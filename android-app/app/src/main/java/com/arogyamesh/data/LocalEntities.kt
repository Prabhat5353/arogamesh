package com.arogyamesh.data

import androidx.room.*

@Entity(tableName = "generic_salts")
data class GenericSaltEntity(
    @PrimaryKey val saltHash: String,
    val canonicalName: String,
    val releaseType: String,
    val isNti: Boolean,
    val janAushadhiBrand: String,
    val unitPriceInr: Double,
    val purposeHi: String
)

@Entity(tableName = "triage_deltas")
data class TriageDeltaEntity(
    @PrimaryKey val recordId: String,
    val patientId: String,
    val clinicNode: String,
    val encryptedPayload: String,
    val vectorClockJson: String,
    val hlcTimestamp: Long,
    val syncedToCloud: Boolean = false
)

@Dao
interface ArogyaDao {
    @Query("SELECT * FROM generic_salts WHERE canonicalName LIKE '%' || :query || '%' LIMIT 20")
    suspend fun searchSalts(query: String): List<GenericSaltEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertSalts(salts: List<GenericSaltEntity>)

    @Query("SELECT * FROM triage_deltas WHERE syncedToCloud = 0")
    suspend fun getPendingDeltas(): List<TriageDeltaEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertDelta(delta: TriageDeltaEntity)

    @Query("UPDATE triage_deltas SET syncedToCloud = 1 WHERE recordId IN (:ids)")
    suspend fun markSynced(ids: List<String>)
}

@Database(
    entities = [GenericSaltEntity::class, TriageDeltaEntity::class],
    version = 1,
    exportSchema = false
)
abstract class ArogyaDatabase : RoomDatabase() {
    abstract fun arogyaDao(): ArogyaDao
}
