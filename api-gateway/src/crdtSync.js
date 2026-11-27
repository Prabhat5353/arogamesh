/**
 * CRDT Vector-Clock & Hybrid Logical Clock (HLC) Delta Sync Engine
 * Enables conflict-free merging across offline rural clinics & Android P2P mesh nodes.
 */

export function compareVectorClocks(vcA = {}, vcB = {}) {
  const keys = new Set([...Object.keys(vcA), ...Object.keys(vcB)]);
  let aGreater = false;
  let bGreater = false;

  for (const k of keys) {
    const valA = vcA[k] || 0;
    const valB = vcB[k] || 0;
    if (valA > valB) aGreater = true;
    if (valB > valA) bGreater = true;
  }

  if (aGreater && !bGreater) return "AFTER";
  if (bGreater && !aGreater) return "BEFORE";
  if (!aGreater && !bGreater) return "EQUAL";
  return "CONCURRENT";
}

export function mergeVectorClocks(vcA = {}, vcB = {}) {
  const merged = { ...vcA };
  for (const [k, v] of Object.entries(vcB)) {
    merged[k] = Math.max(merged[k] || 0, v || 0);
  }
  return merged;
}

export function applyCrdtDeltas(storeMap, incomingDeltas) {
  const results = [];
  let conflictsResolved = 0;

  for (const delta of incomingDeltas) {
    const id = delta.recordId;
    if (!id) continue;

    const existing = storeMap.get(id);
    if (!existing) {
      storeMap.set(id, { ...delta, syncedAt: new Date().toISOString() });
      results.push({ recordId: id, status: "INSERTED" });
      continue;
    }

    const cmp = compareVectorClocks(delta.vectorClock, existing.vectorClock);
    if (cmp === "AFTER") {
      storeMap.set(id, {
        ...delta,
        vectorClock: mergeVectorClocks(existing.vectorClock, delta.vectorClock),
        syncedAt: new Date().toISOString(),
      });
      results.push({ recordId: id, status: "UPDATED" });
    } else if (cmp === "CONCURRENT") {
      conflictsResolved += 1;
      // Deterministic HLC / timestamp tie-breaker
      const incomingWins =
        (delta.hlcTimestamp || 0) >= (existing.hlcTimestamp || 0);
      const winner = incomingWins ? delta : existing;
      storeMap.set(id, {
        ...winner,
        vectorClock: mergeVectorClocks(existing.vectorClock, delta.vectorClock),
        conflictResolved: true,
        syncedAt: new Date().toISOString(),
      });
      results.push({
        recordId: id,
        status: incomingWins ? "CONFLICT_MERGED_INCOMING" : "CONFLICT_MERGED_EXISTING",
      });
    } else {
      // BEFORE or EQUAL: keep existing
      results.push({ recordId: id, status: "IGNORED_STALE" });
    }
  }

  return { results, conflictsResolved };
}
