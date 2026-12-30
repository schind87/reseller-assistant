/* global RA_COACH_STEPS, RA_DETAIL_FIELDS, RA_MARKETPLACE_TAB_URLS,
   RA_DEFAULT_APP_URL, RA_SESSION_COOKIE,
   raIsMarketplaceUrl, raPlatformFromUrl,
   raFieldValueFromListing, raListingPhotoMeta, raPreviewForStep,
   raIsAutocompleteField, raAutocompleteValues, raAutocompleteTip,
   raAutocompleteLabel, raListingCacheForId, raIsListingEditUrl,
   raCreateListingUrl, raPlatformLabel */

importScripts("coach-shared.js");

chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((error) =>
    console.error("Reseller Assistant: side panel setup failed", error)
  );

function isAllowedAppUrl(appUrl) {
  try {
    const parsed = new URL(appUrl);
    const host = parsed.hostname.toLowerCase();
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return false;
    }
    if (host === "localhost" || host === "127.0.0.1") {
      return parsed.protocol === "http:";
    }
    if (parsed.protocol !== "https:") return false;
    return host === "reseller.mvfeed.us" || host === "reseller-assistant.vercel.app";
  } catch {
    return false;
  }
}

async function rememberAppOrigin(raw) {
  const appUrl = String(raw || "").replace(/\/+$/, "");
  if (!isAllowedAppUrl(appUrl)) return;
  const stored = await chrome.storage.local.get(["appUrl", "token"]);
  const existing = String(stored.appUrl || "").replace(/\/+$/, "");
  if (stored.token && existing && existing !== appUrl) return;
  if (existing === appUrl) return;
  await chrome.storage.local.set({ appUrl });
}

async function savePairing(payload) {
  const appUrl = String(payload.appUrl || "").replace(/\/+$/, "");
  const token = String(payload.token || "").trim();
  const listingId = String(payload.listingId || "").trim();
  if (!appUrl || !token || !listingId) {
    throw new Error("Missing appUrl, token, or listingId");
  }
  if (!isAllowedAppUrl(appUrl)) {
    throw new Error("This helper only connects to Reseller Assistant.");
  }

  await chrome.storage.local.set({
    appUrl,
    token,
    listingId,
    joinCode: payload.joinCode ? String(payload.joinCode) : null,
    stepIndex: 0,
    pairedAt: Date.now(),
    listingCache: null,
  });

  try {
    await chrome.action.setBadgeText({ text: "ON" });
    await chrome.action.setBadgeBackgroundColor({ color: "#1f5c4a" });
  } catch {
    // Badge is best-effort.
  }

  // Ack as soon as listingId is stored so the web app can open Poshmark
  // without waiting on cache fetch / side panel.
  void finalizePairing(payload.openSidePanel !== false);

  return { ok: true, appUrl, listingId };
}

async function finalizePairing(openSidePanel) {
  try {
    await refreshListingCache();
  } catch (error) {
    console.warn("Reseller Assistant: listing cache refresh failed", error);
  }

  await broadcastCoachState();

  if (!openSidePanel) return;
  try {
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });
    if (tab?.windowId != null) {
      await chrome.sidePanel.open({ windowId: tab.windowId });
    }
  } catch (error) {
    console.warn("Reseller Assistant: could not open side panel", error);
  }
}

async function getPairing() {
  const stored = await chrome.storage.local.get([
    "appUrl",
    "token",
    "listingId",
    "stepIndex",
    "listingCache",
  ]);
  if (!stored.token || !stored.listingId) return null;
  const listingId = String(stored.listingId);
  return {
    appUrl: String(stored.appUrl || "").replace(/\/+$/, ""),
    token: String(stored.token),
    listingId,
    stepIndex: Number.isInteger(stored.stepIndex) ? stored.stepIndex : 0,
    listing: raListingCacheForId(stored.listingCache, listingId),
  };
}

async function getStoredAppUrl() {
  const stored = await chrome.storage.local.get(["appUrl"]);
  const appUrl = String(stored.appUrl || "").replace(/\/+$/, "");
  if (appUrl && isAllowedAppUrl(appUrl)) return appUrl;
  return RA_DEFAULT_APP_URL;
}

async function getAppSessionToken(appUrl) {
  try {
    const cookie = await chrome.cookies.get({
      url: appUrl,
      name: RA_SESSION_COOKIE,
    });
    return cookie?.value || null;
  } catch (error) {
    console.warn("Reseller Assistant: could not read sign-in cookie", error);
    return null;
  }
}

