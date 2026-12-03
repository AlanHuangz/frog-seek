import React, { useEffect, useMemo, useState } from 'react';
import { Compass, BookOpen, Gamepad2, Settings, Sparkles, WifiOff } from 'lucide-react';
import { FROGS_DATA } from './data/frogs';
import { AppSettings, DiscoveryEntry, FrogSpecies, IdentificationResult } from './types';
import {
  clearDiscoveries,
  loadDiscoveries,
  loadSettings,
  playFeedbackTone,
  recordDiscovery,
  saveSettings,
} from './utils/storage';
import { IdentifyStage } from './components/IdentifyStage';
import { FieldGuide } from './components/FieldGuide';
import { SoundMatchGame } from './components/SoundMatchGame';
import { FrogDetailModal } from './components/FrogDetailModal';
import { SettingsModal } from './components/SettingsModal';

type MainTab = 'identify' | 'guide' | 'game';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<MainTab>('identify');
  const [discoveries, setDiscoveries] = useState<Record<string, DiscoveryEntry>>(() =>
    loadDiscoveries()
  );
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [isOffline, setIsOffline] = useState(() => !navigator.onLine);

  const [activeFrog, setActiveFrog] = useState<FrogSpecies | null>(null);
  const [activeIdResult, setActiveIdResult] = useState<IdentificationResult | null>(null);
  const [autoPlayModal, setAutoPlayModal] = useState(false);
  const [isNewDiscovery, setIsNewDiscovery] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  // Register offline-first PWA service worker (relative path for subpath/GitHub Pages support)
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }, []);

  // Track live online / offline state
  useEffect(() => {
    const goOnline = () => setIsOffline(false);
    const goOffline = () => setIsOffline(true);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  // Lock background page scroll while modal sheets are open
  useEffect(() => {
    if (activeFrog || showSettings) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = prev;
      };
    }
  }, [activeFrog, showSettings]);

  const discoveredCount = useMemo(
    () => Object.keys(discoveries).filter((id) => FROGS_DATA.some((f) => f.id === id)).length,
    [discoveries]
  );

  const recentFrogs = useMemo(() => {
    const entries = Object.values(discoveries).sort((a, b) => b.firstFoundAt - a.firstFoundAt);
    return entries
      .map((e) => FROGS_DATA.find((f) => f.id === e.frogId))
      .filter(Boolean)
      .slice(0, 6) as FrogSpecies[];
  }, [discoveries]);

  const handleIdentified = (frog: FrogSpecies, result?: IdentificationResult) => {
    const { entries, isNew } = recordDiscovery(frog.id, result?.mode || 'photo');
    setDiscoveries(entries);
    setIsNewDiscovery(isNew);
    setActiveFrog(frog);
    setActiveIdResult(result || null);
    setAutoPlayModal(settings.autoPlayAfterIdentify);
    playFeedbackTone('success');
  };

  const handleOpenFrog = (frog: FrogSpecies, autoPlay = false) => {
    setActiveFrog(frog);
    setActiveIdResult(null);
    setIsNewDiscovery(false);
    setAutoPlayModal(autoPlay);
  };

  const handleMarkDiscovered = (frog: FrogSpecies) => {
    const { entries, isNew } = recordDiscovery(frog.id, 'manual');
    setDiscoveries(entries);
    setIsNewDiscovery(isNew);
    playFeedbackTone('success');
  };

  const handleSaveSettings = (next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  };

  const handleResetDiscoveries = () => {
    clearDiscoveries();
    setDiscoveries({});
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-brand">
          <div className="brand-logo" aria-hidden="true">
            🐸
          </div>
          <div>
            <h1>蛙蛙尋聲</h1>
            <p>Seek 拍照 × 蛙抵家聽聲 · 離線親子圖鑑</p>
          </div>
        </div>

        <div className="header-right">
          <button
            type="button"
            className="badge-counter-btn"
            onClick={() => setActiveTab('guide')}
            title="已收集青蛙進度"
          >
            <Sparkles size={14} />
            <span>
              {discoveredCount}/{FROGS_DATA.length}
            </span>
          </button>
          <button
            type="button"
            className={`settings-icon-btn ${settings.geminiApiKey ? 'configured' : ''}`}
            onClick={() => setShowSettings(true)}
            aria-label="打開設定"
            title="離線包與 App 設定"
          >
            <Settings size={20} />
          </button>
        </div>
      </header>

      {isOffline && (
        <div className="offline-live-banner">
          <WifiOff size={15} />
          <span>目前為離線模式：台灣全套 {FROGS_DATA.length} 種青蛙圖鑑、離線叫聲與已快取的 BioCLIP 識圖皆可照常使用！</span>
        </div>
      )}

      <main className="app-main">
        {activeTab === 'identify' && (
          <IdentifyStage
            apiKey={settings.geminiApiKey}
            isOffline={isOffline}
            recentFrogs={recentFrogs}
            onIdentified={handleIdentified}
            onOpenFrog={handleOpenFrog}
            onOpenSettings={() => setShowSettings(true)}
          />
        )}

        {activeTab === 'guide' && (
          <FieldGuide discoveries={discoveries} onSelectFrog={handleOpenFrog} />
        )}

        {activeTab === 'game' && (
          <SoundMatchGame onOpenFrog={(frog) => handleOpenFrog(frog, false)} />
        )}
      </main>

      <nav className="bottom-nav" aria-label="主導覽">
        <button
          type="button"
          className={`nav-item ${activeTab === 'identify' ? 'active' : ''}`}
          onClick={() => setActiveTab('identify')}
        >
          <Compass size={22} />
          <span>識蛙 · 聽聲</span>
        </button>
        <button
          type="button"
          className={`nav-item ${activeTab === 'guide' ? 'active' : ''}`}
          onClick={() => setActiveTab('guide')}
        >
          <BookOpen size={22} />
          <span>青蛙圖鑑</span>
        </button>
        <button
          type="button"
          className={`nav-item ${activeTab === 'game' ? 'active' : ''}`}
          onClick={() => setActiveTab('game')}
        >
          <Gamepad2 size={22} />
          <span>聽聲猜蛙</span>
        </button>
      </nav>

      {activeFrog && (
        <FrogDetailModal
          frog={activeFrog}
          idResult={activeIdResult}
          isDiscovered={Boolean(discoveries[activeFrog.id])}
          isNewDiscovery={isNewDiscovery}
          autoPlaySound={autoPlayModal}
          onClose={() => {
            setActiveFrog(null);
            setActiveIdResult(null);
          }}
          onMarkDiscovered={handleMarkDiscovered}
          onSelectAlternative={(altFrog) => {
            setActiveFrog(altFrog);
            setAutoPlayModal(true);
          }}
        />
      )}

      {showSettings && (
        <SettingsModal
          settings={settings}
          onSave={handleSaveSettings}
          onResetDiscoveries={handleResetDiscoveries}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
};

export default App;
