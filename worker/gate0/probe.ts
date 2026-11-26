import type {
  Gate0AssignmentsDiagnostic,
  Gate0LoginDiagnostic,
  Gate0ProbeReport,
  Gate0ProfileSchemaChecks,
  Gate0SingleProfileDiagnostic,
} from "../../shared/contracts.ts";
import { THAIPHC_ORIGIN, type ThaiPhcGate0Gateway } from "./thaiphc-gateway.ts";

type JsonRecord = Record<string, unknown>;

const KNOWN_PROFILE_TOP_LEVEL_KEYS = new Set<string>([
  "id",
  "osm_id",
  "osm_code",
  "osmCode",
  "citizen_id",
  "citizenId",
  "prefix_id",
  "prefixId",
  "prefix",
  "first_name",
  "firstName",
  "last_name",
  "lastName",
  "full_name",
  "fullName",
  "phone",
  "email",
  "profile_image",
  "profileImage",
  "gender",
  "osm_year",
  "osmYear",
  "osm_registered_date",
  "osmRegisteredDate",
  "birth_date",
  "birthDate",
  "marital_status",
  "maritalStatus",
  "number_of_children",
  "numberOfChildren",
  "occupation_id",
  "occupationId",
  "education_id",
  "educationId",
  "blood_type",
  "bloodType",
  "health_service_id",
  "healthServiceId",
  "bank_id",
  "bankId",
  "bank_account_number",
  "bankAccountNumber",
  "volunteer_status",
  "volunteerStatus",
  "is_smartphone_owner",
  "isSmartphoneOwner",
  "address_number",
  "addressNumber",
  "alley",
  "alley_name",
  "soi",
  "street",
  "street_name",
  "road",
  "village_no",
  "villageNo",
  "village_name",
  "villageName",
  "village_code",
  "villageCode",
  "province_id",
  "provinceId",
  "province_code",
  "provinceCode",
  "district_id",
  "districtId",
  "district_code",
  "districtCode",
  "subdistrict_id",
  "subdistrictId",
  "subdistrict_code",
  "subdistrictCode",
  "postal_code",
  "postalCode",
  "is_active",
  "isActive",
  "approval_status",
  "approvalStatus",
  "osm_status",
  "osmStatus",
  "osm_showbbody",
  "showbody",
  "new_registration_allowance_status",
  "created_at",
  "createdAt",
  "updated_at",
  "updatedAt",
  "approval_date",
  "approvalDate",
  "created_by",
  "updated_by",
  "approved_by",
  "spouse",
  "children",
  "official_positions",
  "officialPositions",
  "special_skills",
  "specialSkills",
  "club_positions",
  "clubPositions",
  "trainings",
  "elearning",
  "elearning_courses",
  "elearningCourses",
]);

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function unwrapDataObject(payload: unknown): JsonRecord | null {
  if (!isRecord(payload)) {
    return null;
  }
  if (isRecord(payload.data)) {
    return payload.data;
  }
  return payload;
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

function isWithinGeographicScope5406(record: JsonRecord): boolean {
  const province = readStringField(record, [
    "province_code",
    "provinceCode",
    "province_id",
    "provinceId",
  ]);
  const district = readStringField(record, [
    "district_code",
    "districtCode",
    "district_id",
    "districtId",
  ]);
  return province === "54" && district === "5406";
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
  const hasName = readStringField(profile, ["first_name", "firstName"]) !== null;
  const hasCitizenKey = "citizen_id" in profile || "citizenId" in profile;

  const unexpectedTopLevelKeys = Object.keys(profile)
    .filter((key) => !KNOWN_PROFILE_TOP_LEVEL_KEYS.has(key))
    .sort()
    .slice(0, 50);

  return {
    hasCoreIdentity: hasId && hasName && hasCitizenKey,
    withinGeographicScope5406: isWithinGeographicScope5406(profile),
    hasSpouseField: "spouse" in profile,
    hasChildrenField: "children" in profile,
    hasOfficialPositionsField: "official_positions" in profile || "officialPositions" in profile,
    hasSpecialSkillsField: "special_skills" in profile || "specialSkills" in profile,
    hasClubPositionsField: "club_positions" in profile || "clubPositions" in profile,
    hasTrainingsField: "trainings" in profile,
    hasElearningField:
      "elearning" in profile || "elearning_courses" in profile || "elearningCourses" in profile,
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
  credentials: { username: string; password: string },
): Promise<Gate0ProbeReport> {
  const startedAt = Date.now();
  const executedAtUtc = new Date(startedAt).toISOString();
  let subrequestCount = 0;

  // Step 1: Login via JSON endpoint
  subrequestCount += 1;
  const loginRaw = await gateway.loginJson(credentials.username, credentials.password);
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

  if (!loginStep.ok || !accessToken) {
    return {
      executedAtUtc,
      overallStatus: "FAIL",
      goNoGoRecommendation: "NO_GO",
      upstreamOrigin: THAIPHC_ORIGIN,
      readOnlyEnforced: true,
      redirectsDisabled: true,
      totalLatencyMs: Math.max(0, Date.now() - startedAt),
      subrequestCount,
      steps: {
        login: loginStep,
        assignments: skippedAssignments(),
        singleProfile: skippedSingleProfile(),
      },
    };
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
    return {
      executedAtUtc,
      overallStatus: "FAIL",
      goNoGoRecommendation: "NO_GO",
      upstreamOrigin: THAIPHC_ORIGIN,
      readOnlyEnforced: true,
      redirectsDisabled: true,
      totalLatencyMs: Math.max(0, Date.now() - startedAt),
      subrequestCount,
      steps: {
        login: loginStep,
        assignments: assignmentsStep,
        singleProfile: skippedSingleProfile(),
      },
    };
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

  const overallPass = loginStep.ok && assignmentsStep.ok && singleProfileStep.ok;

  return {
    executedAtUtc,
    overallStatus: overallPass ? "PASS" : "FAIL",
    goNoGoRecommendation: overallPass ? "GO_CANDIDATE" : "NO_GO",
    upstreamOrigin: THAIPHC_ORIGIN,
    readOnlyEnforced: true,
    redirectsDisabled: true,
    totalLatencyMs: Math.max(0, Date.now() - startedAt),
    subrequestCount,
    steps: {
      login: loginStep,
      assignments: assignmentsStep,
      singleProfile: singleProfileStep,
    },
  };
}
