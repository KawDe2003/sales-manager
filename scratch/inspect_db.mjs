import pg from 'pg';

const client = new pg.Client({
  connectionString: 'postgres://postgres:WrwvUZCNpLasUAuUjybGTrjDEvgByIKM@trolley.proxy.rlwy.net:37718/railway',
});

await client.connect();

const r = await client.query(`
  SELECT COUNT(DISTINCT m."memberId")::int AS active_non_expired
  FROM "gym_targetfitness"."Member" m
  JOIN "gym_targetfitness"."MemberPackage" mp ON mp."memberId" = m."memberId"
  WHERE m."isActive" = true AND m."isPending" = false AND mp."expiresAt" >= NOW()
`);
console.log('active_non_expired:', r.rows[0]);

await client.end();
