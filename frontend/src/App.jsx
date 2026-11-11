import { useCallback, useEffect, useRef, useState } from "react";
import ArcgisMapPicker from "../components/ArcGISMapPicker.jsx";
import "./App.css";
import logo from '../components/UMBClogo.png'

const API_URL = (import.meta.env.VITE_API_BASE_URL || "http://localhost:8000").replace(/\/$/, "");
const AUTH_SESSION_KEY = "stormwater-auth-session";
const inspectionDate = new Date().toLocaleDateString();
const PAVEMENT_FACILITY_TYPES = new Set([
  "impervious area elimination",
  "permeable pavement",
]);

function getFormType(facilityType) {
  const normalizedType = String(facilityType || "").trim().toLowerCase();

  if (PAVEMENT_FACILITY_TYPES.has(normalizedType)) {
    return "pavement";
  }

  if (normalizedType === "green roof") {
    return "other";
  }

  return "vegetated";
}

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

//information on all forms
const generalBMPForm = {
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
  other: "",
  issues: "",
  verification: [],
  verificationDetails: "",
};

//vegetated particular form
const vegetatedBMPForm = {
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
};

//pavement particular form
const pavementBMPForm = {
  drainageCheck: [],
  drainageCheckStockpiles: "",
  drainageCheckChemicals: "",
  drainageCheckOther: "",
  drainageRunOnRatio: "",
  drainageComments: "",
  drainageVerification: [],
  drainageVerificationDetails: "",

  preTreatment: [],
  preTreatmentOther: "",
  preTreatmentCheck: [],
  preTreatmentComments: "",
  preTreatmentVerification: "",

  permableSurface: [],
  permableSurfaceOther: "",
  permableSurfaceCheck: [],
  permableSurfaceCheckOther: "",
  permableSurfaceComments: "",
  permableSurfaceVerification: [],
  permableSurfaceVerificationDetails: "",

  overflow: [],
  overflowOther: "",
  overflowCheck: [],
  overflowCheckOther: "",
  overflowComments: "",
  overflowVerification: "",
};

//other particular form
const otherBMPForm = {

  roofareaCheck: [],
  roofareaCheckOther: "",
  roofareaComments: "",
  roofareaVerification: [],
  roofareaVerificationDetails: "",

  preTreatment: [],
  preTreatmentOther: "",
  preTreatmentCheck: [],
  preTreatmentComments: "",
  preTreatmentVerification: [],
  preTreatmentVerificationDetails: "",

  tank: [],
  tankMaterial: "",
  tankCheck: [],
  tankCheckOther: "",
  tankComments: "",
  tankVerification: [],
  tankVerificationDetails: "",

  plumbing: [],
  plumbingOther: "",
  plumbingCheck: [],
  plumbingCheckOther: "",
  plumbingComments: "",
  plumbingVerification: "",

  overflow: [],
  overflowOther: "",
  overflowCheck: [],
  overflowCheckOther: "",
  overflowComments: "",
  overflowVerification: [],
  overflowVerificationDetails: "",

  vegRoofType: [],
  vegRoofTypeComments: "",
  vegRoofTypeVerification: [],
  vegRoofTypeVerificationDetails: "",

  vegCheck: [],
  vegCheckOther: "",
  vegComments: "",
  vegVerification: [],
  vegVerificationDetails: "",

  structual: [],
  structualOther: "",
  structuralCheck: [],
  structuralCheckOther: "",
  structuralComments: "",
  structuralVerification: "",
};

const formFieldsByType = {
  vegetated: vegetatedBMPForm,
  pavement: pavementBMPForm,
  other: otherBMPForm,
};
const initialForm = {
  ...generalBMPForm,
  ...vegetatedBMPForm,
  ...pavementBMPForm,
  ...otherBMPForm,
};

//these are all the mulit-choice checkboxes
//for use of filling in pdf
const checkboxArrayFieldsByType = {
  vegetated: [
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
  ],

  pavement: [
    "drainageCheck",
    "drainageVerification",
    "preTreatment",
    "preTreatmentCheck",
    "permableSurface",
    "permableSurfaceCheck",
    "permableSurfaceVerification",
    "overflow",
    "overflowCheck"
  ],

  other: [
    "roofareaCheck",
    "roofareaVerification",
    "preTreatment",
    "preTreatmentCheck",
    "preTreatmentVerification",
    "tank",
    "tankCheck",
    "tankVerification",
    "plumbing",
    "plumbingCheck",
    "overflow",
    "overflowCheck",
    "overflowVerification",
    "vegRoofType",
    "vegRoofTypeVerification",
    "vegCheck",
    "vegVerification",
    "structual",
    "structuralCheck"
  ],
};

