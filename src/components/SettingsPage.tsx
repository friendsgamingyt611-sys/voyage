import { useEffect, useState, type FormEvent } from 'react';
import {
  DEFAULT_FEDERATION_INSTANCES,
  normalizeInstanceHost,
} from 'peertube-federated-search';
import {
  LANGUAGE_CODES,
  getDefaultLang,
  languageName,
  setDefaultLang,
} from '../filters';
import type { VoyageSettings } from '../settings';
import { THEMES, type ColorMode } from '../theme';

type SettingsTab = 'appearance' | 'language' | 'backend';

interface SettingsPageProps {
  settings: VoyageSettings;
  onChangeSettings: (next: VoyageSettings) => void;
  mode: ColorMode;
  onChangeMode: (mode: ColorMode) => void;
  themeId: string;
  onChangeThemeId: (id: string) => void;
  onBack: () => void;
}

function matchesQuery(q: string, text: string): boolean {
  if (!q) return true;
  return text.toLowerCase().includes(q);
}

export function SettingsPage({
  settings,
  onChangeSettings,
  mode,
  onChangeMode,
  themeId,
  onChangeThemeId,
  onBack,
}: SettingsPageProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('appearance');
  const [searchDraft, setSearchDraft] = useState('');
  const [defaultLang, setDefaultLangState] = useState<string>(() => getDefaultLang());
  const [newInstance, setNewInstance] = useState('');
  const [customDraft, setCustomDraft] = useState(settings.customEndpointUrl);

  useEffect(() => {
    setCustomDraft(settings.customEndpointUrl);
  }, [settings.customEndpointUrl]);

  const patch = (partial: Partial<VoyageSettings>) => {
    onChangeSettings({ ...settings, ...partial });
  };

  const handleSelectDefaultLang = (code: string) => {
    setDefaultLang(code);
    setDefaultLangState(code);
    window.dispatchEvent(new PopStateEvent('popstate'));
  };

  const handleAddInstance = (e: FormEvent) => {
    e.preventDefault();
    const host = normalizeInstanceHost(newInstance);
    if (!host) return;
    if (!settings.federationInstances.includes(host)) {
      patch({ federationInstances: [...settings.federationInstances, host] });
    }
    setNewInstance('');
  };

  const handleRemoveInstance = (host: string) => {
    if (settings.federationInstances.length <= 1) return;
    patch({
      federationInstances: settings.federationInstances.filter((h) => h !== host),
    });
  };

  const handleSaveCustomUrl = () => {
    const clean = customDraft.trim().replace(/\/+$/, '');
    patch({
      adapterSearchMode: clean ? 'custom' : 'sepia',
      customEndpointUrl: clean,
    });
  };

  const q = searchDraft.trim().toLowerCase();
  const isAdapter = settings.backend === 'adapter';

  const showModeRow = matchesQuery(q, 'color mode dark light theme appearance');
  const showThemeRow = matchesQuery(
    q,
    `theme color accent palette ${THEMES.map((t) => t.name).join(' ')}`,
  );
  const showAppearanceSection = q ? showModeRow || showThemeRow : activeTab === 'appearance';

  const showLangRow = matchesQuery(q, 'default language en english locale');
  const showLanguageSection = q ? showLangRow : activeTab === 'language';

  const showPrimaryBackendRow = matchesQuery(
    q,
    'primary backend adapter peerseek open source legacy',
  );
  const anyDirectFed = settings.useDirectFederationBrowse || settings.useDirectFederationSearch;
  const showFedRow =
    isAdapter && matchesQuery(q, 'direct federation browse home latest categories instances');
  const showFedSearchRow =
    isAdapter && matchesQuery(q, 'direct federation search query keyword instances');
  const showEndpointRow =
    isAdapter &&
    !settings.useDirectFederationSearch &&
    matchesQuery(q, 'search endpoint sepia custom url instance');
  const showInstancesRow =
    isAdapter &&
    anyDirectFed &&
    matchesQuery(q, 'browsing search instances host list add remove reset');
  const showBackendSection = q
    ? showPrimaryBackendRow || showFedRow || showFedSearchRow || showEndpointRow || showInstancesRow
    : activeTab === 'backend';

  const anyVisible = showAppearanceSection || showLanguageSection || showBackendSection;
  const activeTheme = THEMES.find((t) => t.id === themeId) ?? THEMES[0];

  const selectTab = (tab: SettingsTab) => {
    setActiveTab(tab);
    setSearchDraft('');
  };

  return (
    <div className="settings-page">
      <aside className="settings-sidebar">
        <div className="settings-sidebar-header">
          <button
            type="button"
            className="settings-back-btn"
            onClick={onBack}
            aria-label="Back to Voyage"
            title="Back to Voyage"
          >
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M19 12H5M12 19l-7-7 7-7" />
            </svg>
          </button>
          <h1 className="settings-page-title">Settings</h1>
        </div>

        <nav className="settings-nav" aria-label="Settings sections">
          <button
            type="button"
            className={`settings-nav-btn ${!q && activeTab === 'appearance' ? 'active' : ''}`}
            onClick={() => selectTab('appearance')}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
              <circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
              <circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
              <circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
              <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z" />
            </svg>
            <span>Appearance</span>
          </button>

          <button
            type="button"
            className={`settings-nav-btn ${!q && activeTab === 'language' ? 'active' : ''}`}
            onClick={() => selectTab('language')}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m5 8 6 6M4 14l6-6 2-3M2 5h12M7 2h1M22 22l-5-10-5 10M14 18h6" />
            </svg>
            <span>Language</span>
          </button>

          <button
            type="button"
            className={`settings-nav-btn ${!q && activeTab === 'backend' ? 'active' : ''}`}
            onClick={() => selectTab('backend')}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m21 21-4.35-4.35" />
            </svg>
            <span>Search backend</span>
          </button>
        </nav>
      </aside>

      <div className="settings-main">
        <div className="settings-topbar">
          <div className="settings-search-pill">
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m21 21-4.35-4.35" />
            </svg>
            <input
              type="search"
              placeholder="Search settings"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              aria-label="Search settings"
            />
          </div>
        </div>

        <main className="settings-content">
          <div className="settings-container">
            {showAppearanceSection && (
              <section className="settings-group">
                <h2 className="settings-group-title">Appearance</h2>
                <div className="settings-card">
                  {(!q || showModeRow) && (
                    <div className="settings-row">
                      <div className="settings-row-info">
                        <div className="settings-row-title">Color mode</div>
                        <div className="settings-row-desc">
                          Choose dark or light surfaces.
                        </div>
                      </div>
                      <div
                        className="settings-seg"
                        role="radiogroup"
                        aria-label="Color mode"
                      >
                        <button
                          type="button"
                          role="radio"
                          aria-checked={mode === 'dark'}
                          className={`settings-seg-btn ${mode === 'dark' ? 'active' : ''}`}
                          onClick={() => onChangeMode('dark')}
                        >
                          Dark
                        </button>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={mode === 'light'}
                          className={`settings-seg-btn ${mode === 'light' ? 'active' : ''}`}
                          onClick={() => onChangeMode('light')}
                        >
                          Light
                        </button>
                      </div>
                    </div>
                  )}

                  {(!q || showThemeRow) && (
                    <div className="settings-row stacked">
                      <div className="settings-row-head">
                        <div className="settings-row-info">
                          <div className="settings-row-title">Theme color</div>
                          <div className="settings-row-desc">
                            Accent color for buttons, active tabs, seek bar, and links.
                          </div>
                        </div>
                        <span className="settings-row-meta">{activeTheme.name}</span>
                      </div>

                      <div className="settings-theme-grid" role="radiogroup" aria-label="Theme color">
                        {THEMES.map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            role="radio"
                            aria-checked={t.id === themeId}
                            className={`settings-theme-option ${t.id === themeId ? 'selected' : ''}`}
                            onClick={() => onChangeThemeId(t.id)}
                          >
                            <span
                              className="theme-swatch"
                              style={{ background: t[mode].grad }}
                              aria-hidden="true"
                            />
                            <span>{t.name}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </section>
            )}

            {showLanguageSection && (
              <section className="settings-group">
                <h2 className="settings-group-title">Language</h2>
                <div className="settings-card">
                  <div className="settings-row">
                    <div className="settings-row-info">
                      <div className="settings-row-title">Default language</div>
                      <div className="settings-row-desc">
                        Applied automatically when browsing or searching without an explicit filter.
                      </div>
                    </div>
                    <select
                      className="settings-select"
                      value={defaultLang}
                      onChange={(e) => handleSelectDefaultLang(e.target.value)}
                      aria-label="Default language"
                    >
                      <option value="">Any language (N/A)</option>
                      {LANGUAGE_CODES.map((code) => (
                        <option key={code} value={code}>
                          {code.toUpperCase()} — {languageName(code)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </section>
            )}

            {showBackendSection && (
              <section className="settings-group">
                <h2 className="settings-group-title">Search backend</h2>
                <div className="settings-card">
                  {(!q || showPrimaryBackendRow) && (
                    <div className="settings-row">
                      <div className="settings-row-info">
                        <div className="settings-row-title">Primary backend</div>
                        <div className="settings-row-desc">
                          {isAdapter
                            ? 'Standalone AGPLv3 peertube-federated-search adapter.'
                            : 'Opt-in legacy mode using the proprietary peerseek.video API.'}
                        </div>
                      </div>
                      <div
                        className="settings-seg"
                        role="radiogroup"
                        aria-label="Primary backend"
                      >
                        <button
                          type="button"
                          role="radio"
                          aria-checked={isAdapter}
                          className={`settings-seg-btn ${isAdapter ? 'active' : ''}`}
                          onClick={() => patch({ backend: 'adapter' })}
                        >
                          Open-Source
                        </button>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={!isAdapter}
                          className={`settings-seg-btn ${!isAdapter ? 'active' : ''}`}
                          onClick={() => patch({ backend: 'peerseek' })}
                        >
                          PeerSeek
                        </button>
                      </div>
                    </div>
                  )}

                  {isAdapter && (!q || showFedRow) && (
                    <div className="settings-row">
                      <div className="settings-row-info">
                        <div className="settings-row-title">
                          Direct Federation for browsing
                        </div>
                        <div className="settings-row-desc">
                          Home, Latest, and Categories query your instance list directly instead of Sepia Search.
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={settings.useDirectFederationBrowse}
                        aria-label="Toggle Direct Federation for browsing"
                        className="switch-btn"
                        onClick={() =>
                          patch({
                            useDirectFederationBrowse: !settings.useDirectFederationBrowse,
                          })
                        }
                      >
                        <span className="switch-thumb" aria-hidden="true" />
                      </button>
                    </div>
                  )}

                  {isAdapter && (!q || showFedSearchRow) && (
                    <div className="settings-row">
                      <div className="settings-row-info">
                        <div className="settings-row-title">
                          Direct Federation for search
                        </div>
                        <div className="settings-row-desc">
                          Keyword searches query your instance list directly (with native relevance sorting).
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={settings.useDirectFederationSearch}
                        aria-label="Toggle Direct Federation for search"
                        className="switch-btn"
                        onClick={() =>
                          patch({
                            useDirectFederationSearch: !settings.useDirectFederationSearch,
                          })
                        }
                      >
                        <span className="switch-thumb" aria-hidden="true" />
                      </button>
                    </div>
                  )}

                  {isAdapter && !settings.useDirectFederationSearch && (!q || showEndpointRow) && (
                    <div className="settings-row stacked">
                      <div className="settings-row-head">
                        <div className="settings-row-info">
                          <div className="settings-row-title">Search endpoint</div>
                          <div className="settings-row-desc">
                            Sepia Search (default) or any self-hosted PeerTube / search-index URL.
                          </div>
                        </div>
                        <div
                          className="settings-seg"
                          role="radiogroup"
                          aria-label="Search endpoint"
                        >
                          <button
                            type="button"
                            role="radio"
                            aria-checked={settings.adapterSearchMode === 'sepia'}
                            className={`settings-seg-btn ${settings.adapterSearchMode === 'sepia' ? 'active' : ''}`}
                            onClick={() => patch({ adapterSearchMode: 'sepia' })}
                          >
                            Sepia Search
                          </button>
                          <button
                            type="button"
                            role="radio"
                            aria-checked={settings.adapterSearchMode === 'custom'}
                            className={`settings-seg-btn ${settings.adapterSearchMode === 'custom' ? 'active' : ''}`}
                            onClick={() => patch({ adapterSearchMode: 'custom' })}
                          >
                            Custom URL
                          </button>
                        </div>
                      </div>

                      {settings.adapterSearchMode === 'custom' && (
                        <div className="settings-input-row">
                          <input
                            type="text"
                            className="settings-input"
                            placeholder="https://your-instance.example"
                            value={customDraft}
                            onChange={(e) => setCustomDraft(e.target.value)}
                            onBlur={handleSaveCustomUrl}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleSaveCustomUrl();
                              }
                            }}
                            aria-label="Custom PeerTube or Sepia Search URL"
                          />
                          <button
                            type="button"
                            className="settings-small-btn"
                            onClick={handleSaveCustomUrl}
                          >
                            Save
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {isAdapter && anyDirectFed && (!q || showInstancesRow) && (
                    <div className="settings-row stacked">
                      <div className="settings-row-info">
                        <div className="settings-row-title">Direct Federation instances</div>
                        <div className="settings-row-desc">
                          Queried directly and merged client-side when Direct Federation browsing or search is enabled.
                        </div>
                      </div>

                      <div className="instance-chips">
                        {settings.federationInstances.map((host) => (
                          <span key={host} className="instance-chip">
                            <span>{host}</span>
                            {settings.federationInstances.length > 1 && (
                              <button
                                type="button"
                                aria-label={`Remove ${host}`}
                                onClick={() => handleRemoveInstance(host)}
                              >
                                ×
                              </button>
                            )}
                          </span>
                        ))}
                      </div>

                      <form className="settings-input-row" onSubmit={handleAddInstance}>
                        <input
                          type="text"
                          className="settings-input"
                          placeholder="Add instance (e.g. peertube.cpy.re)"
                          value={newInstance}
                          onChange={(e) => setNewInstance(e.target.value)}
                          aria-label="Add PeerTube instance hostname"
                        />
                        <button type="submit" className="settings-small-btn">
                          Add
                        </button>
                      </form>

                      <button
                        type="button"
                        className="settings-link-btn"
                        onClick={() =>
                          patch({ federationInstances: [...DEFAULT_FEDERATION_INSTANCES] })
                        }
                      >
                        Reset to default instances
                      </button>
                    </div>
                  )}
                </div>
              </section>
            )}

            {!anyVisible && (
              <div className="settings-empty">No matching settings.</div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
