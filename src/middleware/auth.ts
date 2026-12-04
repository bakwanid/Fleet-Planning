import type { NextFunction, Request, Response } from 'express';
import { getUserByUid, verifyStaffToken } from '../db/users.ts';
import type { AppUser, UserRole } from '../types/fleet.ts';

export interface AuthRequest extends Request {
  appUser?: AppUser;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Sesi tidak ditemukan. Silakan masuk.' });
  }

  const token = authHeader.split('Bearer ')[1]?.trim();
  if (!token || !token.startsWith('staff.')) {
    return res.status(401).json({ error: 'Token sesi tidak valid.' });
  }

  const verified = verifyStaffToken(token);
  if (!verified) {
    return res.status(401).json({ error: 'Sesi telah berakhir. Silakan masuk ulang.' });
  }

  try {
    const dbUser = await getUserByUid(verified.uid);
    if (!dbUser) {
      return res.status(401).json({ error: 'Akun pengguna sudah dihapus atau tidak terdaftar.' });
    }
    req.appUser = dbUser;
    return next();
  } catch {
    return res.status(500).json({ error: 'Gagal memverifikasi pengguna.' });
  }
};

export const requireRole = (...roles: UserRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.appUser) {
      return res.status(401).json({ error: 'Belum terautentikasi.' });
    }
    if (!roles.includes(req.appUser.role)) {
      return res.status(403).json({
        error: `Akses ditolak. Fitur ini memerlukan peran: ${roles.join(' atau ')}.`,
      });
    }
    return next();
  };
};
