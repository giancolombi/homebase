import {
  Router,
  type Request,
  type Response,
  type RequestHandler,
} from "express";
import crypto from "node:crypto";
import * as argon2 from "argon2";
import jwt from "jsonwebtoken";
import { rateLimit } from "express-rate-limit";
import pool from "./db.js";
import { JWT_SECRET, APP_URL } from "./lib/config.js";
import {
  sendPasswordResetEmail,
  sendWelcomeEmail,
  sendPasswordChangedEmail,
} from "./lib/email.js";

const router = Router();
const JWT_EXPIRES_IN = "7d";

// Brute-force protection for the unauthenticated auth endpoints. Keyed by IP
// (trust proxy is set in index.ts). Skipped outside production so local dev
// and the E2E suite — which signs up dozens of users per run from one
// address — aren't throttled.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV !== "production",
  message: { error: "Too many attempts. Please try again later." },
});

// Reset tokens embed a fingerprint of the current password hash, so they
// become invalid the moment the password changes — used reset links and
// stale links issued before a change can't be replayed.
function passwordFingerprint(passwordHash: string): string {
  return crypto
    .createHash("sha256")
    .update(passwordHash)
    .digest("hex")
    .slice(0, 16);
}

export interface AuthUser {
  id: string;
  email: string;
  full_name: string | null;
}

// Kept as an alias so existing route signatures don't have to churn. The
// `req.user?: AuthUser` shape itself lives in api/types/express.d.ts and is
// applied to every Express Request.
export type AuthRequest = Request;

// Middleware to verify JWT and attach user to request. Typed as RequestHandler
// so it satisfies Express's overloads without `as any` at every use site.
export const requireAuth: RequestHandler = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing or invalid authorization header" });
    return;
  }

  const token = authHeader.slice(7);
  try {
    const payload = jwt.verify(token, JWT_SECRET, {
      algorithms: ["HS256"],
    }) as {
      sub: string;
      email: string;
      full_name: string | null;
    };
    req.user = {
      id: payload.sub,
      email: payload.email,
      full_name: payload.full_name,
    };
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired token" });
  }
};

function signToken(user: {
  id: string;
  email: string;
  full_name: string | null;
}) {
  return jwt.sign(
    { sub: user.id, email: user.email, full_name: user.full_name },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN },
  );
}

// Build the user payload returned by signin / signup / me. Including familyId
// and onboardingComplete on every auth response is what lets the frontend's
// AuthContext sync route the user correctly without waiting for a separate
// /me call.
async function userPayload(user: {
  id: string;
  email: string;
  full_name: string | null;
}) {
  const familyResult = await pool.query(
    `SELECT f.id, f.name, f.onboarding_completed_at FROM families f
     JOIN family_members fm ON fm.family_id = f.id
     WHERE fm.user_id = $1
     LIMIT 1`,
    [user.id],
  );
  const familyRow = familyResult.rows[0];
  return {
    id: user.id,
    email: user.email,
    full_name: user.full_name,
    familyId: familyRow?.id ?? null,
    familyName: familyRow?.name ?? null,
    onboardingComplete: !!familyRow?.onboarding_completed_at,
  };
}

// POST /api/auth/signup
router.post("/signup", authLimiter, async (req: Request, res: Response) => {
  const { email, password, full_name } = req.body;
  if (!email || !password) {
    res.status(400).json({ error: "Email and password are required" });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: "Password must be at least 8 characters" });
    return;
  }

  try {
    // Check if user already exists
    const existing = await pool.query("SELECT id FROM users WHERE email = $1", [
      email,
    ]);
    if (existing.rows.length > 0) {
      res
        .status(409)
        .json({ error: "An account with this email already exists" });
      return;
    }

    const passwordHash = await argon2.hash(password);
    const result = await pool.query(
      `INSERT INTO users (email, password_hash, full_name)
       VALUES ($1, $2, $3)
       RETURNING id, email, full_name`,
      [email, passwordHash, full_name || null],
    );

    const user = result.rows[0];

    // Auto-create profile
    await pool.query(
      `INSERT INTO profiles (id, display_name) VALUES ($1, $2)`,
      [user.id, user.full_name],
    );

    // Fire-and-forget welcome email — failure here shouldn't block signup.
    sendWelcomeEmail({
      to: user.email,
      fullName: user.full_name,
      appUrl: APP_URL,
    }).catch((err) => console.warn("Welcome email failed:", err));

    const token = signToken(user);
    res.status(201).json({
      user: await userPayload(user),
      token,
    });
  } catch (err) {
    console.error("Signup error:", err);
    res.status(500).json({ error: "Failed to create account" });
  }
});

// POST /api/auth/signin
router.post("/signin", authLimiter, async (req: Request, res: Response) => {
  const { email, password } = req.body;
  if (!email || !password) {
    res.status(400).json({ error: "Email and password are required" });
    return;
  }

  try {
    const result = await pool.query(
      "SELECT id, email, full_name, password_hash FROM users WHERE email = $1",
      [email],
    );
    if (result.rows.length === 0) {
      res.status(401).json({ error: "Invalid email or password" });
      return;
    }

    const user = result.rows[0];
    const valid = await argon2.verify(user.password_hash, password);
    if (!valid) {
      res.status(401).json({ error: "Invalid email or password" });
      return;
    }

    const token = signToken(user);
    res.json({
      user: await userPayload(user),
      token,
    });
  } catch (err) {
    console.error("Signin error:", err);
    res.status(500).json({ error: "Sign in failed" });
  }
});

