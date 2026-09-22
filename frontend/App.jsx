import { useCallback, useState } from "react";
import ArcgisMapPicker from "./components/ArcGISMapPicker.jsx";
import "./App.css";

const API_URL = "http://localhost:8000";

//This is a stand in
//will need to be changed to fit the 
//pdf once it is live
const vegetatedBMPForm = {
  dateOfInspection: "",
  email: "",
  department: "Sales",
  request_type: "New Request",
  urgent: false,
  comments: "",

  site_name: "",
  parcel_id: "",
  zoning: "",
  site_address: "",
  latitude: null,
  longitude: null,
  object_id: null,
};

export default function App() {
  const [form, setForm] = useState(vegetatedBMPForm);
  const [previewUrl, setPreviewUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  function updateField(event) {
    const { name, value, type, checked } = event.target;

    setForm((current) => ({
      ...current,
      [name]: type === "checkbox" ? checked : value,
    }));
  }

  const handleLocationSelected = useCallback((location) => {
    if (!location) {
      setForm((current) => ({
        ...current,
        object_id: null,
        site_name: "",
        parcel_id: "",
        zoning: "",
        site_address: "",
        latitude: null,
        longitude: null,
      }));

      return;
    }

    setForm((current) => ({
      ...current,
      ...location,
    }));
  }, []);

  async function getPDFPreview(event) {
    event.preventDefault();
    setLoading(true);
    setMessage("");

    try {
      const response = await fetch(`${API_URL}/fill-pdf`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(form),
      });

      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.detail || "Unable to generate the PDF.");
      }

      const pdfBlob = await response.blob();
      setPreviewUrl((currentUrl) => {
        if (currentUrl) {
          URL.revokeObjectURL(currentUrl);
        }

        return URL.createObjectURL(pdfBlob);
      });
      setMessage("filled.pdf is ready for preview.");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="app-shell">
      <header className="page-header">
        <p className="eyebrow">Stormwater site inspection</p>
        <h1>Map-Based PDF Request</h1>

        <p className="page-intro">Select a feature on the map to populate the form.</p>
      </header>

      <section className="map-panel" aria-label="Site map">
        <ArcgisMapPicker onLocationSelected={handleLocationSelected} />
      </section>

      <section className="selection-panel">
        <h2>Selected ArcGIS information</h2>

        <p className="selection-item">
          <strong>Site:</strong> {form.site_name || "None selected"}
        </p>

        <p className="selection-item">
          <strong>Parcel ID:</strong> {form.parcel_id || "None selected"}
        </p>

        <p className="selection-item">
          <strong>Zoning:</strong> {form.zoning || "None selected"}
        </p>

        <p className="selection-item">
          <strong>Coordinates:</strong>{" "}
          {form.latitude !== null && form.longitude !== null
            ? `${form.latitude}, ${form.longitude}`
            : "None selected"}
        </p>

        <p className="selection-item">
          <strong>Object ID:</strong> {form.object_id || "None selected"}
        </p>
      </section>

      <form className="inspection-form" onSubmit={getPDFPreview}>
        <label>
          Date of Inspection
          <input
            name="dateOfInspection"
            value={form.dateOfInspection}
            onChange={updateField}
            required
          />
        </label>

        <label>
          Email
          <input
            type="email"
            name="email"
            value={form.email}
            onChange={updateField}
            required
          />
        </label>

        <label>
          Department
          <select
            name="department"
            value={form.department}
            onChange={updateField}
          >
            <option value="Sales">Sales</option>
            <option value="Operations">Operations</option>
            <option value="Finance">Finance</option>
            <option value="Human Resources">Human Resources</option>
          </select>
        </label>

        <label>
          Request type
          <select
            name="request_type"
            value={form.request_type}
            onChange={updateField}
          >
            <option value="New Request">New Request</option>
            <option value="Change Request">Change Request</option>
            <option value="Cancellation">Cancellation</option>
          </select>
        </label>

        <label className="checkbox-label">
          <input type="checkbox" name="urgent" checked={form.urgent} onChange={updateField} /> Urgent request
        </label>

        <label>
          Site address
          <input
            name="site_address"
            value={form.site_address}
            onChange={updateField}
            placeholder="Filled by reverse geocoding if configured"
          />
        </label>

        <label>
          Comments
          <textarea
            name="comments"
            value={form.comments}
            onChange={updateField}
            rows={5}
          />
        </label>

        <div className="form-actions">
          <button type="submit" disabled={loading}>
            {loading ? "Generating..." : "Generate PDF Preview"}
          </button>

          <button type="button" disabled={loading || !previewUrl}>
            Submit to Box
          </button>
        </div>
      </form>

      {message && (
        <p className="status-message">
          {message}
        </p>
      )}

      {previewUrl && (
        <section className="preview-panel">
          <h2>PDF Preview</h2>

          <iframe
            title="Filled PDF preview"
            src={previewUrl}
            className="pdf-frame"
          />
        </section>
      )}
    </main>
  );
}