async function maybeAutoPairFromPage(page) {
  const pageUrl = String(page?.pageUrl || page?.url || "");
  if (!pageUrl || !raIsListingEditUrl(pageUrl)) {
    return { signedIn: false, matched: false };
  }
  const platform =
    raPlatformFromUrl(pageUrl) ||
    (page?.platform === "poshmark" || page?.platform === "mercari"
      ? page.platform
      : null);
  if (platform !== "poshmark" && platform !== "mercari") {
    return { signedIn: false, matched: false };
  }

  const pairing = await getPairing();
  const appUrl = pairing?.appUrl || (await getStoredAppUrl());
  const session = await getAppSessionToken(appUrl);
  const headers = {
    Accept: "application/json",
    "Content-Type": "application/json",
  };
  if (session) headers.Authorization = `Bearer ${session}`;

  let json = {};
  try {
    const res = await fetch(`${appUrl}/api/extension/match`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        platform,
        title: String(page?.pageTitle || page?.title || ""),
        listingId: pairing?.listingId || "",
      }),
    });
    json = await res.json().catch(() => ({}));
  } catch (error) {
    console.warn("Reseller Assistant: listing match failed", error);
    return { signedIn: Boolean(session), matched: false, platform, appUrl };
  }

  const signedIn = Boolean(json.signedIn);
  if (
    signedIn &&
    json.matched &&
    json.token &&
    json.listingId &&
    json.listingId !== pairing?.listingId
  ) {
    await savePairing({
      appUrl,
      token: json.token,
      listingId: json.listingId,
      joinCode: json.joinCode,
      openSidePanel: false,
    });
  }

  return {
    signedIn,
    matched: Boolean(json.matched),
    platform,
    appUrl,
  };
}

async function refreshListingCache() {
  const pairing = await getPairing();
  if (!pairing) return null;
  const listingId = pairing.listingId;
  const token = pairing.token;

  const res = await fetch(
    `${pairing.appUrl}/api/listings/${listingId}/extension`,
    {
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
    }
  );
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json.error || `Could not load listing (${res.status})`);
  }
  const still = await getPairing();
  if (!still || still.listingId !== listingId || still.token !== token) {
    return null;
  }
  const listing = json.listing || json;
  await chrome.storage.local.set({ listingCache: listing });
  return listing;
}

async function buildCoachState(extra = {}) {
  const { forceUnpaired, ...rest } = extra;
  const pagePlatform =
    rest.platform === "poshmark" || rest.platform === "mercari"
      ? rest.platform
      : rest.pageUrl
        ? raPlatformFromUrl(rest.pageUrl)
        : null;
  let pairing = await getPairing();
  if (pairing && pagePlatform) {
    let listingForPage = pairing.listing;
    if (!listingForPage) {
      try {
        listingForPage = await refreshListingCache();
      } catch {
        listingForPage = null;
      }
    }
    if (
      listingForPage?.platform &&
      listingForPage.platform !== pagePlatform
    ) {
      pairing = null;
    }
  }
  if (!pairing || forceUnpaired) {
    const appUrl = rest.appUrl || (await getStoredAppUrl());
    const signedIn = Boolean(rest.signedIn);
    const store = raPlatformLabel(pagePlatform);
    return {
      ...rest,
      ok: true,
      paired: false,
      signedIn,
      platform: pagePlatform,
      createListingUrl: raCreateListingUrl(appUrl, pagePlatform || "mercari"),
      steps: RA_COACH_STEPS,
      stepIndex: 0,
      message:
        rest.message ||
        (signedIn
          ? `No open ${store} listing in Reseller Assistant. Start a new one there, then this helper can fill this form.`
          : "Start a new listing in Reseller Assistant. After you sign in, you will land on that listing."),
    };
  }

  let listing = pairing.listing;
  if (!listing) {
    try {
      listing = await refreshListingCache();
    } catch (error) {
      return {
        ok: true,
        paired: true,
        steps: RA_COACH_STEPS,
        stepIndex: pairing.stepIndex,
        listingTitle: "Listing",
        platform: null,
        message:
          error instanceof Error
            ? error.message
            : "Could not load listing details.",
        error: true,
        ...rest,
      };
    }
  }
  if (!listing) {
    return {
      ok: true,
      paired: true,
      steps: RA_COACH_STEPS,
      stepIndex: pairing.stepIndex,
      listingTitle: "Listing",
      platform: null,
      message: rest.message || "Loading this listing…",
      ...rest,
    };
  }

  const stepIndex = Math.min(
    Math.max(pairing.stepIndex || 0, 0),
    RA_COACH_STEPS.length - 1
  );
  const step = RA_COACH_STEPS[stepIndex];

  return {
    ok: true,
    paired: true,
    steps: RA_COACH_STEPS,
    stepIndex,
    step,
    listingTitle: String(listing.title || listing.name || "Listing"),
    brand: raFieldValueFromListing(listing, "brand") || "—",
    platform: listing.platform || null,
    preview: raPreviewForStep(listing, step.key),
    photoCount: raListingPhotoMeta(listing).length,
    message: rest.message || null,
    error: Boolean(rest.error),
    ...rest,
  };
}

