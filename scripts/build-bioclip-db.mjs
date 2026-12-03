import fs from 'node:fs';
import path from 'node:path';
import { AutoProcessor, CLIPVisionModelWithProjection, RawImage } from '@huggingface/transformers';

const FROGS = [
  { id: 'polypedates-braueri', taxonId: 134788, name: '布氏樹蛙' },
  { id: 'duttaphrynus-melanostictus', taxonId: 62345, name: '黑眶蟾蜍' },
  { id: 'fejervarya-limnocharis', taxonId: 1660467, name: '澤蛙' },
  { id: 'polypedates-megacephalus', taxonId: 26571, name: '斑腿樹蛙' },
  { id: 'zhangixalus-moltrechti', taxonId: 923294, name: '莫氏樹蛙' },
  { id: 'zhangixalus-taipeianus', taxonId: 923300, name: '台北樹蛙' },
  { id: 'kurixalus-idiootocus', taxonId: 26651, name: '面天樹蛙' },
  { id: 'buergeria-japonica', taxonId: 1125827, name: '日本樹蛙' },
  { id: 'microhyla-fissipes', taxonId: 66131, name: '小雨蛙' },
  { id: 'microhyla-heymonsi', taxonId: 24826, name: '黑蒙西氏小雨蛙' },
  { id: 'hylarana-latouchii', taxonId: 65592, name: '拉都希氏赤蛙' },
  { id: 'sylvirana-guentheri', taxonId: 65586, name: '貢德氏赤蛙' },
  { id: 'nidirana-adenopleura', taxonId: 717558, name: '腹斑蛙' },
  { id: 'odorrana-swinhoana', taxonId: 66264, name: '斯文豪氏赤蛙' },
  { id: 'kaloula-pulchra', taxonId: 326303, name: '亞洲錦蛙' },
  { id: 'lithobates-catesbeianus', taxonId: 65979, name: '美洲牛蛙' },
  { id: 'hyla-chinensis', taxonId: 23968, name: '中國樹蟾' },
  { id: 'bufo-bankorensis', taxonId: 21614, name: '盤古蟾蜍' },
  // 20 additional Taiwan frog species (total 38!)
  { id: 'rhinella-marina', taxonId: 553515, name: '海蟾蜍' },
  { id: 'eleutherodactylus-planirostris', taxonId: 22631, name: '溫室蟾' },
  { id: 'microhyla-butleri', taxonId: 24832, name: '巴氏小雨蛙' },
  { id: 'micryletta-steinegeri', taxonId: 25180, name: '史丹吉氏小雨蛙' },
  { id: 'hoplobatrachus-rugulosus', taxonId: 1423577, name: '虎皮蛙' },
  { id: 'limnonectes-fujianensis', taxonId: 25935, name: '福建大頭蛙' },
  { id: 'pelophylax-fukienensis', taxonId: 66323, name: '金線蛙' },
  { id: 'hylarana-taipehensis', taxonId: 65628, name: '台北赤蛙' },
  { id: 'rana-longicrus', taxonId: 25661, name: '長腳赤蛙' },
  { id: 'rana-sauteri', taxonId: 134967, name: '梭德氏赤蛙' },
  { id: 'nidirana-okinavana', taxonId: 717563, name: '豎琴蛙' },
  { id: 'buergeria-robusta', taxonId: 26604, name: '褐樹蛙' },
  { id: 'buergeria-otai', taxonId: 710315, name: '太田樹蛙' },
  { id: 'kurixalus-eiffingeri', taxonId: 26652, name: '艾氏樹蛙' },
  { id: 'kurixalus-wangi', taxonId: 517453, name: '王氏樹蛙' },
  { id: 'kurixalus-berylliniris', taxonId: 517452, name: '碧眼樹蛙' },
  { id: 'zhangixalus-prasinatus', taxonId: 923298, name: '翡翠樹蛙' },
  { id: 'zhangixalus-arvalis', taxonId: 923279, name: '諸羅樹蛙' },
  { id: 'zhangixalus-aurantiventris', taxonId: 923280, name: '橙腹樹蛙' },
  { id: 'fejervarya-cancrivora', taxonId: 134935, name: '海蛙' },
];

const MODEL_ID = 'TomHarteveld/bioclip-vision-onnx';

