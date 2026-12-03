import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Play,
  Pause,
  CheckCircle2,
  Award,
  Globe,
  Loader2,
  Volume2,
} from 'lucide-react';
import { CALL_CATEGORY_LABELS, FROGS_DATA, HABITAT_LABELS } from '../data/frogs';
import { DiscoveryEntry, FrogSpecies, HabitatCategory } from '../types';
import { searchINatFrogs } from '../services/inaturalist';

interface FieldGuideProps {
  discoveries: Record<string, DiscoveryEntry>;
  onSelectFrog: (frog: FrogSpecies, autoPlay?: boolean) => void;
}

export const FieldGuide: React.FC<FieldGuideProps> = ({ discoveries, onSelectFrog }) => {
  const [query, setQuery] = useState('');
  const [habitatFilter, setHabitatFilter] = useState<'all' | 'discovered' | HabitatCategory>('all');
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [globalResults, setGlobalResults] = useState<FrogSpecies[]>([]);
  const [searchingGlobal, setSearchingGlobal] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      if (audioRef.current) audioRef.current.pause();
    };
  }, []);

  const discoveredCount = Object.keys(discoveries).filter((id) =>
    FROGS_DATA.some((f) => f.id === id)
  ).length;
  const progressPct = Math.round((discoveredCount / FROGS_DATA.length) * 100);

  const rankTitle =
    discoveredCount === 0
      ? '見習小探險家'
      : discoveredCount < 6
      ? '青蛙小偵探'
      : discoveredCount < 15
      ? '池塘音樂家'
      : discoveredCount < 28
      ? '濕地生態達人'
      : '台灣 38 蛙大博士';

  const filteredFrogs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FROGS_DATA.filter((f) => {
      if (habitatFilter === 'discovered' && !discoveries[f.id]) return false;
      if (
        habitatFilter !== 'all' &&
        habitatFilter !== 'discovered' &&
        !f.habitatCategories.includes(habitatFilter)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        f.name.toLowerCase().includes(q) ||
        (f.alias || '').toLowerCase().includes(q) ||
        f.scientificName.toLowerCase().includes(q) ||
        f.callOnomatopoeia.toLowerCase().includes(q) ||
        f.habitatText.toLowerCase().includes(q)
      );
    });
  }, [query, habitatFilter, discoveries]);

  const togglePlayCard = (frog: FrogSpecies, e: React.MouseEvent) => {
    e.stopPropagation();
    const audio = audioRef.current;
    if (!audio || !frog.sounds[0]) return;
    if (playingId === frog.id) {
      audio.pause();
      setPlayingId(null);
    } else {
      audio.src = frog.sounds[0].url;
      audio
        .play()
        .then(() => setPlayingId(frog.id))
        .catch(() => setPlayingId(null));
    }
  };

  const handleGlobalSearch = async () => {
    if (!query.trim()) return;
    setSearchingGlobal(true);
    const res = await searchINatFrogs(query.trim());
    setGlobalResults(res);
    setSearchingGlobal(false);
  };

  return (
    <div className="guide-view">
      <audio ref={audioRef} onEnded={() => setPlayingId(null)} />

      <div className="collection-banner">
        <div className="collection-top">
          <div className="collection-rank">
            <Award size={20} />
            <div>
              <span className="rank-label">親子收集稱號</span>
              <strong>{rankTitle}</strong>
            </div>
          </div>
          <div className="collection-count">
            <strong>{discoveredCount}</strong> / {FROGS_DATA.length} 種
          </div>
        </div>
        <div className="collection-bar-track">
          <div className="collection-bar-fill" style={{ width: `${Math.max(4, progressPct)}%` }} />
        </div>
        <p className="collection-sub">
          {discoveredCount === 0
            ? `台灣全套 ${FROGS_DATA.length} 種青蛙照片與真實叫聲皆已內建可離線播放！點卡片右下角喇叭就能直接聽叫聲。`
            : `太棒了！你們已經認識了 ${discoveredCount} 種青蛙，繼續收集台灣全套 ${FROGS_DATA.length} 種蛙鳴夥伴吧！`}
        </p>
      </div>

      <div className="guide-search-row">
        <div className="search-input-wrap">
          <Search size={17} />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (!e.target.value.trim()) setGlobalResults([]);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleGlobalSearch();
            }}
            placeholder="搜青蛙名字、叫聲（如 狗叫、木魚、樹蛙）…"
          />
        </div>
        {query.trim().length > 0 && navigator.onLine && (
          <button
            type="button"
            className="btn-global-search"
            onClick={handleGlobalSearch}
            disabled={searchingGlobal}
          >
            {searchingGlobal ? <Loader2 className="spin" size={16} /> : <Globe size={16} />}
            <span>全球庫</span>
          </button>
        )}
      </div>

      <div className="filter-scroll">
        <button
          type="button"
          className={`filter-pill ${habitatFilter === 'all' ? 'active' : ''}`}
          onClick={() => setHabitatFilter('all')}
        >
          🐸 全部 ({FROGS_DATA.length})
        </button>
        <button
          type="button"
          className={`filter-pill ${habitatFilter === 'discovered' ? 'active' : ''}`}
          onClick={() => setHabitatFilter('discovered')}
        >
          🌟 已收集 ({discoveredCount})
        </button>
        {(Object.keys(HABITAT_LABELS) as HabitatCategory[]).map((hab) => (
          <button
            key={hab}
            type="button"
            className={`filter-pill ${habitatFilter === hab ? 'active' : ''}`}
            onClick={() => setHabitatFilter(hab)}
          >
            {HABITAT_LABELS[hab].emoji} {HABITAT_LABELS[hab].label}
          </button>
        ))}
      </div>

      <div className="frog-grid">
        {filteredFrogs.map((frog) => {
          const isFound = Boolean(discoveries[frog.id]);
          const isPlaying = playingId === frog.id;
          const callTag = CALL_CATEGORY_LABELS[frog.callCategory];
          return (
            <div
              key={frog.id}
              className={`frog-card ${isFound ? 'discovered' : ''} ${isPlaying ? 'playing' : ''}`}
              onClick={() => onSelectFrog(frog, false)}
            >
              <div className="frog-card-img-wrap">
                <img src={frog.photoUrl} alt={frog.name} loading="lazy" />
                {isFound && (
                  <span className="card-found-badge" title="已收集">
                    <CheckCircle2 size={14} />
                  </span>
                )}
                <span className="card-call-tag">{callTag.emoji}</span>
                <button
                  type="button"
                  className={`card-sound-fab ${isPlaying ? 'active' : ''}`}
                  onClick={(e) => togglePlayCard(frog, e)}
                  aria-label={`播放${frog.name}叫聲`}
                >
                  {isPlaying ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" style={{ marginLeft: 2 }} />}
                </button>
              </div>
              <div className="frog-card-body">
                <h3>{frog.name}</h3>
                <p className="card-call-hint">
                  <Volume2 size={12} /> {frog.callOnomatopoeia.split('（')[0]}
                </p>
                <div className="card-meta-row">
                  <span>{frog.sizeCm}</span>
                  <span>{frog.hasSuctionPads ? '有吸盤' : frog.family}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {filteredFrogs.length === 0 && globalResults.length === 0 && (
        <div className="empty-guide-box">
          <p>內建圖鑑裡沒有找到「{query}」</p>
          {query.trim() && navigator.onLine && (
            <button type="button" className="btn-primary-sm" onClick={handleGlobalSearch}>
              <Globe size={15} /> 去全球 iNaturalist 資料庫搜搜看
            </button>
          )}
        </div>
      )}

      {globalResults.length > 0 && (
        <div className="global-results-section">
          <h4>
            <Globe size={15} /> 來自全球 iNaturalist 的更多青蛙（點開自動載入野外聲音）
          </h4>
          <div className="inline-frog-matches">
            {globalResults.map((frog) => (
              <div
                key={frog.id}
                className="inline-match-row"
                onClick={() => onSelectFrog(frog, true)}
              >
                <img src={frog.photoUrl} alt={frog.name} />
                <div className="inline-match-info">
                  <strong>{frog.name}</strong>
                  <span>{frog.scientificName}</span>
                </div>
                <span className="open-chip">聽聲音</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
