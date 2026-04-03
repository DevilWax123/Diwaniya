import { getIronSession, SessionOptions } from "iron-session";
import { cookies } from "next/headers";

export interface SessionData {
  isLoggedIn: boolean;
}

const raw = process.env.SESSION_PASSWORD ?? "";
const paddedPassword = raw.padEnd(32, "_");

const sessionOptions: SessionOptions = {
  password: paddedPassword,
  cookieName: "diwaniya_session",
  cookieOptions: {
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 7, // 7 days
  },
};

export async function getSession() {
  const cookieStore = await cookies();
  return getIronSession<SessionData>(cookieStore, sessionOptions);
}
