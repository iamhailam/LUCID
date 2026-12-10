import { describe, it, expect } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { sourceUrl, validateSourceProduct, inspectCatalogImage, runCatalogPilot, perceptualDistance } from '../src/db/catalogPipeline.js';

describe('source-first catalog gates', () => {
  it('rejects stock sources, credentials, insecure URLs and missing evidence', () => {
    for (const u of ['http://brand.example/p','https://user:pass@brand.example/p','https://images.unsplash.com/p','https://dummyjson.com/p']) expect(sourceUrl(u)).toBeNull();
    expect(validateSourceProduct({})).toContain('DATA_RIGHTS_NOT_VERIFIED');
    expect(validateSourceProduct({})).toContain('VISUAL_REVIEW_REQUIRED');
  });
  it('detects perceptually close images without claiming semantic verification', () => {
    expect(perceptualDistance('ffffffffffffffff','fffffffffffffffe')).toBe(1);
    expect(perceptualDistance('0000000000000000','ffffffffffffffff')).toBe(64);
  });
  it('decodes real local files, rejects corrupt files and path escape', async () => {
    const dir=await fs.mkdtemp(path.join(os.tmpdir(),'lucid-catalog-'));
    try {
      await fs.writeFile(path.join(dir,'image.png'),await sharp({create:{width:20,height:30,channels:3,background:'red'}}).png().toBuffer());
      const result=await inspectCatalogImage('image.png',dir);
      expect(result.width).toBe(20); expect(result.sha256).toMatch(/^[a-f0-9]{64}$/);
      expect((await sharp(result.processed).metadata()).format).toBe('webp');
      await fs.writeFile(path.join(dir,'bad.png'),Buffer.from([137,80,78,71,13,10,26,10]));
      await expect(inspectCatalogImage('bad.png',dir)).rejects.toThrow();
      await expect(inspectCatalogImage('../outside.png',dir)).rejects.toThrow();
    } finally { await fs.rm(dir,{recursive:true,force:true}); }
  });
  it('quarantines unlicensed input without copying image files; caps pilot at 50', async () => {
    const dir=await fs.mkdtemp(path.join(os.tmpdir(),'lucid-pilot-'));
    try {
      const feed=path.join(dir,'feed.json'), output=path.join(dir,'audit');
      await fs.writeFile(feed,JSON.stringify([{name:'<script>alert(1)</script>',images:[{localFile:'missing.png'}]}]));
      const report=await runCatalogPilot({feedFile:feed,outputDir:output});
      expect(report.verified).toBe(0);expect(report.quarantined).toBe(1);expect(report.imported).toBe(0);
      expect(await fs.readdir(path.join(output,'images'))).toEqual([]);
      expect(await fs.readFile(path.join(output,'pilot-review.html'),'utf8')).toContain('&lt;script&gt;');
      await fs.writeFile(feed,JSON.stringify(Array.from({length:51},()=>({}))));
      await expect(runCatalogPilot({feedFile:feed,outputDir:output})).rejects.toThrow('PILOT_LIMIT');
    } finally { await fs.rm(dir,{recursive:true,force:true}); }
  });
});
