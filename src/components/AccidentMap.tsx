import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  APILoadingStatus,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Crosshair, Flame, Info, Layers, MapPin } from 'lucide-react';
import {
  type AccidentIncident,
  isFatalSeverity,
  SEVERITY_SHORT_LABELS,
  type SeverityLevel,
  VEHICLE_LABELS,
} from '../types/accident';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';

type AdvancedMarkerInstance = NonNullable<ReturnType<typeof useAdvancedMarkerRef>[1]>;

interface AccidentMapProps {
  incidents: AccidentIncident[];
  pickerMode?: boolean;
  pickedLat?: number;
  pickedLng?: number;
  onPickLocation?: (lat: number, lng: number) => void;
  onSelectIncident?: (incident: AccidentIncident) => void;
  onAnalyzeSpot?: (incident: AccidentIncident) => void;
  highlightedIncidentIds?: string[];
  heightClassName?: string;
  mapLayer?: 'pins' | 'heatmap';
}

function getSeverityColor(severity: SeverityLevel): {
  bg: string;
  border: string;
  glyph: string;
  label: string;
} {
  if (isFatalSeverity(severity)) {
    return { bg: '#DC2626', border: '#991B1B', glyph: '#FFFFFF', label: 'เสียชีวิต' };
  }
  if (severity === 'severe') {
    return { bg: '#D97706', border: '#92400E', glyph: '#FFFFFF', label: 'สาหัส' };
  }
  if (severity === 'moderate') {
    return { bg: '#0284C7', border: '#075985', glyph: '#FFFFFF', label: 'ปานกลาง' };
  }
  return { bg: '#16A34A', border: '#166534', glyph: '#FFFFFF', label: 'เล็กน้อย' };
}

function getHeatmapWeight(severity: SeverityLevel): {
  weight: number;
  color: string;
  gradientId: string;
} {
  if (isFatalSeverity(severity)) {
    return { weight: 1.0, color: '#DC2626', gradientId: 'heat-critical' };
  }
  if (severity === 'severe') {
    return { weight: 0.72, color: '#EA580C', gradientId: 'heat-high' };
  }
  if (severity === 'moderate') {
    return { weight: 0.48, color: '#D97706', gradientId: 'heat-medium' };
  }
  return { weight: 0.3, color: '#0284C7', gradientId: 'heat-low' };
}

interface HeatmapCirclesOverlayProps {
  incidents: AccidentIncident[];
  highlightedIncidentIds: string[];
  active: boolean;
}

const HeatmapCirclesOverlay: React.FC<HeatmapCirclesOverlayProps> = ({
  incidents,
  highlightedIncidentIds,
  active,
}) => {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const [zoom, setZoom] = useState<number>(6);

  useEffect(() => {
    if (!map) return;
    const current = map.getZoom();
    if (typeof current === 'number') setZoom(current);
    const listener = map.addListener('zoom_changed', () => {
      const z = map.getZoom();
      if (typeof z === 'number') setZoom(z);
    });
    return () => {
      listener.remove();
    };
  }, [map]);

  useEffect(() => {
    if (!map || !mapsLib || !active) return;

    // Scale circle radius in meters inversely with zoom so density stays legible at national & street levels
    const baseMeters = Math.max(250, Math.min(48000, 1800000 / Math.pow(2, zoom - 3)));
    const circles: Array<{ setMap: (target: null) => void }> = [];

    for (const inc of incidents) {
      const { weight, color } = getHeatmapWeight(inc.severity);
      const isHighlighted = highlightedIncidentIds.includes(inc.id);

      // Outer halo
      circles.push(
        new mapsLib.Circle({
          map,
          center: { lat: inc.lat, lng: inc.lng },
          radius: baseMeters * (0.9 + weight * 0.75),
          fillColor: color,
          fillOpacity: 0.14 + weight * 0.1,
          strokeWeight: isHighlighted ? 2 : 0,
          strokeColor: isHighlighted ? '#0284C7' : color,
          strokeOpacity: isHighlighted ? 0.9 : 0,
          clickable: false,
          zIndex: Math.round(weight * 100),
        })
      );

      // Inner dense core
      circles.push(
        new mapsLib.Circle({
          map,
          center: { lat: inc.lat, lng: inc.lng },
          radius: baseMeters * (0.4 + weight * 0.3),
          fillColor: color,
          fillOpacity: 0.24 + weight * 0.16,
          strokeWeight: 0,
          clickable: false,
          zIndex: Math.round(weight * 100) + 10,
        })
      );
    }

    return () => {
      for (const c of circles) {
        c.setMap(null);
      }
    };
  }, [map, mapsLib, active, incidents, highlightedIncidentIds, zoom]);

  return null;
};

