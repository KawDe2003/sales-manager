import pg from 'pg';

const { Client } = pg;

function setSecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
}

function getDbUrl() {
  return process.env.RAILWAY_TRAINERS_DATABASE_URL || process.env.RAILWAY_DATABASE_URL || '';
}

function isValidSubdomain(sub) {
  return /^[a-z0-9_]+$/i.test(String(sub || ''));
}

export default async function handler(req, res) {
  setSecurityHeaders(res);

  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ ok: false, message: 'Method not allowed' });
  }

  const dbUrl = getDbUrl();
  if (!dbUrl) {
    return res.status(500).json({
      ok: false,
      message: 'RAILWAY_TRAINERS_DATABASE_URL environment variable is not configured.'
    });
  }

  const client = new Client({ connectionString: dbUrl });

  try {
    await client.connect();

    const gymsRes = await client.query(
      `SELECT "gymId", name, subdomain FROM public."Gym" ORDER BY "gymId" ASC`
    );
    const gyms = gymsRes.rows.filter(g => isValidSubdomain(g.subdomain));

    if (req.method === 'GET') {
      const requestedSub = String(req.query?.subdomain || '').trim();
      const targetGym = gyms.find(g => g.subdomain === requestedSub) || gyms[0];
      if (!targetGym) {
        return res.status(200).json({ ok: true, gyms, selectedSubdomain: '', packages: [], memberships: [] });
      }

      const schema = `gym_${targetGym.subdomain}`;
      const requestedMemberId = req.query?.memberId ? Number(req.query.memberId) : null;

      if (requestedMemberId && Number.isInteger(requestedMemberId) && requestedMemberId > 0) {
        const mRes = await client.query(
          `SELECT "memberId", name, phone, email, "joiningDate", "isActive", "isPending", "packageId"
           FROM "${schema}"."Member"
           WHERE "memberId" = $1`,
          [requestedMemberId]
        );
        if (mRes.rowCount === 0) {
          return res.status(404).json({ ok: false, message: 'Member not found.' });
        }
        const historyRes = await client.query(
          `SELECT
            mp."memberPackageId",
            mp."memberId",
            mp."packageId",
            p.name AS "packageName",
            mp."purchasedAt",
            mp."expiresAt",
            mp."expiredSmsSent",
            mp."preExpirySmsSent"
          FROM "${schema}"."MemberPackage" mp
          LEFT JOIN "${schema}"."Package" p ON p."packageId" = mp."packageId"
          WHERE mp."memberId" = $1
          ORDER BY mp."purchasedAt" DESC NULLS LAST, mp."memberPackageId" DESC`,
          [requestedMemberId]
        );
        return res.status(200).json({
          ok: true,
          member: mRes.rows[0],
          history: historyRes.rows
        });
      }
      const pkgRes = await client.query(
        `SELECT "packageId", name, price, duration, "durationType"
         FROM "${schema}"."Package"
         ORDER BY "packageId" ASC`
      ).catch(() => ({ rows: [] }));

      const memRes = await client.query(
        `SELECT
          m."memberId",
          m.name,
          m.phone,
          m.email,
          m."isActive",
          m."isPending",
          m."joiningDate",
          COALESCE(mp."packageId", m."packageId") AS "packageId",
          p.name AS "packageName",
          mp."memberPackageId",
          mp."purchasedAt",
          mp."expiresAt"
        FROM "${schema}"."Member" m
        LEFT JOIN LATERAL (
          SELECT *
          FROM "${schema}"."MemberPackage" x
          WHERE x."memberId" = m."memberId"
          ORDER BY x."expiresAt" DESC NULLS LAST, x."memberPackageId" DESC
          LIMIT 1
        ) mp ON true
        LEFT JOIN "${schema}"."Package" p ON p."packageId" = COALESCE(mp."packageId", m."packageId")
        ORDER BY mp."expiresAt" DESC NULLS LAST, m."memberId" DESC`
      );

      return res.status(200).json({
        ok: true,
        gyms,
        selectedSubdomain: targetGym.subdomain,
        packages: pkgRes.rows,
        memberships: memRes.rows
      });
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const { action, subdomain, memberId, memberPackageId, packageId, purchasedAt, expiresAt, isActive } = body;

    const gym = gyms.find(g => g.subdomain === subdomain);
    if (!gym) {
      return res.status(400).json({ ok: false, message: 'Invalid or unknown gym subdomain.' });
    }
    const schema = `gym_${gym.subdomain}`;

    if (action === 'update_membership') {
      const mId = Number(memberId);
      if (!Number.isInteger(mId) || mId <= 0) {
        return res.status(400).json({ ok: false, message: 'Invalid memberId.' });
      }
      const pId = packageId ? Number(packageId) : null;
      const activeBool = typeof isActive === 'boolean' ? isActive : true;

      await client.query('BEGIN');
      try {
        await client.query(
          `UPDATE "${schema}"."Member" SET "packageId" = $1, "isActive" = $2 WHERE "memberId" = $3`,
          [pId, activeBool, mId]
        );

        const mpId = memberPackageId ? Number(memberPackageId) : null;
        if (mpId && Number.isInteger(mpId)) {
          await client.query(
            `UPDATE "${schema}"."MemberPackage"
             SET "packageId" = $1,
                 "purchasedAt" = COALESCE($2::timestamp, "purchasedAt"),
                 "expiresAt" = COALESCE($3::timestamp, "expiresAt")
             WHERE "memberPackageId" = $4 AND "memberId" = $5`,
            [pId, purchasedAt || null, expiresAt || null, mpId, mId]
          );
        } else if (pId && expiresAt) {
          await client.query(
            `INSERT INTO "${schema}"."MemberPackage" ("memberId", "packageId", "purchasedAt", "expiresAt", "expiredSmsSent", "preExpirySmsSent")
             VALUES ($1, $2, COALESCE($3::timestamp, NOW()), $4::timestamp, false, false)`,
            [mId, pId, purchasedAt || null, expiresAt]
          );
        }

        await client.query('COMMIT');
        return res.status(200).json({ ok: true, message: 'Membership updated successfully.' });
      } catch (txErr) {
        await client.query('ROLLBACK').catch(() => {});
        throw txErr;
      }
    }

    if (action === 'update_member_package') {
      const mpId = Number(memberPackageId);
      if (!Number.isInteger(mpId) || mpId <= 0) {
        return res.status(400).json({ ok: false, message: 'Invalid memberPackageId.' });
      }
      const pId = packageId ? Number(packageId) : null;
      const upd = await client.query(
        `UPDATE "${schema}"."MemberPackage"
         SET "packageId" = COALESCE($1, "packageId"),
             "purchasedAt" = COALESCE($2::timestamp, "purchasedAt"),
             "expiresAt" = COALESCE($3::timestamp, "expiresAt")
         WHERE "memberPackageId" = $4
         RETURNING "memberPackageId", "memberId", "packageId", "purchasedAt", "expiresAt"`,
        [pId, purchasedAt || null, expiresAt || null, mpId]
      );
      if (upd.rowCount === 0) {
        return res.status(404).json({ ok: false, message: 'Membership record not found.' });
      }
      return res.status(200).json({ ok: true, message: 'Membership dates updated.', record: upd.rows[0] });
    }

    if (action === 'update_member_profile') {
      const mId = Number(memberId);
      if (!Number.isInteger(mId) || mId <= 0) {
        return res.status(400).json({ ok: false, message: 'Invalid memberId.' });
      }
      const activeBool = typeof isActive === 'boolean' ? isActive : true;
      const upd = await client.query(
        `UPDATE "${schema}"."Member"
         SET "isActive" = $1,
             "joiningDate" = COALESCE($2::date, "joiningDate")
         WHERE "memberId" = $3
         RETURNING "memberId", "isActive", "joiningDate"`,
        [activeBool, body.joiningDate || null, mId]
      );
      if (upd.rowCount === 0) {
        return res.status(404).json({ ok: false, message: 'Member not found.' });
      }
      return res.status(200).json({ ok: true, message: 'Member profile updated.', member: upd.rows[0] });
    }

    if (action === 'delete_member_package') {
      const mpId = Number(memberPackageId);
      if (!Number.isInteger(mpId) || mpId <= 0) {
        return res.status(400).json({ ok: false, message: 'Invalid memberPackageId.' });
      }
      const del = await client.query(
        `DELETE FROM "${schema}"."MemberPackage" WHERE "memberPackageId" = $1 RETURNING "memberPackageId"`,
        [mpId]
      );
      if (del.rowCount === 0) {
        return res.status(404).json({ ok: false, message: 'Membership record not found.' });
      }
      return res.status(200).json({ ok: true, message: 'Membership record removed.' });
    }

    return res.status(400).json({ ok: false, message: 'Unsupported action.' });
  } catch (err) {
    console.error('[gym-memberships] Error:', err.message);
    return res.status(500).json({ ok: false, message: err.message || 'Database error' });
  } finally {
    await client.end().catch(() => {});
  }
}
