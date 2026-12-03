import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, Volume2, Repeat, Loader2, RefreshCw } from 'lucide-react';
import { FrogSound, FrogSpecies } from '../types';
import { fetchFrogMediaFromINat } from '../services/inaturalist';

interface AudioPlayerBarProps {
  frog: FrogSpecies;
  autoPlay?: boolean;
  compact?: boolean;
}

export const AudioPlayerBar: React.FC<AudioPlayerBarProps> = ({
  frog,
  autoPlay = false,
  compact = false,
}) => {
  const [sounds, setSounds] = useState<FrogSound[]>(frog.sounds);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isLooping, setIsLooping] = useState(true);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fetchingRemote, setFetchingRemote] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    setSounds(frog.sounds);
    setActiveIndex(0);
    setIsPlaying(false);
    setProgress(0);
    setDuration(0);
    setErrorMsg(null);
  }, [frog.id, frog.sounds]);

  useEffect(() => {
    let cancelled = false;
    if (sounds.length === 0 && frog.scientificName && navigator.onLine) {
      setFetchingRemote(true);
      fetchFrogMediaFromINat(frog.scientificName)
        .then((media) => {
          if (!cancelled && media.sounds.length > 0) {
            setSounds(media.sounds);
          }
        })
        .finally(() => {
          if (!cancelled) setFetchingRemote(false);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [frog.scientificName, sounds.length]);

  const currentSound = sounds[activeIndex];

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentSound) return;

    setProgress(0);
    setErrorMsg(null);

    if (autoPlay) {
      setIsLoading(true);
      audio.load();
      audio
        .play()
        .then(() => {
          setIsPlaying(true);
          setIsLoading(false);
        })
        .catch(() => {
          setIsPlaying(false);
          setIsLoading(false);
        });
    }
  }, [currentSound?.url, autoPlay]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio || !currentSound) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      setIsLoading(true);
      setErrorMsg(null);
      audio
        .play()
        .then(() => {
          setIsPlaying(true);
          setIsLoading(false);
        })
        .catch(() => {
          setIsLoading(false);
          setErrorMsg('這段錄音暫時無法播放，請點「離線原音」或稍後再試');
        });
    }
  };

  const switchTrack = (idx: number) => {
    if (idx === activeIndex) return;
    setActiveIndex(idx);
    setProgress(0);
    setErrorMsg(null);
    setTimeout(() => {
      const audio = audioRef.current;
      if (audio) {
        setIsLoading(true);
        audio
          .play()
          .then(() => {
            setIsPlaying(true);
            setIsLoading(false);
          })
          .catch(() => {
            setIsPlaying(false);
            setIsLoading(false);
          });
      }
    }, 60);
  };

  const handleAudioError = () => {
    setIsLoading(false);
    setIsPlaying(false);
    if (activeIndex !== 0 && sounds[0]?.offline) {
      setActiveIndex(0);
      setErrorMsg('目前可能處於離線狀態，已自動切換回內建離線原音！');
    } else if (activeIndex + 1 < sounds.length) {
      setActiveIndex((prev) => prev + 1);
    } else {
      setErrorMsg('這段錄音暫時無法載入，請確認離線音檔已快取或檢查網路');
    }
  };

  const handleRefreshSounds = async () => {
    setFetchingRemote(true);
    setErrorMsg(null);
    const media = await fetchFrogMediaFromINat(frog.scientificName);
    if (media.sounds.length > 0) {
      setSounds(media.sounds);
      setActiveIndex(0);
    } else {
      setErrorMsg('iNaturalist 暫時沒有收錄該蛙種的公開叫聲錄音');
    }
    setFetchingRemote(false);
  };

  const fmt = (sec: number) => {
    if (!Number.isFinite(sec) || sec <= 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  if (fetchingRemote) {
    return (
      <div className="audio-card loading-state">
        <Loader2 className="spin" size={20} />
        <span>正在從全球自然聲音庫載入真實蛙鳴…</span>
      </div>
    );
  }

  if (!currentSound) {
    return (
      <div className="audio-card empty-state">
        <span>暫未找到該蛙種的野外錄音</span>
        <button className="btn-ghost-sm" onClick={handleRefreshSounds}>
          <RefreshCw size={14} /> 重新搜尋
        </button>
      </div>
    );
  }

  return (
    <div className={`audio-card ${isPlaying ? 'is-playing' : ''} ${compact ? 'compact' : ''}`}>
      <audio
        ref={audioRef}
        src={currentSound.url}
        loop={isLooping}
        preload="auto"
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          if (el.duration) {
            setDuration(el.duration);
            setProgress((el.currentTime / el.duration) * 100);
          }
        }}
        onLoadedMetadata={(e) => {
          setDuration(e.currentTarget.duration || 0);
          setIsLoading(false);
        }}
        onEnded={() => {
          if (!isLooping) setIsPlaying(false);
        }}
        onError={handleAudioError}
      />

      <div className="audio-top-row">
        <button
          type="button"
          className="audio-play-btn"
          onClick={togglePlay}
          aria-label={isPlaying ? '暫停播放叫聲' : '播放青蛙叫聲'}
        >
          {isLoading ? (
            <Loader2 className="spin" size={26} />
          ) : isPlaying ? (
            <Pause size={26} fill="currentColor" />
          ) : (
            <Play size={26} fill="currentColor" style={{ marginLeft: 3 }} />
          )}
        </button>

        <div className="audio-meta">
          <div className="audio-title-row">
            <span className="audio-label">
              <Volume2 size={15} /> {isPlaying ? '正在播放真實蛙鳴' : '點這裡聽牠怎麼叫！'}
            </span>
            <button
              type="button"
              className={`loop-pill ${isLooping ? 'active' : ''}`}
              onClick={() => setIsLooping((v) => !v)}
              title="循環播放"
            >
              <Repeat size={13} /> {isLooping ? '循環中' : '單次'}
            </button>
          </div>

          <div className="wave-visualizer" aria-hidden="true">
            {Array.from({ length: 18 }).map((_, i) => (
              <span
                key={i}
                className="wave-bar"
                style={{
                  animationDelay: `${(i % 6) * 0.11}s`,
                  height: `${24 + ((i * 19) % 62)}%`,
                }}
              />
            ))}
          </div>

          <div className="audio-progress-row">
            <div className="audio-progress-track">
              <div className="audio-progress-fill" style={{ width: `${progress}%` }} />
            </div>
            <span className="audio-time">{duration > 0 ? fmt(duration) : '野外實錄'}</span>
          </div>
        </div>
      </div>

      {!compact && (
        <div className="audio-call-bubble">
          <span className="call-bubble-icon">💬</span>
          <div>
            <strong>{frog.callOnomatopoeia}</strong>
            <p>{frog.callDescription}</p>
          </div>
        </div>
      )}

      {sounds.length > 1 && (
        <div className="audio-tracks">
          {sounds.map((s, idx) => (
            <button
              key={s.url}
              type="button"
              className={`track-chip ${idx === activeIndex ? 'active' : ''}`}
              onClick={() => switchTrack(idx)}
            >
              {s.offline ? '⚡ 離線原音' : `線上錄音 ${idx + 1}`}
            </button>
          ))}
        </div>
      )}

      {errorMsg && <p className="audio-error">{errorMsg}</p>}
      <div className="audio-credit">音源：{currentSound.attribution}（{currentSound.place}）</div>
    </div>
  );
};
