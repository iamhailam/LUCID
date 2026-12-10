import { describe, it, expect, vi, afterEach } from 'vitest';
const send=vi.hoisted(()=>vi.fn());
vi.mock('../src/config/db.js',()=>({pool:{query:vi.fn().mockResolvedValue({rowCount:1})}}));
vi.mock('@aws-sdk/client-s3',()=>({
  S3Client: class { send=send; destroy() {} },
  PutObjectCommand: class { constructor(input){this.input=input;} },
  HeadObjectCommand: class { constructor(input){this.input=input;} },
  DeleteObjectCommand: class { constructor(input){this.input=input;} },
}));
import { getR2Config, ownedR2Key, uploadR2Image, deleteR2Image } from '../src/services/r2.service.js';
import crypto from 'node:crypto';
function config() {
  vi.stubEnv('R2_ACCOUNT_ID','a'.repeat(32));vi.stubEnv('R2_BUCKET_NAME','lucid-images-test');
  vi.stubEnv('R2_ACCESS_KEY_ID','test-key');vi.stubEnv('R2_SECRET_ACCESS_KEY','test-secret');
  vi.stubEnv('R2_ENDPOINT','');vi.stubEnv('R2_PUBLIC_BASE_URL','https://images.example.com/catalog');
}
afterEach(()=>{vi.unstubAllEnvs();vi.clearAllMocks();send.mockReset();});
describe('R2 adapter',()=>{
  it('fails closed before network access when misconfigured',()=>{
    config();vi.stubEnv('R2_SECRET_ACCESS_KEY','');expect(()=>getR2Config()).toThrow();expect(send).not.toHaveBeenCalled();
    config();vi.stubEnv('R2_ENDPOINT','https://evil.example');expect(()=>getR2Config()).toThrow();
  });
  it('only deletes generated keys under the exact configured base URL',async()=>{
    config();const cfg=getR2Config(),key=`products/${crypto.randomUUID()}.webp`;
    expect(ownedR2Key(`${cfg.publicBase}/${key}`,cfg)).toBe(key);
    for(const url of [`https://images.example.com.evil/catalog/${key}`,`https://images.example.com/catalogue/${key}`,`${cfg.publicBase}/${key}?x=1`,`${cfg.publicBase}/products/../../secret.webp`,`${cfg.publicBase}/backup.dump`]) expect(ownedR2Key(url,cfg)).toBeNull();
    expect(await deleteR2Image('https://other.example/a.webp')).toBe(false);expect(send).not.toHaveBeenCalled();
  });
  it('writes immutable MIME/hash metadata and verifies object length/hash',async()=>{
    config();const buffer=Buffer.from('unit-test-image'), hash=crypto.createHash('sha256').update(buffer).digest('hex');
    send.mockResolvedValueOnce({}).mockResolvedValueOnce({ContentLength:buffer.length,Metadata:{sha256:hash}});
    const result=await uploadR2Image(buffer,{ext:'.webp',mime:'image/webp'});
    expect(result.sha256).toBe(hash);expect(result.objectKey).toMatch(/^products\/.+\.webp$/);
    expect(send.mock.calls[0][0].input).toMatchObject({ContentType:'image/webp',CacheControl:'public, max-age=31536000, immutable',Metadata:{sha256:hash}});
  });
  it('does not report success after write or verification failures',async()=>{
    config();send.mockRejectedValueOnce(new Error('private credentials must not escape'));
    await expect(uploadR2Image(Buffer.from('test'),{ext:'.png',mime:'image/png'})).rejects.toMatchObject({code:'STORAGE_UPLOAD_FAILED'});
    send.mockResolvedValueOnce({}).mockResolvedValueOnce({ContentLength:99});
    await expect(uploadR2Image(Buffer.from('test'),{ext:'.png',mime:'image/png'})).rejects.toMatchObject({code:'STORAGE_UPLOAD_FAILED'});
  });
});
