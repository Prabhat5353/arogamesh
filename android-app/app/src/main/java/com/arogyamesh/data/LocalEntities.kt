package com.arogyamesh.data

import androidx.room.*

@Entity(tableName = "user_session")
data class UserSessionEntity(
    @PrimaryKey val userId: String,
    val role: String,
    val name: String,
    val email: String,
    val bloodGroup: String,
    val qrToken: String,
    val offlinePinHash: String,
    val accessToken: String,
    val refreshToken: String
)

@Entity(tableName = "cabinet_items")
data class CabinetItemEntity(
    @PrimaryKey val id: String,
    val brandName: String,
    val saltName: String,
    val releaseType: String = "IR"
)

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
    @Query("SELECT * FROM user_session LIMIT 1")
    suspend fun getActiveSession(): UserSessionEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun saveSession(session: UserSessionEntity)

    @Query("DELETE FROM user_session")
    suspend fun clearSession()

    @Query("SELECT * FROM cabinet_items")
    suspend fun getCabinetItems(): List<CabinetItemEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun addCabinetItem(item: CabinetItemEntity)

    @Query("DELETE FROM cabinet_items WHERE id = :id")
    suspend fun deleteCabinetItem(id: String)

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
    entities = [UserSessionEntity::class, CabinetItemEntity::class, GenericSaltEntity::class, TriageDeltaEntity::class],
    version = 3,
    exportSchema = false
)
abstract class ArogyaDatabase : RoomDatabase() {
    abstract fun arogyaDao(): ArogyaDao
}
