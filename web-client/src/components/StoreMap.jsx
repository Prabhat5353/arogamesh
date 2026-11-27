import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export default function StoreMap({ stores = [], center = [28.6139, 77.209] }) {
  const mapRef = useRef(null);
  const instanceRef = useRef(null);

  useEffect(() => {
    if (!mapRef.current) return;
    if (!instanceRef.current) {
      instanceRef.current = L.map(mapRef.current).setView(center, 13);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
      }).addTo(instanceRef.current);
    }

    const map = instanceRef.current;
    // Clear previous markers
    map.eachLayer((layer) => {
      if (layer instanceof L.CircleMarker) map.removeLayer(layer);
    });

    stores.forEach((st) => {
      if (st.lat && st.lon) {
        const marker = L.circleMarker([st.lat, st.lon], {
          radius: st.is_jan_aushadhi ? 10 : 7,
          color: st.is_jan_aushadhi ? "#0D9488" : "#475569",
          fillColor: st.is_jan_aushadhi ? "#14B8A6" : "#94A3B8",
          fillOpacity: 0.85,
          weight: 2,
        }).addTo(map);
        marker.bindPopup(
          `<strong>${st.name}</strong><br/>${
            st.is_jan_aushadhi ? "Jan Aushadhi Kendra (50-85% Savings)" : "Local Pharmacy"
          }<br/><small>${st.address || ""}</small>`
        );
      }
    });
  }, [stores, center]);

  return (
    <div
      ref={mapRef}
      className="h-72 w-full rounded-2xl border border-slate-200 shadow-inner"
    />
  );
}
