import {
  Award,
  BookOpen,
  Building2,
  CheckCircle2,
  Clock,
  GraduationCap,
  Landmark,
  User,
  Users,
} from "lucide-react";
import {
  ALLOWANCE_STATUS_OPTIONS,
  type VolunteerDetailDefectItem,
  type VolunteerPiiRevealResponse,
  type VolunteerProfileDetailResponse,
} from "../../../shared/contracts.ts";
import { formatBangkokTimestamp } from "../../lib/formatters.ts";
import {
  APPOINTED_LEVEL_LABELS_TH,
  displayOrDash,
  FamilyMemberCard,
  formatActor,
  formatBooleanTh,
  formatLookupValue,
  formatMappedEnum,
  GENDER_LABELS_TH,
  MARITAL_STATUS_LABELS_TH,
  ProfileField,
  SectionDefectBanner,
  SensitiveIdentifierValue,
  VOLUNTEER_STATUS_LABELS_TH,
} from "./VolunteerDetailPrimitives.tsx";

export type VolunteerDetailTabId =
  | "general_family"
  | "official_positions"
  | "special_skills"
  | "club_positions"
  | "trainings_elearning"
  | "allowance_system";

export interface VolunteerDetailTabMeta {
  id: VolunteerDetailTabId;
  orderLabel: string;
  labelTh: string;
}

export const VOLUNTEER_DETAIL_TABS: readonly VolunteerDetailTabMeta[] = [
  { id: "general_family", orderLabel: "1", labelTh: "ข้อมูลทั่วไปและครอบครัว" },
  { id: "official_positions", orderLabel: "2", labelTh: "ตำแหน่งทางการ" },
  { id: "special_skills", orderLabel: "3", labelTh: "ความชำนาญพิเศษ" },
  { id: "club_positions", orderLabel: "4", labelTh: "ตำแหน่งชมรม" },
  { id: "trainings_elearning", orderLabel: "5", labelTh: "การอบรมและ e-Learning" },
  { id: "allowance_system", orderLabel: "6", labelTh: "สิทธิ์ค่าป่วยการและประวัติระบบ" },
] as const;

interface VolunteerDetailSectionsProps {
  activeTab: VolunteerDetailTabId;
  detail: VolunteerProfileDetailResponse;
  revealedPii: VolunteerPiiRevealResponse | null;
  defectsByField: ReadonlyMap<string, readonly VolunteerDetailDefectItem[]>;
}

