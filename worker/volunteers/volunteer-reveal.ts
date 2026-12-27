import type { D1Database } from "@cloudflare/workers-types";
import type { VolunteerPiiRevealResponse } from "../../shared/contracts.ts";
import { recordLimitedAction } from "../audit/action-limits.ts";
import { trimOrNull } from "./volunteer-helpers.ts";
import { VolunteerQueryError } from "./volunteer-list.ts";

interface RevealProfileRow {
  osm_id: string;
  citizen_id: string | null;
  bank_account_number: string | null;
}

interface RevealSpouseRow {
  citizen_id: string | null;
}

interface RevealChildRow {
  order_of_children: number;
  citizen_id: string | null;
}

export async function revealVolunteerPii(
  db: D1Database,
  rawOsmId: string,
  actorEmail: string,
  now: () => number = Date.now,
): Promise<VolunteerPiiRevealResponse> {
  const osmId = rawOsmId.trim();
  if (!osmId) {
    throw new VolunteerQueryError(400, "INVALID_OSM_ID", "Volunteer osmId is required.");
  }

  const batch = await db.batch([
    db
      .prepare("SELECT osm_id, citizen_id, bank_account_number FROM osm_profiles WHERE osm_id = ?")
      .bind(osmId),
    db.prepare("SELECT citizen_id FROM osm_spouses WHERE osm_id = ?").bind(osmId),
    db
      .prepare(
        "SELECT order_of_children, citizen_id FROM osm_children WHERE osm_id = ? ORDER BY order_of_children ASC",
      )
      .bind(osmId),
  ]);

  const profile = ((batch[0]?.results ?? []) as unknown as RevealProfileRow[])[0];
  if (!profile) {
    throw new VolunteerQueryError(
      404,
      "VOLUNTEER_NOT_FOUND",
      `Volunteer profile "${osmId}" was not found.`,
    );
  }

  const spouse = ((batch[1]?.results ?? []) as unknown as RevealSpouseRow[])[0] ?? null;
  const children = (batch[2]?.results ?? []) as unknown as RevealChildRow[];
  const revealedAtMs = now();
  const revealedAtUtc = new Date(revealedAtMs).toISOString();

  // Write PII_REVEAL audit entry BEFORE returning unmasked PII; NEVER store raw PII values in audit_logs.
  await recordLimitedAction(
    db,
    {
      actorEmail,
      actionType: "PII_REVEAL",
      targetId: osmId,
      metadata: {
        hasCitizenId: trimOrNull(profile.citizen_id) !== null,
        hasBankAccountNumber: trimOrNull(profile.bank_account_number) !== null,
        hasSpouseCitizenId: trimOrNull(spouse?.citizen_id) !== null,
        childrenWithCitizenIdCount: children.filter((c) => trimOrNull(c.citizen_id) !== null)
          .length,
      },
    },
    revealedAtMs,
  );

  return {
    osmId: profile.osm_id,
    revealedAtUtc,
    citizenId: profile.citizen_id,
    bankAccountNumber: profile.bank_account_number,
    spouseCitizenId: spouse?.citizen_id ?? null,
    childrenCitizenIds: children.map((c) => ({
      orderOfChildren: c.order_of_children,
      citizenId: c.citizen_id,
    })),
  };
}
