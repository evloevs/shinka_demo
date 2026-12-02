import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";

/**
 * Сессия персонала: подписанный JWT в httpOnly cookie.
 * Мастер входит по PIN поста, владелец/админ — по телефону и паролю (этап 5).
 */
export interface StaffSession {
  pointId: string;
  slug: string;
  role: "OWNER" | "ADMIN" | "MASTER";
  staffId?: string | null;
  postId?: string | null;
}

const COOKIE = "shinka_staff";
const secret = () => new TextEncoder().encode(process.env.SESSION_SECRET || "dev-only-secret-change-me");

export async function createStaffSession(session: StaffSession) {
  const jwt = await new SignJWT({ ...session })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(secret());
  (await cookies()).set(COOKIE, jwt, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function getStaffSession(): Promise<StaffSession | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    return payload as unknown as StaffSession;
  } catch {
    return null;
  }
}

export async function clearStaffSession() {
  (await cookies()).delete(COOKIE);
}
