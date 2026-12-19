import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const TTL = 300;
const media = new Set(['video/mp4', 'video/webm', 'audio/mpeg', 'audio/ogg', 'audio/mp4']);
function safeKey(key) {
  return typeof key === 'string' && key.length <= 1024 &&
    /^courses\/[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(key) &&
    key.split('/').every(p => p && p !== '.' && p !== '..');
}
function config(env) {
  const sb = new URL(env.SUPABASE_URL);
  const r2 = new URL(env.R2_ENDPOINT);
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co\/$/.test(sb.href)
    || !/^https:\/\/[a-f0-9]{32}(?:\.eu)?\.r2\.cloudflarestorage\.com\/$/.test(r2.href)
    || !env.SUPABASE_PUBLISHABLE_KEY || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY
    || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(env.R2_BUCKET_NAME || '')) throw Error('configuration');
  return { sb: sb.origin, endpoint: r2.origin, key: env.SUPABASE_PUBLISHABLE_KEY };
}
export function createLessonFileHandler({ fetchImpl = globalThis.fetch, sign = getSignedUrl, env = process.env } = {}) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return res.status(405).json({error:'method_not_allowed'});
    }
    const authorization = req.headers.authorization;
    if (typeof authorization !== 'string' || authorization.length > 8192 ||
      !/^Bearer [A-Za-z0-9._-]+$/.test(authorization)) return res.status(401).json({error:'unauthorized'});
    let body;
    try { body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body; }
    catch { return res.status(400).json({error:'invalid_request'}); }
    if (typeof body?.id !== 'string' || !ID.test(body.id))
      return res.status(400).json({error:'invalid_request'});
    try {
      const c = config(env);
      const headers = { authorization, apikey: c.key };
      const get = url => fetchImpl(url, { headers, redirect:'error', signal:AbortSignal.timeout(5000) });
      const user = await get(c.sb+'/auth/v1/user');
      if (user.status === 401 || user.status === 403) return res.status(401).json({error:'unauthorized'});
      if (!user.ok) throw Error('auth unavailable');
      const identity = await user.json();
      if (!ID.test(identity?.id || '') || identity.is_anonymous === true) return res.status(401).json({error:'unauthorized'});
      const q = new URL(c.sb+'/rest/v1/qy_course_files');
      q.search = new URLSearchParams({select:'id,object_key,file_type,storage_provider',id:'eq.'+body.id.toLowerCase(),storage_provider:'eq.r2',limit:'1'}).toString();
      const reply = await get(q.href);
      if (reply.status === 401 || reply.status === 403) return res.status(401).json({error:'unauthorized'});
      if (!reply.ok) throw Error('metadata unavailable');
      const rows = await reply.json();
      const row = Array.isArray(rows) && rows.length === 1 && rows[0];
      if (!row || row.id !== body.id.toLowerCase() || row.storage_provider !== 'r2' || !safeKey(row.object_key))
        return res.status(404).json({error:'not_found'});
      const isMedia = media.has(row.file_type);
      const s3 = new S3Client({region:'auto',endpoint:c.endpoint,forcePathStyle:true, credentials: {
        accessKeyId:env.R2_ACCESS_KEY_ID,secretAccessKey:env.R2_SECRET_ACCESS_KEY,
      }});
      try {
        const command = new GetObjectCommand({Bucket:env.R2_BUCKET_NAME,Key:row.object_key,
          ResponseCacheControl:'private, no-store',
          ResponseContentType:isMedia ? row.file_type : 'application/octet-stream',
          ResponseContentDisposition:isMedia ? 'inline' : 'attachment'});
        const url = await sign(s3, command, { expiresIn:TTL });
        return res.status(200).json({url,expiresIn:TTL});
      } finally { s3.destroy(); }
    } catch {
      return res.status(503).json({error:'file_temporarily_unavailable'});
    }
  };
}
export default createLessonFileHandler();
