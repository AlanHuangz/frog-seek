import {
  AutoProcessor,
  CLIPVisionModelWithProjection,
  RawImage,
  env,
  type Processor,
  type PreTrainedModel,
} from '@huggingface/transformers';
import { FROGS_DATA } from '../data/frogs';
import frogEmbeddingsJson from '../data/frogEmbeddings.json';
import { FrogSpecies, IdentificationCandidate, IdentificationResult } from '../types';

env.allowLocalModels = false;
env.useBrowserCache = true;

interface EmbeddingEntry {
  id: string;
  centroid: number[];
  prototypes: number[][];
  sampleCount: number;
}

interface EmbeddingDatabase {
  modelId: string;
  dim: number;
  species: EmbeddingEntry[];
}

const DB = frogEmbeddingsJson as EmbeddingDatabase;
const MODEL_ID = DB.modelId || 'TomHarteveld/bioclip-vision-onnx';

let loadedProcessor: Processor | null = null;
let loadedModel: PreTrainedModel | null = null;
let loadingPromise: Promise<void> | null = null;

export type BioClipProgressCallback = (info: {
  stage: 'downloading' | 'initializing' | 'inferring' | 'ready';
  percent?: number;
  message: string;
}) => void;

export function isBioClipReady(): boolean {
  return Boolean(loadedProcessor && loadedModel);
}

function normalize(vec: ArrayLike<number>): number[] {
  let sum = 0;
  for (let i = 0; i < vec.length; i++) sum += vec[i] * vec[i];
  const norm = Math.sqrt(sum) || 1;
  const out = new Array<number>(vec.length);
  for (let i = 0; i < vec.length; i++) out[i] = vec[i] / norm;
  return out;
}

function dot(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

export async function ensureBioClipLoaded(onProgress?: BioClipProgressCallback): Promise<void> {
  if (loadedProcessor && loadedModel) {
    onProgress?.({ stage: 'ready', percent: 100, message: '離線生物 AI 模型已就緒！' });
    return;
  }

  if (!loadingPromise) {
    loadingPromise = (async () => {
      onProgress?.({
        stage: 'downloading',
        percent: 5,
        message: '首次啟動正在下載內建 BioCLIP 生物模型（約 85MB，下載一次即可永久離線使用）…',
      });

      const processor = await AutoProcessor.from_pretrained(MODEL_ID);
      const model = await CLIPVisionModelWithProjection.from_pretrained(MODEL_ID, {
        dtype: 'q8',
        progress_callback: (ev: { status?: string; progress?: number; file?: string }) => {
          if (ev.status === 'progress' && typeof ev.progress === 'number') {
            const pct = Math.min(99, Math.max(5, Math.round(ev.progress)));
            onProgress?.({
              stage: 'downloading',
              percent: pct,
              message: `下載離線生物辨識模型 BioCLIP… ${pct}%（完成後沒網路也能認青蛙）`,
            });
          } else if (ev.status === 'done') {
            onProgress?.({
              stage: 'initializing',
              percent: 99,
              message: '正在啟動手機端離線生物神經網路…',
            });
          }
        },
      });

      loadedProcessor = processor;
      loadedModel = model;
      try {
        localStorage.setItem('frogseek_bioclip_cached_v1', '1');
      } catch {
        // ignore
      }
      onProgress?.({ stage: 'ready', percent: 100, message: '離線 BioCLIP 模型已就緒！' });
    })().catch((err) => {
      loadingPromise = null;
      throw err;
    });
  }

  await loadingPromise;
}

export async function identifyFrogLocallyWithBioClip(
  previewDataUrl: string,
  onProgress?: BioClipProgressCallback
): Promise<IdentificationResult> {
  await ensureBioClipLoaded(onProgress);

  if (!loadedProcessor || !loadedModel) {
    throw new Error('離線生物辨識模型未能初始化，請重新整理頁面再試');
  }

  onProgress?.({
    stage: 'inferring',
    percent: 100,
    message: `正在用內建 BioCLIP 模型離線比對台灣全套 ${FROGS_DATA.length} 種青蛙…`,
  });

  const img = await RawImage.fromURL(previewDataUrl);
  const inputs = await loadedProcessor(img);
  const output = await loadedModel(inputs);
  const embeds = output.image_embeds?.data as Float32Array | undefined;
  if (!embeds || embeds.length === 0) {
    throw new Error('無法從照片提取特徵，請換一張清楚一點的照片');
  }

  const queryVec = normalize(embeds);

  const scored = DB.species
    .map((entry) => {
      const centroidSim = dot(queryVec, entry.centroid);
      const maxProtoSim = Math.max(...entry.prototypes.map((p) => dot(queryVec, p)));
      const rawScore = centroidSim * 0.65 + maxProtoSim * 0.35;
      return { id: entry.id, rawScore, centroidSim, maxProtoSim };
    })
    .sort((a, b) => b.rawScore - a.rawScore);

  const temp = 18;
  const maxRaw = scored[0]?.rawScore ?? 0;
  const exps = scored.map((s) => Math.exp((s.rawScore - maxRaw) * temp));
  const sumExp = exps.reduce((acc, v) => acc + v, 0) || 1;

  const toCandidate = (idx: number): IdentificationCandidate | null => {
    const item = scored[idx];
    if (!item) return null;
    const frog: FrogSpecies | undefined = FROGS_DATA.find((f) => f.id === item.id);
    if (!frog) return null;

    const prob = exps[idx] / sumExp;
    const qualityFactor = Math.min(1, Math.max(0.45, (item.rawScore - 0.32) / 0.42));
    const confidence = Math.min(98, Math.max(18, Math.round(prob * 100 * qualityFactor)));

    const reasonText =
      idx === 0 && item.rawScore < 0.52
        ? '照片距離較遠或光線偏暗，這是離線模型找到最接近的蛙種，也可點下方候選比對叫聲。'
        : `內建 BioCLIP 生物模型離線比對完成（相似度 ${Math.round(item.rawScore * 100)}%）：${frog.features[0]}`;

    return {
      scientificName: frog.scientificName,
      commonName: frog.name,
      confidence,
      reason: reasonText,
      matchedFrog: frog,
    };
  };

  const primary = toCandidate(0);
  if (!primary) {
    throw new Error('離線圖鑑比對失敗，請重試');
  }

  const alternatives = [toCandidate(1), toCandidate(2)].filter(
    (c): c is IdentificationCandidate => Boolean(c)
  );

  return {
    mode: 'photo',
    primary,
    alternatives,
    capturedImageUrl: previewDataUrl,
    timestamp: Date.now(),
  };
}
