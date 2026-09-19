import { useCallback, useEffect, useState } from "react";
import ArcgisMapPicker from "./components/ArcGISMapPicker.jsx";

const API_URL = "http://localhost:5173/api";

//This is a stand in
//will need to be changed to fit the 
//pdf once it is live
const initialForm = {
  full_name: "",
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
  const [form, setForm] = useState(initialForm);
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

  return (
    <main
      style={{
        maxWidth: "1100px",
        margin: "0 auto",
        padding: "2rem",
        fontFamily: "Arial, sans-serif",
      }}
    >
      <h1>Map-Based PDF Request</h1>

      <p>Select a feature on the map to populate the form.</p>

      <ArcgisMapPicker onLocationSelected={handleLocationSelected} />

      <section
        style={{
          marginTop: "9rem",
          padding: "1rem",
          background: "#f3f3f3",
          borderRadius: "6px",
        }}
      >
        <h2>Selected ArcGIS information</h2>

        <p>
          <strong>Site:</strong> {form.site_name || "None selected"}
        </p>

        <p>
          <strong>Parcel ID:</strong> {form.parcel_id || "None selected"}
        </p>

        <p>
          <strong>Zoning:</strong> {form.zoning || "None selected"}
        </p>

        <p>
          <strong>Coordinates:</strong>{" "}
          {form.latitude !== null && form.longitude !== null
            ? `${form.latitude}, ${form.longitude}`
            : "None selected"}
        </p>

        <p>
          <strong>Object ID:</strong> {form.object_id || "None selected"}
        </p>
      </section>

      <form
        style={{
          display: "grid",
          gap: "1rem",
          marginTop: "2rem",
        }}
      >
        <label>
          Full name
          <input
            name="full_name"
            value={form.full_name}
            onChange={updateField}
            required
            style={{
              display: "block",
              width: "100%",
              padding: "0.5rem",
            }}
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
            style={{
              display: "block",
              width: "100%",
              padding: "0.5rem",
            }}
          />
        </label>

        <label>
          Department
          <select
            name="department"
            value={form.department}
            onChange={updateField}
            style={{
              display: "block",
              width: "100%",
              padding: "0.5rem",
            }}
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
            style={{
              display: "block",
              width: "100%",
              padding: "0.5rem",
            }}
          >
            <option value="New Request">New Request</option>
            <option value="Change Request">Change Request</option>
            <option value="Cancellation">Cancellation</option>
          </select>
        </label>

        <label>
          <input type="checkbox" name="urgent" checked={form.urgent} onChange={updateField} /> Urgent request
        </label>

        <label>
          Site address
          <input
            name="site_address"
            value={form.site_address}
            onChange={updateField}
            placeholder="Filled by reverse geocoding if configured"
            style={{
              display: "block",
              width: "100%",
              padding: "0.5rem",
            }}
          />
        </label>

        <label>
          Comments
          <textarea
            name="comments"
            value={form.comments}
            onChange={updateField}
            rows={5}
            style={{
              display: "block",
              width: "100%",
              padding: "0.5rem",
            }}
          />
        </label>

        <div>
          <button
            type="submit"
            disabled={loading}
            style={{
              padding: "0.7rem 1rem",
              marginRight: "0.5rem",
            }}
          >
            {loading ? "Generating..." : "Generate PDF Preview"}
          </button>

          <button
            type="button"
            disabled={loading || !previewUrl}
            style={{
              padding: "0.7rem 1rem",
            }}
          >
            Submit to Box
          </button>
        </div>
      </form>

      {message && (
        <p
          style={{
            marginTop: "1rem",
            padding: "0.75rem",
            background: "#eef6ff",
          }}
        >
          {message}
        </p>
      )}

      {previewUrl && (
        <section style={{ marginTop: "2rem" }}>
          <h2>PDF Preview</h2>

          <iframe
            title="Filled PDF preview"
            src={previewUrl}
            width="100%"
            height="800"
            style={{ border: "1px solid #ccc" }}
          />
        </section>
      )}
    </main>
  );
}