async function setStepIndex(nextIndex) {
  const clamped = Math.min(
    Math.max(nextIndex, 0),
    RA_COACH_STEPS.length - 1
  );
  await chrome.storage.local.set({ stepIndex: clamped });
  return clamped;
}

async function findMarketplaceTabs(preferredPlatform) {
  const tabs = await chrome.tabs.query({ url: RA_MARKETPLACE_TAB_URLS });
  return tabs.filter((tab) => {
    if (!tab.id || !tab.url || !raIsMarketplaceUrl(tab.url)) return false;
    if (!preferredPlatform) return true;
    return raPlatformFromUrl(tab.url) === preferredPlatform;
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sendTabMessage(tabId, message, timeoutMs = 5000) {
  return Promise.race([
    chrome.tabs.sendMessage(tabId, message),
    sleep(timeoutMs).then(() => {
      throw new Error("No helper response from the closet page");
    }),
  ]);
}

function keepAliveUntil(stopAt) {
  const id = setInterval(() => {
    if (Date.now() >= stopAt) {
      clearInterval(id);
      return;
    }
    void chrome.runtime.getPlatformInfo();
  }, 12000);
  return () => clearInterval(id);
}

async function withBudget(work, timeoutMs, fallback) {
  const release = keepAliveUntil(Date.now() + timeoutMs + 5000);
  try {
    return await Promise.race([
      work(),
      sleep(timeoutMs).then(() => fallback),
    ]);
  } finally {
    release();
  }
}

async function ensureContentScript(tabId) {
  try {
    await sendTabMessage(tabId, { type: "ping" }, 2500);
    return;
  } catch {
    // inject
  }
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ["coach-shared.js", "closet-sync.js", "content.js", "page-coach.js"],
  });
  await sendTabMessage(tabId, { type: "ping" }, 4000);
}

function waitForTabComplete(tabId, timeoutMs = 10000) {
  return new Promise((resolve) => {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      chrome.tabs.onUpdated.removeListener(onUpdated);
      resolve();
    };
    function onUpdated(id, info) {
      if (id === tabId && info.status === "complete") finish();
    }
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.get(tabId, (tab) => {
      if (chrome.runtime.lastError) {
        finish();
        return;
      }
      if (tab?.status === "complete") finish();
    });
    setTimeout(finish, timeoutMs);
  });
}

async function extractClosetFromTab(tabId) {
  await ensureContentScript(tabId);
  try {
    const result = await sendTabMessage(
      tabId,
      { type: "extractCloset" },
      18000
    );
    return result || { ok: false, listings: [], error: "No closet response" };
  } catch (error) {
    return {
      ok: false,
      listings: [],
      error:
        error instanceof Error ? error.message : "Could not read closet",
    };
  }
}

async function openClosetTab(url, options) {
  const active = !options || options.active !== false;
  const tabs = await chrome.tabs.query({ url: RA_MARKETPLACE_TAB_URLS });
  const target = url.replace(/\/+$/, "");
  const reusable = tabs.find((tab) => {
    if (!tab.id || !tab.url) return false;
    try {
      return new URL(tab.url).href.replace(/\/+$/, "") === target;
    } catch {
      return false;
    }
  });
  if (reusable?.id) {
    await chrome.tabs.update(reusable.id, { active, url });
    if (active && reusable.windowId != null) {
      await chrome.windows.update(reusable.windowId, { focused: true }).catch(
        () => undefined
      );
    }
    return reusable.id;
  }
  const created = await chrome.tabs.create({ url, active });
  if (!created?.id) throw new Error("Could not open the closet page");
  return created.id;
}

function fallbackClosetUrl(platform, username) {
  if (platform === "mercari") {
    return "https://www.mercari.com/mypage/listings/active/";
  }
  if (platform === "poshmark" && username) {
    return `https://poshmark.com/closet/${encodeURIComponent(username)}`;
  }
  return null;
}

