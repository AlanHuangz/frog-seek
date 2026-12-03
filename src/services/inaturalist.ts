import { FrogSound, FrogSpecies } from '../types';
import { FROGS_DATA } from '../data/frogs';

const INAT_API = 'https://api.inaturalist.org/v1';

export function findLocalFrog(scientificName?: string, commonName?: string): FrogSpecies | undefined {
  const sci = (scientificName || '').trim().toLowerCase();
  const com = (commonName || '').trim().toLowerCase();

  if (sci) {
    const exact = FROGS_DATA.find((f) => f.scientificName.toLowerCase() === sci);
    if (exact) return exact;

    const synonymMap: Record<string, string> = {
      'buergeria choui': 'buergeria-japonica',
      'sylvirana guentheri': 'sylvirana-guentheri',
      'hylarana guentheri': 'sylvirana-guentheri',
      'sylvirana latouchii': 'hylarana-latouchii',
      'babina adenopleura': 'nidirana-adenopleura',
      'babina okinavana': 'nidirana-okinavana',
      'rana catesbeiana': 'lithobates-catesbeianus',
      'rhacophorus moltrechti': 'zhangixalus-moltrechti',
      'rhacophorus taipeianus': 'zhangixalus-taipeianus',
      'rhacophorus prasinatus': 'zhangixalus-prasinatus',
      'rhacophorus arvalis': 'zhangixalus-arvalis',
      'rhacophorus aurantiventris': 'zhangixalus-aurantiventris',
      'fejervarya kawamurai': 'fejervarya-limnocharis',
      'fejervarya moodiei': 'fejervarya-cancrivora',
      'microhyla ornata': 'microhyla-fissipes',
      'bufo melanostictus': 'duttaphrynus-melanostictus',
      'bufo marinus': 'rhinella-marina',
      'hoplobatrachus rugulosus': 'hoplobatrachus-rugulosus',
      'limnonectes kuhlii': 'limnonectes-fujianensis',
      'rana plancyi': 'pelophylax-fukienensis',
      'rana taipehensis': 'hylarana-taipehensis',
    };
    const mappedId = synonymMap[sci];
    if (mappedId) {
      const hit = FROGS_DATA.find((f) => f.id === mappedId);
      if (hit) return hit;
    }

    const genusSpecies = sci.split(' ').slice(0, 2).join(' ');
    const partialSci = FROGS_DATA.find((f) => f.scientificName.toLowerCase().includes(genusSpecies));
    if (partialSci) return partialSci;
  }

  if (com) {
    const normalized = com.replace(/臺/g, '台').replace(/树/g, '樹').replace(/泽/g, '澤').replace(/鸣/g, '鳴');
    const byName = FROGS_DATA.find((f) => {
      const n = f.name.toLowerCase();
      const a = (f.alias || '').toLowerCase();
      return n.includes(normalized) || normalized.includes(n) || (a && (a.includes(normalized) || normalized.includes(a)));
    });
    if (byName) return byName;
  }

  return undefined;
}

export async function fetchFrogMediaFromINat(scientificName: string): Promise<{
  taxonId?: number;
  photoUrl?: string;
  photoAttribution?: string;
  sounds: FrogSound[];
}> {
  try {
    const q = encodeURIComponent(scientificName);
    const taxonRes = await fetch(`${INAT_API}/taxa?q=${q}&per_page=1&locale=zh-TW`);
    if (!taxonRes.ok) return { sounds: [] };
    const taxonData = await taxonRes.json();
    const taxon = taxonData?.results?.[0];
    if (!taxon) return { sounds: [] };

    const taxonId: number = taxon.id;
    const photoUrl: string | undefined = taxon.default_photo?.medium_url;
    const photoAttribution: string | undefined = taxon.default_photo?.attribution || 'iNaturalist';

    const obsRes = await fetch(
      `${INAT_API}/observations?taxon_id=${taxonId}&sounds=true&per_page=12`
    );
    const sounds: FrogSound[] = [];
    if (obsRes.ok) {
      const obsData = await obsRes.json();
      for (const obs of obsData?.results || []) {
        for (const s of obs.sounds || []) {
          const ct = (s.file_content_type || '').toLowerCase();
          const fu: string = s.file_url || '';
          const extOk = /\.(mp3|m4a|wav)(\?|$)/i.test(fu);
          const ctOk = /(mp4|mpeg|wav|m4a|aac)/i.test(ct);
          if (fu && (ctOk || extOk)) {
            sounds.push({
              url: fu,
              type: ct || 'audio/mpeg',
              attribution: s.attribution || obs.user?.login || 'iNaturalist',
              place: obs.place_guess || '野外實錄',
            });
            if (sounds.length >= 3) break;
          }
        }
        if (sounds.length >= 3) break;
      }
    }

    return { taxonId, photoUrl, photoAttribution, sounds };
  } catch {
    return { sounds: [] };
  }
}

export async function searchINatFrogs(query: string): Promise<FrogSpecies[]> {
  try {
    const q = encodeURIComponent(query);
    const res = await fetch(`${INAT_API}/taxa?q=${q}&taxon_id=20979&rank=species&per_page=6&locale=zh-TW`);
    if (!res.ok) return [];
    const data = await res.json();
    const results: FrogSpecies[] = [];
    for (const t of data?.results || []) {
      const local = findLocalFrog(t.name, t.preferred_common_name);
      if (local) {
        results.push(local);
        continue;
      }
      if (!t.default_photo?.medium_url) continue;
      results.push({
        id: `inat-${t.id}`,
        taxonId: t.id,
        name: t.preferred_common_name || t.name,
        scientificName: t.name,
        family: '無尾目蛙類',
        statusTag: '全球蛙種',
        photoUrl: t.default_photo.medium_url,
        photoAttribution: t.default_photo.attribution || 'iNaturalist',
        sounds: [],
        callOnomatopoeia: '點擊下方按鈕自動從 iNaturalist 載入野外真實叫聲',
        callDescription: '來自全球公民科學資料庫 iNaturalist 的物種資料。',
        callCategory: 'bark',
        colorCategories: ['brown'],
        sizeCategory: 'medium',
        sizeCm: '依品種而異',
        hasSuctionPads: false,
        safetyLevel: 'safe',
        safetyNote: '觀察野生兩棲動物請保持禮貌距離，避免用手直接抓握。',
        features: [`學名：${t.name}`, '點擊播放按鈕可即時抓取全球野外蛙鳴錄音'],
        habits: '來自 iNaturalist 全球物種庫，可使用拍照或網路資料進一步了解牠的棲息環境。',
        season: '依當地氣候而定',
        habitatCategories: ['pond'],
        habitatText: '濕地、林間或水邊環境',
        kidTip: '試著聽聽牠的真實野外錄音，猜猜牠住在樹上還是水邊？',
      });
    }
    return results;
  } catch {
    return [];
  }
}
