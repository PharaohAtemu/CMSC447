import { useCallback, useEffect, useRef, useState } from "react";
import ArcgisMapPicker from "./components/ArcGISMapPicker.jsx";
import "./App.css";
import logo from './components/UMBClogo.png'

const API_URL = "http://localhost:8000";
const AUTH_SESSION_KEY = "stormwater-auth-session";
const inspectionDate = new Date().toLocaleDateString();

function readAuthSession() {
  try {
    return JSON.parse(sessionStorage.getItem(AUTH_SESSION_KEY) || "null");
  } catch {
    return null;
  }
}

function getPdfFilename(data) {
  const safePart = (value, fallback) =>
    String(value || "")
      .replace(/[^a-zA-Z0-9._-]+/g, "-")
      .replace(/^[-._]+|[-._]+$/g, "") || fallback;

  return `${safePart(data.BMPNumber, "unknown-bmp")}_${safePart(
    data.dateOfInspection,
    "unknown-date"
  )}.pdf`;
}


//for the vegetated form
const vegetatedBMPForm = {
  dateOfInspection: "",
  BMPName: "",
  BMPNumber: "",
  SWMTrackingNumber: "",
  MDESFNumber: "",
  UMBCPRFNumber: "",
  InspectionType: "Verification 1st Inspection for Permit Cycle",
  BMPType: "Stormwater Retrofit",
  ServiceDate: "",
  siteAddress: "",
  InspectorVerification: "",
  InspectorCreds: "",
  PhotoNum: "",
  present: false,
  drainageArea: "",

  drainageCheck: [],
  drainageCheckStockpiles: "",
  drainageCheckOther: "",
  drainageComments: "",
  drainageVerification: [],
  drainageVerificationDetails: "",
  
  inletsPractices: [],
  inletsPracticesOther: "",
  inletsCheck: [],
  inletsComments: "",
  inletsVerification: "",

  preTreatment: [],
  preTreatmentOther: "",
  preTreatmentCheck: [],
  preTreatmentComments: "",
  preTreatmentVerification: "",

  surfaceArea: [],
  surfaceAreaOther: "",
  surfaceAreaCheck: [],
  surfaceAreaComments: "",
  surfaceAreaVerification: [],
  surfaceAreaVerificationDetails1: "",
  surfaceAreaVerificationDetails2: "",

  soilMedia: [],
  soilMediaOther: "",
  soilMediaCheck: [],
  soilMediaCheckOther: "",
  soilMediaComments: "",
  soilMediaVerification: [],
  soilMediaVerificationDetails: "",

  sideSlopesCheck: [],
  sideSlopesCheckOther: "",
  sideSlopesComments: "",
  sideSlopesVerification: "",

  vegetation: [],
  vegetationOther: "",
  vegetationCheck: [],
  vegetationCoverage: "",
  vegetationCheckOther: "",
  vegetationComments: "",
  vegetationVerification: [],
  vegetationVerificationDetails: "",

  outlets: [],
  outletsOther: "",
  outletsCheck: [],
  outletsCheckOther: "",
  outletsComments: "",
  outletsVerification: "",

  other: "",
  issues: "",
  verification: [],
  verificationDetails: ""
};

//these are all the mulit-choice checkboxes
//for use of filling in pdf
const checkboxArrayFields = [
  "drainageCheck",
  "drainageVerification",
  "inletsPractices",
  "inletsCheck",
  "preTreatment",
  "preTreatmentCheck",
  "treatmentCheck",
  "surfaceArea",
  "surfaceAreaCheck",
  "surfaceAreaVerification",
  "soilMedia",
  "soilMediaCheck",
  "soilMediaVerification",
  "sideSlopesCheck",
  "vegetation",
  "vegetationCheck",
  "vegetationVerification",
  "outlets",
  "outletsCheck",
  "verification",
];