async function checkCloset(message) {
  const closetUrl = String(message.closetUrl || "").trim();
  const platform = message.platform === "poshmark" ? "poshmark" : "mercari";
  const username = String(message.username || "").trim();
  if (!closetUrl) {
    throw new Error("Missing closet URL");
  }

  return withBudget(
    async () => {
      const tabId = await openClosetTab(closetUrl);
      await waitForTabComplete(tabId);
      let result = await extractClosetFromTab(tabId);

      if (result?.loginRequired) return result;
      if (
        result?.ok &&
        Array.isArray(result.listings) &&
        result.listings.length
      ) {
        return result;
      }

      const fallback = fallbackClosetUrl(platform, username);
      if (fallback && fallback !== closetUrl) {
        await chrome.tabs.update(tabId, { url: fallback });
        await waitForTabComplete(tabId);
        result = await extractClosetFromTab(tabId);
      }

      return (
        result || { ok: false, listings: [], error: "Could not read closet" }
      );
    },
    45000,
    {
      ok: false,
      listings: [],
      error:
        "The closet page took too long to read. Keep it open in Chrome, then try Check listings again.",
    }
  );
}

function isAccountTab(url, platform) {
  if (!url) return false;
  try {
    const path = new URL(url).pathname.toLowerCase();
    if (platform === "poshmark") {
      return path === "/closet" || path.startsWith("/closet/");
    }
    return path.includes("/mypage") || /\/u\//.test(path);
  } catch {
    return false;
  }
}

function accountDetectUrl(platform) {
  if (platform === "poshmark") return "https://poshmark.com/closet";
  return "https://www.mercari.com/mypage/";
}

async function extractUsernameFromTab(tabId) {
  await ensureContentScript(tabId);
  try {
    const result = await sendTabMessage(
      tabId,
      { type: "extractUsername" },
      12000
    );
    return result || { ok: false, error: "No username response" };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Could not find closet name",
    };
  }
}

async function detectClosetUsername(message) {
  const platform = message.platform === "poshmark" ? "poshmark" : "mercari";
  const existing = (await findMarketplaceTabs(platform)).filter(
    (tab) => tab.id && isAccountTab(tab.url, platform)
  );
  let tabId = existing[0]?.id ?? null;
  let openedDetectPage = false;

  if (!tabId) {
    tabId = await openClosetTab(accountDetectUrl(platform), { active: false });
    openedDetectPage = true;
    await waitForTabComplete(tabId);
  } else {
    await ensureContentScript(tabId);
  }

  let result = await extractUsernameFromTab(tabId);
  if (result?.ok && result.username) return result;

  if (!openedDetectPage) {
    tabId = await openClosetTab(accountDetectUrl(platform), { active: false });
    await waitForTabComplete(tabId);
    result = await extractUsernameFromTab(tabId);
  }

  if (result?.loginRequired && tabId) {
    await chrome.tabs.update(tabId, { active: true });
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (tab?.windowId != null) {
      await chrome.windows
        .update(tab.windowId, { focused: true })
        .catch(() => undefined);
    }
  }

  return (
    result || { ok: false, error: "Could not find your closet name." }
  );
}

async function sendToMarketplaceTab(message, preferredPlatform, preferredTabId) {
  const tabs = await findMarketplaceTabs(preferredPlatform);
  const preferred =
    preferredTabId && tabs.find((tab) => tab.id === preferredTabId);
  const tab =
    preferred ||
    [...tabs].sort(
      (a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0)
    )[0];
  if (!tab?.id) {
    throw new Error(
      "Open your Mercari or Poshmark sell page in Chrome first."
    );
  }
  await ensureContentScript(tab.id);
  return chrome.tabs.sendMessage(tab.id, message);
}

