import { useEffect, useRef, useState } from "react";

import Graphic from "@arcgis/core/Graphic.js";
import ArcGISMap from "@arcgis/core/Map.js";
import MapView from "@arcgis/core/views/MapView.js";
import WebMap from "@arcgis/core/WebMap.js";
import FeatureLayer from "@arcgis/core/layers/FeatureLayer.js";
import {
  readOfflineSites,
  writeOfflineSites,
} from "../offlineMapCache.js";

const DEFAULT_ARCGIS_WEB_MAP_ID = "cee0d0547e5f41aaa7b1f855fc8dfc84";
const ARCGIS_WEB_MAP_ID_KEY = "stormwater-arcgis-web-map-id";
const ARCGIS_LAYER_URL =
  "https://services1.arcgis.com/diQbEFavWah0WAHd/arcgis/rest/services/BMP_Facilities_Master_List_2023_11_22___Working/FeatureServer";
const OFFLINE_BATCH_SIZE = 250;
const SITE_IDENTIFIER_FIELDS = {
  SWMTrackingNumber: ["swmtrackingnumber", "swmtrackingno", "swmtracking"],
  MDESFNumber: ["mdesfnumber", "mdesfno", "mdesf"],
  UMBCPRFNumber: ["umbcprfnumber", "umbcprfno", "umbcprf"],
};
const SITE_IDENTIFIER_LABELS = {
  SWMTrackingNumber: "SWM Tracking Number",
  MDESFNumber: "MDE SF Number",
  UMBCPRFNumber: "UMBC PRF Number",
};

function isArcGISWebMapId(value) {
  return /^[a-f0-9]{32}$/i.test(value);
}

function readArcGISWebMapId() {
  const savedId = localStorage.getItem(ARCGIS_WEB_MAP_ID_KEY);
  return isArcGISWebMapId(savedId) ? savedId : DEFAULT_ARCGIS_WEB_MAP_ID;
}

function findIdentifierField(fields, aliases) {
  return fields.find((field) => {
    const normalizedName = field.name.toLowerCase().replace(/[^a-z0-9]/g, "");
    const normalizedAlias = field.alias?.toLowerCase().replace(/[^a-z0-9]/g, "");
    return aliases.includes(normalizedName) || aliases.includes(normalizedAlias);
  });
}

function readSiteIdentifier(layer, attributes, aliases) {
  const field = findIdentifierField(layer.fields, aliases);
  return field ? attributes[field.name] ?? "" : "";
}

function createSitePopupTemplate(fields) {
  const fieldInfos = [
    { fieldName: "MS4__BMP_ID", label: "BMP Number" },
    { fieldName: "BMP_Name", label: "Facility Name" },
    { fieldName: "Drainage_Area", label: "Drainage Area" },
    { fieldName: "Facility_Type", label: "Facility Type" },
  ]
    .filter(({ fieldName }) => fields.some((field) => field.name === fieldName))
    .concat(
      Object.entries(SITE_IDENTIFIER_FIELDS).flatMap(([label, aliases]) => {
        const field = findIdentifierField(fields, aliases);
        return field
          ? [{ fieldName: field.name, label: SITE_IDENTIFIER_LABELS[label] }]
          : [];
      })
    );

  return {
    title: "{BMP_Name}",
    content: [{ type: "fields", fieldInfos }],
  };
}

function createOfflineRenderer(geometryType) {
  if (geometryType.includes("polygon")) {
    return {
      type: "simple",
      symbol: {
        type: "simple-fill",
        color: [20, 125, 117, 48],
        outline: { color: [13, 93, 88, 220], width: 1.5 },
      },
    };
  }

  if (geometryType.includes("polyline")) {
    return {
      type: "simple",
      symbol: { type: "simple-line", color: [13, 93, 88, 220], width: 2 },
    };
  }

  return {
    type: "simple",
    symbol: {
      type: "simple-marker",
      style: "circle",
      size: 10,
      color: [20, 125, 117, 230],
      outline: { color: [255, 255, 255, 255], width: 1.5 },
    },
  };
}