function Icon({ name, size = 20 }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
  if (name === 'eye') return <svg {...common}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>;
  if (name === 'eye-off') return <svg {...common}><path d="M3 3l18 18M10.6 5.2A11.1 11.1 0 0 1 12 5c6.5 0 10 7 10 7a15.2 15.2 0 0 1-3.1 4.1M6.1 6.1C3.5 8.2 2 12 2 12s3.5 7 10 7c1.3 0 2.5-.3 3.5-.7"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>;
  if (name === 'lock') return <svg {...common}><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>;
  if (name === 'arrow') return <svg {...common}><path d="M4 12h16m-6-6 6 6-6 6"/></svg>;
  if (name === 'shield') return <svg {...common}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/></svg>;
  return null;
}

function LoginScreen({ onLogin, onContinueAsGuest }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const controllerRef = useRef(null);

  useEffect(() => () => controllerRef.current?.abort(), []);

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;
    setError('');
    if (!username.trim() || !password) {
      setError('Enter both your username and password.');
      return;
    }
    const controller = new AbortController();
    controllerRef.current = controller;
    setBusy(true);
    try {
      const response = await fetch(`${API_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ username: username.trim(), password }),
        signal: controller.signal,
      });
      const tokens = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(response.status === 401
          ? 'Incorrect username or password. Please try again.'
          : 'Sign-in failed. Please try again.');
      }
      if (!tokens.access_token || !tokens.refresh_token) {
        throw new Error('The login server did not return a complete session.');
      }
      onLogin({ ...tokens, username: username.trim() });
      setPassword('');
    } catch (err) {
      if (err.name !== 'AbortError') setError(err.message || 'Unable to sign in.');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <main className="page">
      <section className="info-panel" aria-label="About UMBC Stormwater Management">
        <div className="brand"><div className="brand-symbol">U</div><div><span className="brand-name">UMBC</span><span className="brand-sub">FACILITIES MANAGEMENT</span></div></div>
        <div className="hero-copy"><div className="eyebrow"><span className="eyebrow-dot"/> FIELD OPERATIONS PORTAL</div><h1>Smarter stormwater management starts here.</h1><p>One secure place to access campus stormwater facilities, inspections, and maintenance workflows.</p><div className="feature"><div className="feature-icon"><Icon name="shield" size={22}/></div><div><strong>Built for the field</strong><span>Designed for facility teams working across campus.</span></div></div></div>
        <div className="info-footer">UMBC • Stormwater Facility Management</div>
        <div className="decor decor-one" aria-hidden="true"/><div className="decor decor-two" aria-hidden="true"/>
      </section>
      <section className="form-panel">
        <div className="mobile-brand">UMBC <span> / Facilities Management</span></div>
        <div className="login-card">
          <>
            <div className="form-kicker">WELCOME BACK</div><h2>Sign in to your account</h2><p className="form-description">Enter your credentials to access the Stormwater Management portal.</p>
            <form onSubmit={handleSubmit} noValidate>
                <label htmlFor="username">Username</label>
                <input id="username" name="username" autoComplete="username" inputMode="text" placeholder="Enter your username" value={username} onChange={(event) => { setUsername(event.target.value); if (error) setError(''); }} disabled={busy} required />
                <div className="password-header"><label htmlFor="password">Password</label></div>
                <div className="password-field"><input id="password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Enter your password" value={password} onChange={(event) => { setPassword(event.target.value); if (error) setError(''); }} disabled={busy} required /><button type="button" className="visibility-button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}><Icon name={showPassword ? 'eye-off' : 'eye'} /></button></div>
                {error && <div className="error-box" role="alert">{error}</div>}
                <button className="primary-button" type="submit" disabled={busy}>{busy ? <><span className="spinner" aria-hidden="true"/> Signing in...</> : <>Sign in <Icon name="arrow" size={19}/></>}</button>
            </form>
            <div className="security-note"><Icon name="lock" size={16}/> Authorized UMBC Facilities Management personnel only.</div>
            <button type="button" className="guest-button" onClick={onContinueAsGuest}>Continue as guest</button>
          </>
        </div>
        <div className="form-footer">© {new Date().getFullYear()} UMBC Stormwater Facility Management</div>
      </section>
    </main>
  );
}


export default function App() {
  const [authSession, setAuthSession] = useState(readAuthSession);
  const [form, setForm] = useState(initialForm);
  const [activeStep, setActiveStep] = useState(0);
  const [previewUrl, setPreviewUrl] = useState("");
  const [pdfFilename, setPdfFilename] = useState("");
  const [loading, setLoading] = useState(false);
  const [boxSubmitting, setBoxSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const formRef = useRef(null);
  const pendingFocusField = useRef("");
  const formType = getFormType(form.FacilityType);
  const isVegetatedForm = formType === "vegetated";
  const finalStepIndex = isVegetatedForm ? 9 
  : formType == "pavement" ? 5 : 8;
  const stepCount = finalStepIndex + 1;

  function signOut() {
    sessionStorage.removeItem(AUTH_SESSION_KEY);
    setAuthSession(null);
  }

  function completeLogin(session) {
    sessionStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
    setAuthSession(session);
  }

  async function authenticatedFetch(path, options) {
    if (!authSession?.access_token) {
      throw new Error("Sign in with an account to use this feature.");
    }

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
    setActiveStep(0);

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
        DrainageArea: "",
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
      drainageArea: location.DrainageArea == null ? "" : String(location.DrainageArea),
      BMPNumber: location.BMPNumber == null ? "" : String(location.BMPNumber),
      siteAddress: String(location.latitude +", "+location.longitude),
      dateOfInspection: inspectionDate,
    }));
  }, []);

  function prepareRequestData() {
    const sharedData = Object.fromEntries(
      Object.keys(generalBMPForm).map((field) => [field, form[field]])
    );
    const variantData = Object.fromEntries(
      Object.entries(formFieldsByType[formType]).map(([field, initialValue]) => {
        const currentValue = form[field];
        const valueMatchesType = Array.isArray(initialValue)
          ? Array.isArray(currentValue)
          : typeof currentValue === typeof initialValue;

        return [field, valueMatchesType ? currentValue : initialValue];
      })
    );
    const requestData = {
      ...sharedData,
      ...variantData,
      formType,
      FacilityType: form.FacilityType,
      latitude: form.latitude ?? null,
      longitude: form.longitude ?? null,
    };

    for (const coordinate of ["latitude", "longitude"]) {
      if (requestData[coordinate] === "") {
        requestData[coordinate] = null;
      }
    }

    if (requestData.BMPNumber === "") {
      requestData.BMPNumber = null;
    }

    if (formType === "pavement") {
      requestData.preTreatmentVerification =
        typeof form.preTreatmentVerification === "string"
          ? form.preTreatmentVerification
          : "";
    }

    for (const field of ["verification", ...checkboxArrayFieldsByType[formType]]) {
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
    if (!isVegetatedForm) {
      setMessage("Box submission for this form has not been configured yet.");
      return;
    }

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

  if (!authSession?.access_token && authSession?.mode !== "guest") {
    return (
      <LoginScreen
        onLogin={completeLogin}
        onContinueAsGuest={() => completeLogin({ mode: "guest", username: "Guest" })}
      />
    );
  }

  const isGuest = authSession.mode === "guest";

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
        <span>{isGuest ? "Using guest access" : <>Signed in as <strong>{authSession.username}</strong></>}</span>
        <button type="button" onClick={signOut}>
          {isGuest ? "Exit guest access" : "Sign out"}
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
          <strong>Inspection Form:</strong> {formType === "other" ? "Green Roof" : formType}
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

          {/* veg specific form*/}
        </div>
        {isVegetatedForm ? (
          <>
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

          </>
        ) : (
          /*pavement form*/
          <>
          <div className={formType === "pavement" ? `step ${activeStep >= 1 && activeStep <= 4 ? "active" : ""}` : `step ${activeStep === 1 ? "active" : ""}`}>
            <h3>{formType === "pavement" ? "Pavement BMP Inspection" : "Green Roof Inspection"}</h3>
            <div className="form-variant-fields" data-form-type={formType}>
              {formType === "pavement" && (
                <>
              <div className={`step ${activeStep === 1 ? "active" : ""}`}>
              <div className="checkbox-group-label checkbox-list">
                <span className="checkbox-group-heading">Pavement</span>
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
                  <label htmlFor="stockpiles">Stockpiles:</label>
                  <input type="checkbox" name="drainageCheck" value="stockpiles" checked={form.drainageCheck.includes("stockpiles")} onChange={updateField} id="stockpiles" />
                  <input name="drainageCheckStockpiles" value={form.drainageCheckStockpiles} onChange={updateField} aria-label="Stockpiles details" />
                </div>
                <div className="checkbox-option">
                  <label htmlFor="bare-soil">Bare soil</label>
                  <input type="checkbox" name="drainageCheck" value="bare-soil" checked={form.drainageCheck.includes("bare-soil")} onChange={updateField} id="bare-soil" />
                </div>
                <div className="checkbox-option checkbox-option-with-detail">
                  <label htmlFor="chemicals">Chemicals, oil, etc.:</label>
                  <input type="checkbox" name="drainageCheck" value="chemicals" checked={form.drainageCheck.includes("chemicals")} onChange={updateField} id="chemicals" />
                  <input name="drainageCheckChemicals" value={form.drainageCheckChemicals} onChange={updateField} aria-label="Chemicals details" />
                </div>
                <div className="checkbox-option checkbox-option-with-detail">
                  <label htmlFor="other">Other:</label>
                  <input type="checkbox" name="drainageCheck" value="other" checked={form.drainageCheck.includes("other")} onChange={updateField} id="other" />
                  <input name="drainageCheckOther" value={form.drainageCheckOther} onChange={updateField} aria-label="Other pavement details" />
                </div>
                <div className="checkbox-option checkbox-option-with-detail">
                  <label htmlFor="run-on-ratio">Approximate ratio of “run-on” area to permeable:</label>
                  <input type="checkbox" name="drainageCheck" value="run-on-ratio" checked={form.drainageCheck.includes("run-on-ratio")} onChange={updateField} id="run-on-ratio" />
                  <input name="drainageRunOnRatio" value={form.drainageRunOnRatio} onChange={updateField} aria-label="Run-on area to permeable area ratio" />
                </div>
                <div className="checkbox-option">
                  <label htmlFor="asphalt">Asphalt</label>
                  <input type="checkbox" name="drainageCheck" value="asphalt" checked={form.drainageCheck.includes("asphalt")} onChange={updateField} id="asphalt" />
                </div>
                <div className="checkbox-option">
                  <label htmlFor="turf-landscaped">Turf/Landscaped areas</label>
                  <input type="checkbox" name="drainageCheck" value="turf-landscaped" checked={form.drainageCheck.includes("turf-landscaped")} onChange={updateField} id="turf-landscaped" />
                </div>
              </div>

                <label>
                  Observations
                  <input name="drainageComments" value={form.drainageComments} onChange={updateField} />
                </label>

                <div className="checkbox-group-label checkbox-list">
                  <span className="checkbox-group-subheading">Verification</span>
                  <div className="checkbox-option">
                    <label htmlFor="drainage-verification">Drainage area conforms to plan?</label>
                    <input type="checkbox" name="drainageVerification" value="conforms-to-plan" checked={form.drainageVerification.includes("conforms-to-plan")} onChange={updateField} id="drainage-verification" />
                  </div>
                </div>
              </div>
              
              <div className={`step ${activeStep === 2 ? "active" : ""}`}>
                <div className="checkbox-group-label checkbox-list">
                  <span className="checkbox-group-heading">Pre-treatment for run-on areas</span>
                  <span className="checkbox-group-subheading">Practices present</span>
                  <div className="checkbox-option">
                    <label htmlFor="gravel">Gravel/Stone Diaphragm</label>
                    <input type="checkbox" name="preTreatment" value="gravel" checked={form.preTreatment.includes("gravel")} onChange={updateField} id="gravel" />
                  </div>
                  <div className="checkbox-option">
                    <label htmlFor="pre-treatment-other">Other</label>
                    <input type="checkbox" name="preTreatment" value="other" checked={form.preTreatment.includes("other")} onChange={updateField} id="pre-treatment-other" />
                  </div>
                  <div className="checkbox-option">
                    <label htmlFor="pre-treatment-none">None</label>
                    <input type="checkbox" name="preTreatment" value="none" checked={form.preTreatment.includes("none")} onChange={updateField} id="pre-treatment-none" />
                  </div>
                </div>

                <div className="checkbox-group-label checkbox-list">
                  <span className="checkbox-group-subheading">Check for</span>
                  <div className="checkbox-option">
                    <label htmlFor="pre-treatment-sediment">Full of sediment: needs clean-out</label>
                    <input type="checkbox" name="preTreatmentCheck" value="sediment" checked={form.preTreatmentCheck.includes("sediment")} onChange={updateField} id="pre-treatment-sediment" />
                  </div>
                  <div className="checkbox-option">
                    <label htmlFor="pre-treatment-erosion">Erosion</label>
                    <input type="checkbox" name="preTreatmentCheck" value="erosion" checked={form.preTreatmentCheck.includes("erosion")} onChange={updateField} id="pre-treatment-erosion" />
                  </div>
                  <div className="checkbox-option">
                    <label htmlFor="pre-treatment-standing-water">Holding water</label>
                    <input type="checkbox" name="preTreatmentCheck" value="standing-water" checked={form.preTreatmentCheck.includes("standing-water")} onChange={updateField} id="pre-treatment-standing-water" />
                  </div>
                  <div className="checkbox-option">
                    <label htmlFor="pre-treatment-flow">Flow by-passes pre-treatment</label>
                    <input type="checkbox" name="preTreatmentCheck" value="flow" checked={form.preTreatmentCheck.includes("flow")} onChange={updateField} id="pre-treatment-flow" />
                  </div>
                  <div className="checkbox-option">
                    <label htmlFor="pre-treatment-check-other">Other</label>
                    <input type="checkbox" name="preTreatmentCheck" value="other" checked={form.preTreatmentCheck.includes("other")} onChange={updateField} id="pre-treatment-check-other" />
                  </div>
                </div>

                <label>
                  Observations
                  <input name="preTreatmentComments" value={form.preTreatmentComments} onChange={updateField} />
                </label>
              </div>

              <div className={`step ${activeStep === 3 ? "active" : ""}`}>
                <div className="checkbox-group-label checkbox-list">
                  <span className="checkbox-group-heading">Permeable Surface</span>
                  <div className="checkbox-option">
                    <label htmlFor="PICP">PICP</label>
                    <input type="checkbox" name="permableSurface" value="PICP" checked={form.permableSurface.includes("PICP")} onChange={updateField} id="PICP" />
                  </div>
                  <div className="checkbox-option">
                    <label htmlFor="GridPavers">Grid Pavers</label>
                    <input type="checkbox" name="permableSurface" value="GridPavers" checked={form.permableSurface.includes("GridPavers")} onChange={updateField} id="GridPavers" />
                  </div>
                  <div className="checkbox-option">
                    <label htmlFor="PermeableAsphalt">Permeable Asphalt</label>
                    <input type="checkbox" name="permableSurface" value="PermeableAsphalt" checked={form.permableSurface.includes("PermeableAsphalt")} onChange={updateField} id="PermeableAsphalt" />
                  </div>
                  <div className="checkbox-option">
                    <label htmlFor="PermeableConcrete">Permeable Concrete</label>
                    <input type="checkbox" name="permableSurface" value="PermeableConcrete" checked={form.permableSurface.includes("PermeableConcrete")} onChange={updateField} id="PermeableConcrete" />
                  </div>
                  <div className="checkbox-option checkbox-option-with-detail">
                    <label htmlFor="permeable-surface-other">Other</label>
                    <input type="checkbox" name="permableSurface" value="other" checked={form.permableSurface.includes("other")} onChange={updateField} id="permeable-surface-other" />
                    <input name="permableSurfaceOther" value={form.permableSurfaceOther} onChange={updateField} aria-label="Other permeable surface details" />
                  </div>
                </div>

                <div className="checkbox-group-label checkbox-list">
                  <span className="checkbox-group-subheading">Check for</span>
                  <div className="checkbox-option">
                    <label htmlFor="SedimentAccumulation">Sediment Accumulation</label>
                    <input type="checkbox" name="permableSurfaceCheck" value="SedimentAccumulation" checked={form.permableSurfaceCheck.includes("SedimentAccumulation")} onChange={updateField} id="SedimentAccumulation" />
                  </div>
                  <div className="checkbox-option">
                    <label htmlFor="Weeds">Grass/Weeds growing</label>
                    <input type="checkbox" name="permableSurfaceCheck" value="Weeds" checked={form.permableSurfaceCheck.includes("Weeds")} onChange={updateField} id="Weeds" />
                  </div>
                  <div className="checkbox-option">
                    <label htmlFor="StandingWater">Standing Water</label>
                    <input type="checkbox" name="permableSurfaceCheck" value="StandingWater" checked={form.permableSurfaceCheck.includes("StandingWater")} onChange={updateField} id="StandingWater" />
                  </div>
                  <div className="checkbox-option">
                    <label htmlFor="SinkHoles">Sink Holes</label>
                    <input type="checkbox" name="permableSurfaceCheck" value="SinkHoles" checked={form.permableSurfaceCheck.includes("SinkHoles")} onChange={updateField} id="SinkHoles" />
                  </div>
                  <div className="checkbox-option">
                    <label htmlFor="Staining">Staining</label>
                    <input type="checkbox" name="permableSurfaceCheck" value="Staining" checked={form.permableSurfaceCheck.includes("Staining")} onChange={updateField} id="Staining" />
                  </div>
                  <div className="checkbox-option">
                    <label htmlFor="Deterioration">Deterioration of Surface Material</label>
                    <input type="checkbox" name="permableSurfaceCheck" value="Deterioration" checked={form.permableSurfaceCheck.includes("Deterioration")} onChange={updateField} id="Deterioration" />
                  </div>
                  <div className="checkbox-option">
                    <label htmlFor="StructualProblem">Structural Problem</label>
                    <input type="checkbox" name="permableSurfaceCheck" value="StructualProblem" checked={form.permableSurfaceCheck.includes("StructualProblem")} onChange={updateField} id="StructualProblem" />
                  </div>
                  <div className="checkbox-option checkbox-option-with-detail">
                    <label htmlFor="permeable-check-other">Other</label>
                    <input type="checkbox" name="permableSurfaceCheck" value="other" checked={form.permableSurfaceCheck.includes("other")} onChange={updateField} id="permeable-check-other" />
                    <input name="permableSurfaceCheckOther" value={form.permableSurfaceCheckOther} onChange={updateField} aria-label="Other permeable surface check details" />
                  </div>
                </div>

                <label>
                  Observations
                  <input name="permableSurfaceComments" value={form.permableSurfaceComments} onChange={updateField} />
                </label>
                <div className="checkbox-group-label checkbox-list">
                  <span className="checkbox-group-subheading">Verification</span>
                  <div className="checkbox-option">
                    <label htmlFor="permable-surface-verification">Permeable surface conforms to plan?</label>
                    <input type="checkbox" name="permableSurfaceVerification" value="conforms-to-plan" checked={form.permableSurfaceVerification.includes("conforms-to-plan")} onChange={updateField} id="permable-surface-verification" />
                  </div>
                </div>
                <label>
                  If different from plan, note how it is different
                  <input name="permableSurfaceVerificationDetails" value={form.permableSurfaceVerificationDetails} onChange={updateField} />
                </label>
              </div>

                <div className={`step ${activeStep === 4 ? "active" : ""}`}>
                <div className="checkbox-group-label checkbox-list">
                  <span className="checkbox-group-heading">Overflow/Outlet</span>
                  <div className="checkbox-option">
                    <label htmlFor="Underdrain-s">Underdrain(s)</label>
                    <input type="checkbox" name="overflow" value="Underdrain(s)" checked={form.overflow.includes("Underdrain(s)")} onChange={updateField} id="Underdrain-s" />
                  </div>
                  <div className="checkbox-option">
                    <label htmlFor="OverFlow">Overflow inlet at curb</label>
                    <input type="checkbox" name="overflow" value="OverFlow" checked={form.overflow.includes("OverFlow")} onChange={updateField} id="OverFlow" />
                  </div>
                  <div className="checkbox-option checkbox-option-with-detail">
                    <label htmlFor="overflow-other">Other</label>
                    <input type="checkbox" name="overflow" value="Other" checked={form.overflow.includes("Other")} onChange={updateField} id="overflow-other" />
                    <input name="overflowOther" value={form.overflowOther} onChange={updateField} aria-label="Other overflow/outlet details" />
                  </div>
                </div>

                <div className="checkbox-group-label checkbox-list">
                  <span className="checkbox-group-subheading">Check for</span>
                  <div className="checkbox-option">
                    <label htmlFor="Obstruction">Obstruction/Clogging</label>
                    <input type="checkbox" name="overflowCheck" value="Obstruction" checked={form.overflowCheck.includes("Obstruction")} onChange={updateField} id="Obstruction" />
                  </div>
                  <div className="checkbox-option">
                    <label htmlFor="Bypassing">Flow by-passing pavement surface</label>
                    <input type="checkbox" name="overflowCheck" value="Bypassing" checked={form.overflowCheck.includes("Bypassing")} onChange={updateField} id="Bypassing" />
                  </div>
                  <div className="checkbox-option">
                    <label htmlFor="NotHighEnough">Not high enough to create storage on pavement surface</label>
                    <input type="checkbox" name="overflowCheck" value="NotHighEnough" checked={form.overflowCheck.includes("NotHighEnough")} onChange={updateField} id="NotHighEnough" />
                  </div>
                  <div className="checkbox-option">
                    <label htmlFor="Erosion">Erosion</label>
                    <input type="checkbox" name="overflowCheck" value="Erosion" checked={form.overflowCheck.includes("Erosion")} onChange={updateField} id="Erosion" />
                  </div>
                  <div className="checkbox-option">
                    <label htmlFor="StructualProblem">Structural Problem</label>
                    <input type="checkbox" name="overflowCheck" value="StructualProblem" checked={form.overflowCheck.includes("StructualProblem")} onChange={updateField} id="StructualProblem" />
                  </div>
                  <div className="checkbox-option checkbox-option-with-detail">
                    <label htmlFor="overflow-check-other">Other</label>
                    <input type="checkbox" name="overflowCheck" value="other" checked={form.overflowCheck.includes("other")} onChange={updateField} id="overflow-check-other" />
                    <input name="overflowCheckOther" value={form.overflowCheckOther} onChange={updateField} aria-label="Other overflow/outlet check details" />
                  </div>
                </div>
                </div>
                </>
              )}
              {formType === "other" && (
                /*Other form*/
                <>
                  <div className="checkbox-group-label checkbox-list">
                    <span className="checkbox-group-heading">Roof Area/Gutters</span>
                    <span className="checkbox-group-subheading">Check for</span>
                    <div className="checkbox-option">
                      <label htmlFor="roof-overhanging-branches">Overhanging branches</label>
                      <input type="checkbox" name="roofareaCheck" value="overhanging-branches" checked={form.roofareaCheck.includes("overhanging-branches")} onChange={updateField} id="roof-overhanging-branches" />
                    </div>
                    <div className="checkbox-option">
                      <label htmlFor="roof-excessive-debris">Excessive debris</label>
                      <input type="checkbox" name="roofareaCheck" value="excessive-debris" checked={form.roofareaCheck.includes("excessive-debris")} onChange={updateField} id="roof-excessive-debris" />
                    </div>
                    <div className="checkbox-option checkbox-option-with-detail">
                      <label htmlFor="roof-other">Other</label>
                      <input type="checkbox" name="roofareaCheck" value="other" checked={form.roofareaCheck.includes("other")} onChange={updateField} id="roof-other" />
                      <input name="roofareaCheckOther" value={form.roofareaCheckOther} onChange={updateField} aria-label="Other roof area or gutter details" />
                    </div>
                  </div>
                  <label>
                    Observations
                    <input name="roofareaComments" value={form.roofareaComments} onChange={updateField} />
                  </label>
                  <div className="checkbox-group-label checkbox-list">
                    <span className="checkbox-option checkbox-option-with-detail">
                      <label htmlFor="roof-area-conforms">Contributing roof area conforms to plan?</label>
                      <input type="checkbox" name="roofareaVerification" value="conforms-to-plan" checked={form.roofareaVerification.includes("conforms-to-plan")} onChange={updateField} id="roof-area-conforms" />
                    </span>
                    <label htmlFor="roof-area-difference">If different from plan, note how it is different:</label>
                    <input id="roof-area-difference" name="roofareaVerificationDetails" value={form.roofareaVerificationDetails} onChange={updateField} />
                  </div>
                </>
              )}
            </div>
          </div>
          {formType !== "pavement" && (
          <div className={`step ${activeStep === 2 ? "active" : ""}`}>
            <h3>Pre-Treatment</h3>
            <div className="checkbox-group-label checkbox-list">
              <span className="checkbox-group-heading">Pre-Treatment Practices</span>
              {[
                ["Forebay", "Forebay"],
                ["GrassFilterStrip", "Grass filter strip"],
                ["GrassChannel", "Grass channel"],
                ["StonePad", "Stone pad"],
                ["Other", "Other"],
                ["none", "None"],
              ].map(([value, label]) => (
                <div className={`checkbox-option${value === "Other" ? " checkbox-option-with-detail" : ""}`} key={value}>
                  <label htmlFor={`pre-treatment-${value}`}>{label}</label>
                  <input
                    type="checkbox"
                    name="preTreatment"
                    value={value}
                    checked={form.preTreatment.includes(value)}
                    onChange={updateField}
                    id={`pre-treatment-${value}`}
                  />
                  {value === "Other" && (
                    <input
                      name="preTreatmentOther"
                      value={form.preTreatmentOther}
                      onChange={updateField}
                      aria-label="Other pre-treatment practice"
                    />
                  )}
                </div>
              ))}
            </div>
            <div className="checkbox-group-label checkbox-list">
              <span className="checkbox-group-subheading">Check for</span>
              {[
                ["sediment", "Sediment"],
                ["erosion", "Erosion"],
                ["water", "Standing water"],
                ["flow", "Flow blockage"],
                ["other", "Other"],
              ].map(([value, label]) => (
                <div className="checkbox-option" key={value}>
                  <label htmlFor={`pre-treatment-check-${value}`}>{label}</label>
                  <input
                    type="checkbox"
                    name="preTreatmentCheck"
                    value={value}
                    checked={form.preTreatmentCheck.includes(value)}
                    onChange={updateField}
                    id={`pre-treatment-check-${value}`}
                  />
                </div>
              ))}
            </div>
            <label>
              Observations
              <input name="preTreatmentComments" value={form.preTreatmentComments} onChange={updateField} />
            </label>
          </div>
          )}
          </>
        )}

        <div className={`step ${activeStep === finalStepIndex ? "active" : ""}`}>

            <label>
              Other
              <input name="other" value={form.other} onChange={updateField} />
            </label>

            {/*This is what should be in the email?*/}
            <label>
              Issues to Refer to Higher Authority
              <input name="issues" value={form.issues} onChange={updateField} />
            </label>

            <div className="checkbox-group-label checkbox-list">
              <span className="checkbox-group-heading">Verification</span>
              <div className="checkbox-option">
                <label htmlFor="functioningProperly">BMP is functioning properly and as designed for pollutant removal</label>
                <input type="checkbox" name="verification" value="functioningProperly" checked={form.verification.includes("functioningProperly")} onChange={updateField} id="functioningProperly" />
              </div>
              <div className="checkbox-option checkbox-option-with-detail">
                <label htmlFor="requiresMaintenance">BMP requires corrective or preventative maintenance or rehabilitation to maintain its function for pollutant removal. Actions to be completed within one year:</label>
                <input type="checkbox" name="verification" value="requiresMaintenance" checked={form.verification.includes("requiresMaintenance")} onChange={updateField} id="requiresMaintenance" />
                <input name="verificationDetails" value={form.verificationDetails} onChange={updateField} aria-label="Actions to be completed within one year" />
              </div>
              <div className="checkbox-option">
                <label htmlFor="downgrade">BMP recommended to be downgraded for pollutant removal</label>
                <input type="checkbox" name="verification" value="downgrade" checked={form.verification.includes("downgrade")} onChange={updateField} id="downgrade" />
              </div>
            </div>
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
          <button type="submit" disabled={loading || isGuest}>
            {loading ? "Generating..." : "Generate PDF Preview"}
          </button>

          <button type="button" onClick={submitToBox} disabled={loading || boxSubmitting || isGuest}>
            {boxSubmitting ? "Uploading..." : "Submit to Box"}
          </button>
        </div>
        {isGuest && (
          <p className="guest-access-note">
            Sign in with an account to generate PDF previews or submit inspections to Box.
          </p>
        )}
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