function normalize(vec) {
  let norm = 0;
  for (let i = 0; i < vec.length; i++) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm) || 1;
  return Array.from(vec, (v) => v / norm);
}

function dot(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

function roundVec(vec) {
  return vec.map((v) => Math.round(v * 10000) / 10000);
}

async function fetchPhotosForTaxon(taxonId, count = 8) {
  const url = `https://api.inaturalist.org/v1/observations?taxon_id=${taxonId}&quality_grade=research&photos=true&per_page=20`;
  const res = await fetch(url, { headers: { 'User-Agent': 'FrogSeekBuilder/2.0' } });
  const data = await res.json();
  const urls = [];
  for (const obs of data.results || []) {
    const p = obs.photos?.[0]?.url;
    if (p) {
      const med = p.replace('square', 'medium');
      if (!urls.includes(med)) urls.push(med);
    }
    if (urls.length >= count) break;
  }
  return urls;
}

async function main() {
  const outPath = path.resolve(process.cwd(), 'src/data/frogEmbeddings.json');
  let existingMap = new Map();
  if (fs.existsSync(outPath)) {
    try {
      const prev = JSON.parse(fs.readFileSync(outPath, 'utf-8'));
      for (const s of prev.species || []) existingMap.set(s.id, s);
      console.log(`Loaded ${existingMap.size} existing embeddings from cache.`);
    } catch {
      // ignore
    }
  }

  console.log('Loading BioCLIP ONNX model:', MODEL_ID);
  const processor = await AutoProcessor.from_pretrained(MODEL_ID);
  const model = await CLIPVisionModelWithProjection.from_pretrained(MODEL_ID, {
    dtype: 'q8',
  });
  console.log('Model loaded!');

  async function embedUrl(url) {
    const img = await RawImage.fromURL(url);
    const inputs = await processor(img);
    const { image_embeds } = await model(inputs);
    return normalize(image_embeds.data);
  }

  async function embedLocalPhoto(fid) {
    const p = path.resolve(process.cwd(), `public/media/photos/${fid}.jpg`);
    if (!fs.existsSync(p)) return null;
    const img = await RawImage.read(p);
    const inputs = await processor(img);
    const { image_embeds } = await model(inputs);
    return normalize(image_embeds.data);
  }

  const db = [];
  for (const frog of FROGS) {
    if (existingMap.has(frog.id)) {
      db.push(existingMap.get(frog.id));
      console.log(`Cached: ${frog.name} (${frog.id})`);
      continue;
    }

    process.stdout.write(`Embedding ${frog.name} (${frog.id})... `);
    const photoUrls = await fetchPhotosForTaxon(frog.taxonId, 8);
    const vectors = [];

    // Include local canonical photo first
    try {
      const localVec = await embedLocalPhoto(frog.id);
      if (localVec) vectors.push({ vec: localVec });
    } catch {
      // ignore
    }

    for (const u of photoUrls) {
      try {
        const v = await embedUrl(u);
        vectors.push({ vec: v });
      } catch {
        // skip failed photo
      }
      if (vectors.length >= 6) break;
    }

    if (vectors.length < 1) {
      console.log('FAILED (no photos)');
      continue;
    }

    const dim = vectors[0].vec.length;
    const mean = new Array(dim).fill(0);
    for (const item of vectors) {
      for (let i = 0; i < dim; i++) mean[i] += item.vec[i];
    }
    const centroid = normalize(mean);

    const sortedByDist = [...vectors].sort((a, b) => dot(a.vec, centroid) - dot(b.vec, centroid));
    const prototypes = [centroid];
    if (sortedByDist.length >= 2) prototypes.push(sortedByDist[0].vec);
    if (sortedByDist.length >= 3) prototypes.push(sortedByDist[Math.floor(sortedByDist.length / 2)].vec);

    db.push({
      id: frog.id,
      centroid: roundVec(centroid),
      prototypes: prototypes.map(roundVec),
      sampleCount: vectors.length,
    });
    console.log(`OK (${vectors.length} photos, dim=${dim})`);
    await new Promise((r) => setTimeout(r, 200));
  }

  fs.writeFileSync(outPath, JSON.stringify({ modelId: MODEL_ID, dim: 512, species: db }), 'utf-8');
  const kb = (fs.statSync(outPath).size / 1024).toFixed(1);
  console.log(`\nSaved ${outPath} with ${db.length} species (${kb} KB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