export function VolunteerDetailSections({
  activeTab,
  detail,
  revealedPii,
  defectsByField,
}: VolunteerDetailSectionsProps) {
  if (activeTab === "general_family") {
    const g = detail.general;
    const a = detail.address;
    const prefix = formatLookupValue(g.prefixNameTh, g.prefixId);
    const occupation = formatLookupValue(g.occupationNameTh, g.occupationId);
    const education = formatLookupValue(g.educationNameTh, g.educationId);
    const gender = formatMappedEnum(g.gender, GENDER_LABELS_TH);
    const marital = formatMappedEnum(g.maritalStatus, MARITAL_STATUS_LABELS_TH);
    const volunteerStatus = formatMappedEnum(g.volunteerStatus, VOLUNTEER_STATUS_LABELS_TH);
    const subdistrict = formatLookupValue(a.subdistrictNameTh, a.subdistrictId);
    const district = formatLookupValue(a.districtNameTh, a.districtId);
    const province = formatLookupValue(a.provinceNameTh, a.provinceId);

    const revealedChildCitizenMap = new Map<number, string | null>(
      (revealedPii?.childrenCitizenIds ?? []).map((c) => [c.orderOfChildren, c.citizenId]),
    );

    return (
      <div className="space-y-5">
        {/* 1.1 ข้อมูลทั่วไป */}
        <section className="space-y-2.5">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <User className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>1.1 ข้อมูลทั่วไปของ อสม.</span>
          </h3>
          <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <ProfileField
              fieldName="citizen_id"
              label="เลขประจำตัวประชาชน"
              value={
                <SensitiveIdentifierValue
                  maskedValue={g.citizenIdMasked}
                  revealedValue={revealedPii ? revealedPii.citizenId : undefined}
                />
              }
              defects={defectsByField.get("citizen_id")}
            />
            <ProfileField
              fieldName="prefix_id"
              label="คำนำหน้าชื่อ"
              value={prefix.primary}
              codeHint={prefix.code}
              defects={defectsByField.get("prefix_id")}
            />
            <ProfileField
              fieldName="first_name"
              label="ชื่อ"
              value={displayOrDash(g.firstName)}
              defects={defectsByField.get("first_name")}
            />
            <ProfileField
              fieldName="last_name"
              label="นามสกุล"
              value={displayOrDash(g.lastName)}
              defects={defectsByField.get("last_name")}
            />
            <ProfileField
              fieldName="phone"
              label="เบอร์โทรศัพท์"
              value={displayOrDash(g.phone)}
              mono
              defects={defectsByField.get("phone")}
            />
            <ProfileField fieldName="email" label="อีเมล (ไม่บังคับ)" value={displayOrDash(g.email)} />
            <ProfileField
              fieldName="gender"
              label="เพศ"
              value={gender.primary}
              codeHint={gender.code}
              defects={defectsByField.get("gender")}
            />
            <ProfileField
              fieldName="birth_date"
              label="วันเดือนปีเกิด"
              value={displayOrDash(g.birthDate)}
              mono
              defects={defectsByField.get("birth_date")}
            />
            <ProfileField
              fieldName="marital_status"
              label="สถานภาพสมรส"
              value={marital.primary}
              codeHint={marital.code}
              defects={defectsByField.get("marital_status")}
            />
            <ProfileField
              fieldName="number_of_children"
              label="จำนวนบุตรที่ระบุ"
              value={g.numberOfChildren === null ? "—" : `${g.numberOfChildren} คน`}
              mono
            />
            <ProfileField
              fieldName="occupation_id"
              label="อาชีพ"
              value={occupation.primary}
              codeHint={occupation.code}
              defects={defectsByField.get("occupation_id")}
            />
            <ProfileField
              fieldName="education_id"
              label="ระดับการศึกษา"
              value={education.primary}
              codeHint={education.code}
              defects={defectsByField.get("education_id")}
            />
            <ProfileField
              fieldName="blood_type"
              label="หมู่เลือด"
              value={displayOrDash(g.bloodType)}
              defects={defectsByField.get("blood_type")}
            />
            <ProfileField
              fieldName="is_smartphone_owner"
              label="การใช้สมาร์ทโฟน"
              value={formatBooleanTh(g.isSmartphoneOwner)}
              defects={defectsByField.get("is_smartphone_owner")}
            />
            <ProfileField
              fieldName="volunteer_status"
              label="สถานะการเป็น อสม."
              value={volunteerStatus.primary}
              defects={defectsByField.get("volunteer_status")}
            />
            <ProfileField
              fieldName="osm_registered_date"
              label="ปี / วันที่ขึ้นทะเบียน อสม."
              value={`${displayOrDash(g.osmYear)} • ${displayOrDash(g.osmRegisteredDate)}`}
              mono
            />
          </dl>
        </section>

        {/* ที่อยู่และหน่วยบริการ */}
        <section className="space-y-2.5">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <Building2 className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>ที่อยู่และสังกัดหน่วยบริการ</span>
          </h3>
          <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <ProfileField
              fieldName="address_number"
              label="บ้านเลขที่"
              value={displayOrDash(a.addressNumber)}
              defects={defectsByField.get("address_number")}
            />
            <ProfileField
              fieldName="alley_street"
              label="ซอย / ถนน (ไม่บังคับ)"
              value={[a.alley, a.street].filter(Boolean).join(" / ") || "—"}
            />
            <ProfileField
              fieldName="village_no"
              label="หมู่ที่ / ชื่อหมู่บ้าน"
              value={
                a.villageNo
                  ? `หมู่ ${a.villageNo}${a.villageNameTh ? ` (${a.villageNameTh})` : ""}`
                  : "—"
              }
              codeHint={a.villageCode}
              defects={defectsByField.get("village_no")}
            />
            <ProfileField
              fieldName="subdistrict_id"
              label="ตำบล"
              value={subdistrict.primary}
              codeHint={subdistrict.code}
              defects={defectsByField.get("subdistrict_id")}
            />
            <ProfileField
              fieldName="district_id"
              label="อำเภอ"
              value={district.primary}
              codeHint={district.code}
              defects={defectsByField.get("district_id")}
            />
            <ProfileField
              fieldName="province_id"
              label="จังหวัด"
              value={province.primary}
              codeHint={province.code}
              defects={defectsByField.get("province_id")}
            />
            <ProfileField
              fieldName="postal_code"
              label="รหัสไปรษณีย์"
              value={displayOrDash(a.postalCode)}
              mono
              defects={defectsByField.get("postal_code")}
            />
            <ProfileField
              fieldName="health_service_id"
              label="สังกัดหน่วยบริการ (รพ.สต. / รพท.)"
              value={a.healthServiceNameTh}
              codeHint={a.isHealthServiceUnassigned ? null : a.healthServiceCode}
              defects={defectsByField.get("health_service_id")}
            />
          </dl>
        </section>

        {/* 1.2 คู่สมรส */}
        <section
          id="volunteer-field-spouse"
          aria-labelledby="volunteer-spouse-heading"
          tabIndex={-1}
          className="space-y-2.5 rounded-lg focus:outline-2 focus:outline-ring"
        >
          <h3
            id="volunteer-spouse-heading"
            className="flex items-center gap-1.5 text-sm font-semibold text-foreground"
          >
            <Users className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>1.2 ข้อมูลคู่สมรส</span>
          </h3>
          <SectionDefectBanner fieldName="spouse" defects={defectsByField.get("spouse")} />
          {detail.spouse ? (
            <FamilyMemberCard
              title="คู่สมรส"
              member={detail.spouse}
              revealedCitizenId={revealedPii ? revealedPii.spouseCitizenId : undefined}
            />
          ) : (
            <p className="rounded-lg border border-border bg-muted/30 px-3 py-2.5 text-xs text-muted-foreground">
              ไม่มีข้อมูลคู่สมรสในระบบ ThaiPHC
            </p>
          )}
        </section>

        {/* 1.3 บุตร */}
        <section
          id="volunteer-field-children"
          aria-labelledby="volunteer-children-heading"
          tabIndex={-1}
          className="space-y-2.5 rounded-lg focus:outline-2 focus:outline-ring"
        >
          <h3
            id="volunteer-children-heading"
            className="flex items-center gap-1.5 text-sm font-semibold text-foreground"
          >
            <Users className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>1.3 ข้อมูลบุตร ({detail.children.length} รายการ)</span>
          </h3>
          <SectionDefectBanner fieldName="children" defects={defectsByField.get("children")} />
          {defectsByField.has("children") ? (
            <p className="text-xs text-muted-foreground">
              จำนวนบุตรที่ระบุในข้อมูลทั่วไป {displayOrDash(g.numberOfChildren)} คน
            </p>
          ) : null}
          {detail.children.length > 0 ? (
            <div className="space-y-2.5">
              {detail.children.map((child) => (
                <FamilyMemberCard
                  key={child.orderOfChildren}
                  title={`บุตรคนที่ ${child.orderOfChildren}`}
                  member={child}
                  revealedCitizenId={
                    revealedPii
                      ? (revealedChildCitizenMap.get(child.orderOfChildren) ?? null)
                      : undefined
                  }
                />
              ))}
            </div>
          ) : (
            <p className="rounded-lg border border-border bg-muted/30 px-3 py-2.5 text-xs text-muted-foreground">
              ไม่มีรายการข้อมูลบุตรในระบบ ThaiPHC
            </p>
          )}
        </section>
      </div>
    );
  }

  if (activeTab === "official_positions") {
    return (
      <section className="space-y-3">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <Award className="h-4 w-4 text-primary" aria-hidden="true" />
          <span>ตำแหน่งทางการ ({detail.officialPositions.length} รายการ)</span>
        </h3>
        {detail.officialPositions.length === 0 ? (
          <p className="rounded-lg border border-border bg-muted/30 px-3 py-3 text-xs text-muted-foreground">
            ไม่มีข้อมูลตำแหน่งทางการในระบบ ThaiPHC
          </p>
        ) : (
          <ul className="space-y-2">
            {detail.officialPositions.map((pos) => (
              <li key={pos.id} className="rounded-lg border border-border bg-card px-3.5 py-2.5">
                <p className="text-sm font-medium text-foreground">
                  {pos.positionNameTh ?? pos.customTitle ?? pos.positionId ?? "ไม่ระบุตำแหน่ง"}
                </p>
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  {pos.customTitle ? <span>ระบุเพิ่มเติม: {pos.customTitle}</span> : null}
                  {pos.positionId ? <span className="font-mono">รหัส: {pos.positionId}</span> : null}
                  {pos.legacyCode ? (
                    <span className="font-mono">รหัสเดิม: {pos.legacyCode}</span>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  }

  if (activeTab === "special_skills") {
    return (
      <section className="space-y-3">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <Award className="h-4 w-4 text-primary" aria-hidden="true" />
          <span>ความชำนาญพิเศษ ({detail.specialSkills.length} รายการ)</span>
        </h3>
        {detail.specialSkills.length === 0 ? (
          <p className="rounded-lg border border-border bg-muted/30 px-3 py-3 text-xs text-muted-foreground">
            ไม่มีข้อมูลความชำนาญพิเศษในระบบ ThaiPHC
          </p>
        ) : (
          <ul className="space-y-2">
            {detail.specialSkills.map((skill) => (
              <li key={skill.id} className="rounded-lg border border-border bg-card px-3.5 py-2.5">
                <p className="text-sm font-medium text-foreground">
                  {skill.skillNameTh ?? skill.customSkill ?? skill.skillId ?? "ไม่ระบุความชำนาญ"}
                </p>
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  {skill.customSkill ? <span>รายละเอียดเพิ่มเติม: {skill.customSkill}</span> : null}
                  {skill.skillId ? <span className="font-mono">รหัส: {skill.skillId}</span> : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  }

  if (activeTab === "club_positions") {
    return (
      <section className="space-y-3">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <Users className="h-4 w-4 text-primary" aria-hidden="true" />
          <span>ตำแหน่งชมรม ({detail.clubPositions.length} รายการ)</span>
        </h3>
        {detail.clubPositions.length === 0 ? (
          <p className="rounded-lg border border-border bg-muted/30 px-3 py-3 text-xs text-muted-foreground">
            ไม่มีข้อมูลตำแหน่งชมรมในระบบ ThaiPHC
          </p>
        ) : (
          <ul className="space-y-2">
            {detail.clubPositions.map((club) => {
              const level = formatMappedEnum(club.appointedLevel, APPOINTED_LEVEL_LABELS_TH);
              return (
                <li key={club.id} className="rounded-lg border border-border bg-card px-3.5 py-2.5">
                  <p className="text-sm font-medium text-foreground">
                    {club.clubPositionNameTh ?? club.clubPositionId ?? "ไม่ระบุตำแหน่งชมรม"}
                  </p>
                  <dl className="mt-1.5 grid grid-cols-1 gap-1.5 text-xs sm:grid-cols-3">
                    <div>
                      <dt className="text-muted-foreground">ระดับการแต่งตั้ง</dt>
                      <dd className="text-foreground">{level.primary}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">วาระ (พ.ศ.)</dt>
                      <dd className="font-mono tabular-nums text-foreground">
                        {displayOrDash(club.termStartYear)} – {displayOrDash(club.termEndYear)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">วันที่แต่งตั้ง</dt>
                      <dd className="font-mono tabular-nums text-foreground">
                        {displayOrDash(club.appointedDate)}
                      </dd>
                    </div>
                  </dl>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    );
  }

  if (activeTab === "trainings_elearning") {
    return (
      <div className="space-y-5">
        <section
          id="volunteer-field-trainings"
          aria-labelledby="volunteer-trainings-heading"
          tabIndex={-1}
          className="space-y-2.5 rounded-lg focus:outline-2 focus:outline-ring"
        >
          <h3
            id="volunteer-trainings-heading"
            className="flex items-center gap-1.5 text-sm font-semibold text-foreground"
          >
            <GraduationCap className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>ประวัติการอบรม ({detail.trainings.length} รายการ)</span>
          </h3>
          <SectionDefectBanner fieldName="trainings" defects={defectsByField.get("trainings")} />
          {detail.trainings.length === 0 ? (
            <p className="rounded-lg border border-border bg-muted/30 px-3 py-3 text-xs text-muted-foreground">
              ไม่มีประวัติการอบรมในระบบ ThaiPHC
            </p>
          ) : (
            <ul className="space-y-2">
              {detail.trainings.map((trn) => (
                <li key={trn.id} className="rounded-lg border border-border bg-card px-3.5 py-2.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-medium text-foreground">
                      {trn.courseNameTh ?? trn.topic ?? trn.courseId ?? "ไม่ระบุหลักสูตร"}
                    </p>
                    {trn.trainedYear ? (
                      <span className="rounded border border-border bg-muted px-2 py-0.5 font-mono text-xs tabular-nums text-foreground">
                        ปี {trn.trainedYear}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    {trn.topic ? <span>หัวข้อ: {trn.topic}</span> : null}
                    {trn.channel ? <span>ช่องทาง: {trn.channel}</span> : null}
                    {trn.courseId ? <span className="font-mono">รหัส: {trn.courseId}</span> : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-2.5">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <BookOpen className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>หลักสูตร e-Learning ({detail.elearning.courses.length} รายการ)</span>
          </h3>
          {detail.elearning.courses.length === 0 ? (
            <p className="rounded-lg border border-border bg-muted/30 px-3 py-3 text-xs text-muted-foreground">
              ไม่มีข้อมูลหลักสูตร e-Learning ในระบบ ThaiPHC
            </p>
          ) : (
            <ul className="space-y-2">
              {detail.elearning.courses.map((course) => (
                <li
                  key={course.courseKey}
                  className="rounded-lg border border-border bg-card px-3.5 py-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium text-foreground">
                      {course.label ?? course.courseKey}
                    </p>
                    {course.completed ? (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-clean-border bg-clean-bg px-2 py-0.5 text-xs font-medium text-clean-fg">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="font-mono font-semibold">COMPLETED</span>
                        <span>· ผ่านหลักสูตร</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-info-border bg-info-bg px-2 py-0.5 text-xs font-medium text-info-fg">
                        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="font-mono font-semibold">IN_PROGRESS</span>
                        <span>· กำลังเรียน</span>
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    {course.completedLessons !== null && course.totalLessons !== null ? (
                      <span className="font-mono tabular-nums">
                        บทเรียน {course.completedLessons}/{course.totalLessons}
                      </span>
                    ) : null}
                    {course.completedAt ? (
                      <span>สำเร็จเมื่อ: {formatBangkokTimestamp(course.completedAt)}</span>
                    ) : null}
                    {course.note ? <span>หมายเหตุ: {course.note}</span> : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    );
  }

  // Tab 6: สิทธิ์ค่าป่วยการและประวัติระบบ
  const sys = detail.allowanceAndSystem;
  // Null for a Basic Record, which is not the same as "ไม่รับ".
  const allowanceLabel =
    ALLOWANCE_STATUS_OPTIONS.find((opt) => opt.code === sys.allowanceStatus)?.labelTh ??
    displayOrDash(sys.allowanceStatus);
  const bank = formatLookupValue(sys.bankNameTh, sys.bankId);
  const statusDefects = defectsByField
    .get("volunteer_status")
    ?.filter((defect) => defect.ruleCode === "WARNING_VOLUNTEER_STATUS_MISMATCH");

  return (
    <div className="space-y-5">
      <section className="space-y-2.5">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <Landmark className="h-4 w-4 text-primary" aria-hidden="true" />
          <span>สิทธิ์ค่าป่วยการและบัญชีธนาคาร</span>
        </h3>
        <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <ProfileField
            fieldName="osm_showbbody"
            label="สถานะสิทธิ์ค่าป่วยการ"
            value={allowanceLabel}
            codeHint={sys.osmShowbbody}
          />
          <ProfileField
            fieldName="new_registration_allowance_status"
            label="สถานะสิทธิขึ้นทะเบียนใหม่"
            value={displayOrDash(sys.newRegistrationAllowanceStatus)}
          />
          <ProfileField
            fieldName="bank_id"
            label="ธนาคาร"
            value={bank.primary}
            codeHint={bank.code}
            defects={defectsByField.get("bank_id")}
          />
          <ProfileField
            fieldName="bank_account_number"
            label="เลขบัญชีธนาคาร"
            value={
              <SensitiveIdentifierValue
                maskedValue={sys.bankAccountNumberMasked}
                revealedValue={revealedPii ? revealedPii.bankAccountNumber : undefined}
              />
            }
            defects={defectsByField.get("bank_account_number")}
          />
        </dl>
      </section>

      <section
        id="volunteer-field-system_status"
        aria-labelledby="volunteer-system-heading"
        tabIndex={-1}
        className="space-y-2.5 rounded-lg focus:outline-2 focus:outline-ring"
      >
        <h3 id="volunteer-system-heading" className="text-sm font-semibold text-foreground">
          ประวัติระบบและข้อมูลการซิงก์
        </h3>
        {statusDefects?.length ? (
          <>
            <SectionDefectBanner fieldName="system_status" defects={statusDefects} />
            <p className="text-xs text-muted-foreground">
              สถานะการเป็น อสม.{" "}
              {formatMappedEnum(detail.general.volunteerStatus, VOLUNTEER_STATUS_LABELS_TH).primary}
            </p>
          </>
        ) : null}
        <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <ProfileField
            fieldName="approval_status"
            label="สถานะอนุมัติ / การใช้งาน"
            value={`${displayOrDash(sys.approvalStatus)} • ${
              sys.isActive === null ? "—" : sys.isActive ? "Active" : "Inactive"
            }`}
          />
          <ProfileField
            fieldName="approval_date"
            label="วันที่อนุมัติ"
            value={formatBangkokTimestamp(sys.approvalDate)}
            mono
          />
          <ProfileField
            fieldName="source_created_at"
            label="วันที่สร้างใน ThaiPHC"
            value={formatBangkokTimestamp(sys.sourceCreatedAt)}
            mono
          />
          <ProfileField
            fieldName="source_updated_at"
            label="วันที่แก้ไขล่าสุดใน ThaiPHC"
            value={formatBangkokTimestamp(sys.sourceUpdatedAt)}
            mono
          />
          <ProfileField
            fieldName="created_by"
            label="ผู้บันทึกข้อมูลต้นทาง"
            value={formatActor(sys.createdBy)}
          />
          <ProfileField
            fieldName="updated_by"
            label="ผู้แก้ไขข้อมูลต้นทางล่าสุด"
            value={formatActor(sys.updatedBy)}
          />
          <ProfileField
            fieldName="approved_by"
            label="ผู้อนุมัติต้นทาง"
            value={formatActor(sys.approvedBy)}
          />
          <ProfileField
            fieldName="detail_synced_at_utc"
            label="ซิงก์เข้าพอร์ทัลล่าสุด"
            value={formatBangkokTimestamp(sys.detailSyncedAtUtc)}
            codeHint={sys.lastSeenRunId}
            mono
          />
        </dl>
      </section>
    </div>
  );
}