function createOfflineLayer(snapshot) {
  if (!snapshot) {
    return null;
  }

  return new FeatureLayer({
    id: "offline-inspection-sites",
    title: "Saved BMP sites",
    source: snapshot.features.map((feature) => Graphic.fromJSON(feature)),
    fields: snapshot.metadata.fields,
    objectIdField: snapshot.metadata.objectIdField,
    geometryType: snapshot.metadata.geometryType,
    spatialReference: snapshot.metadata.spatialReference,
    renderer: snapshot.metadata.renderer || createOfflineRenderer(snapshot.metadata.geometryType),
    popupEnabled: true,
    popupTemplate: createSitePopupTemplate(snapshot.metadata.fields),
    outFields: ["*"],
  });
}

async function downloadSiteSnapshot(layer, reportProgress) {
  const objectIds = await layer.queryObjectIds({ where: "1=1" });
  const features = [];

  for (let offset = 0; offset < objectIds.length; offset += OFFLINE_BATCH_SIZE) {
    const batch = objectIds.slice(offset, offset + OFFLINE_BATCH_SIZE);
    const result = await layer.queryFeatures({
      objectIds: batch,
      outFields: ["*"],
      returnGeometry: true,
    });
    features.push(...result.features.map((feature) => feature.toJSON()));
    reportProgress(Math.min(offset + batch.length, objectIds.length), objectIds.length);
  }

  return {
    features,
    metadata: {
      fields: layer.fields.map((field) => field.toJSON()),
      objectIdField: layer.objectIdField,
      geometryType: layer.geometryType,
      spatialReference: layer.spatialReference.toJSON(),
      renderer: layer.renderer?.toJSON(),
      popupTemplate: layer.popupTemplate?.toJSON(),
      savedAt: new Date().toISOString(),
    },
  };
}

