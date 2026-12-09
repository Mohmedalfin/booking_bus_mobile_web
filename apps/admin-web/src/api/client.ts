const baseUrl = import.meta.env.VITE_API_BASE_URL || "/api/v1";
export async function apiGet<T>(path: string): Promise<T> {
  const response = await fetch(baseUrl + path);
  const body = await response.json();
  if (!response.ok)
    throw new Error(body.error?.message || "Server tidak dapat dihubungi");
  return body.data as T;
}
