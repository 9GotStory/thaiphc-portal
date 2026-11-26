import {
  type Gate0AssignmentsDiagnostic,
  type Gate0LoginDiagnostic,
  type Gate0ProbeReport,
  type Gate0ProfileSchemaChecks,
  type Gate0SingleProfileDiagnostic,
} from "../../shared/contracts.ts";
import {
  isWithinGeographicScope5406,
  KNOWN_PROFILE_TOP_LEVEL_KEYS,
  unwrapDataObject,
} from "../sync/profile-normalizer.ts";
import { THAIPHC_ORIGIN, type ThaiPhcGate0Gateway } from "./thaiphc-gateway.ts";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readStringField(record: JsonRecord, keys: string[]): string | null {
  for (const key of keys) {
    const val = record[key];
    if (typeof val === "string" && val.trim().length > 0) {
      return val.trim();
    }
    if (typeof val === "number" && Number.isFinite(val)) {
      return String(val);
    }
  }
  return null;
}

function extractAssignmentsPayload(payload: unknown): {
  items: JsonRecord[];
  reportedTotal: number | null;
} {
  if (!isRecord(payload)) {
    return { items: [], reportedTotal: null };
  }

  const container = isRecord(payload.data) ? payload.data : payload;
  const rawItems = Array.isArray(container.items)
    ? container.items
    : Array.isArray(payload.data)
      ? payload.data
      : [];

  const items = rawItems.filter(isRecord);

  const pagination = isRecord(container.pagination)
    ? container.pagination
    : isRecord(payload.pagination)
      ? payload.pagination
      : null;

  const rawTotal = pagination?.total ?? container.total ?? payload.total;
  const reportedTotal = typeof rawTotal === "number" && Number.isFinite(rawTotal) ? rawTotal : null;

  return { items, reportedTotal };
}

function inspectProfileSchema(profile: JsonRecord): Gate0ProfileSchemaChecks {
  const hasId = readStringField(profile, ["id", "osm_id"]) !== null;
  const hasNameKey = "first_name" in profile || "firstName" in profile;
  const hasCitizenKey = "citizen_id" in profile || "citizenId" in profile;

  const unexpectedTopLevelKeys = Object.keys(profile)
    .filter((key) => !KNOWN_PROFILE_TOP_LEVEL_KEYS.has(key))
    .sort()
    .slice(0, 50);

  return {
    hasCoreIdentity: hasId && hasNameKey && hasCitizenKey,
    withinGeographicScope5406: isWithinGeographicScope5406(profile),
    hasSpouseField: "spouse" in profile,
    hasChildrenField: "children" in profile,
    hasOfficialPositionsField: "official_positions" in profile || "officialPositions" in profile,
    hasSpecialSkillsField: "special_skills" in profile || "specialSkills" in profile,
    hasClubPositionsField: "club_positions" in profile || "clubPositions" in profile,
    hasTrainingsField: "trainings" in profile,
    hasElearningField:
      "elearning" in profile ||
      "elearning_courses" in profile ||
      "elearningCourses" in profile ||
      "elearning_trainings" in profile,
    unexpectedTopLevelKeys,
  };
}

function skippedAssignments(): Gate0AssignmentsDiagnostic {
  return {
    ok: false,
    httpStatus: null,
    latencyMs: 0,
    responseBytes: 0,
    errorCode: "SKIPPED_UPSTREAM_PREREQUISITE",
    returnedCount: 0,
    reportedTotal: null,
    inScopeCount: 0,
    outOfScopeCount: 0,
    sampleProfileAvailable: false,
  };
}

function skippedSingleProfile(): Gate0SingleProfileDiagnostic {
  return {
    ok: false,
    httpStatus: null,
    latencyMs: 0,
    responseBytes: 0,
    errorCode: "SKIPPED_UPSTREAM_PREREQUISITE",
    schemaChecks: null,
  };
}

