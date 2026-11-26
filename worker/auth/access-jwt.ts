import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

export interface VerifiedAccessIdentity {
  email: string;
  subject?: string;
}

export interface VerifyAccessJwtParams {
  token: string;
  teamDomain: string;
  audience: string;
}

export type AccessJwtVerifier = (params: VerifyAccessJwtParams) => Promise<VerifiedAccessIdentity>;

export function normalizeAccessTeamDomain(rawDomain: string): string {
  const trimmed = rawDomain.trim();
  const parsed = new URL(trimmed);
  if (parsed.protocol !== "https:") {
    throw new Error("CF_ACCESS_TEAM_DOMAIN must use HTTPS");
  }
  return parsed.origin;
}

export function createJoseAccessJwtVerifier(
  jwksResolver?: (teamOrigin: string) => JWTVerifyGetKey,
): AccessJwtVerifier {
  const remoteJwksCache = new Map<string, JWTVerifyGetKey>();

  const getJwks = (teamOrigin: string): JWTVerifyGetKey => {
    if (jwksResolver) {
      return jwksResolver(teamOrigin);
    }
    const cached = remoteJwksCache.get(teamOrigin);
    if (cached) {
      return cached;
    }
    const created = createRemoteJWKSet(new URL("/cdn-cgi/access/certs", teamOrigin));
    remoteJwksCache.set(teamOrigin, created);
    return created;
  };

  return async ({ token, teamDomain, audience }) => {
    const teamOrigin = normalizeAccessTeamDomain(teamDomain);
    const jwks = getJwks(teamOrigin);

    const { payload } = await jwtVerify(token, jwks, {
      issuer: teamOrigin,
      audience,
      algorithms: ["RS256"],
    });

    const email = typeof payload.email === "string" ? payload.email.trim() : "";
    if (!email || !email.includes("@")) {
      throw new Error("Verified Access JWT is missing a valid email claim");
    }

    return {
      email,
      subject: typeof payload.sub === "string" ? payload.sub : undefined,
    };
  };
}
