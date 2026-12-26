// Remembers which room this tab is hosting, so a reload gets back into it.
const STORAGE_KEY = "hfo-host";

export interface SavedHost {
  code: string;
  hostToken: string;
}

export function loadHost(): SavedHost | null {
  const saved = sessionStorage.getItem(STORAGE_KEY);
  return saved ? (JSON.parse(saved) as SavedHost) : null;
}

export const saveHost = (host: SavedHost) => sessionStorage.setItem(STORAGE_KEY, JSON.stringify(host));
export const forgetHost = () => sessionStorage.removeItem(STORAGE_KEY);
