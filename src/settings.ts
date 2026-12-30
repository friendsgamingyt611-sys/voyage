import {
  DEFAULT_FEDERATION_INSTANCES,
  DEFAULT_SEPIA_SEARCH_URL,
  normalizeInstanceHost,
} from 'peertube-federated-search';

export type BackendMode = 'adapter' | 'peerseek';
export type AdapterSearchMode = 'sepia' | 'custom';

export interface VoyageSettings {
  /** Primary backend toggle: Open-Source Adapter (default) vs Legacy PeerSeek. */
  backend: BackendMode;
  /** When using the adapter, route empty-query Home/Latest/Categories to Direct Federation. */
  useDirectFederationBrowse: boolean;
  /** When using the adapter, route keyword searches to Direct Federation as well. */
  useDirectFederationSearch: boolean;
  /** Inside the adapter, query Sepia Search (default) or a user-supplied PeerTube/Sepia URL. */
  adapterSearchMode: AdapterSearchMode;
  /** Custom Sepia Search or PeerTube instance base URL when `adapterSearchMode === 'custom'`. */
  customEndpointUrl: string;
  /** PeerTube instances queried directly and merged client-side for browsing. */
  federationInstances: string[];
}

export const SETTINGS_STORAGE_KEY = 'voyage:v2:settings';

export const DEFAULT_SETTINGS: VoyageSettings = {
  backend: 'adapter',
  useDirectFederationBrowse: false,
  useDirectFederationSearch: false,
  adapterSearchMode: 'sepia',
  customEndpointUrl: '',
  federationInstances: [...DEFAULT_FEDERATION_INSTANCES],
};

export function sanitizeInstanceList(input: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of input) {
    const host = normalizeInstanceHost(item);
    if (host && !seen.has(host)) {
      seen.add(host);
      out.push(host);
    }
  }
  return out;
}

export function loadSettings(): VoyageSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS, federationInstances: [...DEFAULT_SETTINGS.federationInstances] };
    const parsed = JSON.parse(raw) as Partial<VoyageSettings>;
    const instances = Array.isArray(parsed.federationInstances)
      ? sanitizeInstanceList(parsed.federationInstances)
      : [...DEFAULT_SETTINGS.federationInstances];

    return {
      backend: parsed.backend === 'peerseek' ? 'peerseek' : 'adapter',
      useDirectFederationBrowse:
        typeof parsed.useDirectFederationBrowse === 'boolean'
          ? parsed.useDirectFederationBrowse
          : DEFAULT_SETTINGS.useDirectFederationBrowse,
      useDirectFederationSearch:
        typeof parsed.useDirectFederationSearch === 'boolean'
          ? parsed.useDirectFederationSearch
          : DEFAULT_SETTINGS.useDirectFederationSearch,
      adapterSearchMode: parsed.adapterSearchMode === 'custom' ? 'custom' : 'sepia',
      customEndpointUrl:
        typeof parsed.customEndpointUrl === 'string' ? parsed.customEndpointUrl.trim() : '',
      federationInstances:
        instances.length > 0 ? instances : [...DEFAULT_SETTINGS.federationInstances],
    };
  } catch {
    return { ...DEFAULT_SETTINGS, federationInstances: [...DEFAULT_SETTINGS.federationInstances] };
  }
}

export function saveSettings(next: VoyageSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

export function describeActiveBackend(
  settings: VoyageSettings,
  hasQuery: boolean,
): { label: string; placeholder: string; attribution: string } {
  if (settings.backend === 'peerseek') {
    return {
      label: 'PeerSeek (Legacy)',
      placeholder: 'Search PeerTube via PeerSeek...',
      attribution: 'Using PeerSeek API (proprietary)',
    };
  }

  const usingCustom =
    settings.adapterSearchMode === 'custom' && settings.customEndpointUrl.trim().length > 0;
  const searchName = settings.useDirectFederationSearch
    ? 'Direct Federation'
    : usingCustom
      ? normalizeInstanceHost(settings.customEndpointUrl)
      : 'Sepia Search';
  const searchUrl = settings.useDirectFederationSearch
    ? `${settings.federationInstances.length} instances`
    : usingCustom
      ? settings.customEndpointUrl
      : DEFAULT_SEPIA_SEARCH_URL;

  if (!hasQuery && settings.useDirectFederationBrowse) {
    return {
      label: 'Direct Federation',
      placeholder: `Search PeerTube via ${searchName}...`,
      attribution: settings.useDirectFederationSearch
        ? `Open-source adapter · Direct Federation (${settings.federationInstances.length} instances)`
        : `Open-source adapter · Direct Federation + ${searchName}`,
    };
  }

  return {
    label: searchName,
    placeholder: `Search PeerTube via ${searchName}...`,
    attribution: settings.useDirectFederationSearch
      ? `Open-source adapter · Direct Federation (${searchUrl})`
      : `Powered by open-source ${searchName} (${searchUrl.replace(/^https?:\/\//, '')})`,
  };
}
