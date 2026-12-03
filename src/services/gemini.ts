import { FrogSpecies, IdentificationCandidate, IdentificationResult } from '../types';
import { fetchFrogMediaFromINat, findLocalFrog } from './inaturalist';

const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash'];

interface GeminiSpeciesRaw {
  scientificName: string;
  commonName: string;
  confidence: number;
  reason: string;
  callOnomatopoeia?: string;
  callDescription?: string;
  features?: string[];
  habits?: string;
  season?: string;
  habitatText?: string;
  sizeCm?: string;
  safetyLevel?: 'safe' | 'caution';
  safetyNote?: string;
  kidTip?: string;
}

interface GeminiIdResponse {
  isFrog?: boolean;
  notFrogMessage?: string;
  acousticSummary?: string;
  primary: GeminiSpeciesRaw;
  alternatives?: GeminiSpeciesRaw[];
}

export async function compressImageToBase64(file: File, maxDim = 1024): Promise<{ base64: string; mimeType: string; previewUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('無法讀取照片檔案'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('照片格式無法解析'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('瀏覽器畫布不可用'));
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        const base64 = dataUrl.split(',')[1];
        resolve({ base64, mimeType: 'image/jpeg', previewUrl: dataUrl });
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

export async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('無法讀取音訊資料'));
    reader.onload = () => {
      const res = reader.result as string;
      resolve(res.split(',')[1] || '');
    };
    reader.readAsDataURL(blob);
  });
}

async function callGeminiJSON(apiKey: string, parts: Array<Record<string, unknown>>): Promise<GeminiIdResponse> {
  let lastError = 'AI 服務暫時無法連線';

  for (const model of GEMINI_MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      if (res.status === 400 || res.status === 403 || res.status === 401) {
        throw new Error('Gemini API Key 無效或權限不足，請檢查「設定」中的 Key 是否貼上完整。');
      }
      lastError = `Gemini 請求失敗 (${res.status})：${errText.slice(0, 140)}`;
      continue;
    }

    const data = await res.json();
    const rawText: string | undefined = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      lastError = 'AI 沒有回傳可解析的結果';
      continue;
    }

    try {
      const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
      return JSON.parse(cleaned) as GeminiIdResponse;
    } catch {
      lastError = 'AI 回傳格式異常，請再試一次';
    }
  }

  throw new Error(lastError);
}

async function hydrateCandidate(raw: GeminiSpeciesRaw, fallbackImage?: string): Promise<IdentificationCandidate> {
  const local = findLocalFrog(raw.scientificName, raw.commonName);
  if (local) {
    return {
      scientificName: local.scientificName,
      commonName: local.name,
      confidence: Math.min(99, Math.max(15, Math.round(raw.confidence || 80))),
      reason: raw.reason || '外觀/叫聲特徵高度吻合',
      matchedFrog: local,
    };
  }

  const media = await fetchFrogMediaFromINat(raw.scientificName);
  const dynamicFrog: FrogSpecies = {
    id: `dynamic-${raw.scientificName.toLowerCase().replace(/\s+/g, '-')}`,
    taxonId: media.taxonId,
    name: raw.commonName || raw.scientificName,
    scientificName: raw.scientificName,
    family: '無尾目兩棲類',
    statusTag: '全球蛙種',
    photoUrl: media.photoUrl || fallbackImage || '',
    photoAttribution: media.photoAttribution || '使用者拍攝 / iNaturalist',
    sounds: media.sounds,
    callOnomatopoeia: raw.callOnomatopoeia || '自然野外蛙鳴',
    callDescription: raw.callDescription || '可點擊播放來自 iNaturalist 的野外實錄叫聲。',
    callCategory: 'bark',
    colorCategories: ['brown'],
    sizeCategory: 'medium',
    sizeCm: raw.sizeCm || '約 3–8 公分',
    hasSuctionPads: false,
    safetyLevel: raw.safetyLevel === 'caution' ? 'caution' : 'safe',
    safetyNote: raw.safetyNote || '觀察野生青蛙請保持禮貌距離，避免用手直接抓握。',
    features: raw.features && raw.features.length > 0 ? raw.features : [raw.reason || '根據外觀與體態辨識'],
    habits: raw.habits || '喜歡潮濕、靠近水源或草木茂密的環境，多在傍晚與夜晚活動捕食昆蟲。',
    season: raw.season || '春、夏季雨後較活躍',
    habitatCategories: ['pond'],
    habitatText: raw.habitatText || '潮濕草叢、池塘或溪流周邊',
    kidTip: raw.kidTip || '聽聽牠的聲音，再看看牠的皮膚花紋，你能記住這位新朋友嗎？',
  };

  return {
    scientificName: raw.scientificName,
    commonName: raw.commonName || raw.scientificName,
    confidence: Math.min(99, Math.max(15, Math.round(raw.confidence || 75))),
    reason: raw.reason || 'AI 辨識結果',
    matchedFrog: dynamicFrog,
  };
}

