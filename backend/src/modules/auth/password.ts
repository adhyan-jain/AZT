import bcrypt from "bcrypt";
import { ApiError } from "@/lib/errors";

const ROUNDS = 10;
const dummyHash = bcrypt.hashSync("unused-password", ROUNDS);

export const hashPassword = (password: string) => bcrypt.hash(password, ROUNDS);

export async function matchesPassword(password: string, hash?: string | null) {
  return (await bcrypt.compare(password, hash ?? dummyHash)) && !!hash;
}

export const invalidCredentials = () =>
  new ApiError("UNAUTHENTICATED", "Invalid email or password", "ईमेल या पासवर्ड गलत है");

export function assertActive(status: string) {
  if (status !== "ACTIVE") {
    throw new ApiError("FORBIDDEN", "This account is not active", "यह खाता सक्रिय नहीं है");
  }
}
