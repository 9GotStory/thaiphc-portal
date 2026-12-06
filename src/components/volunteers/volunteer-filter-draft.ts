import type {
  AllowanceStatusCode,
  PresenceStatus,
  QualityRuleCode,
  VolunteerSeverityFilter,
} from "../../../shared/contracts.ts";

export interface VolunteerFilterDraft {
  subdistrictCode: string;
  villageNo: string;
  healthServiceCode: string;
  severity: VolunteerSeverityFilter | "";
  ruleCode: QualityRuleCode | "";
  presenceStatus: PresenceStatus | "";
  allowanceStatus: AllowanceStatusCode | "";
  hasNote: boolean | null;
  searchText: string;
}

export const EMPTY_VOLUNTEER_FILTER_DRAFT: VolunteerFilterDraft = {
  subdistrictCode: "",
  villageNo: "",
  healthServiceCode: "",
  severity: "",
  ruleCode: "",
  presenceStatus: "",
  allowanceStatus: "",
  hasNote: null,
  searchText: "",
};