function LoginScreen({ onLogin }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const response = await fetch(`${API_URL}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ username: username.trim(), password }),
      });
      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(result.detail || "Unable to sign in.");
      }

      setPassword("");
      onLogin({ username: username.trim(), ...result });
    } catch (requestError) {
      setError(
        requestError instanceof TypeError
          ? "Unable to reach the sign-in service. Check that the backend is running."
          : requestError.message
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-shell">
      <div className="login-layout">
        <section className="login-brand-panel">
          <div className="login-logo-wrap">
            <img src={logo} alt="UMBC" />
          </div>
          <p className="login-kicker">Facilities Management</p>
          <h1>Stormwater<br />Site Inspection</h1>
          <div className="login-rule" />
          <p className="login-brand-caption">Inspection workspace</p>
        </section>

        <section className="login-form-panel" aria-labelledby="login-title">
          <p className="login-kicker">Welcome</p>
          <h2 id="login-title">Sign in</h2>
          <p className="login-description">Enter your account details to continue.</p>

          <form className="login-form" onSubmit={handleSubmit}>
            <label htmlFor="login-username">Username</label>
            <input
              id="login-username"
              name="username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
            />

            <label htmlFor="login-password">Password</label>
            <div className="password-control">
              <input
                id="login-password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>

            {error && <p className="login-error" role="alert">{error}</p>}
            <button type="submit" className="login-submit" disabled={submitting}>
              {submitting ? "Signing in..." : "Sign in"}
            </button>
          </form>

          <p className="login-prototype-note">
            Sign in with your registered account credentials.
          </p>
        </section>
      </div>
    </main>
  );
}

export default function App() {
  const [authSession, setAuthSession] = useState(readAuthSession);
  const [form, setForm] = useState(vegetatedBMPForm);
  const [activeStep, setActiveStep] = useState(0);
  const [previewUrl, setPreviewUrl] = useState("");
  const [pdfFilename, setPdfFilename] = useState("");
  const [loading, setLoading] = useState(false);
  const [boxSubmitting, setBoxSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const formRef = useRef(null);
  const pendingFocusField = useRef("");
  const stepCount = 10;

  function signOut() {
    sessionStorage.removeItem(AUTH_SESSION_KEY);
    setAuthSession(null);
  }

  function completeLogin(session) {
    sessionStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
    setAuthSession(session);
  }

  async function authenticatedFetch(path, options) {
    const sendRequest = (accessToken) =>
      fetch(`${API_URL}${path}`, {
        ...options,
        headers: {
          ...options.headers,
          Authorization: `Bearer ${accessToken}`,
        },
      });

    let response = await sendRequest(authSession.access_token);
    if (response.status !== 401) {
      return response;
    }

    const refreshResponse = await fetch(`${API_URL}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: authSession.refresh_token }),
    });
    const refreshedTokens = await refreshResponse.json().catch(() => ({}));
    if (!refreshResponse.ok) {
      signOut();
      throw new Error("Your session expired. Please sign in again.");
    }

    const refreshedSession = { ...authSession, ...refreshedTokens };
    sessionStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(refreshedSession));
    setAuthSession(refreshedSession);
    response = await sendRequest(refreshedSession.access_token);
    return response;
  }

  useEffect(() => {
    const fieldName = pendingFocusField.current;
    if (!fieldName || !formRef.current) {
      return;
    }

    const field = Array.from(formRef.current.elements).find(
      (element) => element.name === fieldName
    );
    if (!field) {
      pendingFocusField.current = "";
      return;
    }

    const steps = Array.from(formRef.current.querySelectorAll(".step"));
    const stepIndex = steps.indexOf(field.closest(".step"));
    if (stepIndex !== -1 && stepIndex !== activeStep) {
      setActiveStep(stepIndex);
      return;
    }

    pendingFocusField.current = "";
    field.focus();
    field.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [activeStep]);

  function focusField(fieldName) {
    pendingFocusField.current = fieldName;
    const field = Array.from(formRef.current?.elements ?? []).find(
      (element) => element.name === fieldName
    );
    if (!field) {
      pendingFocusField.current = "";
      return;
    }

    const steps = Array.from(formRef.current.querySelectorAll(".step"));
    const stepIndex = steps.indexOf(field.closest(".step"));
    if (stepIndex !== -1 && stepIndex !== activeStep) {
      setActiveStep(stepIndex);
      return;
    }

    pendingFocusField.current = "";
    field.focus();
    field.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  //updates the pdf information based on input
  function updateField(event) {
    const { name, value, type, checked } = event.target;

    if (type === "checkbox") {
      if (name === "present") {
        setForm((current) => ({ ...current, present: checked }));
        return;
      }

      const option = event.target.id || value;
      setForm((current) => {
        const selected = Array.isArray(current[name]) ? current[name] : [];
        const nextSelected = checked
          ? [...new Set([...selected, option])]
          : selected.filter((item) => item !== option);

        return { ...current, [name]: nextSelected };
      });
      return;
    }

    setForm((current) => ({
      ...current,
      [name]: value,
    }));

    //this gets any errors with the pdf input
    setFieldErrors((current) => {
      if (!current[name]) {
        return current;
      }

      const next = { ...current };
      delete next[name];
      return next;
    });
  }

  //get information from selected spot on map
  const handleLocationSelected = useCallback((location) => {
    if (!location) {
      setForm((current) => ({
        ...current,
        BMPName: "",
        BMPNumber: "",
        SWMTrackingNumber: "",
        MDESFNumber: "",
        UMBCPRFNumber: "",
        FacilityName: "",
        FacilityType: "",
        drainageArea: "",
        siteAddress: "",
        latitude: "",
        longitude: "",
        dateOfInspection: ""
      }));

      return;
    }

    setForm((current) => ({
      ...current,
      ...location,
      BMPName: location.FacilityName ?? current.BMPName,
      BMPNumber: location.BMPNumber == null ? "" : String(location.BMPNumber),
      siteAddress: String(location.latitude +", "+location.longitude),
      dateOfInspection: inspectionDate,
    }));
  }, []);

  function prepareRequestData() {
    const requestData = { ...form };
    if (requestData.BMPNumber === "") {
      requestData.BMPNumber = null;
    }
    for (const field of checkboxArrayFields) {
      if (!Array.isArray(requestData[field])) {
        requestData[field] = [];
      }
    }
    return requestData;
  }

  //show the pdf will input information
  async function getPDFPreview(event) {
    event.preventDefault();
    setLoading(true);
    setMessage("");
    setFieldErrors({});

    try {
      const requestData = prepareRequestData();

      const response = await authenticatedFetch("/fill-pdf", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(requestData),
      });

      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        if (Array.isArray(error.detail)) {
          const validationErrors = error.detail
            .map((item) => ({
              field: Array.isArray(item.loc)
                ? item.loc[item.loc.length - 1]
                : "",
              message: item.msg || item.message || "Invalid value.",
            }))
            .filter((item) => item.field);

          if (validationErrors.length > 0) {
            const errorsByField = validationErrors.reduce((errors, item) => {
              errors[item.field] = errors[item.field]
                ? `${errors[item.field]} ${item.message}`
                : item.message;
              return errors;
            }, {});

            setFieldErrors(errorsByField);
            focusField(validationErrors[0].field);
            return;
          }
        }

        throw new Error(error.detail || "Unable to generate the PDF.");
      }

      if (response.headers.get("X-Inspection-Failed") === "true") {
        window.alert(`Site ${requestData.BMPNumber} requires maintenance to the ${requestData.issues.trim()}. 
        This site was inspected on ${inspectionDate}.`);
      }

      const pdfBlob = await response.blob();
      const filename = getPdfFilename(requestData);
      setPreviewUrl((currentUrl) => {
        if (currentUrl) {
          URL.revokeObjectURL(currentUrl);
        }

        return URL.createObjectURL(pdfBlob);
      });
      setPdfFilename(filename);
      setMessage(`${filename} is ready for preview.`);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function submitToBox() {
    setBoxSubmitting(true);
    setMessage("");

    try {
      const response = await authenticatedFetch("/submit-to-box", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(prepareRequestData()),
      });
      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(result.detail || "Unable to upload the PDF to Box.");
      }

      setMessage(`${result.name} uploaded to Box.`);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBoxSubmitting(false);
    }
  }

  if (!authSession?.access_token) {
    return <LoginScreen onLogin={completeLogin} />;
  }

  return (
    <main className="app-shell">
      <header id="page-header" className="page-header" aria-label="page-header">
        <img src = {logo} alt = "UMBC logo" width = {300}/>
        <h1>Stormwater Facility Inspection</h1>

        <nav className="section-nav" aria-label="Inspection sections">
          <a href="#select-site">1. Select Site</a>
          <a href="#complete-inspection">2. Complete Inspection</a>
          <a href="#check-pdf">3. Check PDF, Download, or Submit to Box</a>
        </nav>

        <h2 id="select-site">1. Select Site</h2>
      </header>

      <div className="session-bar">
        <span>Signed in as <strong>{authSession.username}</strong></span>
        <button type="button" onClick={signOut}>
          Sign out
        </button>
      </div>

      <div className="site-overview">
        <section className="map-panel" aria-label="Site map">
          <ArcgisMapPicker onLocationSelected={handleLocationSelected} />
        </section>

        <section className="selection-panel">
          <h2>Selected ArcGIS information</h2>

        <p className="selection-item">
          <strong>BMP Number:</strong> {form.BMPNumber || "None selected"}
        </p>

        <p className="selection-item">
          <strong>Facility Name:</strong> {form.FacilityName || "None selected"}
        </p>

        <p className="selection-item">
          <strong>Drainage Area:</strong> {form.DrainageArea || "None selected"}
        </p>

        <p className = "selection-item">
          <strong>Facility Type: </strong> {form.FacilityType || "None selected"}
        </p>

        <p className="selection-item">
          <strong>SWM Tracking Number:</strong> {form.SWMTrackingNumber || "None available"}
        </p>

        <p className="selection-item">
          <strong>MDE SF Number:</strong> {form.MDESFNumber || "None available"}
        </p>

        <p className="selection-item">
          <strong>UMBC PRF Number:</strong> {form.UMBCPRFNumber || "None available"}
        </p>

        <p className="selection-item">
          <strong>Coordinates:</strong>{" "}
          {form.latitude !== null && form.longitude !== null
            ? `${form.latitude}, ${form.longitude}`
            : "None selected"}
        </p>
        </section>
      </div>

      <h2 id="complete-inspection">2. Complete Inspection</h2>     

            {/* Form begins here*/}
      <form ref={formRef} className="inspection-form" onSubmit={getPDFPreview}>
        <div className={`step ${activeStep === 0 ? "active" : ""}`}>

        <label>
            Type of Inspection
            <select
              name="InspectionType"
              value={form.InspectionType}
              onChange={updateField}
              required
            >
              <option value="Verification 1st Inspection for Permit Cycle">Verification 1st Inspection for Permit Cycle</option>
              <option value = "Verification Re-Inspection To Confirm Corrective Actions">Verification Re-Inspection To Confirm Corrective Actions</option>
           
             </select> 
        </label>

        <label>
          BMP Type:
          <select
            name="BMPType"
            value={form.BMPType}
            onChange={updateField}
            required
          >
            <option value="Stormwater Retrofit">Stormwater Retrofit</option>
            <option value="New LID Practice">New LID Practice</option>
            <option value="Old Stormwater Practice">Old Stormwater Practice</option>
            <option value="Homeowner BMP">Homeowner BMP</option>
          </select>
        </label>

        <label>
          Date BMP Placed into Service
          <input
            name="ServiceDate"
            value={form.ServiceDate}
            onChange={updateField}
            required
          />
        </label>

        <label>
          Inspector Verification
          <input
            name="InspectorVerification"
            value={form.InspectorVerification}
            onChange={updateField}
            required
          />
        </label>

        <label>
          Inspector Credentials
          <input
            name="InspectorCreds"
            value={form.InspectorCreds}
            onChange={updateField}
            required
          />
        </label>

        <label>
          Photo Number
          <input
            type="number"
            name="PhotoNum"
            value={form.PhotoNum}
            onChange={updateField}
            required
            aria-invalid={Boolean(fieldErrors.PhotoNum)}
            aria-describedby={fieldErrors.PhotoNum ? "PhotoNum-error" : undefined}
          />
          {fieldErrors.PhotoNum && (
            <span id="PhotoNum-error" className="field-error">
              {fieldErrors.PhotoNum}
            </span>
          )}
        </label>

        <label className="checkbox-label">
          <input
            type="checkbox"
            name="present"
            checked={form.present}
            onChange={updateField}
          />
          Is BMP Still Present?
        </label>

        </div>
        <div className={`step ${activeStep === 1 ? "active" : ""}`}>
          <div className="checkbox-group-label checkbox-list">
            <span className="checkbox-group-heading">Drainage</span>
            <span className="checkbox-group-subheading">Check for</span>
            <div className="checkbox-option">
              <label htmlFor="erosion">Erosion</label>
              <input type="checkbox" name="drainageCheck" value="erosion" checked={form.drainageCheck.includes("erosion")} onChange={updateField} id="erosion" />
            </div>
            <div className="checkbox-option">
              <label htmlFor="sediment">Sediment/Grit/Dirt</label>
              <input type="checkbox" name="drainageCheck" value="sediment" checked={form.drainageCheck.includes("sediment")} onChange={updateField} id="sediment" />
            </div>
            <div className="checkbox-option checkbox-option-with-detail">
              <label htmlFor="stockpiles">Stockpiles</label>
              <input type="checkbox" name="drainageCheck" value="stockpiles" checked={form.drainageCheck.includes("stockpiles")} onChange={updateField} id="stockpiles" />
              <input name="drainageCheckStockpiles" value={form.drainageCheckStockpiles} onChange={updateField} aria-label="Stockpiles details (optional)" />
            </div>
            <div className="checkbox-option">
              <label htmlFor="bare-soil">Bare Soil</label>
              <input type="checkbox" name="drainageCheck" value="bare-soil" checked={form.drainageCheck.includes("bare-soil")} onChange={updateField} id="bare-soil" />
            </div>
            <div className="checkbox-option">
              <label htmlFor="chemicals">Chemicals, oil, etc.</label>
              <input type="checkbox" name="drainageCheck" value="chemicals" checked={form.drainageCheck.includes("chemicals")} onChange={updateField} id="chemicals" />
            </div>
            <div className="checkbox-option checkbox-option-with-detail">
              <label htmlFor="other">Other</label>
              <input type="checkbox" name="drainageCheck" value="other" checked={form.drainageCheck.includes("other")} onChange={updateField} id="other" />
              <input name="drainageCheckOther" value={form.drainageCheckOther} onChange={updateField} aria-label="Other drainage details (optional)" />
            </div>
          </div>

            <label>
          Drainage Observations
          <input
            name="drainageComments"
            value={form.drainageComments}
            onChange={updateField}
          />
        </label>

            <label className="checkbox-group-label">
          <span className="checkbox-group-heading">Drainage Verification</span>
          <input type = "checkbox"
            name="drainageVerification"
            value={form.drainageVerification}
            onChange={updateField} id = "verification"/>
            <label for = "verification">Drainage area conforms to plan? 
              If different from plan, not how it is different: <input name = "drainageVerificationDetails" value={form.drainageVerificationDetails} onChange={updateField} /></label>
        </label>
        </div>
        <div className={`step ${activeStep === 2 ? "active" : ""}`}>
           <label className="checkbox-group-label">
            <span className="checkbox-group-heading">Inlets to Practices</span>
            <input type = "checkbox"
            name="inletsPractices"
            value={form.inletsPractices}
            onChange={updateField} id = "pipes"/>
            <label for = "pipes">Pipes</label>
            
            <input type = "checkbox"
            name="inletsPractices"
            value={form.inletsPractices}
            onChange={updateField}  id = "curbcuts"/>
            <label for = "curbcuts">Curb cuts</label>

            <input type = "checkbox"
            name="inletsPractices"
            value={form.inletsPractices}
            onChange={updateField} id = "sheetflow"/>
            <label for = "sheetflow">Sheet Flow</label>

            <input type = "checkbox"
            name="inletsPractices"
            value={form.inletsPractices}
            onChange={updateField} id = "other"/>
            <label for = "other">Other <input name = "inletsPracticesOther" value={form.inletsPracticesOther} onChange={updateField} /></label>
            </label> 

            <label className="checkbox-group-label">
              <span className="checkbox-group-heading">Check for</span>
              <input type = "checkbox"
              name="inletsCheck"
              value={form.inletsCheck}
              onChange={updateField} id = "obstruction"/>
              <label for = "obstruction">Obstruction</label>

              <input type = "checkbox"
              name="inletsCheck"
              value={form.inletsCheck}
              onChange={updateField}  id = "erosion"/>
              <label for = "erosion">Erosion</label>

            <input type = "checkbox"
            name="inletsCheck"
            value={form.inletsCheck}
            onChange={updateField} id = "safetyissues"/>
            <label for = "safetyissues">Structura/Safety Issues</label>

            <input type = "checkbox"
            name="inletsCheck"
            value={form.inletsCheck}
            onChange={updateField} id = "other"/>
            <label for = "other">Other</label>
            </label>

            <label>
            Inlets Observations
            <input
            name="inletsComments"
            value={form.inletsComments}
            onChange={updateField}
            />

            <label>
            Inlets Verification
            <input
            name="inletsVerification"
            value={form.inletsVerification}
            onChange={updateField}
            />
            </label>
        </label>
        </div>
        <div className={`step ${activeStep === 3 ? "active" : ""}`}>
            <label className="checkbox-group-label">
              <span className="checkbox-group-heading">Pre-Treatment</span>
              <input type = "checkbox"
              name="preTreatment"
              value={form.preTreatment}
              onChange={updateField} id = "Forebay"/>
              <label for = "Forebay">Forebay</label>

              <input type = "checkbox"
              name="preTreatment"
              value={form.preTreatment}
              onChange={updateField} id = "GrassFilterStrip"/>
              <label for = "GrassFilterStrip">Grass Filter Strip</label>

              <input type = "checkbox"
              name="preTreatment"
              value={form.preTreatment}
              onChange={updateField} id = "GrassChannel"/>
              <label for = "GrassChannel">Grass Channel</label>

              <input type = "checkbox"
              name="preTreatment"
              value={form.preTreatment}
              onChange={updateField} id = "StonePad"/>
              <label for = "StonePad">Stone Pad</label>

              <input type = "checkbox"
              name="preTreatment"
              value={form.preTreatment}
              onChange={updateField} id = "Other"/>
              <label for = "Other">Other <input name = "preTreatmentOther" value={form.preTreatmentOther} onChange={updateField} /></label>

              <input type = "checkbox"
              name="preTreatment"
              value={form.preTreatment}
              onChange={updateField} id = "none"/>
              <label for = "none">None</label>
            </label>

            <label className="checkbox-group-label">
              <span className="checkbox-group-heading">Check for</span>

              <input type = "checkbox"
              name = "preTreatmentCheck"
              value = {form.preTreatmentCheck}
              onChange = {updateField}
              id = "sediment"/> 
              <label for = "sediment">Full of sediment; needs cleanout</label>

              <input type = "checkbox"
              name = "preTreatmentCheck"
              value = {form.preTreatmentCheck}
              onChange = {updateField}
              id = "erosion"/> 
              <label for = "erosion">Erosion</label>

              <input type = "checkbox"
              name = "preTreatmentCheck"
              value = {form.preTreatmentCheck}
              onChange = {updateField}
              id = "water"/> 
              <label for = "water">Holding water</label>

              <input type = "checkbox"
              name = "preTreatmentCheck"
              value = {form.preTreatmentCheck}
              onChange = {updateField}
              id = "flow"/> 
              <label for = "flow">Flow by-passes pre-treatment</label>

              <input type = "checkbox"
              name = "preTreatmentCheck"
              value = {form.preTreatmentCheck}
              onChange = {updateField}
              id = "other"/> 
              <label for = "other">Other</label>

            </label>

            <label>
              Pre-Treatment Observations
              <input name = "preTreatmentComments"
              value = {form.preTreatmentComments}
              onChange = {updateField}/>
            </label>

            <label>
              Pre-Treatment Verification 
              <input name = "preTreatmentVerification"
              value = {form.preTreatmentVerification}
              onChange = {updateField}/>
            </label>
        </div>
        <div className={`step ${activeStep === 4 ? "active" : ""}`}>
            <label className="checkbox-group-label">
              <span className="checkbox-group-heading">BMP Surface Area</span>
              <input type = "checkbox"
              name="surfaceArea"
              value={form.surfaceArea}
              onChange={updateField} id = "Vegetation"/>
              <label for = "Vegetation">Vegetation</label>

              <input type = "checkbox"
              name="surfaceArea"
              value={form.surfaceArea}
              onChange={updateField} id = "Mulch"/>
              <label for = "Mulch">Mulch</label>

              <input type = "checkbox"
              name="surfaceArea"
              value={form.surfaceArea}
              onChange={updateField} id = "Other"/>
              <label for = "Other">Other <input name = "surfaceAreaOther" value={form.surfaceAreaOther} onChange={updateField} /></label>
            </label>

            <label className="checkbox-group-label">
              <span className="checkbox-group-heading">Check for</span>
              <input type = "checkbox"
              name = "surfaceAreaCheck"
              value = {form.surfaceAreaCheck}
              onChange = {updateField}
              id = "AppearsUndersized"/> 
              <label for = "AppearsUndersized">Appears undersized</label>

               <input type = "checkbox"
              name = "surfaceAreaCheck"
              value = {form.surfaceAreaCheck}
              onChange = {updateField}
              id = "PondingDepthTooShallow"/> 
              <label for = "PondingDepthTooShallow">Ponding depth too shallow</label>

               <input type = "checkbox"
              name = "surfaceAreaCheck"
              value = {form.surfaceAreaCheck}
              onChange = {updateField}
              id = "PondingDepthTooDeep"/> 
              <label for = "PondingDepthTooDeep">Ponding depth too deep</label>

               <input type = "checkbox"
              name = "surfaceAreaCheck"
              value = {form.surfaceAreaCheck}
              onChange = {updateField}
              id = "NotLevel:PondingNotEven"/> 
              <label for = "NotLevel:PondingNotEven">Not level: ponding not even across surface</label>

               <input type = "checkbox"
              name = "surfaceAreaCheck"
              value = {form.surfaceAreaCheck}
              onChange = {updateField}
              id = "SinkHoles"/> 
              <label for = "SinkHoles">Sink holes</label>

               <input type = "checkbox"
              name = "surfaceAreaCheck"
              value = {form.surfaceAreaCheck}
              onChange = {updateField}
              id = "SedimentCakedOnSurface"/> 
              <label for = "SedimentCakedOnSurface">Sediment caked on surface</label>

               <input type = "checkbox"
              name = "surfaceAreaCheck"
              value = {form.surfaceAreaCheck}
              onChange = {updateField}
              id = "standingWater"/> 
              <label for = "standingWater">Standing water</label>

               <input type = "checkbox"
              name = "surfaceAreaCheck"
              value = {form.surfaceAreaCheck}
              onChange = {updateField}
              id = "trash"/> 
              <label for = "trash">Trash</label>

               <input type = "checkbox"
              name = "surfaceAreaCheck"
              value = {form.surfaceAreaCheck}
              onChange = {updateField}
              id = "Erosion"/> 
              <label for = "Erosion">Erosion</label>
            </label>

            <label>
              Observations
              <input name = "surfaceAreaComments"
              value = {form.surfaceAreaComments}
              onChange = {updateField}/>
            </label>

            <label className="checkbox-group-label">
              <span className="checkbox-group-heading">Verification</span>
              <input type = "checkbox" 
              name = "surfaceAreaVerification"
              value = {form.surfaceAreaVerification}
              onChange = {updateField} id = "surfaceArea"/>
              <label for = "surfaceArea">Surface area conforms to plan?
                If different from plan, note how it is different: <input name = "surfaceAreaVerificationDetails1" value={form.surfaceAreaVerificationDetails1} onChange={updateField} /></label>

              <input type = "checkbox" name = "surfaceAreaVerification"
              value = {form.surfaceAreaVerification} onChange={updateField} id = "pondDepth"/>
              <label for = "pondDepth">Ponding depth conforms to plan? 
                If different from plan, note how it is different: <input name = "surfaceAreaVerificationDetails2" value={form.surfaceAreaVerificationDetails2} onChange={updateField} /></label>
            </label>
        </div>
        <div className={`step ${activeStep === 5 ? "active" : ""}`}>

            <label className="checkbox-group-label">
              <span className="checkbox-group-heading">Soil Media</span>
              <input type = "checkbox"
              name="soilMedia"
              value={form.soilMedia}
              onChange={updateField} id = "BioretentionOrRainGardenMix"/>
              <label for = "BioretentionOrRainGardenMix">Bioretention or rain garden mix</label>

              <input type = "checkbox"
              name="soilMedia"
              value={form.soilMedia}
              onChange={updateField} id = "Sand"/>
              <label for = "Sand">Sand</label>

              <input type = "checkbox"
              name="soilMedia"
              value={form.soilMedia}
              onChange={updateField} id = "other"/>
              <label for = "other">Other <input name = "soilMediaOther" value={form.soilMediaOther} onChange={updateField} /></label>
            </label>

            <labeL className="checkbox-group-label">
              <span className="checkbox-group-heading">Check for</span>
              <input type = "checkbox"
              name="soilMediaCheck"
              value={form.soilMediaCheck}
              onChange={updateField} id = "TooMuchClay"/>
              <label for = "TooMuchClay">Too much clay or wrong soil type; not permeable enough</label>

               <input type = "checkbox"
              name="soilMediaCheck"
              value={form.soilMediaCheck}
              onChange={updateField} id = "TooShallow"/>
              <label for = "TooShallow">Too shallow</label>

              <input type = "checkbox"
              name="soilMediaCheck"
              value={form.soilMediaCheck}
              onChange={updateField} id = "other"/>
              <label for = "other">Other <input name = "soilMediaCheckOther" value={form.soilMediaCheckOther} onChange={updateField} /></label>
            </labeL>

            <label>
              Observations
              <input name = "soilMediaComments"
              value = {form.soilMediaComments}
              onChange = {updateField}/>
            </label>

            <label className="checkbox-group-label">
              <span className="checkbox-group-heading">Verification</span>
              <input  type = "checkbox"
              name = "soilMediaVerification"
              value = {form.soilMediaVerification}
              onChange = {updateField} id = "soilMedia"/>
              <label for = "soilMedia">Soil media appears to conform to plan?
                If different from plan, note how it is different: <input name = "soilMediaVerificationDetails" value={form.soilMediaVerificationDetails} onChange={updateField} /></label>
            </label>
        </div>
        <div className={`step ${activeStep === 6 ? "active" : ""}`}>

        <label className="checkbox-group-label">
          <span className="checkbox-group-heading">Side Slopes</span>
          <span className="checkbox-group-heading">Check for</span>
          <input type = "checkbox"
          name="sideSlopesCheck"
          value={form.sideSlopesCheck}
          onChange={updateField} id = "Erosion"/>
          <label for = "Erosion">Erosion</label>

          <input type = "checkbox"
          name="sideSlopesCheck"
          value={form.sideSlopesCheck}
          onChange={updateField} id = "Unstable"/>
          <label for = "Unstable">Unstable</label>

          <input type = "checkbox"
          name="sideSlopesCheck"
          value={form.sideSlopesCheck}
          onChange={updateField} id = "other"/>
          <label for = "other">Other <input name = "sideSlopesCheckOther" value={form.sideSlopesCheckOther} onChange={updateField} /></label>
        </label>

        <label>
          Observations
          <input name = "sideSlopesComments"
          value = {form.sideSlopesComments}
          onChange = {updateField}/>
        </label>

        <label>
          Verification
          <input name = "sideSlopesVerification"
          value = {form.sideSlopesVerification}
          onChange = {updateField}/>
        </label>
        </div>

        <div className={`step ${activeStep === 7 ? "active" : ""}`}>
            <label className="checkbox-group-label">
              <span className="checkbox-group-heading">Vegetation</span>
              <input type = "checkbox"
              name="vegetation"
              value={form.vegetation}
              onChange={updateField} id = "Trees"/>
              <label for = "Trees">Trees</label>

              <input type = "checkbox"
              name="vegetation"
              value={form.vegetation}
              onChange={updateField} id = "Shrubs"/>
              <label for = "Shrubs">Shrubs</label>

              <input type = "checkbox"
              name="vegetation"
              value={form.vegetation}
              onChange={updateField} id = "Herbaceous"/>
              <label for = "Herbaceous">Herbaceous</label>

              <input type = "checkbox"
              name="vegetation"
              value={form.vegetation}
              onChange={updateField} id = "Other"/>
              <label for = "Other">Other <input name = "vegetationOther" value={form.vegetationOther} onChange={updateField} /></label>
            </label>

            <label className="checkbox-group-label">
              <span className="checkbox-group-heading">Check for</span>
              <input type = "checkbox"
              name="vegetationCheck"
              value={form.vegetationCheck}
              onChange={updateField} id = "CoveredWithVegetation"/>
              <label for = "CoveredWithVegetation">% surface area covered with vegetation <input name = "vegetationCoverage" value={form.vegetationCoverage} onChange={updateField} /></label>

              <input type = "checkbox"
              name="vegetationCheck"
              value={form.vegetationCheck}
              onChange={updateField} id = "ManyBareSpots"/>
              <label for = "ManyBareSpots">Many bare spots</label>

              <input type = "checkbox"
              name="vegetationCheck"
              value={form.vegetationCheck}
              onChange={updateField} id = "Dead/diseased/unhealthyPlants"/>
              <label for = "Dead/diseased/unhealthyPlants">Dead/diseased/unhealthy plants</label>

              
              <input type = "checkbox"
              name="vegetationCheck"
              value={form.vegetationCheck}
              onChange={updateField} id = "Overgrown"/>
              <label for = "Overgrown">Overgrown</label>

              <input type = "checkbox"
              name="vegetationCheck"
              value={form.vegetationCheck}
              onChange={updateField} id = "Invasives"/>
              <label for = "Invasives">Invasives</label>

              <input type = "checkbox"
              name="vegetationCheck"
              value={form.vegetationCheck}
              onChange={updateField} id = "TooMuchMulch"/>
              <label for = "TooMuchMulch">Too much mulch</label>

              <input type = "checkbox"
              name="vegetationCheck"
              value={form.vegetationCheck}
              onChange={updateField} id = "Other"/>
              <label for = "Other">Other <input name = "vegetationCheckOther" value={form.vegetationCheckOther} onChange={updateField} /></label>

            </label>

            <label>
              Observations
              <input name = "vegetationComments"
              value = {form.vegetationComments}
              onChange = {updateField}/>
            </label>

            <label className="checkbox-group-label">
              <span className="checkbox-group-heading">Verification</span>
              <input type = "checkbox"
              name = "vegetationVerification"
              value = {form.vegetationVerification}
              onChange = {updateField} id = "vegetation"/>
              <label for = "vegetation">Vegetation generally conforms to plan OR vegetative cover is adequate?
                If different from plan, note how it is different: <input name = "vegetationVerificationDetails" value={form.vegetationVerificationDetails} onChange={updateField} /></label>
            </label>
        </div>
        <div className={`step ${activeStep === 8 ? "active" : ""}`}>
            <label className="checkbox-group-label">
              <span className="checkbox-group-heading">Outlets</span>
              <input type = "checkbox"
              name="outlets"
              value={form.outlets}
              onChange={updateField} id = "underdrain(s)"/>
              <label for = "underdrain(s)">Underdrains</label>

              <input type = "checkbox"
              name="outlets"
              value={form.outlets}
              onChange={updateField} id = "outletStructure"/>
              <label for = "outletStructure">Outlet Structure @ ponding depth</label>

              <input type = "checkbox"
              name="outlets"
              value={form.outlets}
              onChange={updateField} id = "other"/>
              <label for = "other">Other <input name = "outletsOther" value={form.outletsOther} onChange={updateField} /></label>
            </label>

            <label className="checkbox-group-label">
              <span className="checkbox-group-heading">Check for</span>
              <input type = "checkbox"
              name="outletsCheck"
              value={form.outletsCheck}
              onChange={updateField} id = "Obstruction/clogging"/>
              <label for = "Obstruction/clogging">Obstruction/Clogging</label>

              <input type = "checkbox"
              name="outletsCheck"
              value={form.outletsCheck}
              onChange={updateField} id = "byPassing"/>
              <label for = "byPassing">By-passing or short-circuiting treatment</label>

              <input type = "checkbox"
              name="outletsCheck"
              value={form.outletsCheck}
              onChange={updateField} id = "erosion"/>
              <label for = "erosion">Erosion</label>

              <input type = "checkbox"
              name="outletsCheck"
              value={form.outletsCheck}
              onChange={updateField} id = "StructualProblem"/>
              <label for = "StructualProblem">Structural Problem</label>

              <input type = "checkbox"
              name="outletsCheck"
              value={form.outletsCheck}
              onChange={updateField} id = "other"/>
              <label for = "other">Other <input name = "outletsCheckOther" value={form.outletsCheckOther} onChange={updateField} /></label>
            </label>

            <label>
              Observations
              <input name = "outletsComments"
              value = {form.outletsComments}
              onChange = {updateField}/>
            </label>

            <label>
              Verification
              <input name = "outletsVerification"
              value = {form.outletsVerification}
              onChange = {updateField}/>
            </label>
        </div>

        <div className={`step ${activeStep === 9 ? "active" : ""}`}>

            Other
            <input name = "other"
            value = {form.other}
            onChange = {updateField}/>

            {/*This is what should be in the email?*/}
            Issues to Refer to Higher Authority: 
            <input name = "issues"
            value = {form.issues}
            onChange = {updateField}/>

            <label className="checkbox-group-label">
            <span className="checkbox-group-heading">Verification</span>
            <input type = "checkbox"
            name = "verification"
            value = {form.verification}
            onChange = {updateField} id = "functioningProperly"/> 
            <label for = "functioningProperly">BMP is Functioning properly and as designed for pollutant removal</label>

             <input type = "checkbox"
            name = "verification"
            value = {form.verification}
            onChange = {updateField} id = "requiresMaintenance"/> 
            <label for = "requiresMaintenance">BMP requires corrective or preventative maintenance or rehabilitation to maintain
              its function for pollutant removal. <br/> Actions to be completed within one year: <input name = "verificationDetails" value={form.verificationDetails} onChange={updateField} />
            </label>

             <input type = "checkbox"
            name = "verification"
            value = {form.verification}
            onChange = {updateField} id = "downgrade"/> 
            <label for = "downgrade">BMP recommended to be downgraded for pollutant removal.</label>
            </label>
        </div>
        
        <div className="button-container">
          <button
            type="button"
            className="prev"
            onClick={() => setActiveStep((step) => Math.max(step - 1, 0))}
            disabled={activeStep === 0}
          >
            Previous
            </button>
          <button
            type="button"
            className="next"
            onClick={() => setActiveStep((step) => Math.min(step + 1, stepCount - 1))}
            disabled={activeStep === stepCount - 1}
          >
            Next
            </button>
        </div>

          <h2 id="check-pdf">3. Check PDF, Download, or Submit to Box</h2>

        <div className="form-actions">
          <button type="submit" disabled={loading}>
            {loading ? "Generating..." : "Generate PDF Preview"}
          </button>

          <button type="button" onClick={submitToBox} disabled={loading || boxSubmitting}>
            {boxSubmitting ? "Uploading..." : "Submit to Box"}
          </button>
        </div>
      </form>
      {Object.keys(fieldErrors).length > 0 && (
        <section className="validation-errors" role="alert" aria-live="assertive">
          <h2>Check these fields</h2>
          <ul>
            {Object.entries(fieldErrors).map(([fieldName, errorText]) => (
              <li key={fieldName}>
                <button type="button" onClick={() => focusField(fieldName)}>
                  {fieldName}: {errorText}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {message && <p className="status-message">{message}</p>}

      {previewUrl && (
        <section className="preview-panel">
          <div className="preview-heading">
            <h2>PDF Preview</h2>
            <a className="pdf-download-button" href={previewUrl} download={pdfFilename}>
              Download {pdfFilename}
            </a>
          </div>

          <iframe
            title="Filled PDF preview"
            src={previewUrl}
            className="pdf-frame"
          />
        </section>
      )}

      <nav className="section-nav" aria-label="Inspection sections">
          <a href="#page-header">Return to top</a>
        </nav>
    </main>
  );
}