interface IncidentMarkerProps {
  incident: AccidentIncident;
  isSelected: boolean;
  onMarkerClick: (
    incident: AccidentIncident,
    marker: AdvancedMarkerInstance
  ) => void;
}

const IncidentMarker: React.FC<IncidentMarkerProps> = ({
  incident,
  isSelected,
  onMarkerClick,
}) => {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const colors = getSeverityColor(incident.severity);

  return (
    <AdvancedMarker
      ref={markerRef}
      position={{ lat: incident.lat, lng: incident.lng }}
      zIndex={isSelected ? 1000 : isFatalSeverity(incident.severity) ? 500 : 100}
      onClick={() => {
        if (marker) {
          onMarkerClick(incident, marker);
        }
      }}
      title={`${incident.caseCode} · ${incident.province}`}
    >
      <Pin
        background={colors.bg}
        borderColor={colors.border}
        glyphColor={colors.glyph}
        scale={isSelected ? 1.25 : 1}
      />
    </AdvancedMarker>
  );
};

interface GoogleMapInnerProps extends AccidentMapProps {
  onFallbackNeeded: () => void;
}

const GoogleMapInner: React.FC<GoogleMapInnerProps> = ({
  incidents,
  pickerMode = false,
  pickedLat,
  pickedLng,
  onPickLocation,
  onSelectIncident,
  onAnalyzeSpot,
  highlightedIncidentIds = [],
  mapLayer = 'pins',
  onFallbackNeeded,
}) => {
  const status = useApiLoadingStatus();
  const [selectedIncident, setSelectedIncident] = useState<AccidentIncident | null>(null);
  const [selectedMarker, setSelectedMarker] = useState<AdvancedMarkerInstance | null>(null);

  useEffect(() => {
    if (mapLayer === 'heatmap') {
      setSelectedIncident(null);
      setSelectedMarker(null);
    }
  }, [mapLayer]);

  const defaultCenter = useMemo(() => {
    if (pickerMode && pickedLat && pickedLng) {
      return { lat: pickedLat, lng: pickedLng };
    }
    if (incidents.length > 0) {
      return { lat: incidents[0].lat, lng: incidents[0].lng };
    }
    return { lat: 13.7563, lng: 100.5018 };
  }, [pickerMode, pickedLat, pickedLng, incidents]);

  const handleMarkerClick = useCallback(
    (incident: AccidentIncident, marker: AdvancedMarkerInstance) => {
      setSelectedIncident(incident);
      setSelectedMarker(marker);
    },
    []
  );

  if (status === APILoadingStatus.AUTH_FAILURE || status === APILoadingStatus.FAILED) {
    onFallbackNeeded();
    return null;
  }

  return (
    <GoogleMap
      mapId="DEMO_MAP_ID"
      defaultCenter={defaultCenter}
      defaultZoom={pickerMode ? 13 : incidents.length === 1 ? 12 : 6}
      gestureHandling="greedy"
      internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
      onClick={(ev) => {
        if (pickerMode && onPickLocation && ev.detail.latLng) {
          onPickLocation(ev.detail.latLng.lat, ev.detail.latLng.lng);
        } else {
          setSelectedIncident(null);
          setSelectedMarker(null);
        }
      }}
      style={{ width: '100%', height: '100%' }}
    >
      {pickerMode && typeof pickedLat === 'number' && typeof pickedLng === 'number' && (
        <AdvancedMarker position={{ lat: pickedLat, lng: pickedLng }} zIndex={1200}>
          <Pin background="#0284C7" borderColor="#0369A1" glyphColor="#FFFFFF" scale={1.2} />
        </AdvancedMarker>
      )}

      {!pickerMode && (
        <HeatmapCirclesOverlay
          incidents={incidents}
          highlightedIncidentIds={highlightedIncidentIds}
          active={mapLayer === 'heatmap'}
        />
      )}

      {!pickerMode &&
        mapLayer === 'pins' &&
        incidents.map((inc) => (
          <IncidentMarker
            key={inc.id}
            incident={inc}
            isSelected={
              selectedIncident?.id === inc.id || highlightedIncidentIds.includes(inc.id)
            }
            onMarkerClick={handleMarkerClick}
          />
        ))}

      {!pickerMode && mapLayer === 'pins' && selectedIncident && selectedMarker && (
        <InfoWindow
          anchor={selectedMarker}
          pixelOffset={[0, -4]}
          onCloseClick={() => {
            setSelectedIncident(null);
            setSelectedMarker(null);
          }}
        >
          <div className="min-w-[210px] max-w-[260px] p-1 text-slate-900">
            <p className="font-mono text-xs font-semibold text-slate-500">
              {selectedIncident.caseCode}
            </p>
            <p className="mt-0.5 text-sm font-semibold">
              {SEVERITY_SHORT_LABELS[selectedIncident.severity]}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              {selectedIncident.locationDetail} · {selectedIncident.province}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {selectedIncident.incidentDate} · {selectedIncident.incidentTime} น. ·{' '}
              {VEHICLE_LABELS[selectedIncident.vehicleType]}
            </p>
            {onSelectIncident && (
              <button
                type="button"
                onClick={() => onSelectIncident(selectedIncident)}
                className="mt-2 w-full rounded bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                ดูรายละเอียดเคส
              </button>
            )}
            {onAnalyzeSpot && (
              <button
                type="button"
                onClick={() => onAnalyzeSpot(selectedIncident)}
                className="mt-1.5 w-full rounded border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-medium text-sky-700 hover:bg-sky-100"
              >
                วิเคราะห์จุดเสี่ยงบริเวณนี้ด้วย AI
              </button>
            )}
          </div>
        </InfoWindow>
      )}
    </GoogleMap>
  );
};

