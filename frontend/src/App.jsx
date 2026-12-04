import { useCallback, useEffect, useRef, useState } from "react";
import ArcgisMapPicker from "../components/ArcGISMapPicker.jsx";
import "./App.css";
import logo from '../components/UMBClogo.png'

const API_URL = (import.meta.env.VITE_API_BASE_URL || "http://localhost:8000").replace(/\/$/, "");
const AUTH_SESSION_KEY = "stormwater-auth-session";
const INSPECTION_DRAFT_KEY = "stormwater-inspection-draft";
const BOX_FOLDER_KEY = "stormwater-box-folder-id";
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

  if (normalizedType === "green roof" || normalizedType == "NonRooftop Disconnection") {
    return "other";
  }

  return "vegetated";
}

function readStoredDraft() {
  try {
    const savedDraft = JSON.parse(sessionStorage.getItem(INSPECTION_DRAFT_KEY) || "null");
    return savedDraft && typeof savedDraft === "object"
      ? { ...initialForm, ...savedDraft }
      : initialForm;
  } catch {
    return initialForm;
  }
}

function readStoredBoxFolderId() {
  return sessionStorage.getItem(BOX_FOLDER_KEY) || "432708652363";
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

function VerificationField({
  name,
  checkedValues,
  checkboxValue,
  checkboxLabel,
  textName,
  textValue,
  textLabel,
  onChange,
}) {
  const checkboxId = `${name}-${checkboxValue}`;

  return (
    <div className="verification-field">
      <div className="checkbox-option">
        <label htmlFor={checkboxId}>{checkboxLabel}</label>
        <input
          id={checkboxId}
          type="checkbox"
          name={name}
          value={checkboxValue}
          checked={checkedValues.includes(checkboxValue)}
          onChange={onChange}
        />
      </div>
      <label className="verification-details">
        {textLabel}
        <input name={textName} value={textValue} onChange={onChange} />
      </label>
    </div>
  );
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
  PhotoNum: 0,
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
  inletsVerificationCheck: [],

  preTreatment: [],
  preTreatmentOther: "",
  preTreatmentCheck: [],
  preTreatmentCheckOther: "",
  preTreatmentComments: "",
  preTreatmentVerification: "",
  preTreatmentVerificationCheck: [],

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
  sideSlopesVerificationCheck: [],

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
  outletsVerificationCheck: [],
};

//pavement particular form
const pavementBMPForm = {
  drainageCheck: [],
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
  preTreatmentVerificationCheck: [],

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
  overflowVerificationCheck: [],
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
  plumbingVerificationCheck: [],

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
  structuralVerificationCheck: [],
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
  "inletsVerificationCheck",
  "preTreatment",
  "preTreatmentCheck",
  "preTreatmentVerificationCheck",
  "treatmentCheck",
  "surfaceArea",
  "surfaceAreaCheck",
  "surfaceAreaVerification",
  "soilMedia",
  "soilMediaCheck",
  "soilMediaVerification",
  "sideSlopesCheck",
  "sideSlopesVerificationCheck",
  "vegetation",
  "vegetationCheck",
  "vegetationVerification",
  "outlets",
  "outletsCheck",
  "outletsVerificationCheck",
  ],

  pavement: [
    "drainageCheck",
    "drainageVerification",
    "preTreatment",
    "preTreatmentCheck",
    "preTreatmentVerificationCheck",
    "permableSurface",
    "permableSurfaceCheck",
    "permableSurfaceVerification",
    "overflow",
    "overflowCheck",
    "overflowVerificationCheck"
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
    "plumbingVerificationCheck",
    "overflow",
    "overflowCheck",
    "overflowVerification",
    "vegRoofType",
    "vegRoofTypeVerification",
    "vegCheck",
    "vegVerification",
    "structual",
    "structuralCheck",
    "structuralVerificationCheck"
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
    <main className="login-shell">
      <div className="login-layout">
      <section className="login-brand-panel" aria-label="About UMBC Stormwater Management">
        <div className="login-logo-wrap"><img src={logo} alt="UMBC" /></div>
        <p className="login-kicker">FIELD OPERATIONS PORTAL</p>
        <h1>Stormwater Facility Inspection</h1>
        <div className="login-rule" aria-hidden="true" />
        <p className="login-brand-caption">Campus stormwater facilities, inspections, and maintenance workflows.</p>
      </section>
      <section className="login-form-panel" aria-label="Sign in">
        <div className="login-card">
          <>
            <p className="login-kicker">WELCOME BACK</p><h2>Sign in to your account</h2><p className="login-description">Enter your credentials to access the Stormwater Management portal.</p>
            <form className="login-form" onSubmit={handleSubmit} noValidate>
                <label htmlFor="username">Username</label>
                <input id="username" name="username" autoComplete="username" inputMode="text" placeholder="Enter your username" value={username} onChange={(event) => { setUsername(event.target.value); if (error) setError(''); }} disabled={busy} required />
                <div className="password-header"><label htmlFor="password">Password</label></div>
                <div className="password-control"><input id="password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Enter your password" value={password} onChange={(event) => { setPassword(event.target.value); if (error) setError(''); }} disabled={busy} required /><button type="button" className="password-toggle" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}>{showPassword ? 'Hide' : 'Show'}</button></div>
                {error && <div className="login-error" role="alert">{error}</div>}
                <button className="login-submit" type="submit" disabled={busy}>{busy ? <><span className="spinner" aria-hidden="true"/> Signing in...</> : <>Sign in <Icon name="arrow" size={19}/></>}</button>
            </form>
            <button type="button" className="login-guest" onClick={onContinueAsGuest}>Continue as guest</button>
            <p className="login-prototype-note">Authorized UMBC Facilities Management personnel only.</p>
          </>
        </div>
      </section>
      </div>
    </main>
  );
}


