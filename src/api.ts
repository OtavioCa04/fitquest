const TOKEN_KEY = "fitquest_token";
export const UNAUTHORIZED_EVENT = "fitquest:unauthorized";

export function token() {
  return localStorage.getItem(TOKEN_KEY);
}

export function saveToken(value: string) {
  localStorage.setItem(TOKEN_KEY, value);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

export async function api<T>(url: string, options: RequestInit = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      // O servidor usa o fuso do navegador para saber quando o "dia" do usuario vira.
      "X-Timezone": Intl.DateTimeFormat().resolvedOptions().timeZone,
      ...(token() ? { Authorization: `Bearer ${token()}` } : {}),
      ...options.headers,
    },
  });

  if (response.status === 401) {
    clearToken();
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  }

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || "Erro na requisicao.");
  }

  if (response.status === 204) return null as T;
  return response.json() as Promise<T>;
}
