import fs from 'node:fs';
import path from 'node:path';
import { AutoProcessor, CLIPVisionModelWithProjection, RawImage } from '@huggingface/transformers';

const FROGS = [
  { id: 'polypedates-braueri', taxonId: 134788, name: '布氏树蛙' },
  { id: 'duttaphrynus-melanostictus', taxonId: 62345, name: '黑眶蟾蜍' },
  { id: 'fejervarya-limnocharis', taxonId: 1660467, name: '泽蛙' },
  { id: 'polypedates-megacephalus', taxonId: 26571, name: '斑腿树蛙' },
  { id: 'zhangixalus-moltrechti', taxonId: 923294, name: '莫氏树蛙' },
  { id: 'zhangixalus-taipeianus', taxonId: 923300, name: '台北树蛙' },
  { id: 'kurixalus-idiootocus', taxonId: 26651, name: '面天树蛙' },
  { id: 'buergeria-japonica', taxonId: 1125827, name: '日本树蛙' },
  { id: 'microhyla-fissipes', taxonId: 66131, name: '小雨蛙' },
  { id: 'microhyla-heymonsi', taxonId: 24826, name: '黑蒙西氏小雨蛙' },
  { id: 'hylarana-latouchii', taxonId: 65592, name: '拉都希氏赤蛙' },
  { id: 'sylvirana-guentheri', taxonId: 65586, name: '贡德氏赤蛙' },
  { id: 'nidirana-adenopleura', taxonId: 717558, name: '腹斑蛙' },
  { id: 'odorrana-swinhoana', taxonId: 66264, name: '斯文豪氏赤蛙' },
  { id: 'kaloula-pulchra', taxonId: 326303, name: '亚洲锦蛙' },
  { id: 'lithobates-catesbeianus', taxonId: 65979, name: '美洲牛蛙' },
  { id: 'hyla-chinensis', taxonId: 23968, name: '中国树蟾' },
  { id: 'bufo-bankorensis', taxonId: 21614, name: '盘古蟾蜍' },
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
  const res = await fetch(url, { headers: { 'User-Agent': 'FrogSeekBuilder/1.0' } });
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

  const db = [];
  const holdoutTests = [];

  for (const frog of FROGS) {
    process.stdout.write(`Processing ${frog.name} (${frog.id})... `);
    const photoUrls = await fetchPhotosForTaxon(frog.taxonId, 9);
    const vectors = [];
    for (const u of photoUrls) {
      try {
        const v = await embedUrl(u);
        vectors.push({ url: u, vec: v });
      } catch {
        // skip failed photo
      }
      if (vectors.length >= 7) break;
    }

    if (vectors.length < 2) {
      console.log('FAILED (not enough photos)');
      continue;
    }

    // Hold out 1 photo for accuracy test
    const testItem = vectors.pop();
    holdoutTests.push({ frogId: frog.id, name: frog.name, vec: testItem.vec });

    const dim = vectors[0].vec.length;
    const mean = new Array(dim).fill(0);
    for (const item of vectors) {
      for (let i = 0; i < dim; i++) mean[i] += item.vec[i];
    }
    const centroid = normalize(mean);

    // Keep centroid + 2 diverse prototypes for morph/posture variation
    const sortedByDist = [...vectors].sort((a, b) => dot(a.vec, centroid) - dot(b.vec, centroid));
    const prototypes = [centroid, sortedByDist[0].vec, sortedByDist[Math.floor(sortedByDist.length / 2)].vec];

    db.push({
      id: frog.id,
      centroid: roundVec(centroid),
      prototypes: prototypes.map(roundVec),
      sampleCount: vectors.length,
    });
    console.log(`OK (${vectors.length} train + 1 holdout, dim=${dim})`);
    await new Promise((r) => setTimeout(r, 250));
  }

  let top1 = 0;
  let top3 = 0;
  console.log('\n--- Held-out Real Photo Accuracy Test (Unseen iNaturalist Photos) ---');
  for (const t of holdoutTests) {
    const scored = db
      .map((entry) => {
        const cSim = dot(t.vec, entry.centroid);
        const maxP = Math.max(...entry.prototypes.map((p) => dot(t.vec, p)));
        return { id: entry.id, score: cSim * 0.65 + maxP * 0.35 };
      })
      .sort((a, b) => b.score - a.score);

    const rank = scored.findIndex((s) => s.id === t.frogId) + 1;
    if (rank === 1) top1++;
    if (rank <= 3) top3++;
    console.log(
      `${rank === 1 ? 'PASS' : 'MISS'} #${rank} ${t.name} -> pred: ${scored[0].id} (${scored[0].score.toFixed(3)})`
    );
  }
  console.log(`\nTop-1 Accuracy: ${top1}/${holdoutTests.length} (${Math.round((top1 / holdoutTests.length) * 100)}%)`);
  console.log(`Top-3 Accuracy: ${top3}/${holdoutTests.length} (${Math.round((top3 / holdoutTests.length) * 100)}%)`);

  const outPath = path.resolve(process.cwd(), 'src/data/frogEmbeddings.json');
  fs.writeFileSync(outPath, JSON.stringify({ modelId: MODEL_ID, dim: 512, species: db }), 'utf-8');
  const kb = (fs.statSync(outPath).size / 1024).toFixed(1);
  console.log(`\nSaved ${outPath} (${kb} KB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