// Coordinate bounds for Thailand spatial fallback projection
const TH_BOUNDS = {
  minLat: 5.5,
  maxLat: 20.6,
  minLng: 97.2,
  maxLng: 105.8,
};

const REGION_PRESETS = [
  { id: 'all', label: 'ทั่วประเทศ', minLat: 5.5, maxLat: 20.6, minLng: 97.2, maxLng: 105.8 },
  { id: 'central', label: 'กทม. และภาคกลาง', minLat: 13.2, maxLat: 15.6, minLng: 99.3, maxLng: 101.6 },
  { id: 'north', label: 'ภาคเหนือ', minLat: 16.5, maxLat: 20.5, minLng: 97.4, maxLng: 101.4 },
  { id: 'northeast', label: 'ภาคอีสาน', minLat: 14.0, maxLat: 18.5, minLng: 101.2, maxLng: 105.7 },
  { id: 'east', label: 'ภาคตะวันออก', minLat: 11.6, maxLat: 14.3, minLng: 100.7, maxLng: 103.0 },
  { id: 'south', label: 'ภาคใต้', minLat: 5.6, maxLat: 11.2, minLng: 98.0, maxLng: 102.2 },
] as const;

const THAILAND_OUTLINE_POINTS: Array<[number, number]> = [
  [20.4, 100.0],
  [20.1, 100.6],
  [18.5, 101.3],
  [17.9, 104.2],
  [15.4, 105.6],
  [14.2, 105.1],
  [14.0, 102.8],
  [11.7, 102.9],
  [12.7, 101.0],
  [13.5, 100.4],
  [11.8, 99.8],
  [9.2, 99.9],
  [7.0, 100.6],
  [6.2, 102.1],
  [5.7, 101.2],
  [6.5, 100.0],
  [8.1, 98.3],
  [10.2, 98.6],
  [14.5, 98.4],
  [17.5, 97.8],
  [19.5, 98.0],
  [20.4, 100.0],
];

