import pg from 'pg';

const client = new pg.Client({
  connectionString: 'postgres://postgres:WrwvUZCNpLasUAuUjybGTrjDEvgByIKM@trolley.proxy.rlwy.net:37718/railway',
});

await client.connect();

const gyms = await client.query('SELECT "gymId", name, subdomain FROM public."Gym" ORDER BY "gymId"');

for (const g of gyms.rows) {
  const schema = `gym_${g.subdomain}`;
  try {
    const m = await client.query(`SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE "isActive" = true) AS active FROM "${schema}"."Member"`);
    const t = await client.query(`SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE "isPending" = false) AS not_pending FROM "${schema}"."Trainer"`);
    console.log(`${g.name} (${schema}): Members total=${m.rows[0].total}, active=${m.rows[0].active} | Trainers total=${t.rows[0].total}, not_pending=${t.rows[0].not_pending}`);
  } catch (e) {
    console.log(`${g.name} (${schema}): ERROR ${e.message}`);
  }
}

await client.end();
