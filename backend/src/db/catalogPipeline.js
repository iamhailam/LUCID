import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const statuses = new Set(['VERIFIED', 'NEEDS_REVIEW', 'REJECTED']);
const forbidden = /(?:^|\.)(?:unsplash\.com|pexels\.com|pixabay\.com|wikimedia\.org|dummyjson\.com|fakestoreapi\.com|picsum\.photos)$/i;
const categories = new Set(['Áo thun','Áo sơ mi','Áo khoác','Quần dài','Quần short','Phụ kiện','Váy và đầm','Giày dép','Túi xách']);
const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const digest = value => crypto.createHash('sha256').update(value).digest('hex');
export function sourceUrl(value) {
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:' || u.username || u.password || u.hash || forbidden.test(u.hostname)) return null;
    return u.href;
  } catch { return null; }
}
export function validateSourceProduct(product) {
  if (!product || typeof product !== 'object' || Array.isArray(product)) return ['INVALID_PRODUCT_RECORD'];
  const errors = [];
  for (const field of ['name','brand','sourceProductId','sourceProductUrl','websiteUrl','termsUrl','collectedAt']) {
    if (typeof product[field] !== 'string' || !product[field].trim()) errors.push(`MISSING_${field}`);
  }
  for (const field of ['sourceProductUrl','websiteUrl','termsUrl']) if (!sourceUrl(product[field])) errors.push(`INVALID_${field}`);
  if (sourceUrl(product.sourceProductUrl) && sourceUrl(product.websiteUrl)
    && new URL(product.sourceProductUrl).origin !== new URL(product.websiteUrl).origin) errors.push('SOURCE_ORIGIN_MISMATCH');
  if (!categories.has(product.category)) errors.push('OUTSIDE_FASHION_SCOPE');
  if (!['MEN','WOMEN','UNISEX'].includes(product.gender)) errors.push('INVALID_GENDER');
  if (!Number.isFinite(Date.parse(product.collectedAt))) errors.push('INVALID_COLLECTION_DATE');
  if (!statuses.has(product.verificationStatus)) errors.push('INVALID_VERIFICATION_STATUS');
  if (product.dataRightsStatus !== 'VERIFIED' || !nonempty(product.dataRightsEvidence)) errors.push('DATA_RIGHTS_NOT_VERIFIED');
  if (product.imageRightsStatus !== 'VERIFIED' || !nonempty(product.imageRightsEvidence)) errors.push('IMAGE_RIGHTS_NOT_VERIFIED');
  if (!nonempty(product.sourceVerificationEvidence)) errors.push('SOURCE_NOT_VERIFIED');
  if (!nonempty(product.visualReviewEvidence) || !nonempty(product.reviewedBy) || !Number.isFinite(Date.parse(product.reviewedAt))) errors.push('VISUAL_REVIEW_REQUIRED');
  if (!/^(0|[1-9]\d{0,12})(\.\d{1,2})?$/.test(String(product.sellingPrice))) errors.push('INVALID_LUCID_PRICE');
  if (product.referencePrice != null && (!/^(0|[1-9]\d{0,12})(\.\d{1,2})?$/.test(String(product.referencePrice)) || !/^[A-Z]{3}$/.test(product.referenceCurrency || ''))) errors.push('INVALID_REFERENCE_PRICE');
  if (!Array.isArray(product.variants) || product.variants.length === 0) errors.push('NO_SKU');
  const skus = new Set(), combinations = new Set();
  for (const variant of Array.isArray(product.variants) ? product.variants : []) {
    if (!variant || typeof variant !== 'object') { errors.push('UNVERIFIED_VARIANT'); continue; }
    if (!variant.sku || !/^[A-Z0-9-]{2,64}$/.test(variant.sku) || skus.has(variant.sku)) errors.push('INVALID_OR_DUPLICATE_SKU');
    skus.add(variant.sku);
    if (!variant.color || !variant.size || !['CLOTHING','SHOE','ONE_SIZE'].includes(variant.sizeType) || !nonempty(variant.sourceEvidence)) errors.push('UNVERIFIED_VARIANT');
    const key = `${variant.color}|${variant.sizeType}|${variant.size}`;
    if (combinations.has(key)) errors.push('DUPLICATE_VARIANT');
    combinations.add(key);
  }
  if (!Array.isArray(product.images) || product.images.length === 0) errors.push('NO_MAIN_IMAGE');
  if ((Array.isArray(product.images) ? product.images : []).filter(i => i?.isPrimary === true).length !== 1) errors.push('INVALID_MAIN_IMAGE_COUNT');
  for (const image of Array.isArray(product.images) ? product.images : []) {
    if (!image || typeof image !== 'object') { errors.push('IMAGE_SOURCE_MISSING'); continue; }
    if (!sourceUrl(image.originalImageUrl) || !image.localFile || !nonempty(image.sourceEvidence)) errors.push('IMAGE_SOURCE_MISSING');
  }
  if (product.verificationStatus !== 'VERIFIED') errors.push('PRODUCT_NOT_VERIFIED');
  return [...new Set(errors)];
}

