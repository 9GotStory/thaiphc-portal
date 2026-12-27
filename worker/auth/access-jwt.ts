import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from "jose";
import type { SignInRefusalReason } from "../logging/worker-log.ts";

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

class AccessKeysUnavailableError extends Error {}
class AccessEmailMissingError extends Error {}

/** The keys were loaded, but the token names none of them, or no key at all. */
function isKeyNotIdentifiedError(error: unknown): boolean {
  return (
    error instanceof errors.JWKSNoMatchingKey || error instanceof errors.JWKSMultipleMatchingKeys
  );
}

/** Names why a token was refused, without repeating anything from the token. */
export function classifyAccessJwtError(error: unknown): SignInRefusalReason {
  if (error instanceof AccessKeysUnavailableError) {
    return "ACCESS_KEYS_UNAVAILABLE";
  }
  if (error instanceof AccessEmailMissingError) {
    return "ACCESS_JWT_WITHOUT_EMAIL";
  }
  if (error instanceof errors.JWTExpired) {
    return "ACCESS_JWT_EXPIRED";
  }
  if (error instanceof errors.JWTClaimValidationFailed && error.claim === "aud") {
    return "ACCESS_JWT_WRONG_AUDIENCE";
  }
  if (error instanceof errors.JWTClaimValidationFailed && error.claim === "iss") {
    return "ACCESS_JWT_WRONG_ISSUER";
  }
  if (isKeyNotIdentifiedError(error)) {
    return "ACCESS_JWT_UNKNOWN_KEY";
  }
  if (
    error instanceof errors.JWSSignatureVerificationFailed ||
    error instanceof errors.JOSEAlgNotAllowed
  ) {
    return "ACCESS_JWT_BAD_SIGNATURE";
  }
  if (error instanceof errors.JWSInvalid || error instanceof errors.JWTInvalid) {
    return "ACCESS_JWT_MALFORMED";
  }
  return "ACCESS_JWT_INVALID";
}

/** Tells a failure to load the team's keys from a token that those keys do not verify. */
function reportUnavailableKeys(getKey: JWTVerifyGetKey): JWTVerifyGetKey {
  return async (header, token) => {
    try {
      return await getKey(header, token);
    } catch (error) {
      if (isKeyNotIdentifiedError(error)) {
        throw error;
      }
      throw new AccessKeysUnavailableError("Access signing keys could not be loaded", {
        cause: error,
      });
    }
  };
}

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

    const { payload } = await jwtVerify(token, reportUnavailableKeys(jwks), {
      issuer: teamOrigin,
      audience,
      algorithms: ["RS256"],
    });

    const email = typeof payload.email === "string" ? payload.email.trim() : "";
    if (!email || !email.includes("@")) {
      throw new AccessEmailMissingError("Verified Access JWT is missing a valid email claim");
    }

    return {
      email,
      subject: typeof payload.sub === "string" ? payload.sub : undefined,
    };
  };
}