export async function runGate0EgressProbe(
  gateway: ThaiPhcGate0Gateway,
  credentials: { username: string; password: string; clientId: string },
): Promise<Gate0ProbeReport> {
  const startedAt = Date.now();
  const executedAtUtc = new Date(startedAt).toISOString();
  let subrequestCount = 0;

  // Step 1: Login via JSON endpoint
  subrequestCount += 1;
  const loginRaw = await gateway.loginJson(
    credentials.username,
    credentials.password,
    credentials.clientId,
  );
  const loginObj = loginRaw.ok ? unwrapDataObject(loginRaw.json) : null;
  const accessToken =
    loginObj && typeof loginObj.access_token === "string" && loginObj.access_token.trim().length > 0
      ? loginObj.access_token.trim()
      : null;
  const hasRefreshToken = Boolean(
    loginObj &&
    typeof loginObj.refresh_token === "string" &&
    loginObj.refresh_token.trim().length > 0,
  );
  const expiresInSeconds =
    loginObj && typeof loginObj.expires_in === "number" && Number.isFinite(loginObj.expires_in)
      ? loginObj.expires_in
      : null;

  const loginStep: Gate0LoginDiagnostic = {
    ok: loginRaw.ok && accessToken !== null,
    httpStatus: loginRaw.httpStatus,
    latencyMs: loginRaw.latencyMs,
    responseBytes: loginRaw.responseBytes,
    errorCode: loginRaw.ok && accessToken === null ? "MISSING_ACCESS_TOKEN" : loginRaw.errorCode,
    hasAccessToken: accessToken !== null,
    hasRefreshToken,
    expiresInSeconds,
  };

  const buildReport = (
    steps: Gate0ProbeReport["steps"],
    overallPass: boolean,
  ): Gate0ProbeReport => ({
    executedAtUtc,
    overallStatus: overallPass ? "PASS" : "FAIL",
    goNoGoRecommendation: overallPass ? "GO_CANDIDATE" : "NO_GO",
    upstreamOrigin: THAIPHC_ORIGIN,
    readOnlyEnforced: true,
    redirectsDisabled: true,
    totalLatencyMs: Math.max(0, Date.now() - startedAt),
    subrequestCount,
    steps,
  });

  if (!loginStep.ok || !accessToken) {
    return buildReport(
      {
        login: loginStep,
        assignments: skippedAssignments(),
        singleProfile: skippedSingleProfile(),
      },
      false,
    );
  }

  // Step 2: Fetch active approved Song district assignments (pageSize=1000)
  subrequestCount += 1;
  const assignmentsRaw = await gateway.fetchAssignmentsPage1(accessToken);
  const { items, reportedTotal } = assignmentsRaw.ok
    ? extractAssignmentsPayload(assignmentsRaw.json)
    : { items: [], reportedTotal: null };

  let inScopeCount = 0;
  let outOfScopeCount = 0;
  let sampleId: string | null = null;

  for (const item of items) {
    if (isWithinGeographicScope5406(item)) {
      inScopeCount += 1;
      if (sampleId === null) {
        sampleId = readStringField(item, ["id", "osm_id"]);
      }
    } else {
      outOfScopeCount += 1;
    }
  }

  const assignmentsOk =
    assignmentsRaw.ok && items.length > 0 && outOfScopeCount === 0 && sampleId !== null;

  const assignmentsStep: Gate0AssignmentsDiagnostic = {
    ok: assignmentsOk,
    httpStatus: assignmentsRaw.httpStatus,
    latencyMs: assignmentsRaw.latencyMs,
    responseBytes: assignmentsRaw.responseBytes,
    errorCode: !assignmentsRaw.ok
      ? assignmentsRaw.errorCode
      : outOfScopeCount > 0
        ? "SCOPE_VIOLATION"
        : sampleId === null
          ? "NO_SAMPLE_PROFILE_ID"
          : null,
    returnedCount: items.length,
    reportedTotal,
    inScopeCount,
    outOfScopeCount,
    sampleProfileAvailable: sampleId !== null,
  };

  if (!assignmentsOk || !sampleId) {
    return buildReport(
      {
        login: loginStep,
        assignments: assignmentsStep,
        singleProfile: skippedSingleProfile(),
      },
      false,
    );
  }

  // Step 3: Fetch one Volunteer Profile (/api/v1/osm/{id}) and run schema checks
  subrequestCount += 1;
  const profileRaw = await gateway.fetchSingleProfile(accessToken, sampleId);
  const profileObj = profileRaw.ok ? unwrapDataObject(profileRaw.json) : null;
  const schemaChecks = profileObj ? inspectProfileSchema(profileObj) : null;

  const profileOk = Boolean(
    profileRaw.ok &&
    schemaChecks &&
    schemaChecks.hasCoreIdentity &&
    schemaChecks.withinGeographicScope5406,
  );

  const singleProfileStep: Gate0SingleProfileDiagnostic = {
    ok: profileOk,
    httpStatus: profileRaw.httpStatus,
    latencyMs: profileRaw.latencyMs,
    responseBytes: profileRaw.responseBytes,
    errorCode: !profileRaw.ok
      ? profileRaw.errorCode
      : !schemaChecks?.withinGeographicScope5406
        ? "SCOPE_VIOLATION"
        : !schemaChecks.hasCoreIdentity
          ? "SCHEMA_MISMATCH"
          : null,
    schemaChecks,
  };

  return buildReport(
    {
      login: loginStep,
      assignments: assignmentsStep,
      singleProfile: singleProfileStep,
    },
    loginStep.ok && assignmentsStep.ok && singleProfileStep.ok,
  );
}
