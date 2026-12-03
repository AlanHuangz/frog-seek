import React, { useState } from 'react';
import {
  X,
  Sparkles,
  ShieldCheck,
  AlertTriangle,
  Eye,
  Leaf,
  Lightbulb,
  CheckCircle2,
  Calendar,
  MapPin,
  Ruler,
  Mic,
} from 'lucide-react';
import { FrogSpecies, IdentificationResult } from '../types';
import { AudioPlayerBar } from './AudioPlayerBar';

interface FrogDetailModalProps {
  frog: FrogSpecies;
  idResult?: IdentificationResult | null;
  isDiscovered: boolean;
  isNewDiscovery?: boolean;
  autoPlaySound?: boolean;
  onClose: () => void;
  onMarkDiscovered: (frog: FrogSpecies) => void;
  onSelectAlternative?: (frog: FrogSpecies) => void;
}

export const FrogDetailModal: React.FC<FrogDetailModalProps> = ({
  frog,
  idResult,
  isDiscovered,
  isNewDiscovery = false,
  autoPlaySound = false,
  onClose,
  onMarkDiscovered,
  onSelectAlternative,
}) => {
  const [imgError, setImgError] = useState(false);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close-btn" onClick={onClose} aria-label="關閉">
          <X size={22} />
        </button>

        {idResult && (
          <div className={`id-banner ${idResult.mode}`}>
            <div className="id-banner-main">
              <Sparkles size={18} />
              <span>
                {idResult.mode === 'photo' ? '拍照辨識完成' : '聽聲辨識完成'} · 吻合度約{' '}
                <strong>{idResult.primary.confidence}%</strong>
              </span>
              {isNewDiscovery && <span className="new-badge">🌟 新收集！</span>}
            </div>
            <p className="id-banner-reason">
              {idResult.acousticSummary || idResult.primary.reason}
            </p>
          </div>
        )}

        <div className="detail-hero">
          {!imgError && frog.photoUrl ? (
            <img
              src={frog.photoUrl}
              alt={frog.name}
              className="detail-hero-img"
              onError={() => setImgError(true)}
            />
          ) : (
            <div className="detail-hero-fallback">🐸</div>
          )}

          {idResult?.capturedImageUrl && (
            <div className="user-photo-pip">
              <img src={idResult.capturedImageUrl} alt="我拍的青蛙" />
              <span>你拍的照片</span>
            </div>
          )}

          <div className="detail-hero-overlay">
            <div className="detail-tag-row">
              <span className={`status-pill tag-${frog.statusTag}`}>{frog.statusTag}</span>
              <span className="family-pill">{frog.family}</span>
              {isDiscovered && (
                <span className="found-pill">
                  <CheckCircle2 size={13} /> 已收集
                </span>
              )}
            </div>
            <h2>
              {frog.name}
              {frog.alias && <span className="frog-alias">（{frog.alias}）</span>}
            </h2>
            <p className="sci-name">{frog.scientificName}</p>
          </div>
        </div>

        <div className="detail-body">
          {idResult?.recordedAudioUrl && (
            <div className="compare-recording-box">
              <div className="compare-label">
                <Mic size={15} /> 我剛才錄到的現場聲音（可以和下方標準叫聲對比聽聽！）
              </div>
              <audio controls src={idResult.recordedAudioUrl} className="native-mini-audio" />
            </div>
          )}

          <AudioPlayerBar frog={frog} autoPlay={autoPlaySound} />

          {idResult && idResult.alternatives.length > 0 && onSelectAlternative && (
            <div className="alt-candidates-box">
              <div className="alt-title">也可能是這幾種相近青蛙（點開比對叫聲）：</div>
              <div className="alt-list">
                {idResult.alternatives.map((alt) => (
                  <button
                    key={alt.scientificName}
                    type="button"
                    className="alt-chip"
                    onClick={() => alt.matchedFrog && onSelectAlternative(alt.matchedFrog)}
                  >
                    <strong>{alt.commonName}</strong>
                    <span>{alt.confidence}%</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className={`safety-box ${frog.safetyLevel}`}>
            {frog.safetyLevel === 'safe' ? (
              <ShieldCheck size={20} />
            ) : (
              <AlertTriangle size={20} />
            )}
            <div>
              <strong>{frog.safetyLevel === 'safe' ? '親子觀察提醒（無毒）' : '安全注意（請勿觸摸！）'}</strong>
              <p>{frog.safetyNote}</p>
            </div>
          </div>

          <div className="fact-grid">
            <div className="fact-item">
              <Ruler size={15} />
              <div>
                <span>體型大小</span>
                <strong>{frog.sizeCm}</strong>
              </div>
            </div>
            <div className="fact-item">
              <Calendar size={15} />
              <div>
                <span>常見季節</span>
                <strong>{frog.season}</strong>
              </div>
            </div>
            <div className="fact-item full">
              <MapPin size={15} />
              <div>
                <span>常在哪裡遇見牠</span>
                <strong>{frog.habitatText}</strong>
              </div>
            </div>
          </div>

          <section className="info-section">
            <h3>
              <Eye size={18} /> 怎麼一眼認出牠？
            </h3>
            <ul className="feature-list">
              {frog.features.map((feat, idx) => (
                <li key={idx}>{feat}</li>
              ))}
              <li>
                腳趾吸盤：{frog.hasSuctionPads ? '有吸盤，擅長爬牆和爬樹 🌿' : '無明顯吸盤，多在地面或水邊活動 💧'}
              </li>
            </ul>
          </section>

          <section className="info-section">
            <h3>
              <Leaf size={18} /> 牠的生活習性
            </h3>
            <p className="habits-text">{frog.habits}</p>
          </section>

          <section className="kid-tip-box">
            <div className="kid-tip-head">
              <Lightbulb size={18} /> 親子互動小任務
            </div>
            <p>{frog.kidTip}</p>
          </section>

          <div className="detail-footer-actions">
            {!isDiscovered ? (
              <button
                type="button"
                className="btn-primary-full"
                onClick={() => onMarkDiscovered(frog)}
              >
                <CheckCircle2 size={18} /> 我在附近也看到了！點亮收集徽章
              </button>
            ) : (
              <div className="collected-stamp">
                <CheckCircle2 size={18} /> 這隻青蛙已經在你的自然收集冊裡啦！
              </div>
            )}
            <p className="photo-credit">照片來源：{frog.photoAttribution}</p>
          </div>
        </div>
      </div>
    </div>
  );
};
