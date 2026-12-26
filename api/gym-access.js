import pg from 'pg';
import bcrypt from 'bcryptjs';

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
      const targetGyms = requestedSub
        ? gyms.filter(g => g.subdomain === requestedSub)
        : gyms;

      const accounts = [];
      for (const gym of targetGyms) {
        const schema = `gym_${gym.subdomain}`;
        try {
          const usersRes = await client.query(
            `SELECT
              u."userId",
              u.name,
              u.email,
              u."isActive",
              u."trainerId",
              u."createdAt",
              u."updatedAt",
              r.name AS role,
              t.phone AS trainer_phone,
              t.specialization AS trainer_specialization
            FROM "${schema}"."User" u
            LEFT JOIN "${schema}"."Role" r ON r."roleId" = u."roleId"
            LEFT JOIN "${schema}"."Trainer" t ON t."trainerId" = u."trainerId"
            WHERE COALESCE(r.name, '') <> 'Member'
            ORDER BY r."roleId" ASC, u."userId" ASC`
          );

          for (const row of usersRes.rows) {
            accounts.push({
              gymId: gym.gymId,
              gymName: gym.name,
              subdomain: gym.subdomain,
              userId: row.userId,
              name: row.name || 'Unnamed',
              email: row.email || '',
              role: row.role || 'User',
              isActive: Boolean(row.isActive),
              trainerId: row.trainerId || null,
              phone: row.trainer_phone || '',
              specialization: row.trainer_specialization || '',
              createdAt: row.createdAt,
              updatedAt: row.updatedAt
            });
          }
        } catch (schemaErr) {
          console.warn(`[gym-access] Skipping schema ${schema}:`, schemaErr.message);
        }
      }

      return res.status(200).json({ ok: true, gyms, accounts });
    }

    // POST: reset_password or toggle_active
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const { action, subdomain, userId, newPassword, isActive } = body;

    const gym = gyms.find(g => g.subdomain === subdomain);
    if (!gym) {
      return res.status(400).json({ ok: false, message: 'Invalid or unknown gym subdomain.' });
    }
    const schema = `gym_${gym.subdomain}`;

    if (action === 'create_user') {
      const cleanName = String(body.name || '').trim();
      const emailClean = String(body.email || '').trim().toLowerCase();
      const pw = String(body.password || '');
      const roleName = String(body.role || 'Trainer').trim();
      const allowedRoles = ['Superadmin', 'Admin', 'Trainer'];

      if (!cleanName) {
        return res.status(400).json({ ok: false, message: 'Name is required.' });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailClean)) {
        return res.status(400).json({ ok: false, message: 'Please enter a valid email address.' });
      }
      if (pw.length < 6) {
        return res.status(400).json({ ok: false, message: 'Password must be at least 6 characters.' });
      }
      if (!allowedRoles.includes(roleName)) {
        return res.status(400).json({ ok: false, message: 'Invalid role selected.' });
      }

      const roleRes = await client.query(
        `SELECT "roleId" FROM "${schema}"."Role" WHERE LOWER(name) = LOWER($1) LIMIT 1`,
        [roleName]
      );
      if (roleRes.rowCount === 0) {
        return res.status(400).json({ ok: false, message: `Role "${roleName}" not found in this gym.` });
      }
      const roleId = roleRes.rows[0].roleId;

      const dup = await client.query(
        `SELECT "userId" FROM "${schema}"."User" WHERE LOWER(email) = $1 LIMIT 1`,
        [emailClean]
      );
      if (dup.rowCount > 0) {
        return res.status(409).json({ ok: false, message: 'An account with this email already exists in this gym.' });
      }

      const hashed = await bcrypt.hash(pw, 10);
      const ins = await client.query(
        `INSERT INTO "${schema}"."User" ("roleId", name, email, password, "isActive", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, true, NOW(), NOW())
         RETURNING "userId", name, email, "isActive"`,
        [roleId, cleanName, emailClean, hashed]
      );
      return res.status(201).json({ ok: true, message: `${roleName} account created.`, user: ins.rows[0] });
    }

    const numericUserId = Number(userId);
    if (!Number.isInteger(numericUserId) || numericUserId <= 0) {
      return res.status(400).json({ ok: false, message: 'Invalid userId.' });
    }

    if (action === 'reset_password') {
      const pw = String(newPassword || '');
      if (pw.length < 6) {
        return res.status(400).json({ ok: false, message: 'Password must be at least 6 characters.' });
      }
      const hashed = await bcrypt.hash(pw, 10);
      const upd = await client.query(
        `UPDATE "${schema}"."User" SET password = $1, "updatedAt" = NOW() WHERE "userId" = $2 RETURNING "userId", email, name`,
        [hashed, numericUserId]
      );
      if (upd.rowCount === 0) {
        return res.status(404).json({ ok: false, message: 'User not found.' });
      }
      return res.status(200).json({ ok: true, message: 'Password updated successfully.', user: upd.rows[0] });
    }

    if (action === 'toggle_active') {
      const activeBool = Boolean(isActive);
      const upd = await client.query(
        `UPDATE "${schema}"."User" SET "isActive" = $1, "updatedAt" = NOW() WHERE "userId" = $2 RETURNING "userId", "isActive"`,
        [activeBool, numericUserId]
      );
      if (upd.rowCount === 0) {
        return res.status(404).json({ ok: false, message: 'User not found.' });
      }
      return res.status(200).json({ ok: true, message: activeBool ? 'Account activated.' : 'Account blocked.', user: upd.rows[0] });
    }

    if (action === 'update_email') {
      const emailClean = String(body.newEmail || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailClean)) {
        return res.status(400).json({ ok: false, message: 'Please enter a valid email address.' });
      }
      const dup = await client.query(
        `SELECT "userId" FROM "${schema}"."User" WHERE LOWER(email) = $1 AND "userId" <> $2 LIMIT 1`,
        [emailClean, numericUserId]
      );
      if (dup.rowCount > 0) {
        return res.status(409).json({ ok: false, message: 'Another account in this gym already uses that email.' });
      }
      const upd = await client.query(
        `UPDATE "${schema}"."User" SET email = $1, "updatedAt" = NOW() WHERE "userId" = $2 RETURNING "userId", email, name`,
        [emailClean, numericUserId]
      );
      if (upd.rowCount === 0) {
        return res.status(404).json({ ok: false, message: 'User not found.' });
      }
      return res.status(200).json({ ok: true, message: 'Email updated successfully.', user: upd.rows[0] });
    }

    if (action === 'delete_user') {
      const del = await client.query(
        `DELETE FROM "${schema}"."User" WHERE "userId" = $1 RETURNING "userId", email, name`,
        [numericUserId]
      );
      if (del.rowCount === 0) {
        return res.status(404).json({ ok: false, message: 'User not found.' });
      }
      return res.status(200).json({ ok: true, message: 'Login access removed.', user: del.rows[0] });
    }

    return res.status(400).json({ ok: false, message: 'Unsupported action.' });
  } catch (err) {
    console.error('[gym-access] Error:', err.message);
    return res.status(500).json({ ok: false, message: err.message || 'Database error' });
  } finally {
    await client.end().catch(() => {});
  }
}
