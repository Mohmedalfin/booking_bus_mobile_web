import type { RequestHandler, Response } from "express";
import type { Auth } from "firebase-admin/auth";
import type { Firestore } from "firebase-admin/firestore";
import { AppError } from "../../common/errors.js";
import { COLLECTIONS } from "../../db/collections.js";
import { userSchema, type UserDoc } from "../../db/schemas/index.js";

export interface TokenIdentity {
  uid: string;
  email: string | null;
  emailVerified: boolean;
}

export interface AuthContext extends TokenIdentity {
  profile: UserDoc;
}

const bearerPattern = /^Bearer ([A-Za-z0-9._-]+)$/;

const unauthenticated = (reason: string) =>
  new AppError("UNAUTHENTICATED", "Sesi tidak valid, silakan login kembali", {
    reason,
  });

function mapTokenError(error: unknown): AppError {
  const code = String((error as { code?: unknown })?.code ?? "");
  if (code === "auth/id-token-expired") return unauthenticated("expired");
  if (code === "auth/id-token-revoked") return unauthenticated("revoked");
  if (code === "auth/user-disabled") return unauthenticated("disabled");
  if (
    code === "auth/argument-error" ||
    code === "auth/invalid-id-token" ||
    code === "auth/user-not-found"
  ) {
    return unauthenticated("invalid");
  }
  // Network/credential problems are not the caller's fault.
  if (code.startsWith("app/") || code === "auth/internal-error") {
    return new AppError(
      "DEPENDENCY_UNAVAILABLE",
      "Layanan autentikasi tidak tersedia",
    );
  }
  return unauthenticated("invalid");
}

/**
 * Verifies the Firebase ID token (signature, project, expiry) and, per decision P2,
 * revocation and disabled state on every request. The token itself is never logged.
 */
export function authenticate(auth: Auth): RequestHandler {
  return async (req, res, next) => {
    const match = bearerPattern.exec(req.get("authorization") ?? "");
    if (!match) throw unauthenticated("missing");
    let decoded;
    try {
      decoded = await auth.verifyIdToken(match[1], true);
    } catch (error) {
      throw mapTokenError(error);
    }
    const identity: TokenIdentity = {
      uid: decoded.uid,
      email: decoded.email ?? null,
      emailVerified: decoded.email_verified === true,
    };
    res.locals.identity = identity;
    next();
  };
}

/** Loads users/{uid}; role and isActive come only from this server-controlled profile. */
export function requireProfile(firestore: Firestore): RequestHandler {
  return async (_req, res, next) => {
    const identity = getIdentity(res);
    const snapshot = await firestore
      .collection(COLLECTIONS.users)
      .doc(identity.uid)
      .get();
    if (!snapshot.exists) {
      throw new AppError(
        "PROFILE_NOT_PROVISIONED",
        "Profil belum dibuat, lengkapi pendaftaran",
      );
    }
    const profile = userSchema.parse(snapshot.data());
    if (!profile.isActive)
      throw new AppError("ACCOUNT_DISABLED", "Akun dinonaktifkan");
    const context: AuthContext = { ...identity, profile };
    res.locals.auth = context;
    next();
  };
}

export function requireRole(...roles: UserDoc["role"][]): RequestHandler {
  return (_req, res, next) => {
    if (!roles.includes(getAuthContext(res).profile.role)) {
      throw new AppError("FORBIDDEN", "Akses tidak diizinkan");
    }
    next();
  };
}

export function getIdentity(res: Response): TokenIdentity {
  const identity = res.locals.identity as TokenIdentity | undefined;
  if (!identity) throw new Error("authenticate middleware missing");
  return identity;
}

export function getAuthContext(res: Response): AuthContext {
  const context = res.locals.auth as AuthContext | undefined;
  if (!context) throw new Error("requireProfile middleware missing");
  return context;
}
