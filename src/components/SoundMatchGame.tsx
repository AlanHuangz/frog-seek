import React, { useEffect, useRef, useState } from 'react';
import { Volume2, Lightbulb, Trophy, Flame, ArrowRight, Eye, Play, Pause } from 'lucide-react';
import { FROGS_DATA } from '../data/frogs';
import { FrogSpecies } from '../types';
import { loadGameBest, playFeedbackTone, saveGameBest } from '../utils/storage';

interface SoundMatchGameProps {
  onOpenFrog: (frog: FrogSpecies) => void;
}

function buildRound(prevTargetId?: string): { target: FrogSpecies; options: FrogSpecies[] } {
  const pool = FROGS_DATA.filter((f) => f.sounds.length > 0 && f.id !== prevTargetId);
  const target = pool[Math.floor(Math.random() * pool.length)];

  const diffCat = FROGS_DATA.filter(
    (f) => f.id !== target.id && f.callCategory !== target.callCategory
  ).sort(() => Math.random() - 0.5);
  const sameCat = FROGS_DATA.filter(
    (f) => f.id !== target.id && f.callCategory === target.callCategory
  ).sort(() => Math.random() - 0.5);

  const distractors = [...diffCat, ...sameCat].slice(0, 3);
  const options = [target, ...distractors].sort(() => Math.random() - 0.5);
  return { target, options };
}

export const SoundMatchGame: React.FC<SoundMatchGameProps> = ({ onOpenFrog }) => {
  const [round, setRound] = useState(() => buildRound());
  const [isPlaying, setIsPlaying] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [wrongIds, setWrongIds] = useState<string[]>([]);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(() => loadGameBest());
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const isSolved = selectedId === round.target.id;

  useEffect(() => {
    return () => {
      if (audioRef.current) audioRef.current.pause();
    };
  }, []);

  const playTargetCall = () => {
    const audio = audioRef.current;
    const soundUrl = round.target.sounds[0]?.url;
    if (!audio || !soundUrl) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      audio.src = soundUrl;
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
  };

  const handleChoose = (frog: FrogSpecies) => {
    if (isSolved) return;
    if (frog.id === round.target.id) {
      setSelectedId(frog.id);
      playFeedbackTone('success');
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      if (nextStreak > bestStreak) {
        setBestStreak(nextStreak);
        saveGameBest(nextStreak);
      }
    } else {
      if (!wrongIds.includes(frog.id)) {
        setWrongIds((prev) => [...prev, frog.id]);
      }
      playFeedbackTone('tryagain');
      setStreak(0);
    }
  };

  const nextRound = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      setIsPlaying(false);
    }
    const next = buildRound(round.target.id);
    setRound(next);
    setSelectedId(null);
    setWrongIds([]);
    setShowHint(false);

    setTimeout(() => {
      const audio = audioRef.current;
      const url = next.target.sounds[0]?.url;
      if (audio && url) {
        audio.src = url;
        audio
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
      }
    }, 80);
  };

  return (
    <div className="game-view">
      <audio ref={audioRef} loop onEnded={() => setIsPlaying(false)} />

      <div className="game-score-bar">
        <div className="score-pill streak">
          <Flame size={17} /> 連續答對 <strong>{streak}</strong> 題
        </div>
        <div className="score-pill best">
          <Trophy size={17} /> 最高紀錄 <strong>{bestStreak}</strong>
        </div>
      </div>

      <div className="game-stage-card">
        <h2>🎵 聽聲音，猜猜是誰在叫？</h2>
        <p>先點綠色大按鈕聽青蛙唱歌，再從下面 4 張照片裡點出牠的樣子！</p>

        <button
          type="button"
          className={`game-play-circle ${isPlaying ? 'playing' : ''}`}
          onClick={playTargetCall}
        >
          {isPlaying ? <Pause size={34} fill="currentColor" /> : <Play size={34} fill="currentColor" style={{ marginLeft: 4 }} />}
          <span>{isPlaying ? '正在唱歌…' : '點我聽叫聲'}</span>
        </button>

        <div className="game-hint-row">
          {!showHint ? (
            <button type="button" className="hint-btn" onClick={() => setShowHint(true)}>
              <Lightbulb size={15} /> 需要小提示嗎？
            </button>
          ) : (
            <div className="hint-bubble">
              <Volume2 size={15} /> 提示：聽起來像 <strong>{round.target.callOnomatopoeia}</strong>
            </div>
          )}
        </div>
      </div>

      <div className="game-options-grid">
        {round.options.map((frog) => {
          const isCorrectChoice = isSolved && frog.id === round.target.id;
          const isWrongChoice = wrongIds.includes(frog.id);
          return (
            <button
              key={frog.id}
              type="button"
              className={`game-option-card ${isCorrectChoice ? 'correct' : ''} ${
                isWrongChoice ? 'wrong' : ''
              }`}
              onClick={() => handleChoose(frog)}
              disabled={isSolved && !isCorrectChoice}
            >
              <div className="game-opt-img">
                <img src={frog.photoUrl} alt={frog.name} />
                {isCorrectChoice && <span className="opt-badge ok">🎉 答對了！</span>}
                {isWrongChoice && <span className="opt-badge no">再聽聽看</span>}
              </div>
              <div className="game-opt-name">
                <strong>{frog.name}</strong>
                <small>{frog.family}</small>
              </div>
            </button>
          );
        })}
      </div>

      {isSolved && (
        <div className="game-win-bar">
          <div className="win-text">
            <strong>太厲害啦！就是「{round.target.name}」🐸</strong>
            <span>{round.target.callOnomatopoeia}</span>
          </div>
          <div className="win-actions">
            <button
              type="button"
              className="btn-outline-sm"
              onClick={() => onOpenFrog(round.target)}
            >
              <Eye size={15} /> 看特徵習性
            </button>
            <button type="button" className="btn-next-round" onClick={nextRound}>
              下一題 <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