async function blobToBase64(blob) {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function encodeListingPhotos(listing) {
  const photoMeta = raListingPhotoMeta(listing);
  if (!photoMeta.length) {
    throw new Error(
      "No listing photos yet. Add them on the listing hub first."
    );
  }

  const pairing = await getPairing();
  const encoded = [];
  for (let i = 0; i < photoMeta.length; i += 1) {
    const meta = photoMeta[i];
    const headers = {};
    let photoUrl = meta.url;
    if (pairing && meta.id) {
      photoUrl = `${pairing.appUrl}/api/listings/${pairing.listingId}/extension/photos/${meta.id}`;
      headers.Authorization = `Bearer ${pairing.token}`;
    }
    if (!photoUrl) {
      throw new Error(`Listing photo ${i + 1} is missing.`);
    }
    const res = await fetch(photoUrl, { headers });
    if (!res.ok) {
      throw new Error(`Could not download photo ${i + 1} (${res.status})`);
    }
    const blob = await res.blob();
    const contentType = blob.type || "image/jpeg";
    const ext = contentType.includes("png")
      ? "png"
      : contentType.includes("webp")
        ? "webp"
        : "jpg";
    const role = String(meta.role || "photo").replace(/[^a-z0-9_-]/gi, "");
    encoded.push({
      filename: `${String(i + 1).padStart(2, "0")}-${role}.${ext}`,
      contentType,
      base64: await blobToBase64(blob),
    });
  }
  return encoded;
}

async function fillFieldsOnPage(listing, fieldKeys, preferredPlatform, preferredTabId) {
  let filled = 0;
  const missing = [];
  const assisted = [];
  const platform =
    preferredPlatform || listing.platform || null;
  let filledPoshmarkCategory = false;

  async function sendPage(message) {
    try {
      return await sendToMarketplaceTab(
        message,
        preferredPlatform,
        preferredTabId
      );
    } catch (error) {
      if (message.type === "fillProgress" || message.type === "restFillViewport") {
        return null;
      }
      throw error;
    }
  }

  const jobs = [];
  for (const key of fieldKeys) {
    if (platform === "poshmark" && (key === "category" || key === "subcategory")) {
      if (filledPoshmarkCategory) continue;
      filledPoshmarkCategory = true;
      const department = raFieldValueFromListing(listing, "category");
      const subcategory = raFieldValueFromListing(listing, "subcategory");
      if (!department && !subcategory) continue;
      jobs.push({
        key: "category",
        label: "Category",
        run: () =>
          sendPage({
            type: "fillField",
            fieldKey: "category",
            value: subcategory || department,
            department,
            subcategory,
            title: raFieldValueFromListing(listing, "title"),
            scroll: false,
          }),
      });
      continue;
    }

    if (platform === "poshmark" && key === "styleTags") {
      const tags = raAutocompleteValues(listing, "styleTags");
      if (!tags.length) continue;
      jobs.push({
        key: "styleTags",
        label: raAutocompleteLabel("styleTags"),
        run: () =>
          sendPage({
            type: "fillField",
            fieldKey: "styleTags",
            value: tags.join(", "),
            values: tags,
            scroll: false,
          }),
      });
      continue;
    }

    const value = raFieldValueFromListing(listing, key);
    if (!value) continue;

    if (raIsAutocompleteField(platform, key)) {
      const values = raAutocompleteValues(listing, key);
      if (!values.length) continue;
      jobs.push({
        key,
        label: raAutocompleteLabel(key),
        kind: "autocomplete",
        run: () =>
          sendPage({
            type: "showAutocompleteHelper",
            fieldKey: key,
            values,
            label: raAutocompleteLabel(key),
            tip: raAutocompleteTip(key),
          }),
      });
      continue;
    }

    jobs.push({
      key,
      label: raAutocompleteLabel(key) || key,
      run: () =>
        sendPage({ type: "fillField", fieldKey: key, value, scroll: false }),
    });
  }

  if (!jobs.length) {
    return { filled, missing, assisted };
  }

  try {
    await sendPage({
      type: "fillProgress",
      active: true,
      current: 0,
      total: Math.max(jobs.length, 1),
      label: "Starting…",
    });

    for (let i = 0; i < jobs.length; i += 1) {
      const job = jobs[i];
      await sendPage({
        type: "fillProgress",
        active: true,
        current: i + 1,
        total: jobs.length,
        label: job.label,
      });
      const result = await job.run();
      if (job.kind === "autocomplete") {
        if (result?.ok && result.shown) assisted.push(job.key);
        else missing.push(job.key);
      } else if (result?.ok && result.filled) {
        filled += 1;
      } else {
        missing.push(job.key);
      }
    }
  } finally {
    await sendPage({ type: "fillProgress", active: false });
    await sendPage({ type: "restFillViewport" });
  }

  return { filled, missing, assisted };
}

async function advanceAfterSuccess(doneLabel) {
  const pairing = await getPairing();
  const current = pairing?.stepIndex || 0;
  if (current >= RA_COACH_STEPS.length - 1) {
    return buildCoachState({
      message: `${doneLabel} Look over the form, then press List / Publish.`,
    });
  }
  const next = await setStepIndex(current + 1);
  const nextStep = RA_COACH_STEPS[next];
  return buildCoachState({
    message: `${doneLabel} Next: ${nextStep.label}.`,
    advanced: true,
  });
}

async function verifyFilledField(fieldKey, expected, preferredPlatform, preferredTabId) {
  // Give the page a beat to commit React/controlled input state.
  await new Promise((resolve) => setTimeout(resolve, 200));
  const result = await sendToMarketplaceTab(
    { type: "verifyField", fieldKey, value: expected },
    preferredPlatform,
    preferredTabId
  );
  return Boolean(result?.ok && result.verified);
}

async function runCurrentStep(preferredTabId = null) {
  const pairing = await getPairing();
  if (!pairing) {
    return buildCoachState({
      error: true,
      message: "Connect a listing from Reseller Assistant first.",
    });
  }

  let listing = pairing.listing;
  if (!listing) listing = await refreshListingCache();
  if (!listing) {
    return buildCoachState({
      error: true,
      message: "Could not load this listing yet. Try again in a moment.",
    });
  }

  const stepIndex = pairing.stepIndex || 0;
  const step = RA_COACH_STEPS[stepIndex];
  const platform = listing.platform || null;

  try {
    if (step.key === "photos") {
      const photos = await encodeListingPhotos(listing);
      const result = await sendToMarketplaceTab(
        { type: "attachPhotos", photos },
        platform,
        preferredTabId
      );
      if (!result?.ok) {
        throw new Error(result?.error || "Could not attach photos.");
      }
      if (result.truncated) {
        return buildCoachState({
          message: `Added ${result.attached} photo. This page only took one file — tap Add my photos again.`,
        });
      }
      return advanceAfterSuccess(
        `Added ${result.attached} photo${result.attached === 1 ? "" : "s"}.`
      );
    }

    if (step.key === "title" || step.key === "description") {
      const value = raFieldValueFromListing(listing, step.key);
      if (!value) {
        throw new Error(`This listing has no ${step.key} yet.`);
      }
      const result = await sendToMarketplaceTab(
        { type: "fillField", fieldKey: step.key, value },
        platform,
        preferredTabId
      );
      if (!result?.ok || !result.filled) {
        throw new Error(
          result?.error ||
            `Could not find the ${step.label.toLowerCase()} box on this page.`
        );
      }
      await sendToMarketplaceTab(
        { type: "highlightNext", fieldKey: step.key },
        platform,
        preferredTabId
      ).catch(() => null);

      const verified = await verifyFilledField(
        step.key,
        value,
        platform,
        preferredTabId
      );
      if (!verified) {
        return buildCoachState({
          error: true,
          message: `${step.label} didn’t stick on the page. Tap the field and try Fill this field again.`,
        });
      }
      return advanceAfterSuccess(`${step.label} filled.`);
    }

    if (step.key === "details") {
      const { filled, missing, assisted } = await fillFieldsOnPage(
        listing,
        RA_DETAIL_FIELDS,
        platform,
        preferredTabId
      );
      if (!filled && !(assisted && assisted.length)) {
        throw new Error(
          "Could not fill detail fields on this page. Some boxes may need a quick manual tap."
        );
      }

      // Spot-check text-friendly fields we actually auto-filled (skip autocomplete ones).
      const checkKeys = ["price", "originalPrice", "size"]
        .filter((key) => !raIsAutocompleteField(platform, key))
        .filter((key) => raFieldValueFromListing(listing, key));
      let verifiedCount = 0;
      for (const key of checkKeys) {
        const expected = raFieldValueFromListing(listing, key);
        if (await verifyFilledField(key, expected, platform, preferredTabId)) {
          verifiedCount += 1;
        }
      }

      if (checkKeys.length && verifiedCount === 0 && filled > 0) {
        return buildCoachState({
          error: true,
          message:
            "Detail fields may not have saved on the page. Check price/size, then try again.",
        });
      }

      let done = filled
        ? `Filled ${filled} detail field${filled === 1 ? "" : "s"}.`
        : "Opened helpers for fields that need autocomplete.";
      if (assisted?.length) {
        done += ` Use the green tips for ${assisted
          .map((key) => raAutocompleteLabel(key).toLowerCase())
          .join(" & ")} — type, then pick from suggestions.`;
      }
      if (missing.length) {
        done += ` Still check: ${missing.slice(0, 4).join(", ")}.`;
      }
      return advanceAfterSuccess(done);
    }

    if (step.key === "review") {
      return buildCoachState({
        message:
          "Look over the form, then press List / Publish.",
      });
    }

    return buildCoachState({ message: "Unknown step." });
  } catch (error) {
    return buildCoachState({
      error: true,
      message:
        error instanceof Error ? error.message : "Something went wrong.",
    });
  }
}

async function broadcastCoachState(prebuilt) {
  const state = prebuilt || (await buildCoachState());
  const tabs = await findMarketplaceTabs(state.platform || null);
  await Promise.all(
    tabs.map(async (tab) => {
      if (!tab.id) return;
      try {
        await ensureContentScript(tab.id);
        await chrome.tabs.sendMessage(tab.id, {
          type: "coachStateUpdated",
          state,
        });
      } catch {
        // Tab may not accept messages yet.
      }
    })
  );
  return state;
}

async function openTweakListingWindow() {
  const pairing = await getPairing();
  if (!pairing?.appUrl || !pairing.listingId) {
    throw new Error("Connect a listing first.");
  }

  const url = `${pairing.appUrl}/app/listings/${pairing.listingId}?tweak=1&popup=1`;
  const current = await chrome.windows.getCurrent().catch(() => null);
  const width = Math.min(980, Math.max(720, (current?.width || 1200) - 80));
  const height = Math.min(920, Math.max(680, (current?.height || 900) - 40));
  const left = Math.round(
    (current?.left || 0) + ((current?.width || width) - width) / 2
  );
  const top = Math.round(
    (current?.top || 0) + ((current?.height || height) - height) / 2
  );

  const created = await chrome.windows.create({
    url,
    type: "popup",
    width,
    height,
    left,
    top,
    focused: true,
  });

  if (created?.id != null) {
    const windowId = created.id;
    const onRemoved = (removedId) => {
      if (removedId !== windowId) return;
      chrome.windows.onRemoved.removeListener(onRemoved);
      void refreshListingCache()
        .then(() =>
          buildCoachState({
            message: "Listing refreshed after you closed the editor.",
          })
        )
        .then((state) => broadcastCoachState(state))
        .catch(() => undefined);
    };
    chrome.windows.onRemoved.addListener(onRemoved);
  }

  return buildCoachState({
    message:
      "Opened the listing editor. Save, then close the window — it will refresh.",
  });
}

async function handleWebTask(message) {
  if (message.type === "checkCloset") {
    try {
      return {
        type: "checkClosetResult",
        result: await checkCloset(message),
      };
    } catch (error) {
      return {
        type: "checkClosetResult",
        result: {
          ok: false,
          listings: [],
          error:
            error instanceof Error ? error.message : "Could not check closet",
        },
      };
    }
  }
  if (message.type === "detectClosetUsername") {
    try {
      return {
        type: "detectClosetUsernameResult",
        result: await detectClosetUsername(message),
      };
    } catch (error) {
      return {
        type: "detectClosetUsernameResult",
        result: {
          ok: false,
          error:
            error instanceof Error
              ? error.message
              : "Could not find closet name",
        },
      };
    }
  }
  return null;
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "ra-web") return;
  port.onMessage.addListener((message) => {
    if (!message || typeof message !== "object") return;
    void handleWebTask(message).then((reply) => {
      if (!reply) return;
      try {
        port.postMessage(reply);
      } catch {
        // Port closed.
      }
    });
  });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== "object") return;

  if (message.type === "applyPairing") {
    void savePairing(message)
      .then((result) => sendResponse(result))
      .catch((error) =>
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : "Pair failed",
        })
      );
    return true;
  }

  if (message.type === "checkCloset") {
    void checkCloset(message)
      .then((result) => sendResponse(result))
      .catch((error) =>
        sendResponse({
          ok: false,
          listings: [],
          error:
            error instanceof Error ? error.message : "Could not check closet",
        })
      );
    return true;
  }

  if (message.type === "detectClosetUsername") {
    void detectClosetUsername(message)
      .then((result) => sendResponse(result))
      .catch((error) =>
        sendResponse({
          ok: false,
          error:
            error instanceof Error
              ? error.message
              : "Could not find closet name",
        })
      );
    return true;
  }

  if (message.type === "reloadExtension") {
    chrome.runtime.reload();
    return;
  }

  if (message.type === "rememberAppUrl") {
    void rememberAppOrigin(message.appUrl)
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message.type === "coachGetState") {
    void (async () => {
      const match = await maybeAutoPairFromPage(message);
      return buildCoachState({
        pageUrl: message.pageUrl,
        platform: match.platform || message.platform,
        signedIn: match.signedIn,
        appUrl: match.appUrl,
        forceUnpaired: !match.matched,
      });
    })()
      .then((state) => sendResponse(state))
      .catch((error) =>
        sendResponse({
          ok: false,
          paired: false,
          error: true,
          message:
            error instanceof Error ? error.message : "Could not load coach.",
        })
      );
    return true;
  }

  if (message.type === "openCreateListing") {
    void (async () => {
      const platform =
        message.platform === "poshmark" || message.platform === "mercari"
          ? message.platform
          : raPlatformFromUrl(message.pageUrl) || "poshmark";
      const pairing = await getPairing();
      const appUrl = pairing?.appUrl || (await getStoredAppUrl());
      const url = raCreateListingUrl(appUrl, platform);
      await chrome.tabs.create({ url });
      return buildCoachState({
        pageUrl: message.pageUrl,
        platform,
        signedIn: message.signedIn,
        appUrl,
        message: "Opened Reseller Assistant. Come back here after the listing is ready.",
      });
    })()
      .then((state) => sendResponse(state))
      .catch((error) =>
        sendResponse({
          ok: false,
          paired: false,
          error: true,
          message:
            error instanceof Error
              ? error.message
              : "Could not open Reseller Assistant.",
        })
      );
    return true;
  }

  if (message.type === "coachRefreshListing") {
    void refreshListingCache()
      .then(() => buildCoachState({ message: "Listing refreshed." }))
      .then(async (state) => {
        await broadcastCoachState();
        sendResponse(state);
      })
      .catch((error) =>
        sendResponse({
          ok: false,
          error: true,
          message:
            error instanceof Error ? error.message : "Refresh failed.",
        })
      );
    return true;
  }

  if (message.type === "coachDoStep") {
    void runCurrentStep(sender.tab?.id ?? null)
      .then(async (state) => {
        await broadcastCoachState();
        sendResponse(state);
      })
      .catch((error) =>
        sendResponse({
          ok: false,
          error: true,
          message:
            error instanceof Error ? error.message : "Step failed.",
        })
      );
    return true;
  }

  if (message.type === "coachNext") {
    void (async () => {
      const pairing = await getPairing();
      const next = await setStepIndex((pairing?.stepIndex || 0) + 1);
      const state = await buildCoachState({
        message: `Step ${next + 1}: ${RA_COACH_STEPS[next].label}`,
      });
      await broadcastCoachState();
      sendResponse(state);
    })().catch((error) =>
      sendResponse({
        ok: false,
        error: true,
        message: error instanceof Error ? error.message : "Could not move on.",
      })
    );
    return true;
  }

  if (message.type === "coachPrev") {
    void (async () => {
      const pairing = await getPairing();
      const next = await setStepIndex((pairing?.stepIndex || 0) - 1);
      const state = await buildCoachState({
        message: `Back to step ${next + 1}: ${RA_COACH_STEPS[next].label}`,
      });
      await broadcastCoachState();
      sendResponse(state);
    })().catch((error) =>
      sendResponse({
        ok: false,
        error: true,
        message: error instanceof Error ? error.message : "Could not go back.",
      })
    );
    return true;
  }

  if (message.type === "openTweakListing") {
    void openTweakListingWindow()
      .then(async (state) => {
        await broadcastCoachState();
        sendResponse(state);
      })
      .catch((error) =>
        sendResponse({
          ok: false,
          error: true,
          message:
            error instanceof Error
              ? error.message
              : "Could not open listing editor.",
        })
      );
    return true;
  }

  if (message.type === "coachFillAll") {
    void (async () => {
      const pairing = await getPairing();
      if (!pairing) throw new Error("Connect a listing first.");
      let listing = pairing.listing;
      if (!listing) listing = await refreshListingCache();
      if (!listing) throw new Error("Could not load this listing yet.");
      const keys = ["title", "description", ...RA_DETAIL_FIELDS];
      const { filled } = await fillFieldsOnPage(
        listing,
        keys,
        listing.platform || null,
        sender.tab?.id ?? null
      );
      const state = await buildCoachState({
        message: filled
          ? `Filled ${filled} fields.`
          : "No matching fields found on this page.",
        error: !filled,
      });
      await broadcastCoachState();
      sendResponse(state);
    })().catch((error) =>
      sendResponse({
        ok: false,
        error: true,
          message:
            error instanceof Error ? error.message : "Couldn’t fill fields.",
      })
    );
    return true;
  }

  if (message.type === "listingCacheUpdated") {
    void broadcastCoachState()
      .then((state) => sendResponse(state))
      .catch(() => sendResponse({ ok: true }));
    return true;
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== "complete") return;
  if (!tab.url || !raIsListingEditUrl(tab.url)) return;
  void (async () => {
    try {
      await ensureContentScript(tabId);
      const match = await maybeAutoPairFromPage({ pageUrl: tab.url });
      const state = await buildCoachState({
        pageUrl: tab.url,
        platform: match.platform,
        signedIn: match.signedIn,
        appUrl: match.appUrl,
        forceUnpaired: !match.matched,
      });
      await chrome.tabs.sendMessage(tabId, {
        type: "coachStateUpdated",
        state,
      });
    } catch {
      // Content script may not be ready yet; page-coach will refresh on load.
    }
  })();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.token?.newValue == null && changes.listingId?.newValue == null) {
    void chrome.action.setBadgeText({ text: "" });
  }
  if (
    changes.listingCache ||
    changes.stepIndex ||
    changes.token ||
    changes.listingId
  ) {
    void broadcastCoachState();
  }
});
