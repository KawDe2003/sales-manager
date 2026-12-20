import pg from 'pg';

const DEFAULT_RAILWAY_URL =
  'postgres://postgres:WrwvUZCNpLasUAuUjybGTrjDEvgByIKM@trolley.proxy.rlwy.net:37718/railway';

export default async function handler(request, response) {
  if (response.setHeader) {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'no-store');
  }
  if (request.method !== 'GET') {
    return response.status(405).json({ ok: false, message: 'Method not allowed' });
  }

  const url = new URL(request.url, 'http://localhost');
  const subdomain = (request.query?.subdomain || url.searchParams.get('subdomain') || '').trim();

  if (!/^[a-z0-9_]+$/i.test(subdomain)) {
    return response.status(400).json({ ok: false, message: 'Invalid or missing subdomain' });
  }

  const schema = `gym_${subdomain}`;
  const connectionString = process.env.RAILWAY_DATABASE_URL || DEFAULT_RAILWAY_URL;
  const client = new pg.Client({ connectionString });

  try {
    await client.connect();

    const [membersRes, trainersRes] = await Promise.all([
      client.query(`
        SELECT DISTINCT ON (m."memberId")
          m."memberId" AS id,
          m.name,
          m.phone,
          m.email,
          mp."expiresAt"
        FROM "${schema}"."Member" m
        JOIN "${schema}"."MemberPackage" mp ON mp."memberId" = m."memberId"
        WHERE m."isActive" = true AND m."isPending" = false AND mp."expiresAt" >= NOW()
        ORDER BY m."memberId" ASC, mp."expiresAt" DESC
      `),
      client.query(`
        SELECT "trainerId" AS id, name, phone, specialization
        FROM "${schema}"."Trainer"
        WHERE "isPending" = false
        ORDER BY "trainerId" ASC
      `),
    ]);

    return response.status(200).json({
      ok: true,
      members: membersRes.rows,
      trainers: trainersRes.rows,
    });
  } catch (err) {
    return response.status(500).json({
      ok: false,
      message: 'Failed to fetch active users list',
      error: err.message,
    });
  } finally {
    await client.end().catch(() => {});
  }
}
