export async function api(path, options = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      ...options,
      headers: { "Content-Type": "application/json", ...options.headers },
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: AbortSignal.timeout(30000),
    });
  } catch {
    throw new Error(
      options.method && options.method !== "GET"
        ? "Save could not be confirmed because the server did not respond. Check your connection and retry."
        : "Cannot load data. Check your connection and try again.",
    );
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    if (
      response.status === 401 &&
      !path.startsWith("/auth/") &&
      typeof window !== "undefined"
    )
      window.dispatchEvent(new Event("session-expired"));
    const error = new Error(
      result?.error ||
        "Cannot reach the POS server. Start the API and check database setup.",
    );
    error.status = response.status;
    throw error;
  }
  return result;
}