const SpatialFallbackMap: React.FC<AccidentMapProps> = ({
  incidents,
  pickerMode = false,
  pickedLat,
  pickedLng,
  onPickLocation,
  onSelectIncident,
  onAnalyzeSpot,
  highlightedIncidentIds = [],
  mapLayer = 'pins',
}) => {
  const [regionId, setRegionId] = useState<string>('all');
  const [activePin, setActivePin] = useState<AccidentIncident | null>(null);

  useEffect(() => {
    if (mapLayer === 'heatmap') {
      setActivePin(null);
    }
  }, [mapLayer]);

  const bounds = useMemo(() => {
    return REGION_PRESETS.find((r) => r.id === regionId) || TH_BOUNDS;
  }, [regionId]);

  const projectPoint = useCallback(
    (lat: number, lng: number) => {
      const width = 800;
      const height = 600;
      const pad = 36;
      const x =
        pad + ((lng - bounds.minLng) / (bounds.maxLng - bounds.minLng)) * (width - pad * 2);
      const y =
        height -
        pad -
        ((lat - bounds.minLat) / (bounds.maxLat - bounds.minLat)) * (height - pad * 2);
      return { x, y };
    },
    [bounds]
  );

  const outlinePath = useMemo(() => {
    return (
      THAILAND_OUTLINE_POINTS.map(([lat, lng], idx) => {
        const pt = projectPoint(lat, lng);
        return `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
      }).join(' ') + ' Z'
    );
  }, [projectPoint]);

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!pickerMode || !onPickLocation) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * 800;
    const relY = ((e.clientY - rect.top) / rect.height) * 600;
    const pad = 36;
    const lng =
      bounds.minLng + ((relX - pad) / (800 - pad * 2)) * (bounds.maxLng - bounds.minLng);
    const lat =
      bounds.minLat + ((600 - pad - relY) / (600 - pad * 2)) * (bounds.maxLat - bounds.minLat);
    onPickLocation(Number(lat.toFixed(6)), Number(lng.toFixed(6)));
  };

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/95">
        <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <Layers className="h-4 w-4 text-sky-600 dark:text-sky-400" />
          <span className="font-medium">
            แผนที่พิกัดเชิงพื้นที่ประเทศไทย
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums text-slate-500 dark:text-slate-400">
            {pickerMode ? 'คลิกบนแผนที่เพื่อเลือกพิกัด' : `${incidents.length} จุดเกิดเหตุ`}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {REGION_PRESETS.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRegionId(r.id)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                regionId === r.id
                  ? 'bg-slate-900 text-white dark:bg-sky-600'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      <div className="relative flex-1 bg-slate-50 dark:bg-slate-950">
        <svg
          viewBox="0 0 800 600"
          preserveAspectRatio="xMidYMid meet"
          onClick={handleSvgClick}
          className={`h-full w-full ${pickerMode ? 'cursor-crosshair' : 'cursor-default'}`}
        >
          {/* Lat/Lng coordinate grid */}
          {[0.2, 0.4, 0.6, 0.8].map((ratio) => (
            <g key={ratio}>
              <line
                x1={800 * ratio}
                y1={0}
                x2={800 * ratio}
                y2={600}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-800"
                strokeDasharray="4 4"
              />
              <line
                x1={0}
                y1={600 * ratio}
                x2={800}
                y2={600 * ratio}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-800"
                strokeDasharray="4 4"
              />
            </g>
          ))}

          <defs>
            <radialGradient id="heat-critical" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#DC2626" stopOpacity="0.65" />
              <stop offset="45%" stopColor="#EF4444" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#EF4444" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="heat-high" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#EA580C" stopOpacity="0.55" />
              <stop offset="45%" stopColor="#F97316" stopOpacity="0.26" />
              <stop offset="100%" stopColor="#F97316" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="heat-medium" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#D97706" stopOpacity="0.45" />
              <stop offset="50%" stopColor="#F59E0B" stopOpacity="0.2" />
              <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="heat-low" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#0284C7" stopOpacity="0.38" />
              <stop offset="50%" stopColor="#38BDF8" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Thailand geographic silhouette */}
          <path
            d={outlinePath}
            fill="currentColor"
            fillOpacity={0.08}
            stroke="currentColor"
            strokeWidth={1.5}
            className="text-sky-700 dark:text-sky-400"
          />

          {/* Heatmap density layer */}
          {!pickerMode &&
            mapLayer === 'heatmap' &&
            incidents.map((inc) => {
              const pt = projectPoint(inc.lat, inc.lng);
              if (pt.x < -60 || pt.x > 860 || pt.y < -60 || pt.y > 660) return null;
              const { weight, gradientId } = getHeatmapWeight(inc.severity);
              const isHighlighted = highlightedIncidentIds.includes(inc.id);
              const radius = regionId === 'all' ? 24 + weight * 26 : 36 + weight * 38;
              return (
                <g key={`heat-${inc.id}`} transform={`translate(${pt.x}, ${pt.y})`}>
                  <circle r={radius} fill={`url(#${gradientId})`} />
                  {isHighlighted && (
                    <circle
                      r={14}
                      fill="none"
                      stroke="#0284C7"
                      strokeWidth={1.75}
                      strokeDasharray="3 2"
                    />
                  )}
                </g>
              );
            })}

          {/* Incident markers */}
          {!pickerMode &&
            mapLayer === 'pins' &&
            incidents.map((inc) => {
              const pt = projectPoint(inc.lat, inc.lng);
              if (pt.x < 0 || pt.x > 800 || pt.y < 0 || pt.y > 600) return null;
              const color = getSeverityColor(inc.severity);
              const isSelected = activePin?.id === inc.id;
              const isHighlighted = highlightedIncidentIds.includes(inc.id);
              return (
                <g
                  key={inc.id}
                  transform={`translate(${pt.x}, ${pt.y})`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setActivePin(inc);
                  }}
                  className="cursor-pointer"
                >
                  {isHighlighted && (
                    <circle
                      r={20}
                      fill="none"
                      stroke="#0284C7"
                      strokeWidth={1.75}
                      strokeDasharray="3 2"
                    />
                  )}
                  <circle
                    r={isSelected || isHighlighted ? 16 : 11}
                    fill={color.bg}
                    fillOpacity={isHighlighted ? 0.28 : 0.2}
                  />
                  <circle
                    r={isSelected || isHighlighted ? 8 : 6}
                    fill={color.bg}
                    stroke="#FFFFFF"
                    strokeWidth={2}
                  />
                </g>
              );
            })}

          {/* Picked location crosshair */}
          {pickerMode && typeof pickedLat === 'number' && typeof pickedLng === 'number' && (
            <g
              transform={`translate(${projectPoint(pickedLat, pickedLng).x}, ${
                projectPoint(pickedLat, pickedLng).y
              })`}
            >
              <circle r={14} fill="#0284C7" fillOpacity={0.2} />
              <circle r={7} fill="#0284C7" stroke="#FFFFFF" strokeWidth={2.5} />
            </g>
          )}
        </svg>

        {!MAPS_API_KEY && (
          <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white/95 px-3 py-2 text-xs text-slate-600 shadow-xs backdrop-blur-xs md:right-auto md:max-w-md dark:border-slate-800 dark:bg-slate-900/95 dark:text-slate-300">
            <div className="flex items-center gap-2">
              <Info className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
              <span>
                กำลังแสดงแผนที่พิกัดสำรอง หากต้องการแผนที่ถนน Google Maps ให้ตั้งค่า API Key ในเมนู Google Maps Settings Panel
              </span>
            </div>
          </div>
        )}

        {!pickerMode && mapLayer === 'pins' && activePin && (
          <div className="absolute right-3 top-3 z-10 w-72 rounded-xl border border-slate-200 bg-white p-3.5 shadow-lg dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {activePin.caseCode}
                </p>
                <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {SEVERITY_SHORT_LABELS[activePin.severity]}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActivePin(null)}
                className="rounded px-1.5 py-0.5 text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                ปิด
              </button>
            </div>
            <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">
              {activePin.locationDetail} · จ.{activePin.province}
            </p>
            <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
              {activePin.lat.toFixed(5)}, {activePin.lng.toFixed(5)} · {activePin.incidentDate}
            </p>
            {onSelectIncident && (
              <button
                type="button"
                onClick={() => onSelectIncident(activePin)}
                className="mt-2.5 w-full min-h-[36px] rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500"
              >
                เปิดดูข้อมูลเคส
              </button>
            )}
            {onAnalyzeSpot && (
              <button
                type="button"
                onClick={() => onAnalyzeSpot(activePin)}
                className="mt-1.5 w-full min-h-[36px] rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-700 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300 dark:hover:bg-sky-900/60"
              >
                วิเคราะห์จุดเสี่ยงบริเวณนี้ด้วย AI
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export const AccidentMap: React.FC<AccidentMapProps> = (props) => {
  const [useFallback, setUseFallback] = useState<boolean>(!MAPS_API_KEY);
  const [mapLayer, setMapLayer] = useState<'pins' | 'heatmap'>('pins');
  const heightClass = props.heightClassName || 'h-[480px] lg:h-[580px]';

  const handleUseDeviceGps = () => {
    if (!props.onPickLocation || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        props.onPickLocation?.(
          Number(pos.coords.latitude.toFixed(6)),
          Number(pos.coords.longitude.toFixed(6))
        );
      },
      () => {
        // Fallback silently if permission denied
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  return (
    <div className="space-y-3">
      {!props.pickerMode && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
          {mapLayer === 'pins' ? (
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
              <span className="font-medium text-slate-900 dark:text-slate-100">
                ระดับความรุนแรงจุดเกิดเหตุ:
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-red-600" aria-hidden="true" />
                เสียชีวิต
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-600" aria-hidden="true" />
                บาดเจ็บสาหัส
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-sky-600" aria-hidden="true" />
                ปานกลาง
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" aria-hidden="true" />
                เล็กน้อย
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
              <span className="font-medium text-slate-900 dark:text-slate-100">
                ความหนาแน่นความเสี่ยง:
              </span>
              <span>ต่ำ</span>
              <span
                className="h-2.5 w-32 rounded-full bg-gradient-to-r from-sky-500 via-amber-500 to-red-600"
                aria-hidden="true"
              />
              <span>วิกฤต</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800"
              role="group"
              aria-label="สลับชั้นข้อมูลแผนที่"
            >
              <button
                type="button"
                onClick={() => setMapLayer('pins')}
                className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  mapLayer === 'pins'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                <MapPin className="h-3.5 w-3.5" />
                <span>หมุดจุดเกิดเหตุ</span>
              </button>
              <button
                type="button"
                onClick={() => setMapLayer('heatmap')}
                className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  mapLayer === 'heatmap'
                    ? 'bg-white text-red-700 shadow-xs dark:bg-slate-900 dark:text-red-400'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                <Flame className="h-3.5 w-3.5" />
                <span>แผนที่ความหนาแน่น</span>
              </button>
            </div>

            {MAPS_API_KEY && (
              <button
                type="button"
                onClick={() => setUseFallback((v) => !v)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Layers className="h-3.5 w-3.5" />
                <span>{useFallback ? 'สลับเป็น Google Maps' : 'สลับเป็นแผนที่พิกัดโครงร่าง'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {props.pickerMode && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
            พิกัดปัจจุบัน: {props.pickedLat?.toFixed(6)}, {props.pickedLng?.toFixed(6)}
          </div>
          <button
            type="button"
            onClick={handleUseDeviceGps}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-700 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
          >
            <Crosshair className="h-3.5 w-3.5" />
            <span>ดึงพิกัด GPS จากอุปกรณ์</span>
          </button>
        </div>
      )}

      <div className={`w-full overflow-hidden rounded-xl ${heightClass}`}>
        {useFallback || !MAPS_API_KEY ? (
          <SpatialFallbackMap {...props} mapLayer={mapLayer} />
        ) : (
          <APIProvider apiKey={MAPS_API_KEY} libraries={['marker']} language="th" region="TH">
            <GoogleMapInner
              {...props}
              mapLayer={mapLayer}
              onFallbackNeeded={() => setUseFallback(true)}
            />
          </APIProvider>
        )}
      </div>
    </div>
  );
};
