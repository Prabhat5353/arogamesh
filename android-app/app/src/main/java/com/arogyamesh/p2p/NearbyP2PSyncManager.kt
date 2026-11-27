package com.arogyamesh.p2p

import android.content.Context
import com.google.android.gms.nearby.Nearby
import com.google.android.gms.nearby.connection.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import java.nio.charset.StandardCharsets

/**
 * Android Nearby Connections / Wi-Fi Direct P2P Sync Manager.
 * Allows rural ASHA workers & PHCs to exchange encrypted CRDT triage deltas phone-to-phone
 * with zero internet connectivity.
 */
class NearbyP2PSyncManager(
    private val context: Context,
    private val onDeltaReceived: (String) -> Unit
) {
    private val serviceId = "com.arogyamesh.P2P_MESH"
    private val client by lazy { Nearby.getConnectionsClient(context) }

    private val _status = MutableStateFlow("Mesh Idle (Offline Ready)")
    val status: StateFlow<String> = _status

    private val _connectedPeers = MutableStateFlow<List<String>>(emptyList())
    val connectedPeers: StateFlow<List<String>> = _connectedPeers

    private val payloadCallback = object : PayloadCallback() {
        override fun onPayloadReceived(endpointId: String, payload: Payload) {
            payload.asBytes()?.let { bytes ->
                val jsonDelta = String(bytes, StandardCharsets.UTF_8)
                onDeltaReceived(jsonDelta)
                _status.value = "Synced CRDT delta from peer $endpointId"
            }
        }

        override fun onPayloadTransferUpdate(endpointId: String, update: PayloadTransferUpdate) {}
    }

    private val connectionLifecycleCallback = object : ConnectionLifecycleCallback() {
        override fun onConnectionInitiated(endpointId: String, info: ConnectionInfo) {
            client.acceptConnection(endpointId, payloadCallback)
        }

        override fun onConnectionResult(endpointId: String, result: ConnectionResolution) {
            if (result.status.isSuccess) {
                _connectedPeers.value = _connectedPeers.value + endpointId
                _status.value = "P2P Peer Connected: $endpointId"
            }
        }

        override fun onDisconnected(endpointId: String) {
            _connectedPeers.value = _connectedPeers.value - endpointId
        }
    }

    fun startMeshNode(nodeName: String) {
        val advOptions = AdvertisingOptions.Builder().setStrategy(Strategy.P2P_CLUSTER).build()
        client.startAdvertising(nodeName, serviceId, connectionLifecycleCallback, advOptions)

        val discOptions = DiscoveryOptions.Builder().setStrategy(Strategy.P2P_CLUSTER).build()
        client.startDiscovery(
            serviceId,
            object : EndpointDiscoveryCallback() {
                override fun onEndpointFound(endpointId: String, info: DiscoveredEndpointInfo) {
                    client.requestConnection(nodeName, endpointId, connectionLifecycleCallback)
                }

                override fun onEndpointLost(endpointId: String) {}
            },
            discOptions
        )
        _status.value = "P2P Mesh Active ($nodeName)"
    }

    fun broadcastEncryptedDelta(deltaJson: String) {
        val peers = _connectedPeers.value
        if (peers.isEmpty()) return
        val payload = Payload.fromBytes(deltaJson.toByteArray(StandardCharsets.UTF_8))
        client.sendPayload(peers, payload)
    }

    fun stopMesh() {
        client.stopAdvertising()
        client.stopDiscovery()
        client.stopAllEndpoints()
        _status.value = "Mesh Stopped"
    }
}