export function perceptualDistance(a, b) {
  let n = BigInt(`0x${a}`) ^ BigInt(`0x${b}`), count = 0;
  while (n) { n &= n - 1n; count++; }
  return count;
}

export async function inspectCatalogImage(localFile, inputDir) {
  // Feed images are local files; the pipeline never fetches arbitrary remote URLs.
  const root = await fs.realpath(inputDir);
  const resolved = await fs.realpath(path.resolve(root, localFile));
  const relative = path.relative(root, resolved);
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('IMAGE_PATH_OUTSIDE_FEED');
  const stat = await fs.stat(resolved);
  if (!stat.isFile() || stat.size > 5 * 1024 * 1024) throw new Error('IMAGE_SIZE_LIMIT');
  const buffer = await fs.readFile(resolved);
  const jpeg = buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255;
  const png = buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  const webp = buffer.subarray(0,4).toString() === 'RIFF' && buffer.subarray(8,12).toString() === 'WEBP';
  if (!jpeg && !png && !webp) throw new Error('IMAGE_MAGIC_BYTES');
  const image = sharp(buffer, { failOn: 'warning', limitInputPixels: 16000000, animated: false });
  const meta = await image.metadata();
  if (!['jpeg','png','webp'].includes(meta.format) || !meta.width || !meta.height || meta.width > 8192 || meta.height > 8192 || (meta.pages || 1) > 1) throw new Error('INVALID_IMAGE_DIMENSIONS');
  await image.clone().raw().toBuffer(); // full decode; metadata alone does not prove validity
  const pixels = await image.clone().rotate().resize(9,8,{fit:'fill'}).greyscale().raw().toBuffer();
  let bits = 0n;
  for (let y=0;y<8;y++) for(let x=0;x<8;x++) bits = (bits << 1n) | BigInt(pixels[y*9+x] > pixels[y*9+x+1]);
  const processed = await image.rotate().webp({quality:90}).toBuffer();
  return { sha256:digest(buffer), processedSha256:digest(processed), perceptualHash:bits.toString(16).padStart(16,'0'),
    width:meta.width,height:meta.height,mimeType:`image/${meta.format === 'jpeg' ? 'jpeg' : meta.format}`, byteSize:buffer.length, processed };
}

