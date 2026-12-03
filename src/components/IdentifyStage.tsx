import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Mic,
  Square,
  Sparkles,
  Image as ImageIcon,
  Volume2,
  SlidersHorizontal,
  Settings,
  Loader2,
  ChevronRight,
  Play,
  Pause,
  Cpu,
  DownloadCloud,
  CheckCircle2,
} from 'lucide-react';
import { CALL_CATEGORY_LABELS, FROGS_DATA } from '../data/frogs';
import { CallCategory, ColorCategory, FrogSpecies, IdentificationResult } from '../types';
import {
  blobToBase64,
  compressImageToBase64,
  identifyFrogByAudio,
  identifyFrogByPhoto,
} from '../services/gemini';
import { isOfflinePackReady, prepareFullOfflinePack } from '../utils/offline';

interface IdentifyStageProps {
  apiKey: string;
  isOffline: boolean;
  recentFrogs: FrogSpecies[];
  onIdentified: (frog: FrogSpecies, result?: IdentificationResult) => void;
  onOpenFrog: (frog: FrogSpecies, autoPlay?: boolean) => void;
  onOpenSettings: () => void;
}

const DEMO_FROG_IDS = ['polypedates-braueri', 'duttaphrynus-melanostictus', 'zhangixalus-moltrechti', 'sylvirana-guentheri'];

