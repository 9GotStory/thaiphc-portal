import type { D1Database, Fetcher } from "@cloudflare/workers-types";
import type { AppEnvironment, AuthMode } from "../shared/contracts.ts";

export interface WorkerEnv {
  DB: D1Database;
  ASSETS?: Fetcher;
  APP_ENV?: string;
  GATE0_PROBE_ENABLED?: string;
  CF_ACCESS_TEAM_DOMAIN?: string;
  CF_ACCESS_AUD?: string;
  LOCAL_DEV_AUTH_ENABLED?: string;
  LOCAL_DEV_OPERATOR_EMAIL?: string;
  THAIPHC_USERNAME?: string;
  THAIPHC_PASSWORD?: string;
  THAIPHC_CLIENT_ID?: string;
  SYNC_SESSION_ENC_KEY?: string;
}

export interface AuthenticatedOperator {
  email: string;
  authMode: AuthMode;
  subject?: string;
}

export interface AppBindings {
  Bindings: WorkerEnv;
  Variables: {
    operator: AuthenticatedOperator;
  };
}

export function resolveAppEnvironment(rawEnv: string | undefined): AppEnvironment {
  if (rawEnv === "local") {
    return "local";
  }
  if (rawEnv === "staging") {
    return "staging";
  }
  return "production";
}

export function isGate0ProbeEnabled(env: WorkerEnv): boolean {
  const appEnv = resolveAppEnvironment(env.APP_ENV);
  return appEnv !== "production" && env.GATE0_PROBE_ENABLED === "true";
}
