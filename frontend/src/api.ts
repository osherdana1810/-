// Thin client for the FastAPI backend. The token lives in localStorage; it is never logged.

export const API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ?? "";
const TOKEN_KEY = "warranty.token";

export type Status = "ok" | "soon" | "expired" | "unknown";

export interface User {
  id: number;
  email: string;
}

export interface Document {
  id: number;
  product_id: number;
  kind: "receipt" | "warranty";
  file_path: string;
  uploaded_at: string;
}

export interface Product {
  id: number;
  name: string;
  brand: string | null;
  model: string | null;
  store: string | null;
  price: number | null;
  currency: string | null;
  purchase_date: string | null;
  warranty_months: number | null;
  room: string | null;
  support_phone: string | null;
  notes: string | null;
  end_date: string | null;
  days_left: number | null;
  status: Status;
  documents?: Document[];
}

export interface ProductInput {
  name: string;
  brand?: string | null;
  model?: string | null;
  store?: string | null;
  price?: number | null;
  purchase_date?: string | null;
  warranty_months?: number | null;
  room?: string | null;
  support_phone?: string | null;
  notes?: string | null;
}

export interface Config {
  disclaimer: string;
  reminder_lead_days: number;
  ai_enabled: boolean;
  accessibility_options: Record<string, string>;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export const SESSION_EXPIRED_EVENT = "warranty:session-expired";

async function request<T>(path: string, init: RequestInit = {}, expectJson = true): Promise<T> {
  const headers = new Headers(init.headers);
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(`${API_URL}${path}`, { ...init, headers });
  if (response.status === 401 && token) {
    setToken(null);
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  }
  if (!response.ok) {
    let detail = "משהו השתבש. נסו שוב.";
    try {
      const body = await response.json();
      if (typeof body.detail === "string") detail = body.detail;
    } catch {
      /* keep default message */
    }
    throw new ApiError(response.status, detail);
  }
  if (!expectJson || response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/** Download a file that needs the auth header (the browser cannot send it on a plain link). */
export async function downloadBlob(path: string, filename: string): Promise<void> {
  const token = getToken();
  const response = await fetch(`${API_URL}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) throw new ApiError(response.status, "ההורדה נכשלה");
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function openDocument(documentId: number): Promise<void> {
  const token = getToken();
  const response = await fetch(`${API_URL}/api/documents/${documentId}/file`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) throw new ApiError(response.status, "לא ניתן לפתוח את המסמך");
  const url = URL.createObjectURL(await response.blob());
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export const api = {
  config: () => request<Config>("/api/config"),
  register: (email: string, password: string) =>
    request<{ token: string; user: User }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  login: (email: string, password: string) =>
    request<{ token: string; user: User }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  me: () => request<User>("/api/auth/me"),

  products: () => request<Product[]>("/api/products"),
  rooms: () => request<string[]>("/api/rooms"),
  product: (id: number) => request<Product>(`/api/products/${id}`),
  createProduct: (input: ProductInput) =>
    request<Product>("/api/products", { method: "POST", body: JSON.stringify(input) }),
  createProductWithDocument: (input: ProductInput, kind: "receipt" | "warranty", file: File) => {
    const data = new FormData();
    data.append("product", JSON.stringify(input));
    data.append("kind", kind);
    data.append("file", file);
    return request<Product>("/api/products/with-document", { method: "POST", body: data });
  },
  deleteProduct: (id: number) => request<void>(`/api/products/${id}`, { method: "DELETE" }, false),

  uploadDocument: (productId: number, kind: "receipt" | "warranty", file: File) => {
    const form = new FormData();
    form.append("kind", kind);
    form.append("file", file);
    return request<Document>(`/api/products/${productId}/documents`, { method: "POST", body: form });
  },
  extract: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<{ fields: Partial<ProductInput> & Record<string, unknown>; disclaimer: string }>(
      "/api/extract",
      { method: "POST", body: form },
    );
  },
  ask: (productId: number, question: string) =>
    request<{ answer: string; disclaimer: string }>(`/api/products/${productId}/ask`, {
      method: "POST",
      body: JSON.stringify({ question }),
    }),
  letter: (productId: number, channel: "whatsapp" | "email", problem: string, sender: string) => {
    const params = new URLSearchParams({ channel, problem, sender });
    return request<{ body: string; subject?: string }>(`/api/products/${productId}/letter?${params}`);
  },
  reminders: () => request<{ items: Product[]; expired: number; soon: number }>("/api/reminders"),

  a11y: () => request<Record<string, boolean>>("/api/settings/accessibility"),
  setA11y: (key: string, enabled: boolean) =>
    request<Record<string, boolean>>("/api/settings/accessibility", {
      method: "PUT",
      body: JSON.stringify({ key, enabled }),
    }),
  deleteMyData: () => request<void>("/api/data", { method: "DELETE" }, false),
};