export const IdentifyStage: React.FC<IdentifyStageProps> = ({
  apiKey,
  isOffline,
  recentFrogs,
  onIdentified,
  onOpenFrog,
  onOpenSettings,
}) => {
  const [stageMode, setStageMode] = useState<'photo' | 'audio'>('photo');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeStatus, setAnalyzeStatus] = useState('');
  const [downloadPercent, setDownloadPercent] = useState<number | null>(null);
  const [offlineReady, setOfflineReady] = useState(() => isOfflinePackReady());
  const [preloadingOffline, setPreloadingOffline] = useState(false);
  const [preloadPercent, setPreloadPercent] = useState(0);
  const [preloadMsg, setPreloadMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Audio recording states (蛙抵家模式)
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [selectedCallCat, setSelectedCallCat] = useState<CallCategory | null>(null);

  // Quick visual finder
  const [showQuickFinder, setShowQuickFinder] = useState(false);
  const [filterColor, setFilterColor] = useState<ColorCategory | 'all'>('all');
  const [filterPads, setFilterPads] = useState<'all' | 'yes' | 'no'>('all');

  // Inline quick preview player
  const [playingFrogId, setPlayingFrogId] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  // Recording refs
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      stopRecordingCleanup();
      if (previewAudioRef.current) previewAudioRef.current.pause();
    };
  }, []);

  const stopRecordingCleanup = () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  };

  const toggleInlineSound = (frog: FrogSpecies, e: React.MouseEvent) => {
    e.stopPropagation();
    const audio = previewAudioRef.current;
    if (!audio || !frog.sounds[0]) return;
    if (playingFrogId === frog.id) {
      audio.pause();
      setPlayingFrogId(null);
    } else {
      audio.src = frog.sounds[0].url;
      audio
        .play()
        .then(() => setPlayingFrogId(frog.id))
        .catch(() => setPlayingFrogId(null));
    }
  };

  const handlePrepareOffline = async () => {
    if (preloadingOffline) return;
    setErrorMsg(null);
    setPreloadingOffline(true);
    setPreloadPercent(3);
    setPreloadMsg('正在準備離線完整包…');
    try {
      await prepareFullOfflinePack((info) => {
        setPreloadPercent(info.percent);
        setPreloadMsg(info.message);
      });
      setOfflineReady(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `離線下載中斷：${err.message}（請先在有 Wi-Fi 的環境點一次完成快取）`
          : '離線套件下載未完成，請確認網路連線後再點一次'
      );
    } finally {
      setPreloadingOffline(false);
    }
  };

  const handlePhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    setDownloadPercent(null);

    try {
      setIsAnalyzing(true);
      setAnalyzeStatus('正在讀取並處理青蛙照片…');
      const { base64, mimeType, previewUrl } = await compressImageToBase64(file);

      let result: IdentificationResult;
      if (apiKey.trim() && !isOffline) {
        setAnalyzeStatus('正在使用 Gemini 雲端專家模型辨識蛙種並配對叫聲…');
        try {
          result = await identifyFrogByPhoto(apiKey, base64, mimeType, previewUrl);
        } catch {
          const { identifyFrogLocallyWithBioClip } = await import('../services/localBioClip');
          result = await identifyFrogLocallyWithBioClip(previewUrl, (prog) => {
            setAnalyzeStatus(prog.message);
            setDownloadPercent(typeof prog.percent === 'number' ? prog.percent : null);
            if (prog.stage === 'ready') setOfflineReady(true);
          });
        }
      } else {
        const { identifyFrogLocallyWithBioClip } = await import('../services/localBioClip');
        result = await identifyFrogLocallyWithBioClip(previewUrl, (prog) => {
          setAnalyzeStatus(prog.message);
          setDownloadPercent(typeof prog.percent === 'number' ? prog.percent : null);
          if (prog.stage === 'ready') setOfflineReady(true);
        });
      }

      if (result.primary.matchedFrog) {
        onIdentified(result.primary.matchedFrog, result);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : '拍照辨識遇到一點問題：若您目前處於離線且尚未下載離線模型，請先連網路點「一鍵準備離線包」，或使用下方「按顏色與吸盤 3 秒找蛙」。'
      );
    } finally {
      setIsAnalyzing(false);
      setAnalyzeStatus('');
      setDownloadPercent(null);
    }
  };

  const handleRunDemo = (frog: FrogSpecies) => {
    setErrorMsg(null);
    setIsAnalyzing(true);
    setDownloadPercent(null);
    setAnalyzeStatus(`示範體驗：正在辨識「${frog.name}」並播放離線叫聲…`);
    setTimeout(() => {
      const demoResult: IdentificationResult = {
        mode: 'photo',
        primary: {
          scientificName: frog.scientificName,
          commonName: frog.name,
          confidence: 96,
          reason: `示範辨識：${frog.features[0]}`,
          matchedFrog: frog,
        },
        alternatives: FROGS_DATA.filter((f) => f.id !== frog.id && f.callCategory === frog.callCategory)
          .slice(0, 2)
          .map((alt) => ({
            scientificName: alt.scientificName,
            commonName: alt.name,
            confidence: 42,
            reason: '叫聲或外觀相近的常見蛙種',
            matchedFrog: alt,
          })),
        timestamp: Date.now(),
      };
      setIsAnalyzing(false);
      setAnalyzeStatus('');
      onIdentified(frog, demoResult);
    }, 500);
  };

  const startRecording = async () => {
    setErrorMsg(null);
    setRecordedBlob(null);
    if (recordedUrl) {
      URL.revokeObjectURL(recordedUrl);
      setRecordedUrl(null);
    }

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setErrorMsg('目前環境暫不支援麥克風錄音（手機需透過 HTTPS 獨立網址開啟）。您也可以直接點下方「聽起來像哪種聲音」離線比對圖鑑原音！');
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : '';

      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        const finalType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: finalType });
        const url = URL.createObjectURL(blob);
        setRecordedBlob(blob);
        setRecordedUrl(url);
        stopRecordingCleanup();
      };

      recorder.start();
      setIsRecording(true);
      setRecordSeconds(0);

      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        source.connect(analyser);
        const dataArray = new Uint8Array(analyser.frequencyBinCount);

        const draw = () => {
          const canvas = canvasRef.current;
          if (!canvas) return;
          const c2d = canvas.getContext('2d');
          if (!c2d) return;
          analyser.getByteFrequencyData(dataArray);
          c2d.clearRect(0, 0, canvas.width, canvas.height);

          const barCount = 24;
          const barW = (canvas.width - (barCount - 1) * 4) / barCount;
          for (let i = 0; i < barCount; i++) {
            const val = dataArray[i] || 10;
            const h = Math.max(8, (val / 255) * (canvas.height - 8));
            const x = i * (barW + 4);
            const y = (canvas.height - h) / 2;
            c2d.fillStyle = val > 140 ? '#86efac' : '#34d399';
            c2d.beginPath();
            c2d.roundRect(x, y, barW, h, 4);
            c2d.fill();
          }
          animFrameRef.current = requestAnimationFrame(draw);
        };
        draw();
      }

      timerRef.current = window.setInterval(() => {
        setRecordSeconds((prev) => {
          if (prev >= 14) {
            stopRecording();
            return 15;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      setErrorMsg('無法開啟麥克風，請允許瀏覽器存取麥克風權限，或直接點下方「聲音類型」離線比對圖鑑原音！');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const handleIdentifyAudio = async () => {
    if (!recordedBlob || !recordedUrl) return;
    setErrorMsg(null);
    if (isOffline) {
      setErrorMsg(`目前為離線狀態，無法連線雲端 AI 聽聲；但您可以直接回放剛才的錄音，並點下方「聽起來像哪種聲音」離線播放台灣全套 ${FROGS_DATA.length} 種原音比對！`);
      return;
    }
    if (!apiKey.trim()) {
      setErrorMsg('AI 自動聽聲辨蛙需在右上角「設定」填入免費 Gemini API Key；免 Key 也可以一邊播錄音、一邊點下方聲音分類直接比對！');
      return;
    }

    try {
      setIsAnalyzing(true);
      setAnalyzeStatus('正在分析蛙鳴聲紋並比對台灣常見蛙種…');
      const base64 = await blobToBase64(recordedBlob);
      const cleanMime = (recordedBlob.type || 'audio/webm').split(';')[0];
      const result = await identifyFrogByAudio(apiKey, base64, cleanMime, recordedUrl);
      if (result.primary.matchedFrog) {
        onIdentified(result.primary.matchedFrog, result);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '聲紋分析失敗，請再錄一次或用下方聲音分類比對');
    } finally {
      setIsAnalyzing(false);
      setAnalyzeStatus('');
    }
  };

  const quickFilteredFrogs = useMemo(() => {
    return FROGS_DATA.filter((f) => {
      if (filterColor !== 'all' && !f.colorCategories.includes(filterColor)) return false;
      if (filterPads === 'yes' && !f.hasSuctionPads) return false;
      if (filterPads === 'no' && f.hasSuctionPads) return false;
      return true;
    }).slice(0, 6);
  }, [filterColor, filterPads]);

  const soundMatchedFrogs = useMemo(() => {
    if (!selectedCallCat) return [];
    return FROGS_DATA.filter((f) => f.callCategory === selectedCallCat);
  }, [selectedCallCat]);

  const demoFrogs = useMemo(
    () => DEMO_FROG_IDS.map((id) => FROGS_DATA.find((f) => f.id === id)).filter(Boolean) as FrogSpecies[],
    []
  );

  return (
    <div className="identify-stage">
      <audio ref={previewAudioRef} onEnded={() => setPlayingFrogId(null)} />

      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handlePhotoSelected}
        hidden
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        onChange={handlePhotoSelected}
        hidden
      />

      {/* Offline Pack Readiness Card */}
      <div className={`offline-prep-card ${offlineReady ? 'ready' : ''}`}>
        {preloadingOffline ? (
          <div className="offline-prep-progress">
            <div className="offline-prep-top">
              <Loader2 className="spin" size={16} />
              <span>{preloadMsg}</span>
              <strong>{preloadPercent}%</strong>
            </div>
            <div className="model-progress-track">
              <div className="model-progress-fill" style={{ width: `${preloadPercent}%` }} />
            </div>
          </div>
        ) : offlineReady ? (
          <div className="offline-prep-ready-row">
            <CheckCircle2 size={18} />
            <div>
              <strong>離線完整包已就緒！</strong>
              <span>台灣全套 {FROGS_DATA.length} 種青蛙照片、叫聲與 AI 拍照辨識皆已快取，出門沒網路也能直接用</span>
            </div>
          </div>
        ) : (
          <div className="offline-prep-idle-row">
            <div className="offline-prep-text">
              <strong>✈️ 想帶去公園／山邊「完全離線」使用？</strong>
              <span>先在有 Wi-Fi 時點一次下載離線模型＋台灣全套 {FROGS_DATA.length} 種蛙鳴，出門免連筆電、沒訊號也能拍！</span>
            </div>
            <button
              type="button"
              className="btn-offline-dl"
              onClick={handlePrepareOffline}
              disabled={isOffline}
            >
              <DownloadCloud size={16} />
              <span>準備離線包</span>
            </button>
          </div>
        )}
      </div>

      {/* Unified Seek × 蛙抵家 Dual-Mode Hero Deck */}
      <div className="fusion-hero-card">
        <div className="fusion-mode-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={stageMode === 'photo'}
            className={`fusion-tab ${stageMode === 'photo' ? 'active' : ''}`}
            onClick={() => {
              setStageMode('photo');
              setErrorMsg(null);
            }}
          >
            <Camera size={18} />
            <span>拍照識蛙</span>
            <small>離線 AI 免 Key</small>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={stageMode === 'audio'}
            className={`fusion-tab ${stageMode === 'audio' ? 'active' : ''}`}
            onClick={() => {
              setStageMode('audio');
              setErrorMsg(null);
            }}
          >
            <Mic size={18} />
            <span>聽聲辨蛙</span>
            <small>蛙抵家模式</small>
          </button>
        </div>

        {isAnalyzing ? (
          <div className="analyzing-box">
            <div className="radar-spinner">
              <Loader2 className="spin" size={34} />
            </div>
            <h3>AI 正在仔細辨認青蛙…</h3>
            <p>{analyzeStatus}</p>
            {downloadPercent !== null && (
              <div className="model-progress-wrap">
                <div className="model-progress-track">
                  <div className="model-progress-fill" style={{ width: `${downloadPercent}%` }} />
                </div>
                <span>{downloadPercent}%</span>
              </div>
            )}
          </div>
        ) : stageMode === 'photo' ? (
          <div className="mode-panel photo-panel">
            <p className="mode-lead">
              拍下家附近看到的青蛙，<strong>免 API Key 直接辨識</strong>，辨識完立刻放出真實叫聲與特徵習性！
            </p>

            <div className="photo-action-grid">
              <button
                type="button"
                className="big-capture-btn"
                onClick={() => cameraInputRef.current?.click()}
              >
                <span className="big-btn-icon">
                  <Camera size={28} />
                </span>
                <strong>打開相機拍青蛙</strong>
                <small>拍完立刻辨識品種 ＋ 自動播叫聲</small>
              </button>

              <button
                type="button"
                className="secondary-capture-btn"
                onClick={() => galleryInputRef.current?.click()}
              >
                <ImageIcon size={22} />
                <span>從相簿選青蛙照片直接辨識</span>
              </button>
            </div>

            <button
              type="button"
              className={`engine-status-pill ${apiKey.trim() && !isOffline ? 'cloud' : 'local'}`}
              onClick={onOpenSettings}
            >
              <Cpu size={15} />
              <span>
                {apiKey.trim() && !isOffline
                  ? '目前引擎：Gemini 雲端專家（支援全球蛙種 ＋ AI 聽聲）'
                  : offlineReady
                  ? '目前引擎：內建 BioCLIP 離線生物模型已就緒（沒網路也能直接拍）'
                  : '目前引擎：內建 BioCLIP 生物模型（免 Key 直接拍，首次使用自動快取）'}
              </span>
              <ChevronRight size={15} />
            </button>

            <div className="demo-strip">
              <div className="demo-strip-label">
                <Sparkles size={14} /> 還沒出門拍青蛙？先點一隻試聽「識蛙 → 播叫聲」：
              </div>
              <div className="demo-pills">
                {demoFrogs.map((frog) => (
                  <button
                    key={frog.id}
                    type="button"
                    className="demo-pill"
                    onClick={() => handleRunDemo(frog)}
                  >
                    <img src={frog.photoUrl} alt={frog.name} />
                    <span>{frog.name}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="mode-panel audio-panel">
            <p className="mode-lead">
              晚上聽到草叢或水溝傳出蛙鳴？<strong>錄下 5–10 秒叫聲</strong>，和圖鑑裡的離線真實蛙鳴直接對比！
            </p>

            <div className={`recorder-stage ${isRecording ? 'recording' : ''}`}>
              <canvas ref={canvasRef} width={300} height={64} className="live-wave-canvas" />
              {!isRecording ? (
                <button type="button" className="mic-record-btn" onClick={startRecording}>
                  <Mic size={28} />
                  <span>開始錄蛙鳴</span>
                </button>
              ) : (
                <button type="button" className="mic-record-btn stop" onClick={stopRecording}>
                  <Square size={22} fill="currentColor" />
                  <span>停止錄音 ({recordSeconds}s)</span>
                </button>
              )}
              <small className="record-tip">
                {isRecording ? '請保持安靜，盡量靠近蛙鳴方向（最多錄 15 秒）' : '點按鈕開啟麥克風，即時顯示聲紋波形'}
              </small>
            </div>

            {recordedUrl && !isRecording && (
              <div className="recorded-preview-box">
                <div className="recorded-preview-head">
                  <span>🎙️ 剛才錄好的聲音（{recordSeconds} 秒）</span>
                </div>
                <audio controls src={recordedUrl} className="native-mini-audio" />
                <button type="button" className="btn-ai-audio" onClick={handleIdentifyAudio}>
                  <Sparkles size={17} /> AI 聽聲辨識是哪隻青蛙
                </button>
              </div>
            )}

            {!apiKey.trim() && (
              <button type="button" className="api-hint-banner" onClick={onOpenSettings}>
                <Settings size={15} />
                <span>提示：下方聲音分類可免 Key 離線對照原音；如需 AI 自動聽錄音辨蛙可填免費 Gemini Key</span>
                <ChevronRight size={15} />
              </button>
            )}

            <div className="sound-match-quick">
              <div className="sound-match-title">
                <Volume2 size={15} /> 聽起來像哪種聲音？點開直接離線比對原音：
              </div>
              <div className="call-cat-grid">
                {(Object.keys(CALL_CATEGORY_LABELS) as CallCategory[]).map((cat) => {
                  const info = CALL_CATEGORY_LABELS[cat];
                  return (
                    <button
                      key={cat}
                      type="button"
                      className={`call-cat-chip ${selectedCallCat === cat ? 'active' : ''}`}
                      onClick={() => setSelectedCallCat((prev) => (prev === cat ? null : cat))}
                    >
                      <span>
                        {info.emoji} {info.label}
                      </span>
                      <small>{info.hint}</small>
                    </button>
                  );
                })}
              </div>

              {soundMatchedFrogs.length > 0 && (
                <div className="inline-frog-matches">
                  {soundMatchedFrogs.map((frog) => (
                    <div
                      key={frog.id}
                      className="inline-match-row"
                      onClick={() => onOpenFrog(frog, true)}
                    >
                      <img src={frog.photoUrl} alt={frog.name} />
                      <div className="inline-match-info">
                        <strong>{frog.name}</strong>
                        <span>{frog.callOnomatopoeia}</span>
                      </div>
                      <button
                        type="button"
                        className={`mini-play-btn ${playingFrogId === frog.id ? 'playing' : ''}`}
                        onClick={(e) => toggleInlineSound(frog, e)}
                        aria-label={`試聽${frog.name}叫聲`}
                      >
                        {playingFrogId === frog.id ? <Pause size={16} /> : <Play size={16} />}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {errorMsg && <div className="stage-error-box">{errorMsg}</div>}
      </div>

      {/* Offline Quick Visual Finder */}
      <div className="quick-finder-card">
        <button
          type="button"
          className="quick-finder-toggle"
          onClick={() => setShowQuickFinder((v) => !v)}
        >
          <span className="qf-left">
            <SlidersHorizontal size={17} />
            <strong>沒拍到照片？按顏色與吸盤 3 秒找蛙聽叫聲</strong>
          </span>
          <ChevronRight size={18} className={showQuickFinder ? 'rotated' : ''} />
        </button>

        {showQuickFinder && (
          <div className="quick-finder-body">
            <div className="qf-row">
              <label>身體顏色</label>
              <div className="qf-chips">
                {[
                  { id: 'all', label: '不限' },
                  { id: 'green', label: '🟢 綠色' },
                  { id: 'brown', label: '🟤 褐/棕色' },
                  { id: 'yellow', label: '🟡 帶黃/金' },
                  { id: 'gray', label: '⚪ 灰暗色' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`qf-chip ${filterColor === opt.id ? 'active' : ''}`}
                    onClick={() => setFilterColor(opt.id as ColorCategory | 'all')}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="qf-row">
              <label>腳趾吸盤</label>
              <div className="qf-chips">
                {[
                  { id: 'all', label: '不確定' },
                  { id: 'yes', label: '🌿 有吸盤（會爬樹/貼牆）' },
                  { id: 'no', label: '💧 無吸盤（在地面/水邊）' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`qf-chip ${filterPads === opt.id ? 'active' : ''}`}
                    onClick={() => setFilterPads(opt.id as 'all' | 'yes' | 'no')}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="inline-frog-matches">
              {quickFilteredFrogs.map((frog) => (
                <div
                  key={frog.id}
                  className="inline-match-row"
                  onClick={() => onOpenFrog(frog, true)}
                >
                  <img src={frog.photoUrl} alt={frog.name} />
                  <div className="inline-match-info">
                    <strong>
                      {frog.name} <small>({frog.sizeCm})</small>
                    </strong>
                    <span>{frog.callOnomatopoeia}</span>
                  </div>
                  <button
                    type="button"
                    className={`mini-play-btn ${playingFrogId === frog.id ? 'playing' : ''}`}
                    onClick={(e) => toggleInlineSound(frog, e)}
                  >
                    {playingFrogId === frog.id ? <Pause size={16} /> : <Play size={16} />}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {recentFrogs.length > 0 && (
        <div className="recent-section">
          <div className="section-mini-header">
            <h3>🌟 最近認識的青蛙夥伴</h3>
            <span>點卡片立刻重聽叫聲</span>
          </div>
          <div className="recent-scroll">
            {recentFrogs.map((frog) => (
              <button
                key={frog.id}
                type="button"
                className="recent-card"
                onClick={() => onOpenFrog(frog, true)}
              >
                <img src={frog.photoUrl} alt={frog.name} />
                <strong>{frog.name}</strong>
                <span>🔊 聽叫聲</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