export default function App() {
  const [authSession, setAuthSession] = useState(readAuthSession);
  const [form, setForm] = useState(readStoredDraft);
  const [activeStep, setActiveStep] = useState(0);
  const [previewUrl, setPreviewUrl] = useState("");
  const [pdfFilename, setPdfFilename] = useState("");
  const [loading, setLoading] = useState(false);
  const [boxSubmitting, setBoxSubmitting] = useState(false);
  const [boxConnected, setBoxConnected] = useState(false);
  const [boxConnecting, setBoxConnecting] = useState(false);
  const [boxFolderId, setBoxFolderId] = useState(readStoredBoxFolderId);
  const [message, setMessage] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [photos, setPhotos] = useState([]);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const formRef = useRef(null);
  const videoRef = useRef(null);
  const cameraStreamRef = useRef(null);
  const pendingFocusField = useRef("");
  const formType = getFormType(form.FacilityType);
  const isVegetatedForm = formType === "vegetated";
  const isPavementForm = formType === "pavement";
  const finalStepIndex = formType === "pavement" ? 5 : 9;
  const stepCount = finalStepIndex + 1;

  useEffect(() => {
    localStorage.removeItem(INSPECTION_DRAFT_KEY);
    localStorage.removeItem(BOX_FOLDER_KEY);
  }, []);

  useEffect(() => {
    sessionStorage.setItem(INSPECTION_DRAFT_KEY, JSON.stringify(form));
  }, [form]);

  useEffect(() => {
    sessionStorage.setItem(BOX_FOLDER_KEY, boxFolderId);
  }, [boxFolderId]);

  useEffect(() => {
    if (!authSession?.username || authSession.mode === "guest") {
      return;
    }

    setForm((current) => ({
      ...current,
      InspectorVerification: authSession.username,
    }));
  }, [authSession?.username, authSession?.mode]);

  useEffect(() => {
    if (cameraActive && videoRef.current && cameraStreamRef.current) {
      videoRef.current.srcObject = cameraStreamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [cameraActive]);

  useEffect(() => {
    if (!authSession?.access_token) {
      return;
    }

    authenticatedFetch("/box/status")
      .then((response) => response.json())
      .then((result) => setBoxConnected(Boolean(result.connected)))
      .catch(() => setBoxConnected(false));

    const boxResult = new URLSearchParams(window.location.search);
    const code = boxResult.get("code");
    const state = boxResult.get("state");

    if (window.location.pathname === "/box/callback" && boxResult.get("error")) {
      setMessage(`Box connection failed: ${boxResult.get("error_description") || boxResult.get("error")}`);
      window.history.replaceState({}, "", `/${window.location.hash}`);
    } else if (window.location.pathname === "/box/callback" && code && state) {
      authenticatedFetch("/box/callback/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, state }),
      })
        .then(async (response) => {
          const result = await response.json().catch(() => ({}));
          if (!response.ok) {
            throw new Error(result.detail || "Unable to complete the Box connection.");
          }
          setBoxConnected(true);
          setMessage("Box account connected.");
        })
        .catch((error) => setMessage(`Box connection failed: ${error.message}`))
        .finally(() => {
          window.history.replaceState({}, "", `/${window.location.hash}`);
        });
    } else if (boxResult.get("box") === "connected") {
      setBoxConnected(true);
      setMessage("Box account connected.");
      window.history.replaceState({}, "", window.location.pathname + window.location.hash);
    } else if (boxResult.get("box") === "error") {
      setMessage(`Box connection failed: ${boxResult.get("reason") || "Authorization was not completed."}`);
      window.history.replaceState({}, "", window.location.pathname + window.location.hash);
    }
  }, [authSession]);

  useEffect(() => () => {
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  async function startCamera() {
    setCameraError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera access is not available in this browser.");
      return;
    }

    try {
      cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
      cameraStreamRef.current = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" } },
      });
      setCameraActive(true);
    } catch {
      setCameraError("Unable to access the camera. Check your browser permissions.");
    }
  }

  function stopCamera() {
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
    cameraStreamRef.current = null;
    setCameraActive(false);
  }

  function capturePhoto() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setCameraError("The camera is still starting. Try again in a moment.");
      return;
    }

    const scale = Math.min(1, 1600 / video.videoWidth, 1200 / video.videoHeight);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const context = canvas.getContext("2d");
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    setPhotos((current) => [...current, canvas.toDataURL("image/jpeg", 0.82)]);
    setCameraError("");
  }

  function signOut() {
    stopCamera();
    sessionStorage.removeItem(AUTH_SESSION_KEY);
    resetInspectionSession();
    setAuthSession(null);
  }

  function resetInspectionSession() {
    sessionStorage.removeItem(INSPECTION_DRAFT_KEY);
    sessionStorage.removeItem(BOX_FOLDER_KEY);
    setForm(initialForm);
    setActiveStep(0);
    setPreviewUrl((currentUrl) => {
      if (currentUrl) {
        URL.revokeObjectURL(currentUrl);
      }
      return "";
    });
    setPdfFilename("");
    setLoading(false);
    setBoxSubmitting(false);
    setBoxConnected(false);
    setBoxConnecting(false);
    setBoxFolderId("432708652363");
    setMessage("");
    setFieldErrors({});
    setPhotos([]);
    setCameraError("");
  }

  function completeLogin(session) {
    resetInspectionSession();
    sessionStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
    setAuthSession(session);
  }

  async function authenticatedFetch(path, options = {}) {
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
      if (name === "verification") {
        setFieldErrors((current) => {
          if (!current.verification) {
            return current;
          }

          const next = { ...current };
          delete next.verification;
          return next;
        });
      }

      if (name === "present") {
        setForm((current) => ({ ...current, present: checked }));
        return;
      }

      const option = event.target.id || value;
      if (name === "verification") {
        setForm((current) => {
          const selected = Array.isArray(current.verification)
            ? current.verification
            : [];
          return {
            ...current,
            verification: checked
              ? [option]
              : selected.filter((item) => item !== option),
          };
        });
        return;
      }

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
      siteAddress: "1000 Hilltop Cir Baltimore, MD 21250 United States",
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
      PhotoNum: photos.length,
    };

    if (requestData.BMPNumber === "") {
      requestData.BMPNumber = null;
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
    setMessage("");
    setFieldErrors({});

    const requestData = prepareRequestData();
    if (requestData.verification.length === 0) {
      setFieldErrors({
        verification: "please select if the BMP is functioning or requires maintenance on the last section of the inspection form",
      });
      focusField("verification");
      return;
    }

    setLoading(true);

    try {
      const requestDataWithPhotos = { ...requestData, photos };

      const response = await authenticatedFetch("/fill-pdf", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(requestDataWithPhotos),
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

  async function connectBox() {
    setBoxConnecting(true);
    setMessage("");

    try {
      const response = await authenticatedFetch("/box/authorize");
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.detail || "Unable to start Box authorization.");
      }
      window.location.assign(result.url);
    } catch (error) {
      setMessage(error.message);
      setBoxConnecting(false);
    }
  }

  async function disconnectBox() {
    setBoxConnecting(true);
    setMessage("");

    try {
      const response = await authenticatedFetch("/box/connection", { method: "DELETE" });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.detail || "Unable to disconnect Box.");
      }
      setBoxConnected(false);
      setMessage("Box account disconnected.");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBoxConnecting(false);
    }
  }

  async function submitToBox() {
    const requestData = prepareRequestData();
    const requiresMaintenance = Array.isArray(requestData.verification)
      && requestData.verification.includes("requiresMaintenance");

    if (requiresMaintenance) {
      const confirmed = window.confirm(
        `BMP has been flagged for maintenance.\n\n` +
        `Continue and enter the maintenance issue for work control before sending the form to Box.`
      );

      if (!confirmed) {
        setMessage("Box submission canceled.");
        return;
      }

      const maintenanceIssue = window.prompt(
        "Enter the maintenance issue that will be sent to work control:",
        requestData.verificationDetails?.trim() || "",
      );

      if (maintenanceIssue === null) {
        setMessage("Box submission canceled.");
        return;
      }

      const trimmedMaintenanceIssue = maintenanceIssue.trim();
      if (!trimmedMaintenanceIssue) {
        setMessage("A maintenance issue is required before submitting to Box.");
        return;
      }

      requestData.verificationDetails = trimmedMaintenanceIssue;
      setForm((current) => ({
        ...current,
        verificationDetails: trimmedMaintenanceIssue,
      }));
    } else if (!window.confirm("Are you sure you want to submit?")) {
      setMessage("Box submission canceled.");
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
        body: JSON.stringify({ ...requestData, photos, boxFolderId }),
      });
      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(result.detail || "Unable to upload the PDF to Box.");
      }

      if (result.emailSent) {
        setMessage(`${result.name} uploaded to Box and the maintenance email was sent.`);
      } else if (result.emailError) {
        setMessage(`${result.name} uploaded to Box. ${result.emailError}`);
      } else {
        setMessage(`${result.name} uploaded to Box.`);
      }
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
          />
        </label>

        
        <div className="photo-capture">
            {cameraActive && <video ref={videoRef} autoPlay playsInline aria-label="Camera preview" />}
            <div className="photo-capture-controls">
              {cameraActive ? (
                <>
                  <button type="button" onClick={capturePhoto} disabled={photos.length >= 20}>Capture photo</button>
                  <button type="button" onClick={stopCamera}>Stop camera</button>
                </>
              ) : (
                <button type="button" onClick={startCamera}>Open camera</button>
              )}
              <span>{photos.length} photo{photos.length === 1 ? "" : "s"} captured</span>
            </div>
            {cameraError && <p className="field-error" role="alert">{cameraError}</p>}
            {photos.length > 0 && (
              <div className="photo-capture-previews">
                {photos.map((photo, index) => (
                  <figure key={`${index}-${photo.slice(-16)}`}>
                    <img src={photo} alt={`Captured inspection photo ${index + 1}`} />
                    <button type="button" onClick={() => setPhotos((current) => current.filter((_, photoIndex) => photoIndex !== index))} aria-label={`Remove photo ${index + 1}`}>
                      Remove
                    </button>
                  </figure>
                ))}
              </div>
            )}
        </div>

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

            <VerificationField
              name="drainageVerification"
              checkedValues={form.drainageVerification}
              checkboxValue="conforms-to-plan"
              checkboxLabel="Drainage area conforms to plan?"
              textName="drainageVerificationDetails"
              textValue={form.drainageVerificationDetails}
              textLabel="If different from plan, describe:"
              onChange={updateField}
            />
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
              <input name="inletsComments" value={form.inletsComments} onChange={updateField} />
            </label>
            <VerificationField
              name="inletsVerificationCheck"
              checkedValues={form.inletsVerificationCheck}
              checkboxValue="conforms-to-plan"
              checkboxLabel="Inlets conform to plan?"
              textName="inletsVerification"
              textValue={form.inletsVerification}
              textLabel="If different from plan, describe:"
              onChange={updateField}
            />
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

            <VerificationField
              name="preTreatmentVerificationCheck"
              checkedValues={form.preTreatmentVerificationCheck}
              checkboxValue="functioning"
              checkboxLabel="Pre-treatment is present and functioning?"
              textName="preTreatmentVerification"
              textValue={form.preTreatmentVerification}
              textLabel="If not, describe:"
              onChange={updateField}
            />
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

            <VerificationField
              name="surfaceAreaVerification"
              checkedValues={form.surfaceAreaVerification}
              checkboxValue="surface-area"
              checkboxLabel="Surface area conforms to plan?"
              textName="surfaceAreaVerificationDetails1"
              textValue={form.surfaceAreaVerificationDetails1}
              textLabel="If different from plan, describe:"
              onChange={updateField}
            />
            <VerificationField
              name="surfaceAreaVerification"
              checkedValues={form.surfaceAreaVerification}
              checkboxValue="pond-depth"
              checkboxLabel="Ponding depth conforms to plan?"
              textName="surfaceAreaVerificationDetails2"
              textValue={form.surfaceAreaVerificationDetails2}
              textLabel="If different from plan, describe:"
              onChange={updateField}
            />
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

            <VerificationField
              name="soilMediaVerification"
              checkedValues={form.soilMediaVerification}
              checkboxValue="conforms-to-plan"
              checkboxLabel="Soil media appears to conform to plan?"
              textName="soilMediaVerificationDetails"
              textValue={form.soilMediaVerificationDetails}
              textLabel="If different from plan, describe:"
              onChange={updateField}
            />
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

        <VerificationField
          name="sideSlopesVerificationCheck"
          checkedValues={form.sideSlopesVerificationCheck}
          checkboxValue="stable"
          checkboxLabel="Side slopes are stable?"
          textName="sideSlopesVerification"
          textValue={form.sideSlopesVerification}
          textLabel="If unstable, describe:"
          onChange={updateField}
        />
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

            <VerificationField
              name="vegetationVerification"
              checkedValues={form.vegetationVerification}
              checkboxValue="conforms-to-plan"
              checkboxLabel="Vegetation conforms to plan or has adequate cover?"
              textName="vegetationVerificationDetails"
              textValue={form.vegetationVerificationDetails}
              textLabel="If different from plan, describe:"
              onChange={updateField}
            />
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

            <VerificationField
              name="outletsVerificationCheck"
              checkedValues={form.outletsVerificationCheck}
              checkboxValue="conforms-to-plan"
              checkboxLabel="Outlets conform to plan and function properly?"
              textName="outletsVerification"
              textValue={form.outletsVerification}
              textLabel="If different from plan or not functioning, describe:"
              onChange={updateField}
            />
        </div>

          </>
        ) : isPavementForm ?(
          <>
          {/*pavement form*/}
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
                  <VerificationField
                    name="drainageVerification"
                    checkedValues={form.drainageVerification}
                    checkboxValue="conforms-to-plan"
                    checkboxLabel="Drainage area conforms to plan?"
                    textName="drainageVerificationDetails"
                    textValue={form.drainageVerificationDetails}
                    textLabel="If different from plan, describe:"
                    onChange={updateField}
                  />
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
                <VerificationField
                  name="preTreatmentVerification"
                  checkedValues={form.preTreatmentVerification}
                  checkboxValue="functioning"
                  checkboxLabel="Pre-treatment is present and functioning?"
                  textName="preTreatmentVerificationDetails"
                  textValue={form.preTreatmentVerificationDetails}
                  textLabel="If different from plan, describe:"
                  onChange={updateField}
                />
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
                <VerificationField
                  name="permableSurfaceVerification"
                  checkedValues={form.permableSurfaceVerification}
                  checkboxValue="conforms-to-plan"
                  checkboxLabel="Permeable surface conforms to plan?"
                  textName="permableSurfaceVerificationDetails"
                  textValue={form.permableSurfaceVerificationDetails}
                  textLabel="If different from plan, describe:"
                  onChange={updateField}
                />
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
        ) : (
          <>
          {/*other form */}
          {formType === "other" && (

          <>
          <div className={`step ${activeStep === 1 ? "active" : ""}`}>
            <h3>Green Roof Inspection</h3>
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
            <VerificationField
              name="roofareaVerification"
              checkedValues={form.roofareaVerification}
              checkboxValue="conforms-to-plan"
              checkboxLabel="Contributing roof area conforms to plan?"
              textName="roofareaVerificationDetails"
              textValue={form.roofareaVerificationDetails}
              textLabel="If different from plan, describe:"
              onChange={updateField}
            />
          </div>

          
          <div className={`step ${activeStep === 2 ? "active" : ""}`}>
            <h3>Pre-Treatment</h3>
            <div className="checkbox-group-label checkbox-list">
              <span className="checkbox-group-heading">Pre-Treatment Filter</span>
              <div className="checkbox-option">
                <label htmlFor="Vortex">Vortex</label>
                <input type="checkbox" name="preTreatment" value="Vortex" checked={form.preTreatment.includes("Vortex")} onChange={updateField} id="Vortex" />
              </div>
              <div className="checkbox-option">
                <label htmlFor="RoofWasher">Roof Washer</label>
                <input type="checkbox" name="preTreatment" value="RoofWasher" checked={form.preTreatment.includes("RoofWasher")} onChange={updateField} id="RoofWasher" />
              </div>
              <div className="checkbox-option checkbox-option-with-detail">
                <label htmlFor="other-pre-treatment">Other</label>
                <input type="checkbox" name="preTreatment" value="Other" checked={form.preTreatment.includes("Other")} onChange={updateField} id="other-pre-treatment" />
                <input name="preTreatmentOther" value={form.preTreatmentOther} onChange={updateField} aria-label="Other pre-treatment details" />
              </div>
              <div className="checkbox-option">
                <label htmlFor="None">None</label>
                <input type="checkbox" name="preTreatment" value="None" checked={form.preTreatment.includes("None")} onChange={updateField} id="None" />
              </div>
            </div>
            <div className="checkbox-group-label checkbox-list">
              <span className="checkbox-group-subheading">Check for</span>
              <div className="checkbox-option">
                <label htmlFor="pre-treatment-flow">Flow by-passes pre-treatment</label>
                <input type="checkbox" name="preTreatmentCheck" value="flow" checked={form.preTreatmentCheck.includes("flow")} onChange={updateField} id="pre-treatment-flow" />
              </div>
              <div className="checkbox-option">
                <label htmlFor="needsMaintenance">Needs maintenance</label>
                <input type="checkbox" name="preTreatmentCheck" value="maintenance" checked={form.preTreatmentCheck.includes("maintenance")} onChange={updateField} id="needsMaintenance" />
              </div>
              <div className="checkbox-option">
                <label htmlFor="structualProblem">Structural problem</label>
                <input type="checkbox" name="preTreatmentCheck" value="structualProblem" checked={form.preTreatmentCheck.includes("structualProblem")} onChange={updateField} id="structualProblem" />
              </div>
              <div className="checkbox-option checkbox-option-with-detail">
                <label htmlFor="pre-treatment-check-other">Other</label>
                <input type="checkbox" name="preTreatmentCheck" value="other" checked={form.preTreatmentCheck.includes("other")} onChange={updateField} id="pre-treatment-check-other" />
                <input name="preTreatmentCheckOther" value={form.preTreatmentCheckOther} onChange={updateField} aria-label="Other pre-treatment check details" />
              </div>
            </div>
            <label>
              Observations
              <input name="preTreatmentComments" value={form.preTreatmentComments} onChange={updateField} />
            </label>
            <VerificationField
              name="preTreatmentVerification"
              checkedValues={form.preTreatmentVerification}
              checkboxValue="functioning"
              checkboxLabel="Pre-treatment is present and functioning?"
              textName="preTreatmentVerificationDetails"
              textValue={form.preTreatmentVerificationDetails}
              textLabel="If different from plan, describe:"
              onChange={updateField}
            />
          </div>

          <div className={`step ${activeStep === 3 ? "active" : ""}`}>
                  <div className="checkbox-group-label checkbox-list">
                    <span className="checkbox-group-heading">Tank/Cistern</span>
                    <div className="checkbox-option">
                      <label htmlFor="AboveGround">Above Ground</label>
                      <input type="checkbox" name="tank" value="AboveGround" checked={form.tank.includes("AboveGround")} onChange={updateField} id="AboveGround" />
                    </div>
                    <div className="checkbox-option">
                      <label htmlFor="underground">Underground</label>
                      <input type="checkbox" name="tank" value="Underground" checked={form.tank.includes("Underground")} onChange={updateField} id="underground" />
                    </div>
                  <div className="checkbox-option">
                      <label htmlFor="material">Material: </label>
                      <input type="checkbox" name="tank" value="material" checked={form.tank.includes("material")} onChange={updateField} id="material" />
                    </div>
                  </div>
                  <div className="checkbox-group-label checkbox-list">
                    <span className="checkbox-group-subheading">Check for</span>
                    <div className="checkbox-option">
                      <label htmlFor="tank-sediment">Sediment accumulation</label>
                      <input type="checkbox" name="tankCheck" value="sediment" checked={form.tankCheck.includes("sediment")} onChange={updateField} id="tank-sediment" />
                    </div>
                    <div className="checkbox-option">
                      <label htmlFor="tank-structural-problem">Structural problem/leaning</label>
                      <input type="checkbox" name="tankCheck" value="structuralProblem" checked={form.tankCheck.includes("structuralProblem")} onChange={updateField} id="tank-structural-problem" />
                    </div>
                    <div className="checkbox-option">
                      <label htmlFor="inadequateFoundation">Inadequate foundation</label>
                      <input type="checkbox" name="tankCheck" value="inadequateFoundation" checked={form.tankCheck.includes("inadequateFoundation")} onChange={updateField} id="inadequateFoundation" />
                    </div>
                    <div className="checkbox-option">
                      <label htmlFor="algeaGrowth">Excessive algae growth</label>
                      <input type="checkbox" name="tankCheck" value="algeaGrowth" checked={form.tankCheck.includes("algeaGrowth")} onChange={updateField} id="algeaGrowth" />
                    </div>
                    <div className="checkbox-option">
                      <label htmlFor="missingLids">Missing lids, screens</label>
                      <input type="checkbox" name="tankCheck" value="missingLids" checked={form.tankCheck.includes("missingLids")} onChange={updateField} id="missingLids" />
                    </div>
                    <div className="checkbox-option">
                      <label htmlFor="brokenComponenets">Broken components</label>
                      <input type="checkbox" name="tankCheck" value="brokenComponenets" checked={form.tankCheck.includes("brokenComponenets")} onChange={updateField} id="brokenComponenets" />
                    </div>
                    <div className="checkbox-option">
                      <label htmlFor="mosquitoBreeding">Mosquito breeding</label>
                      <input type="checkbox" name="tankCheck" value="mosquitoBreeding" checked={form.tankCheck.includes("mosquitoBreeding")} onChange={updateField} id="mosquitoBreeding" />
                    </div>
                    <div className="checkbox-option checkbox-option-with-detail">
                      <label htmlFor="tank-other">Other</label>
                      <input type="checkbox" name="tankCheck" value="other" checked={form.tankCheck.includes("other")} onChange={updateField} id="tank-other" />
                      <input name="tankCheckOther" value={form.tankCheckOther} onChange={updateField} aria-label="Other tank/cistern check details" />
                    </div>
                  </div>
                  <label>
                    Observations
                    <input name="tankComments" value={form.tankComments} onChange={updateField} />
                  </label>
                  <VerificationField
                    name="tankVerification"
                    checkedValues={form.tankVerification}
                    checkboxValue="functioning"
                    checkboxLabel="Tank/cistern is collecting water and functioning properly?"
                    textName="tankVerificationDetails"
                    textValue={form.tankVerificationDetails}
                    textLabel="If different from plan, describe:"
                    onChange={updateField}
                  />
          </div>

          <div className={`step ${activeStep === 4 ? "active" : ""}`}>
              <div className="checkbox-group-label checkbox-list">
              <span className="checkbox-group-heading">Plumbing components</span>
                    <div className="checkbox-option">
                      <label htmlFor="pumps">Pumps</label>
                      <input type="checkbox" name="plumbing" value="pumps" checked={form.plumbing.includes("pumps")} onChange={updateField} id="pumps" />
                    </div>
                    <div className="checkbox-option">
                      <label htmlFor="backflow-prevention">Backflow preventer</label>
                      <input type="checkbox" name="plumbing" value="backflow-prevention" checked={form.plumbing.includes("backflow-prevention")} onChange={updateField} id="backflow-prevention" />
                    </div>

                    <div className = "checkbox-option">
                      <label htmlFor="covers">Covers</label>
                      <input type="checkbox" name="plumbing" value="covers" checked={form.plumbing.includes("covers")} onChange={updateField} id="covers" />
                    </div>

                    <div className = "checkbox-option">
                      <label htmlFor="outlets/spigots">Outlets/Spigots</label>
                      <input type="checkbox" name="plumbing" value="outlets/spigots" checked={form.plumbing.includes("outlets/spigots")} onChange={updateField} id="outlets/spigots" />
                    </div>

                    <div className = "checkbox-option">
                      <label htmlFor="None">None</label>
                      <input type="checkbox" name="plumbing" value="None" checked={form.plumbing.includes("None")} onChange={updateField} id="None" />
                    </div>

                    <div className="checkbox-option checkbox-option-with-detail">
                      <label htmlFor="plumbing-other">Other</label>
                      <input type="checkbox" name="plumbing" value="other" checked={form.plumbing.includes("other")} onChange={updateField} id="plumbing-other" />
                      <input name="plumbingOther" value={form.plumbingOther} onChange={updateField} aria-label="Other plumbing component details" />
                    </div>
              </div>

                    <div className="checkbox-group-label checkbox-list">
                    <span className="checkbox-group-subheading">Check for</span>
                    <div className="checkbox-option">
                      <label htmlFor="missingPieces">Missing pieces</label>
                      <input type="checkbox" name="plumbingCheck" value="missingPieces" checked={form.plumbingCheck.includes("missingPieces")} onChange={updateField} id="missingPieces" />
                    </div>

                    <div className="checkbox-option">
                      <label htmlFor="damagedPieces">Damaged or non-functional components</label>
                      <input type="checkbox" name="plumbingCheck" value="damagedPieces" checked={form.plumbingCheck.includes("damagedPieces")} onChange={updateField} id="damagedPieces" />
                    </div>

                    <div className="checkbox-option checkbox-option-with-detail">
                      <label htmlFor="plumbing-check-other">Other</label>
                      <input type="checkbox" name="plumbingCheck" value="other" checked={form.plumbingCheck.includes("other")} onChange={updateField} id="plumbing-check-other" />
                      <input name="plumbingCheckOther" value={form.plumbingCheckOther} onChange={updateField} aria-label="Other plumbing component check details" />
                    </div>
                  </div>

                  <label>
                    Observations
                    <input name="plumbingComments" value={form.plumbingComments} onChange={updateField} />
                  </label>
                  <VerificationField
                    name="plumbingVerificationCheck"
                    checkedValues={form.plumbingVerificationCheck}
                    checkboxValue="functioning"
                    checkboxLabel="Plumbing components are present and functioning?"
                    textName="plumbingVerification"
                    textValue={form.plumbingVerification}
                    textLabel="If not, describe:"
                    onChange={updateField}
                  />

          </div>

          <div className={`step ${activeStep === 5 ? "active" : ""}`}>
              <div className="checkbox-group-label checkbox-list">
                  <span className="checkbox-group-heading">Overflow</span>
                    <div className="checkbox-option">
                      <label htmlFor="downstream">Downstream practice</label>
                      <input type="checkbox" name="overflow" value="downstream" checked={form.overflow.includes("downstream")} onChange={updateField} id="downstream" />
                    </div>

                    <div className="checkbox-option">
                      <label htmlFor="vegetated">Vegetated area</label>
                      <input type="checkbox" name="overflow" value="vegetated" checked={form.overflow.includes("vegetated")} onChange={updateField} id="vegetated" />
                    </div>

                    <div className = "checkbox-option">
                      <label htmlFor="none">None</label>
                      <input type="checkbox" name="overflow" value="none" checked={form.overflow.includes("none")} onChange={updateField} id="none" />
                    </div>

                    <div className="checkbox-option checkbox-option-with-detail">
                      <label htmlFor="other-overflow">Other</label>
                      <input type="checkbox" name="overflow" value="other" checked={form.overflow.includes("other")} onChange={updateField} id="other-overflow" />
                      <input name="overflowOther" value={form.overflowOther} onChange={updateField} aria-label="Other overflow details" />
                    </div>
              </div>

              <div className="checkbox-group-label checkbox-list">
                  <span className="checkbox-group-subheading">Check for</span>
                    <div className="checkbox-option">
                      <label htmlFor="erosion">Erosion</label>
                      <input type="checkbox" name="overflowCheck" value="erosion" checked={form.overflowCheck.includes("erosion")} onChange={updateField} id="erosion" />
                    </div>

                    <div className="checkbox-option">
                      <label htmlFor="obstruction">Obstruction or clogged</label>
                      <input type="checkbox" name="overflowCheck" value="obstruction" checked={form.overflowCheck.includes("obstruction")} onChange={updateField} id="obstruction" />
                    </div>

                    <div className="checkbox-option checkbox-option-with-detail">
                      <label htmlFor="overflow-check-other">Other</label>
                      <input type="checkbox" name="overflowCheck" value="other" checked={form.overflowCheck.includes("other")} onChange={updateField} id="overflow-check-other" />
                      <input name="overflowCheckOther" value={form.overflowCheckOther} onChange={updateField} aria-label="Other overflow check details" />
                    </div>
              </div>

                

                <label>
                  Obervations
                  <input name="overflowComments" value={form.overflowComments} onChange={updateField} />
                </label>

                <VerificationField
                  name="overflowVerification"
                  checkedValues={form.overflowVerification}
                  checkboxValue="stable"
                  checkboxLabel="Overflow is stable?"
                  textName="overflowVerificationDetails"
                  textValue={form.overflowVerificationDetails}
                  textLabel="If different from plan or unstable, describe:"
                  onChange={updateField}
                />

          </div>

          <div className={`step ${activeStep === 6 ? "active" : ""}`}>

            <div className="checkbox-group-label checkbox-list">
              <span className="checkbox-group-heading">Vegetated Roof</span>
              <span className="checkbox-group-subheading">Type</span>

              <div className="checkbox-option">
                <label htmlFor="intensive">Intensive</label>
                <input type="checkbox" name="vegRoofType" value="intensive" checked={form.vegRoofType.includes("intensive")} onChange={updateField} id="intensive" />
              </div>

              <div className="checkbox-option">
                <label htmlFor="extensive">Extensive</label>
                <input type="checkbox" name="vegRoofType" value="extensive" checked={form.vegRoofType.includes("extensive")} onChange={updateField} id="extensive" />
              </div>

              <div className ="checkbox-option">
                <label htmlFor="notSure">Not sure</label>
                <input type="checkbox" name="vegRoofType" value="notSure" checked={form.vegRoofType.includes("notSure")} onChange={updateField} id="notSure" />
              </div>
            </div>

            <label>
              Observations
              <input name="vegRoofTypeComments" value={form.vegRoofTypeComments} onChange={updateField} />
            </label>

            <VerificationField
              name="vegRoofTypeVerification"
              checkedValues={form.vegRoofTypeVerification}
              checkboxValue="functioning"
              checkboxLabel="Vegetated roof is present and functioning?"
              textName="vegRoofTypeVerificationDetails"
              textValue={form.vegRoofTypeVerificationDetails}
              textLabel="If different from plan, describe:"
              onChange={updateField}
            />


          </div>

          <div className={`step ${activeStep === 7 ? "active" : ""}`}>

              <div className="checkbox-group-label checkbox-list">
              <span className="checkbox-group-heading">Vegetation</span>
              <span className ="checkbox-group-subheading">Check For</span>

              <div className="checkbox-option">
                <label htmlFor="bare">Many bare areas</label>
                <input type="checkbox" name="vegCheck" value ={form.vegCheck.includes("bare")} onChange ={updateField}/>
              </div>

              <div className = "checkbox-option">
                <label htmlFor="health">Dead/diseased/poor health</label>
                <input type ="checkbox" name="vegCheck" value ={form.vegCheck.includes("health")} onChange={updateField}/>
              </div>

              <div className ="checkbox-option">
                <label htmlFor="invasives">Weeds/invasives</label>
                <input type ="checkbox" name ="vegCheck" value ={form.vegCheck.includes("invasives")} onChange={updateField}/>
              </div>

              <div className = "checkbox-option checkbox-option-with-details">
                <label htmlFor="other">Other</label>
                  <input type="checkbox" name="vegCheck" value="other" checked={form.vegCheck.includes("other")} onChange={updateField} id="veg-check-other" />
                  <input name="vegCheckOther" value={form.vegCheckOther} onChange={updateField} aria-label="Other veg check details" />
              </div>

              <label>
                Obervations
                <input name="vegComments" value={form.vegComments} onChange={updateField} />
              </label>

              <VerificationField
                name="vegVerification"
                checkedValues={form.vegVerification}
                checkboxValue="adequate-cover"
                checkboxLabel="Vegetation conforms to plan or has adequate cover?"
                textName="vegVerificationDetails"
                textValue={form.vegVerificationDetails}
                textLabel="If different from plan, describe:"
                onChange={updateField}
              />
           </div>

          </div>

           <div className={`step ${activeStep === 8 ? "active" : ""}`}>
              <div className ="checkbox-group-label checkbox-list">
              <span className = "checkbox-group-heading">Structual</span>
              <div className = "checkbox-option">
                <label htmlFor ="drains">Roof drains/scuppers</label>
                <input type ="checkbox" name="structual" value={form.structual.includes("drains")} onChange={updateField}/>
              </div>

              <div className = "checkbox-option checkbox-option-with-details">
                 <input type="checkbox" name="structual" value="other" checked={form.structual.includes("other")} onChange={updateField} id="structual-other" />
                  <input name="structualOther" value={form.structualOther} onChange={updateField} aria-label="Other struct details" />
              </div>

              </div>

              <div className ="checkbox-group-label checkbox-list">
                <span className="checkbox-group-heading">Check for</span>
                <div classname = "checkbox-option">
                  <label htmlFor ="clogged">Obstructed, clogged</label>
                  <input type ="checkbox" name="structuralCheck" value={form.structuralCheck.includes("clogged")} onChange={updateField}/>
                </div>

                <div className="checkbox-option">
                  <label htmlFor="leaks">Suspect leaks</label>
                  <input type ="checkbox" name="structuralCheck" value={form.structuralCheck.includes("leaks")} onChange={updateField}/>
                </div>

                <div className="checkbox-option">
                  <label htmlFor="broken">Broken components</label>
                  <input type ="checkbox" name="structuralCheck" value={form.structuralCheck.includes("broken")} onChange={updateField}/>
                </div>

                <div className="checkbox-option checkbox-option-with-details">
                  <label htmlFor="other">Other</label>
                  <input type ="checkbox" name="structuralCheck" value ="other" checked={form.structuralCheck.includes("other")} onChange={updateField} id="structural-check-other" />
                  <input name="structuralCheckOther" value={form.structuralCheckOtherr} onChange={updateField} aria-label="Other structural check details" />
                </div>

              </div>

              <label>
                Observations
                <input name="structuralComments" value ={form.structuralComments} onChange={updateField}/>
              </label>
              <VerificationField
                name="structuralVerificationCheck"
                checkedValues={form.structuralVerificationCheck}
                checkboxValue="stable"
                checkboxLabel="Structural components are stable and functioning?"
                textName="structuralVerification"
                textValue={form.structuralVerification}
                textLabel="If not, describe:"
                onChange={updateField}
              />

           </div>
          </>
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
            <button
            type = "button"
            className ="last"
            onClick={()=>setActiveStep((step) => finalStepIndex)}>
              Last
            </button>
        </div>

          <h2 id="check-pdf">3. Check PDF, Download, or Submit to Box</h2>

        <div className="box-destination">
          <label htmlFor="boxFolderId">Box destination folder ID</label>
          <input
            id="boxFolderId"
            name="boxFolderId"
            type="text"
            value={boxFolderId}
            onChange={(event) => setBoxFolderId(event.target.value)}
            placeholder="Enter Box folder ID"
            disabled={isGuest}
          />
        </div>

        <div className="box-account">
          <span className={boxConnected ? "box-status connected" : "box-status"}>
            {boxConnected ? "Box connected" : "Box not connected"}
          </span>
          <button
            type="button"
            onClick={boxConnected ? disconnectBox : connectBox}
            disabled={isGuest || boxConnecting}
          >
            {boxConnecting
              ? "Please wait..."
              : boxConnected
                ? "Disconnect Box"
                : "Connect Box"}
          </button>
        </div>

        <div className="form-actions">
          <button type="submit" disabled={loading || isGuest}>
            {loading ? "Generating..." : "Generate PDF Preview"}
          </button>

          <button
            type="button"
            onClick={submitToBox}
            disabled={loading || boxSubmitting || isGuest || !boxConnected}
          >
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
                  {fieldName === "verification" ? errorText : `${fieldName}: ${errorText}`}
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
        )}

