import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import {
  DEFAULT_FEDERATION_INSTANCES,
  normalizeInstanceHost,
} from 'peertube-federated-search';
import type { VoyageSettings } from '../settings';

interface SettingsPanelProps {
  settings: VoyageSettings;
  onChange: (next: VoyageSettings) => void;
}

export function SettingsPanel({ settings, onChange }: SettingsPanelProps) {
  const [open, setOpen] = useState(false);
  const [newInstance, setNewInstance] = useState('');
  const [customDraft, setCustomDraft] = useState(settings.customEndpointUrl);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogId = useId();

  useEffect(() => {
    setCustomDraft(settings.customEndpointUrl);
  }, [settings.customEndpointUrl]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open]);

  const patch = (partial: Partial<VoyageSettings>) => {
    onChange({ ...settings, ...partial });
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

  const isLegacy = settings.backend === 'peerseek';

  return (
    <div className="settings-wrap" ref={wrapRef}>
      <button
        ref={triggerRef}
        type="button"
        className="theme-btn"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={dialogId}
        onClick={() => setOpen((o) => !o)}
        title="Search backend settings"
      >
        <span
          className={`settings-status-dot ${isLegacy ? 'legacy' : ''}`}
          aria-hidden="true"
        />
        <span>Backend</span>
      </button>

      {open && (
        <div
          id={dialogId}
          className="settings-popover"
          role="dialog"
          aria-label="Search backend settings"
        >
          <div className="settings-header">
            <h2>Search Backend Settings</h2>
            <button
              type="button"
              className="settings-close"
              aria-label="Close settings"
              onClick={() => {
                setOpen(false);
                triggerRef.current?.focus();
              }}
            >
              ×
            </button>
          </div>

          <div className="settings-section">
            <span className="settings-label">Backend</span>
            <div className="segmented-toggle" role="radiogroup" aria-label="Primary backend">
              <button
                type="button"
                role="radio"
                aria-checked={settings.backend === 'adapter'}
                className={`segmented-btn ${settings.backend === 'adapter' ? 'active' : ''}`}
                onClick={() => patch({ backend: 'adapter' })}
              >
                Open-Source Adapter
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={settings.backend === 'peerseek'}
                className={`segmented-btn ${settings.backend === 'peerseek' ? 'active' : ''}`}
                onClick={() => patch({ backend: 'peerseek' })}
              >
                PeerSeek (Legacy)
              </button>
            </div>
            <p className="settings-note">
              {settings.backend === 'adapter'
                ? 'Powered by the standalone AGPLv3 peertube-federated-search adapter.'
                : 'Opt-in legacy mode using the proprietary peerseek.video API.'}
            </p>
          </div>

          {settings.backend === 'adapter' && (
            <>
              <div className="settings-section">
                <div className="settings-toggle-row">
                  <div className="settings-toggle-text">
                    <span className="settings-toggle-title">
                      Direct Federation for browsing
                    </span>
                    <span className="settings-note">
                      Home, Latest, and Categories query your instance list directly instead of Sepia Search.
                    </span>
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
              </div>

              <div className="settings-section">
                <span className="settings-label">Search Endpoint</span>
                <div className="segmented-toggle" role="radiogroup" aria-label="Search endpoint">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={settings.adapterSearchMode === 'sepia'}
                    className={`segmented-btn ${settings.adapterSearchMode === 'sepia' ? 'active' : ''}`}
                    onClick={() => patch({ adapterSearchMode: 'sepia' })}
                  >
                    Sepia Search
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={settings.adapterSearchMode === 'custom'}
                    className={`segmented-btn ${settings.adapterSearchMode === 'custom' ? 'active' : ''}`}
                    onClick={() => patch({ adapterSearchMode: 'custom' })}
                  >
                    Custom URL
                  </button>
                </div>

                {settings.adapterSearchMode === 'custom' ? (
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
                ) : (
                  <p className="settings-note">
                    Defaults to official AGPLv3 Sepia Search (sepiasearch.org).
                  </p>
                )}
              </div>

              {settings.useDirectFederationBrowse && (
                <div className="settings-section">
                  <span className="settings-label">Browsing Instances</span>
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
            </>
          )}
        </div>
      )}
    </div>
  );
}
