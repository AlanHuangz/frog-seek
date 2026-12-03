import React, { useState } from 'react';
import {
  X,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Smartphone,
  Volume2,
  Trash2,
  Loader2,
  Eye,
  EyeOff,
  DownloadCloud,
} from 'lucide-react';
import { AppSettings } from '../types';
import { testGeminiApiKey } from '../services/gemini';
import { isOfflinePackReady, prepareFullOfflinePack } from '../utils/offline';

interface SettingsModalProps {
  settings: AppSettings;
  onSave: (next: AppSettings) => void;
  onResetDiscoveries: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onSave,
  onResetDiscoveries,
  onClose,
}) => {
  const [apiKey, setApiKey] = useState(settings.geminiApiKey);
  const [autoPlay, setAutoPlay] = useState(settings.autoPlayAfterIdentify);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testState, setTestState] = useState<'idle' | 'ok' | 'fail'>('idle');
  const [offlineReady, setOfflineReady] = useState(() => isOfflinePackReady());
  const [downloadingOffline, setDownloadingOffline] = useState(false);
  const [offlineMsg, setOfflineMsg] = useState('');
  const [offlinePct, setOfflinePct] = useState(0);

  const handleSave = () => {
    onSave({
      geminiApiKey: apiKey.trim(),
      autoPlayAfterIdentify: autoPlay,
    });
    onClose();
  };

  const handleTest = async () => {
    if (!apiKey.trim()) return;
    setTesting(true);
    setTestState('idle');
    const ok = await testGeminiApiKey(apiKey.trim()).catch(() => false);
    setTestState(ok ? 'ok' : 'fail');
    setTesting(false);
  };

  const handleDownloadOffline = async () => {
    setDownloadingOffline(true);
    setOfflinePct(5);
    setOfflineMsg('開始快取離線圖鑑、叫聲與 BioCLIP 模型…');
    try {
      await prepareFullOfflinePack((info) => {
        setOfflinePct(info.percent);
        setOfflineMsg(info.message);
      });
      setOfflineReady(true);
    } catch {
      setOfflineMsg('下載中斷，請確認網路連線後再試一次');
    } finally {
      setDownloadingOffline(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet settings-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="settings-header">
          <h2>⚙️ App 設定與離線管理</h2>
          <button className="modal-close-inline" onClick={onClose} aria-label="關閉">
            <X size={20} />
          </button>
        </div>

        <div className="settings-body">
          {/* Offline Pack Management */}
          <div className="settings-card">
            <div className="settings-card-title">
              <DownloadCloud size={18} />
              <strong>離線完整包（免連筆電、沒訊號也能用）</strong>
            </div>
            <p className="settings-desc">
              一次將 <strong>台灣全套 38 種青蛙照片、離線叫聲錄音、BioCLIP 辨識模型</strong> 存入手機快取，之後開啟飛航模式也能拍照辨識並播放叫聲！
            </p>
            {downloadingOffline ? (
              <div className="offline-prep-progress">
                <div className="offline-prep-top">
                  <Loader2 className="spin" size={15} />
                  <span>{offlineMsg}</span>
                  <strong>{offlinePct}%</strong>
                </div>
                <div className="model-progress-track">
                  <div className="model-progress-fill" style={{ width: `${offlinePct}%` }} />
                </div>
              </div>
            ) : (
              <div className="key-test-row">
                <button type="button" className="btn-primary-sm" onClick={handleDownloadOffline}>
                  <DownloadCloud size={15} />
                  {offlineReady ? '重新檢查／更新離線快取' : '一鍵下載離線完整包'}
                </button>
                {offlineReady && (
                  <span className="test-ok">
                    <CheckCircle2 size={15} /> 已可完全離線使用
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Optional Cloud Gemini Key */}
          <div className="settings-card">
            <div className="settings-card-title">
              <KeyRound size={18} />
              <strong>選配升級：雲端 Gemini 專家引擎</strong>
            </div>
            <p className="settings-desc">
              <strong>拍照識蛙已內建免費離線 BioCLIP 模型，不填 Key 也能直接辨識！</strong>
              若想額外開啟「AI 自動聽錄音辨蛙」或辨識台灣 38 種以外的全球罕見蛙種，可免費領取並填入 Google Gemini API Key（只保存在您的手機瀏覽器）。
            </p>

            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className="key-guide-link"
            >
              前往 Google AI Studio 免費領取 API Key <ExternalLink size={14} />
            </a>

            <div className="key-input-row">
              <input
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => {
                  setApiKey(e.target.value);
                  setTestState('idle');
                }}
                placeholder="貼上 AIzaSy... 開頭的 API Key（選填）"
              />
              <button
                type="button"
                className="icon-toggle-btn"
                onClick={() => setShowKey((v) => !v)}
                aria-label="顯示或隱藏金鑰"
              >
                {showKey ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>

            <div className="key-test-row">
              <button
                type="button"
                className="btn-outline-sm"
                onClick={handleTest}
                disabled={!apiKey.trim() || testing}
              >
                {testing ? <Loader2 className="spin" size={14} /> : null}
                測試 Key 是否可用
              </button>
              {testState === 'ok' && (
                <span className="test-ok">
                  <CheckCircle2 size={15} /> 連線成功！
                </span>
              )}
              {testState === 'fail' && (
                <span className="test-fail">
                  <AlertCircle size={15} /> Key 無效或網路不通
                </span>
              )}
            </div>
          </div>

          {/* Playback Toggle */}
          <div className="settings-card toggle-row">
            <div className="toggle-info">
              <Volume2 size={18} />
              <div>
                <strong>辨識完成後自動播放叫聲</strong>
                <p>拍完或聽完辨識出蛙種時，立刻放出青蛙叫聲給孩子聽</p>
              </div>
            </div>
            <label className="switch">
              <input
                type="checkbox"
                checked={autoPlay}
                onChange={(e) => setAutoPlay(e.target.checked)}
              />
              <span className="slider" />
            </label>
          </div>

          {/* PWA Install Guide */}
          <div className="settings-card pwa-guide">
            <div className="settings-card-title">
              <Smartphone size={18} />
              <strong>安裝到手機桌面（免上架、獨立開啟）</strong>
            </div>
            <ul>
              <li>
                <strong>iPhone (Safari)：</strong>點底部「分享」按鈕 → 選擇「加入主畫面」，桌面就會出現青蛙圖示！
              </li>
              <li>
                <strong>Android (Chrome)：</strong>點右上角「⋮」→ 選擇「加到主畫面／安裝應用程式」。
              </li>
            </ul>
          </div>

          <div className="settings-footer">
            <button
              type="button"
              className="btn-danger-ghost"
              onClick={() => {
                if (window.confirm('確定要清空孩子已點亮的青蛙收集進度嗎？')) {
                  onResetDiscoveries();
                }
              }}
            >
              <Trash2 size={15} /> 重設收集紀錄
            </button>
            <button type="button" className="btn-primary-save" onClick={handleSave}>
              儲存設定
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
