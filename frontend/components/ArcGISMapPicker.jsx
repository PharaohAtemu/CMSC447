import { useEffect, useRef } from "react";


import MapView from "@arcgis/core/views/MapView.js";
import WebMap from "@arcgis/core/WebMap.js";
import FeatureLayer from "@arcgis/core/layers/FeatureLayer.js";

const ARCGIS_WEB_MAP_ID = "cee0d0547e5f41aaa7b1f855fc8dfc84";
const ARCGIS_LAYER_URL =
  "https://services1.arcgis.com/diQbEFavWah0WAHd/arcgis/rest/services/Transit_Stops__view/FeatureServer/0";

export default function ArcgisMapPicker({
  onLocationSelected,
}) {
  const mapElement = useRef(null);

  useEffect(() => {
    if (!mapElement.current) {
      return undefined;
    }

    let disposed = false;

    //transit layer is a stand in
    //we will need to change this once we get the
    //stormwater site layer and edit the outfields
    const transitLayer = new FeatureLayer({
      url: ARCGIS_LAYER_URL,
      outFields: ["OBJECTID", "Name", "Spotype"],
      popupEnabled: false,
    });

    const map = new WebMap({
      portalItem: {
        id: ARCGIS_WEB_MAP_ID,
      },
    });
    map.add(transitLayer);

    const view = new MapView({
      container: mapElement.current,
      map,
      center: [-76.711, 39.255],
      zoom: 14,
    });

    transitLayer
      .load()
      .then(() => {
        if (!disposed && transitLayer.fullExtent) {
          return view.goTo(transitLayer.fullExtent.expand(1.25));
        }

        return undefined;
      })
      .catch((error) => {
        if (error.name !== "AbortError") {
          console.error("Transit Stops layer failed to load:", error);
        }
      });

    const clickHandle = view.on(
      "click",
      async (event) => {
        try {
          const response = await view.hitTest(event, {
            include: transitLayer,
          });

          const result = response.results.find(
            (item) =>
              item.graphic &&
              item.graphic.layer === transitLayer
          );

          if (!result) {
            onLocationSelected(null);
            return;
          }

          const graphic = result.graphic;
          const attributes = graphic.attributes;
          const point = event.mapPoint;

          onLocationSelected({
            object_id: attributes.OBJECTID,
            site_name: attributes.Name || "",
            parcel_id: String(attributes.OBJECTID || ""),
            zoning: attributes.Spotype || "",
            site_address: "",
            latitude: point.latitude,
            longitude: point.longitude,
          });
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
      style={{
        width: "100%",
        height: "500px",
      }}
    />
  );
}