import { SignJWT, jwtVerify } from "jose";

/** শুধু jose ব্যবহার করে — middleware (edge) থেকেও চলে, DB লাগে না */
export const SESSION_COOKIE = "erp_session";
export const SESSION_HOURS = 12;

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET কমপক্ষে ৩২ অক্ষরের হতে হবে");
  return new TextEncoder().encode(s);
}

export async function signSession(uid: number): Promise<string> {
  return new SignJWT({ uid })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_HOURS}h`)
    .sign(secret());
}

export async function verifySession(token: string | undefined): Promise<{ uid: number } | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    return typeof payload.uid === "number" ? { uid: payload.uid } : null;
  } catch {
    return null;
  }
}