export default function ArcgisMapPicker({
  onLocationSelected,
}) {
  const mapElement = useRef(null);
  const mapRef = useRef(null);
  const viewRef = useRef(null);
  const onlineLayerRef = useRef(null);
  const offlineLayerRef = useRef(null);
  const activeLayerRef = useRef(null);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isUpdatingMap, setIsUpdatingMap] = useState(false);
  const [mapStatus, setMapStatus] = useState("Loading map...");
  const [activeWebMapId, setActiveWebMapId] = useState(readArcGISWebMapId);
  const [webMapIdInput, setWebMapIdInput] = useState(activeWebMapId);

  useEffect(() => {
    if (!mapElement.current) {
      return undefined;
    }

    let disposed = false;
    let selectionSequence = 0;
    let clickHandle;
    let cachedSnapshot;

    const onlineLayer = new FeatureLayer({
      url: ARCGIS_LAYER_URL,
      id: "online-inspection-sites",
      outFields: ["*"],
      popupEnabled: true,
    });

    const activateOfflineLayer = async () => {
      const map = mapRef.current;
      const layer = offlineLayerRef.current;
      if (!map || !layer) {
        setMapStatus("Offline site data is not saved on this device.");
        return;
      }

      try {
        if (!map.findLayerById(layer.id)) {
          map.add(layer);
        }
        await layer.load();
      } catch (error) {
        console.error("Could not load saved ArcGIS sites:", error);
        setMapStatus(`Saved sites could not be displayed: ${error.message}`);
        return;
      }

      layer.visible = true;
      if (onlineLayerRef.current) {
        onlineLayerRef.current.visible = false;
      }
      activeLayerRef.current = layer;
      setMapStatus(`Offline: ${layer.source.length.toLocaleString()} saved sites available.`);
    };

    const activateOnlineLayer = async () => {
      const map = mapRef.current;
      const layer = onlineLayerRef.current;
      if (!map || !layer) {
        return;
      }

      try {
        await layer.load();
        if (disposed) {
          return;
        }
        layer.popupEnabled = true;
        layer.popupTemplate = createSitePopupTemplate(layer.fields);
        if (!map.findLayerById(layer.id)) {
          map.add(layer);
        }
        layer.visible = true;
        if (offlineLayerRef.current) {
          offlineLayerRef.current.visible = false;
        }
        activeLayerRef.current = layer;
        setMapStatus("Online: live ArcGIS sites are available.");
        if (layer.fullExtent && viewRef.current) {
          await viewRef.current.goTo(layer.fullExtent.expand(1.25)).catch(() => {});
        }
      } catch (error) {
        if (error.name !== "AbortError") {
          void activateOfflineLayer();
          if (!offlineLayerRef.current) {
            setMapStatus("Could not load ArcGIS sites. Connect to download offline data.");
          }
        }
      }
    };

    const handleConnectionChange = () => {
      setIsOnline(navigator.onLine);
      if (navigator.onLine) {
        void activateOnlineLayer();
      } else {
        void activateOfflineLayer();
      }
    };

    const initializeMap = async () => {
      try {
        cachedSnapshot = await readOfflineSites();
      } catch (error) {
        console.error("Could not read saved map data:", error);
      }

      if (disposed) {
        return;
      }

      const offlineLayer = createOfflineLayer(cachedSnapshot);
      offlineLayerRef.current = offlineLayer;
      onlineLayerRef.current = onlineLayer;

      let map;
      if (navigator.onLine) {
        map = new WebMap({ portalItem: { id: activeWebMapId } });
      }
      if (!map) {
        map = new ArcGISMap({ basemap: "streets-vector" });
      }

      if (disposed) {
        map.destroy();
        return;
      }

      mapRef.current = map;
      const view = new MapView({
        container: mapElement.current,
        map,
        center: [-76.711, 39.255],
        zoom: 14,
      });
      viewRef.current = view;

      clickHandle = view.on("click", async (event) => {
        const currentSequence = ++selectionSequence;
        const layer = activeLayerRef.current;
        if (!layer) {
          return;
        }

        try {
          const response = await view.hitTest(event, { include: layer });
          const result = response.results.find(
            (item) => item.graphic && item.graphic.layer === layer
          );

          if (!result) {
            if (!disposed && currentSequence === selectionSequence) {
              onLocationSelected(null);
            }
            return;
          }

          const attributes = result.graphic.attributes;
          const point = event.mapPoint;
          if (!disposed && currentSequence === selectionSequence) {
            view.popup.open({
              features: [result.graphic],
              location: point,
            });
            onLocationSelected({
              DrainageArea: attributes.Drainage_Area,
              BMPNumber: attributes.MS4__BMP_ID,
              FacilityName: attributes.BMP_Name,
              FacilityType: attributes.Facility_Type,
              SWMTrackingNumber: readSiteIdentifier(
                layer,
                attributes,
                SITE_IDENTIFIER_FIELDS.SWMTrackingNumber
              ),
              MDESFNumber: readSiteIdentifier(
                layer,
                attributes,
                SITE_IDENTIFIER_FIELDS.MDESFNumber
              ),
              UMBCPRFNumber: readSiteIdentifier(
                layer,
                attributes,
                SITE_IDENTIFIER_FIELDS.UMBCPRFNumber
              ),
              latitude: point.latitude,
              longitude: point.longitude,
              object_id: attributes[layer.objectIdField],
            });
          }
        } catch (error) {
          if (error.name !== "AbortError") {
            console.error("ArcGIS selection failed:", error);
          }
        }
      });

      window.addEventListener("online", handleConnectionChange);
      window.addEventListener("offline", handleConnectionChange);
      if (navigator.onLine) {
        await activateOnlineLayer();
      } else {
        await activateOfflineLayer();
      }
    };

    void initializeMap();

    return () => {
      disposed = true;
      window.removeEventListener("online", handleConnectionChange);
      window.removeEventListener("offline", handleConnectionChange);
      clickHandle?.remove();
      viewRef.current?.destroy();
      mapRef.current?.destroy();
      viewRef.current = null;
      mapRef.current = null;
      onlineLayerRef.current = null;
      offlineLayerRef.current = null;
      activeLayerRef.current = null;
    };
  }, [activeWebMapId, onLocationSelected]);

  async function applyWebMapId(mapId) {
    const candidateId = mapId.trim();
    if (!isArcGISWebMapId(candidateId)) {
      setMapStatus("Enter a valid 32-character ArcGIS Web Map ID.");
      return;
    }
    if (!navigator.onLine) {
      setMapStatus("Connect to the internet to validate and change the map.");
      return;
    }
    if (candidateId === activeWebMapId) {
      setWebMapIdInput(candidateId);
      setMapStatus("That ArcGIS Web Map is already active.");
      return;
    }

    let candidateMap;
    setIsUpdatingMap(true);
    setMapStatus("Validating ArcGIS Web Map...");
    try {
      candidateMap = new WebMap({ portalItem: { id: candidateId } });
      await candidateMap.load();
      if (candidateMap.portalItem?.type !== "Web Map") {
        throw new Error("The ArcGIS item is not a Web Map.");
      }

      localStorage.setItem(ARCGIS_WEB_MAP_ID_KEY, candidateId);
      setWebMapIdInput(candidateId);
      setActiveWebMapId(candidateId);
      setMapStatus("ArcGIS Web Map updated for this browser.");
    } catch (error) {
      console.error("Could not change the ArcGIS Web Map:", error);
      setMapStatus(`Map was not changed: ${error.message}`);
    } finally {
      candidateMap?.destroy();
      setIsUpdatingMap(false);
    }
  }

  function handleWebMapIdSubmit(event) {
    event.preventDefault();
    void applyWebMapId(webMapIdInput);
  }

  function resetWebMapId() {
    setWebMapIdInput(DEFAULT_ARCGIS_WEB_MAP_ID);
    void applyWebMapId(DEFAULT_ARCGIS_WEB_MAP_ID);
  }

  async function saveSitesForOfflineUse() {
    const layer = onlineLayerRef.current;
    if (!layer || !navigator.onLine) {
      setMapStatus("Connect to the internet before saving sites for offline use.");
      return;
    }

    setIsDownloading(true);
    setMapStatus("Loading ArcGIS site data...");
    try {
      await layer.load();
      const snapshot = await downloadSiteSnapshot(layer, (complete, total) => {
        setMapStatus(`Saving sites for offline use: ${complete.toLocaleString()} of ${total.toLocaleString()}.`);
      });
      if (snapshot.features.length === 0) {
        throw new Error("ArcGIS returned no sites, so offline data was not saved.");
      }
      await writeOfflineSites(snapshot);

      const previousLayer = offlineLayerRef.current;
      const nextLayer = createOfflineLayer(snapshot);
      const map = mapRef.current;
      if (previousLayer && map?.findLayerById(previousLayer.id)) {
        map.remove(previousLayer);
      }
      offlineLayerRef.current = nextLayer;
      if (!navigator.onLine) {
        await activateOfflineLayer();
      }
      setMapStatus(`Saved ${snapshot.features.length.toLocaleString()} sites for offline use.`);
    } catch (error) {
      console.error("Could not save ArcGIS sites for offline use:", error);
      setMapStatus(error.message || "Could not save sites for offline use.");
    } finally {
      setIsDownloading(false);
    }
  }

  return (
    <div className="arcgis-picker">
      <div className="map-toolbar">
        <form className="map-id-form" onSubmit={handleWebMapIdSubmit}>
          <label className="map-id-field" htmlFor="arcgis-web-map-id">
            <span>ArcGIS Web Map ID (this browser only)</span>
            <input
              id="arcgis-web-map-id"
              type="text"
              value={webMapIdInput}
              onChange={(event) => setWebMapIdInput(event.target.value)}
              maxLength={32}
              pattern="[A-Fa-f0-9]{32}"
              title="Enter a 32-character ArcGIS Web Map ID."
              required
              disabled={!isOnline || isUpdatingMap || isDownloading}
            />
          </label>
          <button
            type="submit"
            className="offline-download-button"
            disabled={!isOnline || isUpdatingMap || isDownloading}
          >
            {isUpdatingMap ? "Checking map..." : "Update map"}
          </button>
          <button
            type="button"
            className="offline-download-button"
            onClick={resetWebMapId}
            disabled={!isOnline || isUpdatingMap || isDownloading}
          >
            Use default map
          </button>
        </form>
        <button
          type="button"
          className="offline-download-button"
          onClick={saveSitesForOfflineUse}
          disabled={!isOnline || isDownloading || isUpdatingMap}
        >
          {isDownloading ? "Saving sites..." : "Save sites for offline use"}
        </button>
        <p className="map-status" role="status" aria-live="polite">{mapStatus}</p>
      </div>
      <div ref={mapElement} className="arcgis-map" />
    </div>
  );
}