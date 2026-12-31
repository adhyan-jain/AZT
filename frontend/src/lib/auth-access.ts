export type Role = "VIEWER" | "ADMIN";
export type Access = { staff: boolean; permissions: string[] };
export type Mfa = { required: boolean; enrolled: boolean; verified: boolean };

export const owesMfa = (mfa: Mfa | null) => !!mfa?.required && !mfa.verified;
export const sessionAccess = (role: Role, access?: Access): Access =>
  access ?? { staff: role === "ADMIN", permissions: [] };