export async function identifyFrogByPhoto(
  apiKey: string,
  base64: string,
  mimeType: string,
  previewUrl: string
): Promise<IdentificationResult> {
  const prompt = `你是一位專精台灣與東亞兩棲蛙類的親子自然生態專家。請仔細觀察這張照片，辨識其中的青蛙或蟾蜍種類。
請用台灣繁體中文回答，優先考量台灣常見蛙種（布氏樹蛙 Polypedates braueri、斑腿樹蛙 Polypedates megacephalus、黑眶蟾蜍 Duttaphrynus melanostictus、盤古蟾蜍 Bufo bankorensis、澤蛙 Fejervarya limnocharis、莫氏樹蛙 Zhangixalus moltrechti、台北樹蛙 Zhangixalus taipeianus、面天樹蛙 Kurixalus idiootocus、日本樹蛙 Buergeria japonica、小雨蛙 Microhyla fissipes、黑蒙西氏小雨蛙 Microhyla heymonsi、拉都希氏赤蛙 Hylarana latouchii、貢德氏赤蛙 Hylarana guentheri、腹斑蛙 Nidirana adenopleura、斯文豪氏赤蛙 Odorrana swinhoana、亞洲錦蛙 Kaloula pulchra、美洲牛蛙 Lithobates catesbeianus、中國樹蟾 Hyla chinensis），若為其他地區蛙種也請如實提供正確學名。

請嚴格回傳以下 JSON 結構：
{
  "isFrog": true,
  "notFrogMessage": "如果照片裡明顯不是青蛙/蟾蜍/蝌蚪，簡短說明並提醒重拍",
  "primary": {
    "scientificName": "標準拉丁學名",
    "commonName": "台灣中文常用名",
    "confidence": 92,
    "reason": "1-2句小朋友也能聽懂的判斷依據",
    "callOnomatopoeia": "生動擬聲詞",
    "callDescription": "簡短形容叫聲特點",
    "features": ["外觀特徵1", "外觀特徵2", "外觀特徵3"],
    "habits": "簡短易懂的生活習性",
    "season": "常見季節",
    "habitatText": "常出沒的地方",
    "sizeCm": "體長範圍",
    "safetyLevel": "safe 或 caution",
    "safetyNote": "給家長孩子的安全提醒",
    "kidTip": "一句有趣的親子觀察小提示"
  },
  "alternatives": [
    {
      "scientificName": "相近蛙種學名",
      "commonName": "相近蛙種中文名",
      "confidence": 35,
      "reason": "與首選品種的區別"
    }
  ]
}`;

  const parsed = await callGeminiJSON(apiKey, [
    { text: prompt },
    { inline_data: { mime_type: mimeType, data: base64 } },
  ]);

  if (parsed.isFrog === false) {
    throw new Error(parsed.notFrogMessage || '照片裡好像沒有看到青蛙喔，換一張清楚一點的青蛙照片試試看吧！');
  }

  const primary = await hydrateCandidate(parsed.primary, previewUrl);
  const altList = await Promise.all(
    (parsed.alternatives || []).slice(0, 2).map((a) => hydrateCandidate(a))
  );

  return {
    mode: 'photo',
    primary,
    alternatives: altList,
    capturedImageUrl: previewUrl,
    timestamp: Date.now(),
  };
}

export async function identifyFrogByAudio(
  apiKey: string,
  base64Audio: string,
  mimeType: string,
  audioUrl: string
): Promise<IdentificationResult> {
  const prompt = `你是一位專精台灣蛙類聲紋辨識的生態專家（類似台灣「蛙抵家」聲紋分析）。請仔細聆聽這段錄音，用台灣繁體中文判斷裡面最有可能的青蛙或蟾蜍。
請嚴格回傳 JSON：
{
  "isFrog": true,
  "notFrogMessage": "如果錄音裡沒有明顯蛙鳴，溫和提醒重錄",
  "acousticSummary": "用小朋友也能懂的一句話描述聽到的節奏與音色",
  "primary": {
    "scientificName": "最可能的學名",
    "commonName": "最可能的中文蛙名",
    "confidence": 85,
    "reason": "判斷依據"
  },
  "alternatives": [
    {
      "scientificName": "次可能的學名",
      "commonName": "次可能的中文蛙名",
      "confidence": 45,
      "reason": "相似與區別點"
    }
  ]
}`;

  const parsed = await callGeminiJSON(apiKey, [
    { text: prompt },
    { inline_data: { mime_type: mimeType, data: base64Audio } },
  ]);

  if (parsed.isFrog === false) {
    throw new Error(parsed.notFrogMessage || '這段錄音裡好像沒有聽到明顯的青蛙叫聲，可以安靜幾秒再錄一次，或直接點下方的聲音分類比對原音！');
  }

  const primary = await hydrateCandidate(parsed.primary);
  const altList = await Promise.all(
    (parsed.alternatives || []).slice(0, 2).map((a) => hydrateCandidate(a))
  );

  return {
    mode: 'audio',
    primary,
    alternatives: altList,
    recordedAudioUrl: audioUrl,
    acousticSummary: parsed.acousticSummary,
    timestamp: Date.now(),
  };
}

export async function testGeminiApiKey(apiKey: string): Promise<boolean> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey.trim())}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: 'Reply with OK' }] }],
    }),
  });
  return res.ok;
}