// GET /api/auth/me  — validate token and return user
router.get("/me", async (req: AuthRequest, res: Response) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Not authenticated" });
    return;
  }

  const token = authHeader.slice(7);
  try {
    const payload = jwt.verify(token, JWT_SECRET, {
      algorithms: ["HS256"],
    }) as {
      sub: string;
      email: string;
      full_name: string | null;
    };

    // Verify user still exists in the database
    const result = await pool.query(
      "SELECT id, email, full_name FROM users WHERE id = $1",
      [payload.sub],
    );
    if (result.rows.length === 0) {
      res.status(401).json({ error: "User no longer exists" });
      return;
    }

    res.json({ user: await userPayload(result.rows[0]) });
  } catch {
    res.status(401).json({ error: "Invalid or expired token" });
  }
});

// POST /api/auth/update-password
router.post(
  "/update-password",
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const { currentPassword, password } = req.body;
    if (!currentPassword) {
      res.status(400).json({ error: "Current password is required" });
      return;
    }
    if (!password || password.length < 8) {
      res.status(400).json({ error: "Password must be at least 8 characters" });
      return;
    }

    try {
      // Re-verify the current password so a stolen session token alone
      // can't be parlayed into a full account takeover.
      const userResult = await pool.query(
        "SELECT password_hash FROM users WHERE id = $1",
        [req.user!.id],
      );
      const currentHash = userResult.rows[0]?.password_hash;
      const valid =
        currentHash && (await argon2.verify(currentHash, currentPassword));
      if (!valid) {
        res.status(400).json({ error: "Current password is incorrect" });
        return;
      }

      const passwordHash = await argon2.hash(password);
      await pool.query("UPDATE users SET password_hash = $1 WHERE id = $2", [
        passwordHash,
        req.user!.id,
      ]);
      // Notify (async). Email is the most reliable signal of unauthorized
      // password changes, so always send even if it slows the response.
      sendPasswordChangedEmail({ to: req.user!.email }).catch((err) =>
        console.warn("Password-changed email failed:", err),
      );
      res.json({ message: "Password updated" });
    } catch (err) {
      console.error("Update password error:", err);
      res.status(500).json({ error: "Failed to update password" });
    }
  },
);

// POST /api/auth/request-reset
// In a real app this would send an email with a reset token.
// For now, it generates a short-lived JWT that the client can use.
router.post(
  "/request-reset",
  authLimiter,
  async (req: Request, res: Response) => {
    const { email } = req.body;
    if (!email) {
      res.status(400).json({ error: "Email is required" });
      return;
    }

    try {
      const result = await pool.query(
        "SELECT id, email, full_name, password_hash FROM users WHERE email = $1",
        [email],
      );
      // Always return success to prevent email enumeration
      if (result.rows.length === 0) {
        res.json({
          message: "If that email is registered, a reset link has been sent.",
        });
        return;
      }

      const user = result.rows[0];
      const resetToken = jwt.sign(
        {
          sub: user.id,
          email: user.email,
          full_name: user.full_name,
          purpose: "reset",
          pwh: passwordFingerprint(user.password_hash),
        },
        JWT_SECRET,
        { expiresIn: "1h" },
      );

      const resetUrl = `${APP_URL}/reset-password?token=${resetToken}`;

      // Try to send the email. If RESEND_API_KEY isn't configured the mailer
      // falls back to console logging so dev/E2E flows still work. Never log
      // the URL in production — it contains a live reset token.
      const { sent } = await sendPasswordResetEmail({ to: email, resetUrl });
      if (!sent && process.env.NODE_ENV !== "production") {
        console.log(`Password reset URL for ${email}: ${resetUrl}`);
      }

      res.json({
        message: "If that email is registered, a reset link has been sent.",
        // Include token in dev (or whenever no real email was sent) so the
        // app can surface it for testing — do not expose in production once
        // SMTP/Resend is configured.
        ...(!sent && process.env.NODE_ENV !== "production" && { resetToken }),
      });
    } catch (err) {
      console.error("Request reset error:", err);
      res.status(500).json({ error: "Failed to process reset request" });
    }
  },
);

// POST /api/auth/reset-password  — use reset token to set new password
router.post(
  "/reset-password",
  authLimiter,
  async (req: Request, res: Response) => {
    const { token, password } = req.body;
    if (!token || !password) {
      res.status(400).json({ error: "Token and password are required" });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: "Password must be at least 8 characters" });
      return;
    }

    try {
      const payload = jwt.verify(token, JWT_SECRET, {
        algorithms: ["HS256"],
      }) as {
        sub: string;
        purpose?: string;
        pwh?: string;
      };
      if (payload.purpose !== "reset") {
        res.status(400).json({ error: "Invalid reset token" });
        return;
      }

      // The fingerprint pins the token to the password it was issued against —
      // once the password changes (via this token or any other path), every
      // outstanding reset token dies.
      const current = await pool.query(
        "SELECT password_hash FROM users WHERE id = $1",
        [payload.sub],
      );
      const currentHash = current.rows[0]?.password_hash;
      if (!currentHash || payload.pwh !== passwordFingerprint(currentHash)) {
        res.status(400).json({ error: "Invalid or expired reset token" });
        return;
      }

      const passwordHash = await argon2.hash(password);
      const updated = await pool.query(
        "UPDATE users SET password_hash = $1 WHERE id = $2 RETURNING email",
        [passwordHash, payload.sub],
      );

      const updatedEmail = updated.rows[0]?.email;
      if (updatedEmail) {
        sendPasswordChangedEmail({ to: updatedEmail }).catch((err) =>
          console.warn("Password-changed email failed:", err),
        );
      }

      res.json({ message: "Password has been reset. You can now sign in." });
    } catch {
      res.status(400).json({ error: "Invalid or expired reset token" });
    }
  },
);

export default router;