const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const csvCell = s => '"' + (/^[=+@\-\t\r]/.test(String(s ?? '')) ? "'" : '') + String(s ?? '').replaceAll('"','""') + '"';
async function writeCsv(file, rows, fields) {
  await fs.writeFile(file, '\ufeff' + [fields.map(csvCell).join(','), ...rows.map(r=>fields.map(f=>csvCell(typeof r[f] === 'object' ? JSON.stringify(r[f]) : r[f])).join(','))].join('\r\n'));
}
export async function runCatalogPilot({ feedFile, outputDir, inputDir = path.dirname(feedFile) }) {
  await fs.mkdir(path.resolve(outputDir), {recursive:true});
  const out = await fs.realpath(path.resolve(outputDir));
  const repoRelative = path.relative(await fs.realpath(repository), out);
  if (!repoRelative.startsWith('..') && !path.isAbsolute(repoRelative)) throw new Error('AUDIT_MUST_BE_OUTSIDE_REPOSITORY');
  if ((await fs.stat(feedFile)).size > 20*1024*1024) throw new Error('FEED_TOO_LARGE');
  const raw = await fs.readFile(feedFile, 'utf8');
  if (Buffer.byteLength(raw) > 20*1024*1024) throw new Error('FEED_TOO_LARGE');
  const feed = JSON.parse(raw.replace(/^\uFEFF/,''));
  if (!Array.isArray(feed) || feed.length > 50) throw new Error('PILOT_LIMIT_50_REQUIRES_APPROVAL_BEFORE_SCALING');
  await fs.mkdir(path.join(out,'images'), {recursive:true});
  const products=[], images=[], duplicates=[], seenIds=new Set(), seenUrls=new Set(), seenModels=new Set(), seenSkus=new Set(), hashes=[];
  for (const record of feed) {
    const p = record && typeof record === 'object' && !Array.isArray(record) ? record : {};
    const errors = validateSourceProduct(p);
    const entity = `${p.websiteUrl}|${p.sourceProductId}`;
    const model = nonempty(p.model) && nonempty(p.brand) ? `${p.brand.toLowerCase()}|${p.model.toLowerCase()}` : null;
    if (seenIds.has(entity) || seenUrls.has(sourceUrl(p.sourceProductUrl)) || (model && seenModels.has(model))) errors.push('DUPLICATE_PRODUCT');
    seenIds.add(entity); seenUrls.add(sourceUrl(p.sourceProductUrl)); if (model) seenModels.add(model);
    for (const v of Array.isArray(p.variants) ? p.variants : []) { if (seenSkus.has(v?.sku)) errors.push('DUPLICATE_SKU_ACROSS_PRODUCTS'); seenSkus.add(v?.sku); }
    const rows=[];
    // Rights must be established before any image copying or transformation.
    if (!errors.includes('IMAGE_RIGHTS_NOT_VERIFIED') && !errors.includes('DATA_RIGHTS_NOT_VERIFIED')) {
      for (const im of Array.isArray(p.images) ? p.images : []) {
        try {
          const { processed, ...meta } = await inspectCatalogImage(im.localFile,inputDir);
          for (const other of hashes) if (other.entity !== entity && (other.sha256 === meta.sha256 || perceptualDistance(other.perceptualHash,meta.perceptualHash) <= 4)) {
            errors.push('DUPLICATE_IMAGE_REQUIRES_REVIEW');
            duplicates.push({sourceProductId:p.sourceProductId,otherProduct:other.entity,reason:other.sha256 === meta.sha256 ? 'EXACT' : 'NEAR_DUPLICATE'});
          }
          hashes.push({entity,...meta});
          const preview = `images/${meta.processedSha256}.webp`;
          await fs.writeFile(path.join(out,preview),processed);
          rows.push({...im,...meta,sourceProductId:p.sourceProductId,sourceProductUrl:p.sourceProductUrl,preview,rightsStatus:p.imageRightsStatus,rightsEvidence:p.imageRightsEvidence});
        } catch(error) { errors.push(`IMAGE_REJECTED:${error.message}`); }
      }
    }
    const status = errors.length ? (p.verificationStatus === 'REJECTED' ? 'REJECTED' : 'NEEDS_REVIEW') : 'VERIFIED';
    products.push({...p,verificationStatus:status,reasons:[...new Set(errors)].join(';'),preview:rows.find(i=>i.isPrimary)?.preview || ''});
    images.push(...rows.map(r=>({...r,verificationStatus:status})));
    // Atomic checkpoint stores provenance and outcomes, never claims database import.
    await fs.writeFile(path.join(out,'checkpoint.tmp'),JSON.stringify({feedSha256:digest(raw),processed:products.length,products,images},null,2));
    await fs.rename(path.join(out,'checkpoint.tmp'),path.join(out,'checkpoint.json'));
  }
  const fields=['sourceProductId','name','brand','category','model','gender','sellingPrice','referencePrice','referenceCurrency','sourceProductUrl','websiteUrl','termsUrl','collectedAt','verificationStatus','dataRightsStatus','dataRightsEvidence','sourceVerificationEvidence','reviewedBy','reviewedAt','visualReviewEvidence','variants','description','reasons'];
  const imageFields=['sourceProductId','sourceProductUrl','originalImageUrl','sha256','processedSha256','perceptualHash','mimeType','width','height','byteSize','preview','verificationStatus','rightsStatus','rightsEvidence'];
  await writeCsv(path.join(out,'pilot-products.csv'),products,fields);
  await writeCsv(path.join(out,'product-manifest.csv'),products,fields);
  await writeCsv(path.join(out,'pilot-images.csv'),images,imageFields);
  await writeCsv(path.join(out,'image-manifest.csv'),images,imageFields);
  await writeCsv(path.join(out,'duplicate-report.csv'),duplicates,['sourceProductId','otherProduct','reason']);
  await writeCsv(path.join(out,'rejected-products.csv'),products.filter(p=>p.verificationStatus!=='VERIFIED'),fields);
  const verified=products.filter(p=>p.verificationStatus==='VERIFIED').length;
  const report={discovered:feed.length,extracted:products.length,verified,rejected:products.filter(p=>p.verificationStatus==='REJECTED').length,quarantined:products.length-verified,duplicated:duplicates.length,imported:0,approvalRequired:true,pilotReady:products.length===50&&verified===50};
  await fs.writeFile(path.join(out,'DATA_QUALITY_REPORT.md'),`# Catalog pilot\n\n${JSON.stringify(report,null,2)}\n\nNo production writes or remote downloads. Source permissions, source evidence and human visual review are required. dHash flags near duplicates for review; it cannot prove brand/model/category accuracy. No 2,000-product collection is permitted until the 50-product pilot is approved. Checkpoint is an audit checkpoint; reruns revalidate the feed and local images.\n`);
  const cards=products.map(p=>`<article data-search="${escapeHtml(`${p.name} ${p.brand} ${p.category} ${p.verificationStatus}`)}"><h2>${escapeHtml(p.name)}</h2>${p.preview?`<img loading="lazy" src="${escapeHtml(p.preview)}" alt="${escapeHtml(p.name)}">`:''}<dl>${fields.map(f=>`<dt>${escapeHtml(f)}</dt><dd>${escapeHtml(typeof p[f]==='object'?JSON.stringify(p[f]):p[f])}</dd>`).join('')}</dl><a rel="noopener noreferrer" target="_blank" href="${escapeHtml(sourceUrl(p.sourceProductUrl)||'#')}">Trang sản phẩm nguồn</a>${images.filter(i=>i.sourceProductId===p.sourceProductId).map(i=>`<p><a rel="noopener noreferrer" href="${escapeHtml(sourceUrl(i.originalImageUrl)||'#')}">Ảnh gốc</a> ${escapeHtml(i.verificationStatus)} / ${escapeHtml(i.rightsStatus)}</p>`).join('')}</article>`).join('');
  await fs.writeFile(path.join(out,'pilot-review.html'),`<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>LUCID — Pilot review</title><style>body{font:16px system-ui;background:#f7f5f0;color:#24211d;max-width:1100px;margin:auto;padding:24px}article{background:white;padding:24px;margin:24px 0;border:1px solid #d7d1c7}img{width:240px;height:280px;object-fit:contain}dt{font-weight:bold}dd{overflow-wrap:anywhere;margin:0 0 10px}input{padding:12px;width:90%}</style><h1>LUCID — Pilot 50 sản phẩm</h1><p>${escapeHtml(JSON.stringify(report))}</p><p>${report.pilotReady?'Chờ chủ dự án nghiệm thu.':'CHƯA ĐỦ ĐIỀU KIỆN: cần feed có quyền sử dụng và đủ 50 sản phẩm đã kiểm tra.'}</p><label>Tìm tên, thương hiệu, danh mục hoặc trạng thái <input id="search" type="search"></label>${cards}<script>document.getElementById('search').addEventListener('input',e=>{const q=e.target.value.toLocaleLowerCase();document.querySelectorAll('article').forEach(c=>{c.hidden=!c.dataset.search.toLocaleLowerCase().includes(q)})})</script></html>`);
  return report;
}

if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const option=name=>process.argv.find(a=>a.startsWith(`--${name}=`))?.slice(name.length+3);
  try { console.log(JSON.stringify(await runCatalogPilot({feedFile:option('feed'),outputDir:option('output')||'C:/ProjectGit/LUCID-DATA-AUDIT'}))); }
  catch { console.error('Catalog pilot failed. Check feed schema, image files and output path; no data imported.'); process.exitCode=1; }
}
