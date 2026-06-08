// Leaflet GPS Trackers & Neon Routes Visualizers

(function () {
  window.maps = {
    instances: {},
    markers: {},
    polylines: {},

    // Initialize dark-themed Leaflet map
    initMap: function (containerElement, mapId) {
      // Cleanup existing instance if any
      if (this.instances[mapId]) {
        this.instances[mapId].remove();
        delete this.instances[mapId];
      }

      // Preconfigured Manhattan centered coordinates
      const defaultCenter = [40.7306, -73.9352];
      const defaultZoom = 13;

      const map = L.map(containerElement, {
        center: defaultCenter,
        zoom: defaultZoom,
        zoomControl: false,
        attributionControl: false
      });

      // Inject ultra-premium dark tile layers
      L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
        maxZoom: 20
      }).addTo(map);

      // Add Zoom controls bottom right
      L.control.zoom({ position: 'bottomright' }).addTo(map);

      this.instances[mapId] = map;
      this.markers[mapId] = {};
      this.polylines[mapId] = null;

      return map;
    },

    // Refresh markers coordinates & active route dash lines
    updateTracker: function (mapId, pickupLoc, dropoffLoc, ambulanceLoc, status, hospitalsList = []) {
      const map = this.instances[mapId];
      if (!map) return;

      const mapMarkers = this.markers[mapId];

      // Helper to generate glowing SVG divIcons
      const createCustomIcon = (svgMarkup, className = '', size = [40, 40], anchor = [20, 20]) => {
        return L.divIcon({
          html: `<div class="${className}">${svgMarkup}</div>`,
          className: 'custom-leaflet-icon-container',
          iconSize: size,
          iconAnchor: anchor
        });
      };

      // 1. Patient SOS Marker
      if (pickupLoc && pickupLoc.lat && pickupLoc.lng) {
        const patientSVG = `
          <svg viewBox="0 0 100 100" width="100%" height="100%">
            <circle cx="50" cy="50" r="14" fill="#ff3b30" />
            <circle cx="50" cy="50" r="28" fill="none" stroke="#ff3b30" stroke-width="4" opacity="0.6">
              <animate attributeName="r" values="14;45;14" dur="2s" repeatCount="indefinite" />
              <animate attributeName="opacity" values="0.8;0;0.8" dur="2s" repeatCount="indefinite" />
            </circle>
          </svg>
        `;

        if (mapMarkers.patient) {
          mapMarkers.patient.setLatLng([pickupLoc.lat, pickupLoc.lng]);
        } else {
          mapMarkers.patient = L.marker([pickupLoc.lat, pickupLoc.lng], {
            icon: createCustomIcon(patientSVG, 'pulsing-alert-ring', [50, 50], [25, 25])
          }).addTo(map);
        }
        mapMarkers.patient.bindPopup(`
          <div style="font-family:sans-serif;font-weight:800;color:#ff3b30;font-size:0.8rem;">EMERGENCY SOS</div>
          <div style="font-family:sans-serif;font-size:0.75rem;margin-top:2px;">Victim coordinate locked.</div>
        `);
      } else {
        if (mapMarkers.patient) {
          map.removeLayer(mapMarkers.patient);
          delete mapMarkers.patient;
        }
      }

      // 2. Ambulance Sirens Marker
      if (ambulanceLoc && ambulanceLoc.lat && ambulanceLoc.lng && status !== 'pending') {
        const ambulanceSVG = `
          <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="#00d2ff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <rect x="1" y="3" width="15" height="13" rx="2" fill="#131520" />
            <polygon points="16 8 20 8 23 11 23 16 16 16 16 8" fill="#131520" />
            <circle cx="5.5" cy="18.5" r="2.5" fill="#ff3b30" />
            <circle cx="18.5" cy="18.5" r="2.5" fill="#ff3b30" />
            <circle cx="16" cy="5" r="2" fill="#ff3b30">
              <animate attributeName="fill" values="#ff3b30;#00d2ff;#ff3b30" dur="0.8s" repeatCount="indefinite" />
            </circle>
          </svg>
        `;

        if (mapMarkers.ambulance) {
          mapMarkers.ambulance.setLatLng([ambulanceLoc.lat, ambulanceLoc.lng]);
        } else {
          mapMarkers.ambulance = L.marker([ambulanceLoc.lat, ambulanceLoc.lng], {
            icon: createCustomIcon(ambulanceSVG, '', [36, 36], [18, 18])
          }).addTo(map);
        }
        mapMarkers.ambulance.bindPopup(`
          <div style="font-family:sans-serif;font-weight:800;color:#00d2ff;font-size:0.8rem;">RESPONDER UNIT</div>
          <div style="font-family:sans-serif;font-size:0.75rem;margin-top:2px;">Sirens engaged. Navigating.</div>
        `);
      } else {
        if (mapMarkers.ambulance) {
          map.removeLayer(mapMarkers.ambulance);
          delete mapMarkers.ambulance;
        }
      }

      // 3. Hospitals list
      hospitalsList.forEach(hosp => {
        const isTarget = dropoffLoc && hosp.id === dropoffLoc.id;
        const hospitalSVG = `
          <svg viewBox="0 0 24 24" width="32" height="32" fill="${isTarget ? 'rgba(52,199,89,0.2)' : 'rgba(255,255,255,0.05)'}" stroke="${isTarget ? '#34c759' : '#9ea2b6'}" stroke-width="2">
            <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
            <line x1="12" y1="7" x2="12" y2="13" stroke-width="3" stroke="${isTarget ? '#34c759' : '#9ea2b6'}" />
            <line x1="9" y1="10" x2="15" y2="10" stroke-width="3" stroke="${isTarget ? '#34c759' : '#9ea2b6'}" />
          </svg>
        `;

        const mKey = `hosp_${hosp.id}`;
        if (mapMarkers[mKey]) {
          mapMarkers[mKey].setLatLng([hosp.lat, hosp.lng]);
        } else {
          mapMarkers[mKey] = L.marker([hosp.lat, hosp.lng], {
            icon: createCustomIcon(hospitalSVG, '', [36, 36], [18, 36])
          }).addTo(map);
        }

        mapMarkers[mKey].bindPopup(`
          <div style="font-family:sans-serif;font-weight:800;color:${isTarget ? '#34c759' : '#ffffff'};font-size:0.8rem;">${hosp.name}</div>
          <div style="font-family:sans-serif;font-size:0.75rem;margin-top:2px;">Beds: <strong>${hosp.available_beds}/${hosp.total_beds}</strong></div>
        `);
      });

      // 4. Clear and draw Neon Route polylines
      if (this.polylines[mapId]) {
        map.removeLayer(this.polylines[mapId]);
        this.polylines[mapId] = null;
      }

      if (pickupLoc && status !== 'pending') {
        let pathPoints = [];

        if (status === 'accepted' || status === 'arrived') {
          if (ambulanceLoc) {
            pathPoints = [
              [ambulanceLoc.lat, ambulanceLoc.lng],
              [pickupLoc.lat, pickupLoc.lng]
            ];
          }
        } else if (status === 'enroute' && dropoffLoc) {
          if (ambulanceLoc) {
            pathPoints = [
              [ambulanceLoc.lat, ambulanceLoc.lng],
              [dropoffLoc.lat, dropoffLoc.lng]
            ];
          } else {
            pathPoints = [
              [pickupLoc.lat, pickupLoc.lng],
              [dropoffLoc.lat, dropoffLoc.lng]
            ];
          }
        }

        if (pathPoints.length > 0) {
          const color = (status === 'enroute') ? '#34c759' : '#00d2ff';
          this.polylines[mapId] = L.polyline(pathPoints, {
            color: color,
            weight: 4,
            opacity: 0.85,
            dashArray: '10, 10'
          }).addTo(map);
        }
      }

      // 5. Intelligent Camera Positioning
      const bounds = [];
      if (pickupLoc && pickupLoc.lat) bounds.push([pickupLoc.lat, pickupLoc.lng]);
      if (ambulanceLoc && ambulanceLoc.lat && status !== 'pending') bounds.push([ambulanceLoc.lat, ambulanceLoc.lng]);
      if (dropoffLoc && dropoffLoc.lat && status === 'enroute') bounds.push([dropoffLoc.lat, dropoffLoc.lng]);

      if (bounds.length > 0) {
        map.fitBounds(bounds, { padding: [50, 50], maxZoom: 15 });
      }
    }
  };
})();
