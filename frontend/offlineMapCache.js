const DATABASE_NAME = "stormwater-offline-map";
const DATABASE_VERSION = 1;
const METADATA_KEY = "site-snapshot";

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains("sites")) {
        database.createObjectStore("sites", { keyPath: "objectId" });
      }
      if (!database.objectStoreNames.contains("metadata")) {
        database.createObjectStore("metadata", { keyPath: "key" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

export async function readOfflineSites() {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(["sites", "metadata"], "readonly");
    const sitesRequest = transaction.objectStore("sites").getAll();
    const metadataRequest = transaction
      .objectStore("metadata")
      .get(METADATA_KEY);
    const [features, metadataRecord] = await Promise.all([
      new Promise((resolve, reject) => {
        sitesRequest.onsuccess = () => resolve(sitesRequest.result);
        sitesRequest.onerror = () => reject(sitesRequest.error);
      }),
      new Promise((resolve, reject) => {
        metadataRequest.onsuccess = () => resolve(metadataRequest.result);
        metadataRequest.onerror = () => reject(metadataRequest.error);
      }),
    ]);
    await transactionDone(transaction);
    if (!metadataRecord || !features.length) {
      return null;
    }
    return { features, metadata: metadataRecord.value };
  } finally {
    database.close();
  }
}

export async function writeOfflineSites(snapshot) {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(["sites", "metadata"], "readwrite");
    const sites = transaction.objectStore("sites");
    sites.clear();
    for (const feature of snapshot.features) {
      const objectId = feature.attributes?.[snapshot.metadata.objectIdField];
      if (objectId == null) {
        throw new Error("A site is missing its ArcGIS object ID; offline data was not saved.");
      }
      sites.put({ ...feature, objectId });
    }
    transaction.objectStore("metadata").put({
      key: METADATA_KEY,
      value: snapshot.metadata,
    });
    await transactionDone(transaction);
  } finally {
    database.close();
  }
}