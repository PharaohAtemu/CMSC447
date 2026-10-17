import { useEffect, useRef } from "react";


import MapView from "@arcgis/core/views/MapView.js";
import WebMap from "@arcgis/core/WebMap.js";
import FeatureLayer from "@arcgis/core/layers/FeatureLayer.js";

const ARCGIS_WEB_MAP_ID = "cee0d0547e5f41aaa7b1f855fc8dfc84";
const ARCGIS_LAYER_URL =
  "https://services1.arcgis.com/diQbEFavWah0WAHd/arcgis/rest/services/BMP_Facilities_Master_List_2023_11_22___Working/FeatureServer";

export default function ArcgisMapPicker({
  onLocationSelected,
}) {
  const mapElement = useRef(null);

  useEffect(() => {
    if (!mapElement.current) {
      return undefined;
    }

    let disposed = false;
    let selectionSequence = 0;

    const BMPlayer = new FeatureLayer({
      url: ARCGIS_LAYER_URL,
      outFields: ["Drainage_Area", "BMP_Name", "Facility_Type", "MS4__BMP_ID"],
      popupEnabled: true,
    });

    const map = new WebMap({
      portalItem: {
        id: ARCGIS_WEB_MAP_ID,
      },
    });
    map.add(BMPlayer);

    const view = new MapView({
      container: mapElement.current,
      map,
      center: [-76.711, 39.255],
      zoom: 14,
    });

    BMPlayer
      .load()
      .then(() => {
        if (!disposed && BMPlayer.fullExtent) {
          return view.goTo(BMPlayer.fullExtent.expand(1.25));
        }

        return undefined;
      })
      .catch((error) => {
        if (error.name !== "AbortError") {
          console.error("BMP layer failed to load:", error);
        }
      });

    const clickHandle = view.on(
      "click",
      async (event) => {
        const currentSequence = ++selectionSequence;

        try {
          const response = await view.hitTest(event, {
            include: BMPlayer,
          });

          const result = response.results.find(
            (item) =>
              item.graphic &&
              item.graphic.layer === BMPlayer
          );

          if (!result) {
            if (!disposed && currentSequence === selectionSequence) {
              onLocationSelected(null);
            }
            return;
          }

          const graphic = result.graphic;
          const attributes = graphic.attributes;
          const point = event.mapPoint;

          if (!disposed && currentSequence === selectionSequence) {
            onLocationSelected({
              DrainageArea: attributes.Drainage_Area,
              BMPNumber: attributes.MS4__BMP_ID,
              FacilityName: attributes.BMP_Name,
              FacilityType: attributes.Facility_Type,
              latitude: point.latitude,
              longitude: point.longitude,
              object_id: attributes.OBJECTID,
            });
          }
        } catch (error) {
          if (error.name !== "AbortError") {
            console.error("ArcGIS selection failed:", error);
          }
        }
      }
    );

    return () => {
      disposed = true;
      clickHandle.remove();
      view.destroy();
    };
  }, [onLocationSelected]);

  return (
    <div
      ref={mapElement}
      className="arcgis-map"
    />
  );
}