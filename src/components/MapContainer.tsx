import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { GeofenceSite } from '../types';

interface MapContainerProps {
  userLat: number | null;
  userLng: number | null;
  sites: GeofenceSite[];
  selectedSiteId: number | null;
}

export default function MapContainer({ userLat, userLng, sites, selectedSiteId }: MapContainerProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<{ [key: string]: L.Marker | L.Circle }>({});

  useEffect(() => {
    if (!mapContainerRef.current) return;

    // Initialize leaflet map centered in NY or actual user coords
    const initialLat = userLat || 40.7128;
    const initialLng = userLng || -74.0060;

    const map = L.map(mapContainerRef.current, {
      zoomControl: false,
    }).setView([initialLat, initialLng], 14);

    mapRef.current = map;

    // Add high grade map tiles
    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
      attribution: '© OpenStreetMap contributors © CARTO',
    }).addTo(map);

    L.control.zoom({
      position: 'topright',
    }).addTo(map);

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Sync Geofences & User Marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    // Clear old markings
    Object.values(markersRef.current).forEach((marker: any) => {
      marker.remove();
    });
    markersRef.current = {};

    // 1. Draw site Geofences and markers
    sites.forEach((site) => {
      const isSelected = site.SiteID === selectedSiteId;
      
      // Marker for Site
      const siteMarker = L.marker([site.Latitude, site.Longitude], {
        icon: L.divIcon({
          className: '',
          html: `
            <div class="flex flex-col items-center">
              <div class="flex items-center justify-center w-8 h-8 rounded-full ${
                isSelected ? 'bg-brand-primary text-white scale-110 shadow-lg border-2 border-white' : 'bg-slate-700 text-white'
              }">
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
              </div>
              <div class="px-2 py-0.5 bg-slate-900 border border-slate-700 text-[10px] font-semibold text-white rounded shadow-sm mt-1 whitespace-nowrap">
                ${site.SiteName}
              </div>
            </div>
          `,
          iconSize: [80, 50],
          iconAnchor: [40, 25],
        }),
      }).addTo(map);

      // Circle representing Geofence Boundary
      const siteCircle = L.circle([site.Latitude, site.Longitude], {
        radius: site.RadiusMeters,
        color: isSelected ? '#0D7B6B' : '#64748B',
        fillColor: isSelected ? '#0D7B6B' : '#94A3B8',
        fillOpacity: isSelected ? 0.25 : 0.1,
        weight: isSelected ? 2 : 1.5,
      }).addTo(map);

      markersRef.current[`site_marker_${site.SiteID}`] = siteMarker;
      markersRef.current[`site_circle_${site.SiteID}`] = siteCircle;
    });

    // 2. Draw user current location
    if (userLat !== null && userLng !== null) {
      const userMarker = L.marker([userLat, userLng], {
        icon: L.divIcon({
          className: '',
          html: `
            <div class="relative flex items-center justify-center">
              <div class="absolute w-8 h-8 rounded-full bg-emerald-500 opacity-40 animate-ping"></div>
              <div class="w-5 h-5 rounded-full bg-emerald-600 border-2 border-white shadow-md flex items-center justify-center">
                <div class="w-2 h-2 rounded-full bg-white"></div>
              </div>
            </div>
          `,
          iconSize: [32, 32],
          iconAnchor: [16, 16],
        }),
      }).addTo(map);

      // Guarded accuracy pulse
      const userCircle = L.circle([userLat, userLng], {
        radius: 30,
        color: '#10B981',
        fillColor: '#10B981',
        fillOpacity: 0.12,
        weight: 1,
      }).addTo(map);

      markersRef.current['user_marker'] = userMarker;
      markersRef.current['user_circle'] = userCircle;

      // Pan map smoothly to focus on active coordinate
      if (selectedSiteId) {
        const activeSite = sites.find(s => s.SiteID === selectedSiteId);
        if (activeSite) {
          const bounds = L.latLngBounds([
            [userLat, userLng],
            [activeSite.Latitude, activeSite.Longitude]
          ]);
          map.fitBounds(bounds, { padding: [50, 50], maxZoom: 15 });
        } else {
          map.setView([userLat, userLng], 15);
        }
      } else {
        map.setView([userLat, userLng], 15);
      }
    }
  }, [userLat, userLng, sites, selectedSiteId]);

  return (
    <div className="relative w-full h-full min-h-[280px] rounded-2xl overflow-hidden border border-slate-200 shadow-sm">
      <div ref={mapContainerRef} className="w-full h-full" id="attendance_live_leaflet_map" />
      <div className="absolute bottom-3 left-3 z-[1000] bg-white/95 backdrop-blur-md border border-slate-200/80 px-2.5 py-1 text-[10px] font-medium text-slate-800 rounded shadow-xs flex items-center gap-1.5">
        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
        Joe.Co Fleet Core GPS Enabled
      </div>
    </div>
  );
}
