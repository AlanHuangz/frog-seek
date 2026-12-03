import { FROGS_DATA } from '../data/frogs';

const OFFLINE_READY_KEY = 'frogseek_offline_pack_ready_v3';

export function isOfflinePackReady(): boolean {
  try {
    return localStorage.getItem(OFFLINE_READY_KEY) === '1';
  } catch {
    return false;
  }
}

export async function prepareFullOfflinePack(
  onProgress: (info: { percent: number; message: string }) => void
): Promise<void> {
  const mediaUrls = [
    ...FROGS_DATA.map((f) => f.photoUrl),
    ...FROGS_DATA.map((f) => f.sounds[0]?.url).filter(Boolean) as string[],
  ];

  // Step 1: Warm Cache Storage with all 38 local photos + 38 local frog calls (0% -> 25%)
  if ('caches' in window) {
    const cache = await caches.open('frogseek-offline-v3');
    for (let i = 0; i < mediaUrls.length; i++) {
      const url = mediaUrls[i];
      try {
        const hit = await cache.match(url);
        if (!hit) {
          await cache.add(url);
        }
      } catch {
        // continue caching remaining items
      }
      const pct = Math.round(((i + 1) / mediaUrls.length) * 25);
      onProgress({
        percent: pct,
        message: `正在快取台灣全套 ${FROGS_DATA.length} 種青蛙照片與離線叫聲 (${i + 1}/${mediaUrls.length})…`,
      });
    }
  }

  // Step 2: Download & cache BioCLIP ONNX model via Transformers.js (25% -> 100%)
  onProgress({
    percent: 28,
    message: '正在下載離線生物辨識 AI 模型 BioCLIP（約 85MB，僅需下載一次）…',
  });
  const { ensureBioClipLoaded } = await import('../services/localBioClip');
  await ensureBioClipLoaded((prog) => {
    const scaled = 28 + Math.round(((prog.percent ?? 50) / 100) * 72);
    onProgress({
      percent: Math.min(100, scaled),
      message: prog.message,
    });
  });

  try {
    localStorage.setItem(OFFLINE_READY_KEY, '1');
  } catch {
    // ignore
  }
  onProgress({
    percent: 100,
    message: '離線完整包已就緒！就算沒網路、開啟飛航模式也能拍照認青蛙＋播叫聲！',
  });
}
