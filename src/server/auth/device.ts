import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";

/**
 * Анонимный идентификатор устройства клиента (без регистрации).
 * Нужен, чтобы повторный скан QR открывал уже существующий талон
 * и чтобы ограничить число записей с одного телефона.
 */
const COOKIE = "shinka_device";

export async function getDeviceId(): Promise<string | null> {
  return (await cookies()).get(COOKIE)?.value ?? null;
}

export async function ensureDeviceId(): Promise<string> {
  const jar = await cookies();
  const existing = jar.get(COOKIE)?.value;
  if (existing) return existing;
  const id = randomUUID();
  jar.set(COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365 * 2,
  });
  return id;
}
